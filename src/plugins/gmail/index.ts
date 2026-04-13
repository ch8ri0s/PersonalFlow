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

    // Build GmailService and GmailScanService using IPluginContext services.
    // These use `import type` only — value imports go through context.
    this._gmailService = new GmailService(
      ctx.entityService as any,
      ctx.settingsService,
      ctx.secureStorage
    );
    await this._gmailService.initialize();

    this._gmailScanService = new GmailScanService(
      this._gmailService,
      ctx.entityService as any
    );

    // Wire optional services that GmailScanService accepts post-construction
    if (ctx.auditLogService) {
      (this._gmailScanService as any).setAuditLogService?.(ctx.auditLogService);
    }
    if (ctx.activityRegistryService) {
      this._gmailScanService.setActivityRegistry(ctx.activityRegistryService);
    }
    if (ctx.suggestionRepository && ctx.db) {
      this._gmailScanService.setDuplicateDetectionDeps({
        suggestionRepository: ctx.suggestionRepository,
        dbService: ctx.db,
      });
    }

    // Register GmailConnector on the ConnectorRegistry (IDataConnector layer)
    const connector = new GmailConnector(
      ctx.entityService as any,
      ctx.settingsService,
      ctx.secureStorage
    );
    ctx.connectorRegistry.register(connector);

    // Build a minimal Services-compatible adapter for the legacy handler API
    const services = this.buildServicesAdapter(ctx);

    // Register all Gmail IPC handlers via the factory
    const beforeCount = ctx.ipcFactory.getMetrics().totalHandlers;
    registerGmailHandlers(ctx.ipcFactory, services);
    this.registeredChannels.push(...this.getGmailChannels());

    // Register data source handlers (scan orchestrator pattern)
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
        registerDataSourceHandlers(
          ctx.ipcFactory,
          services,
          'gmail',
          orchestrator
        );
      } catch (error) {
        logger.warn(
          'Gmail plugin: failed to register data source handlers',
          error as Error
        );
      }
    }

    const handlerCount =
      ctx.ipcFactory.getMetrics().totalHandlers - beforeCount;
    logger.info(
      `Gmail plugin loaded — ${handlerCount} IPC channels registered`
    );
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
      // All other fields null — handlers only access Gmail-related services
    } as unknown as Services;
  }

  /** All IPC channels registered by this plugin. */
  private getGmailChannels(): string[] {
    return [
      'gmail:getStatus',
      'gmail:startOAuth',
      'gmail:completeOAuth',
      'gmail:disconnect',
      'gmail:getUserProfile',
      'gmail:refreshToken',
      'gmail:forceReloadCredentials',
      'gmail:getContactSuggestions',
      'gmail:rejectSuggestion',
      'gmail:getRecentEmails',
      'gmail:getUpcomingEvents',
      'gmail:scan:start',
      'gmail:scan:progress',
      'gmail:scan:cancel',
      'gmail:scan:status',
      'gmail:scan:createSuggestions',
      'gmail:refresh',
      'gmail:scan:last-timestamp',
      'kg:datasource:gmail:scan',
      'kg:datasource:gmail:progress',
      'kg:datasource:gmail:cancel',
      'kg:datasource:gmail:status',
    ];
  }
}
