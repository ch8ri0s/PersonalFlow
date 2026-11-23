// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Plugin — Plugin implementation
 *
 * Extracts Gmail integration from the core and registers it as the first
 * architectural connector plugin, providing a commercial license boundary.
 *
 * Story 34.2: Gmail Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type {
  Plugin,
  IScanCapablePlugin,
  IEmailHeaderEmittingPlugin,
  EmailHeaderEnvelope,
  EmitHeadersOptions,
  PluginContext,
} from '../core/types';
import { GmailService } from './services/GmailService';
import {
  createGmailConsentGate,
  type GmailConsentGate,
} from './services/gmailConsentGate';
import { GmailHeaderEnvelopeStream } from './GmailHeaderEnvelopeStream';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../services/kg/privacy/consentInterlock';
import { GmailScanService } from './services/GmailScanService';
import { GmailConnector } from './GmailConnector';
import { GmailScanAdapter } from './scanning/GmailScanAdapter';
import { DataSourceScanOrchestrator } from '../../services/kg/integrations/scanning/DataSourceScanOrchestrator';
import { ScanSkipCache } from '../../services/kg/integrations/scanning/ScanSkipCache';
import { registerGmailHandlers } from './handlers/gmailHandlers';
import { registerDataSourceHandlers } from '../../electron/handlers/migrated/dataSourceHandlers';
import type { GmailHandlerServices } from './handlers/handler-services.types';

/**
 * Gmail plugin — loads Gmail service, scan service, connector, IPC handlers,
 * and scan adapter when the plugin is enabled in settings.
 */
