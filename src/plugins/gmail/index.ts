// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Plugin — IConnectorPlugin implementation
 *
 * Extracts Gmail integration from the core and registers it as the first
 * architectural connector plugin, providing a commercial license boundary.
 *
 * Story 34.2: Gmail Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type {
  IConnectorPlugin,
  IPluginContext,
  IScanCapablePlugin,
} from '../core/types';
import type { ElectronConnectorContext } from '../core/ElectronConnectorContext';
import { GmailService } from './services/GmailService';
import { GmailScanService } from './services/GmailScanService';
import { GmailConnector } from './GmailConnector';
import { GmailScanAdapter } from './scanning/GmailScanAdapter';
import { DataSourceScanOrchestrator } from '../../services/kg/integrations/scanning/DataSourceScanOrchestrator';
import { ScanSkipCache } from '../../services/kg/integrations/scanning/ScanSkipCache';
import { registerGmailHandlers } from './handlers/gmailHandlers';
import { registerDataSourceHandlers } from '../../electron/handlers/migrated/dataSourceHandlers';
import type { Services } from '../../types/serviceManager';

/**
 * Gmail plugin — loads Gmail service, scan service, connector, IPC handlers,
 * and scan adapter when the plugin is enabled in settings.
 */
export class GmailPlugin implements IConnectorPlugin, IScanCapablePlugin {
  readonly name = 'gmail';

  private context: ElectronConnectorContext | null = null;
  private _gmailService: GmailService | null = null;
  private _gmailScanService: GmailScanService | null = null;
  private _connector: GmailConnector | null = null;

  /** Exposed for activity retry (reinvokeWorkflow). Null when plugin is unloaded. */
  get scanService(): GmailScanService | null {
    return this._gmailScanService;
  }
  private registeredChannels: string[] = [];

  async onLoad(context: IPluginContext): Promise<void> {
    // Cast to ElectronConnectorContext to access Electron-specific dependencies
    const ctx = context as ElectronConnectorContext;

    this.context = ctx;

    logger.info('Gmail plugin loading...');

    try {
      // Build GmailService and GmailScanService using IPluginContext services.
      // These use `import type` only — value imports go through context.
      this._gmailService = new GmailService(
        ctx.entityService as any,
        ctx.settingsService,
        ctx.secureStorage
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

      // Build a minimal Services-compatible adapter for the legacy handler API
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
  private async rollbackLoad(ctx: ElectronConnectorContext): Promise<void> {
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

    this._gmailService = null;
    this._gmailScanService = null;
    this._connector = null;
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

  /** Build a minimal Services-shaped adapter for legacy handler functions. */
  /**
   * Build a minimal Services-shaped adapter for legacy handler functions.
   *
   * The double-cast (as unknown as Services) is intentional: this object is a
   * purposely partial shim that satisfies only the fields Gmail handlers access.
   * Missing fields will throw at runtime if a handler ever accesses them — this
   * is a known trade-off of the migration bridge pattern.
   *
   * TODO(Story 34.2): migrate handlers off the Services aggregate type so each
   * handler receives only its actual dependencies, eliminating this adapter.
   */
  private buildServicesAdapter(ctx: ElectronConnectorContext): Services {
    return {
      gmailService: this._gmailService,
      gmailScanService: this._gmailScanService,
      suggestionRepository: ctx.suggestionRepository,
      activityRegistryService: ctx.activityRegistryService,
      db: ctx.db,
      kgEntityService: ctx.entityService as any,
      kgRelationshipService: ctx.relationshipService as any,
      kgSearchService: ctx.searchService as any,
    } as unknown as Services;
  }
}