export class GmailPlugin
  implements Plugin, IScanCapablePlugin, IEmailHeaderEmittingPlugin
{
  readonly name = 'gmail';

  private context: PluginContext | null = null;
  private _gmailService: GmailService | null = null;
  private _gmailScanService: GmailScanService | null = null;
  private _connector: GmailConnector | null = null;
  private _consentGate: GmailConsentGate | null = null;

  /** Exposed for activity retry (reinvokeWorkflow). Null when plugin is unloaded. */
  get scanService(): GmailScanService | null {
    return this._gmailScanService;
  }
  private registeredChannels: string[] = [];

  /**
   * Epic 46: stream header-only envelopes (Subject/From/To/Cc) for the
   * email-metadata tag workflow. Yields nothing when Gmail is not connected.
   * Reuses the existing OAuth + API client — no new scope, no body access.
   */
  async *emitHeaders(
    options?: EmitHeadersOptions
  ): AsyncIterable<EmailHeaderEnvelope> {
    const gmailService = this._gmailService;
    if (!gmailService) return;

    const stream = new GmailHeaderEnvelopeStream({
      getAccessToken: async () => {
        const integrationId = await gmailService.getConnectedIntegrationId();
        if (!integrationId) return null;
        const tokenResult =
          await gmailService.getValidAccessToken(integrationId);
        if (tokenResult.success && tokenResult.data) {
          return tokenResult.data;
        }
        // Story 62.6 AC6 / Fact 3 — do not collapse consent refusal to null
        // (that yielded a silent empty stream). Leave types.ts untouched;
        // GmailHeaderEnvelopeStream throws ConsentGatedError on refused.
        if (
          tokenResult.code === CONSENT_REQUIRED_CODE ||
          tokenResult.code === CONSENT_UNAVAILABLE_CODE
        ) {
          return { refused: true as const, code: String(tokenResult.code) };
        }
        return null;
      },
    });

    yield* stream.iterate(options);
  }

  async onLoad(ctx: PluginContext): Promise<void> {
    this.context = ctx;

    logger.info('Gmail plugin loading...');

    try {
      // Story 62.3 — compose the consent gate from host services. The gate
      // holds no state, so ONE instance serves both the token path (via
      // GmailService) and the `gmail:startOAuth` handler. `ctx.consentService`
      // is non-nullable, so there is no branch here that yields an ungated
      // GmailService.
      this._consentGate = createGmailConsentGate({
        consentService: ctx.consentService,
        settingsService: ctx.settingsService,
      });

      // Build GmailService and GmailScanService using PluginContext services.
      // These use `import type` only — value imports go through context.
      this._gmailService = new GmailService(
        ctx.entityService as any,
        ctx.settingsService,
        ctx.secureStorage,
        this._consentGate
      );

      this._gmailScanService = new GmailScanService(
        this._gmailService,
        ctx.entityService as any
      );

      // Wire optional services that GmailScanService accepts post-construction
      if (ctx.activityRegistryService) {
        this._gmailScanService.setActivityRegistry(ctx.activityRegistryService);
      }
      this._gmailScanService.setDuplicateDetectionDeps({
        suggestionRepository: ctx.suggestionRepository ?? undefined,
        dbService: ctx.db ?? undefined,
        auditLogService: ctx.auditLogService ?? undefined,
      });

      // Register GmailConnector on the ConnectorRegistry (IDataConnector layer)
      // Pass the already-created GmailService so both share one instance (and one refreshPromise map)
      const connector = new GmailConnector(this._gmailService);
      ctx.connectorRegistry.register(connector);
      this._connector = connector;

      // Build the narrow GmailHandlerServices object passed to factories
      const services = this.buildServicesAdapter(ctx);

      // Register all Gmail IPC handlers via the factory — accumulate returned channel lists
      this.registeredChannels.push(
        ...registerGmailHandlers(ctx.ipcFactory, services)
      );

      // Register data source handlers (scan orchestrator pattern). The inner
      // try/catch keeps this block non-fatal — dataSource handlers are an
      // optional extension; their failure should warn but not abort plugin load.
      if (ctx.entityService) {
        try {
          const gmailAdapter = new GmailScanAdapter(
            this._gmailService,
            ctx.entityService as any
          );
          const skipCache = new ScanSkipCache({
            entityService: ctx.entityService as any,
            suggestionRepository: ctx.suggestionRepository,
            dbService: ctx.db,
          });
          const orchestrator = new DataSourceScanOrchestrator(gmailAdapter, {
            skipCache,
          });
          if (ctx.activityRegistryService) {
            orchestrator.setActivityRegistry(ctx.activityRegistryService);
          }
          this.registeredChannels.push(
            ...registerDataSourceHandlers(
              ctx.ipcFactory,
              services,
              'gmail',
              orchestrator
            )
          );
        } catch (error) {
          logger.warn(
            'Gmail plugin: failed to register data source handlers',
            error as Error
          );
        }
      }

      logger.info(
        `Gmail plugin loaded — ${this.registeredChannels.length} IPC channels registered`
      );
    } catch (error) {
      logger.error('Gmail plugin failed to load', { error });
      await this.rollbackLoad(ctx);
      throw error;
    }
  }

  /** Rollback partial state if onLoad fails after any registration. */
  private async rollbackLoad(ctx: PluginContext): Promise<void> {
    try {
      for (const channel of this.registeredChannels) {
        ctx.ipcFactory.unregister(channel);
      }
      if (this._connector) {
        ctx.connectorRegistry.unregister(this._connector.metadata.name);
      }
      if (this._gmailScanService) {
        this._gmailScanService.clearProgressCallbacks();
      }
    } catch (cleanupError) {
      logger.warn('Gmail plugin rollback encountered errors', { cleanupError });
    } finally {
      this._gmailService = null;
      this._gmailScanService = null;
      this._connector = null;
      this._consentGate = null;
      this.registeredChannels = [];
      this.context = null;
    }
  }

  async onUnload(): Promise<void> {
    logger.info('Gmail plugin unloading...');

    // Unregister all IPC channels registered by this plugin
    if (this.context) {
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }
      // Deregister connector from ConnectorRegistry
      this.context.connectorRegistry.unregister(this.name);
    }

    // Clear progress callbacks before releasing the service
    if (this._gmailScanService) {
      this._gmailScanService.clearProgressCallbacks();
    }
    // A pending sign-in must not time out on the released service.
    this._gmailService?.dispose();

    this._gmailService = null;
    this._gmailScanService = null;
    this._connector = null;
    this._consentGate = null;
    this.registeredChannels = [];
    this.context = null;

    logger.info('Gmail plugin unloaded');
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this._gmailService || !this._gmailScanService) {
      return { ok: false, message: 'Gmail services not initialized' };
    }
    try {
      const connected = await this._gmailService.isConnected();
      return {
        ok: true,
        message: connected
          ? 'Gmail connected'
          : 'Gmail not connected (not an error)',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : 'Gmail health check failed',
      };
    }
  }

  /**
   * Build the narrow {@link GmailHandlerServices} object the handler factories
   * accept. Replaces the previous `as unknown as Services` adapter — every
   * field the handlers consume is now type-checked at compile time.
   */
  private buildServicesAdapter(ctx: PluginContext): GmailHandlerServices {
    if (!this._consentGate) {
      throw new Error('Gmail consent gate is not initialized');
    }

    return {
      gmailService: this._gmailService,
      gmailScanService: this._gmailScanService,
      kgEntityService: ctx.entityService,
      kgRelationshipService: ctx.relationshipService,
      suggestionRepository: ctx.suggestionRepository,
      activityRegistryService: ctx.activityRegistryService,
      db: ctx.db,
      graphChangePort: ctx.graphChangePort,
      secureStorage: ctx.secureStorage,
      consentGate: this._consentGate,
    };
  }
}
