// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Plugin — IConnectorPlugin implementation
 *
 * Extracts LinkedIn integration from the core and registers it as the second
 * architectural connector plugin, with a commercial license boundary.
 *
 * Story 35.1: LinkedIn Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type { IConnectorPlugin, IPluginContext } from '../core/types';
import type { ElectronConnectorContext } from '../core/ElectronConnectorContext';
import { LinkedInService } from './services/LinkedInService';
import { LinkedInConnector } from './LinkedInConnector';
import { routeLinkedinApi } from './server/linkedinApiServer';
import { registerLinkedInHandlers } from './handlers/linkedinHandlers';

const LINKEDIN_HTTP_PREFIX = '/api/linkedin/';

/**
 * LinkedIn plugin — loads LinkedIn service, HTTP server routes, IPC handlers,
 * and deep link handler when the plugin is enabled in settings.
 */
export class LinkedInPlugin implements IConnectorPlugin {
  readonly name = 'linkedin';

  private context: ElectronConnectorContext | null = null;
  private _linkedInService: LinkedInService | null = null;
  private registeredChannels: string[] = [];

  async onLoad(context: IPluginContext): Promise<void> {
    // Cast to ElectronConnectorContext to access Electron-specific dependencies
    const ctx = context as ElectronConnectorContext;
    this.context = ctx;

    logger.info('LinkedIn plugin loading...');

    // Build LinkedInService using context-provided services
    this._linkedInService = new LinkedInService(ctx);
    await this._linkedInService.initialize();

    // Register LinkedIn HTTP routes on the shared OAuth callback server.
    // The handler receives service callbacks via closure from this._linkedInService.
    const linkedInService = this._linkedInService;
    ctx.httpServer.registerRoutes(LINKEDIN_HTTP_PREFIX, (req, res, url) =>
      routeLinkedinApi(req, res, url, {
        createContact: (options) =>
          ctx.contactWorkflowService.createContact(options),
        searchByLinkedinUrl: async (linkedinUrl: string) => {
          const result = await ctx.searchService.findByProperty(
            'Contact',
            'linkedin_url',
            linkedinUrl
          );
          if (result.success && result.data && result.data.length > 0) {
            return result.data[0];
          }
          return null;
        },
        searchByName: async (firstName: string, lastName: string) => {
          const name = [firstName, lastName].filter(Boolean).join(' ').trim();
          const result = await ctx.searchService.searchByName(name, 'Contact');
          return result.data || [];
        },
        updateContact: (contactId: string, options: any) =>
          ctx.contactWorkflowService.updateContact(contactId, options),
        onContactImported: (data) => {
          ctx.electron.sendToRenderer('linkedin:contact-imported', data);
        },
      })
    );

    // Register LinkedIn IPC handlers via the factory
    const beforeCount = ctx.ipcFactory.getMetrics().totalHandlers;
    registerLinkedInHandlers(ctx.ipcFactory, linkedInService, ctx);
    this.registeredChannels.push(...this.getLinkedInChannels());

    // Register deep link handler for com.personalflow.app://linkedin/import
    ctx.oauth.registerDeepLinkHandler(
      'linkedin/import',
      async (contactData) => {
        logger.info('LinkedIn deep link import received', {
          hasData: !!contactData,
        });
        // The renderer handles the actual contact creation via IPC
        ctx.electron.sendToRenderer('linkedin:deep-link-import', contactData);
      }
    );

    // Register LinkedInConnector on the ConnectorRegistry.
    // Pass the existing service instance to avoid creating a duplicate.
    const connector = new LinkedInConnector(ctx, this._linkedInService);
    ctx.connectorRegistry.register(connector);

    const handlerCount =
      ctx.ipcFactory.getMetrics().totalHandlers - beforeCount;
    logger.info(
      `LinkedIn plugin loaded — ${handlerCount} IPC channels registered`
    );
  }

  async onUnload(): Promise<void> {
    logger.info('LinkedIn plugin unloading...');

    if (this.context) {
      // Unregister HTTP routes
      this.context.httpServer.unregisterRoutes(LINKEDIN_HTTP_PREFIX);

      // Unregister all IPC channels registered by this plugin
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }

      // Deregister deep link handler (prevent stale closure after unload)
      this.context.oauth.registerDeepLinkHandler(
        'linkedin/import',
        async () => {
          /* no-op — plugin unloaded */
        }
      );

      // Deregister connector from ConnectorRegistry
      this.context.connectorRegistry.unregister(this.name);
    }

    this._linkedInService = null;
    this.registeredChannels = [];
    this.context = null;

    logger.info('LinkedIn plugin unloaded');
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this._linkedInService || !this.context) {
      return { ok: false, message: 'LinkedIn services not initialized' };
    }
    try {
      const serverPort = this.context.httpServer.getPort();
      if (!serverPort) {
        return { ok: false, message: 'HTTP server not running' };
      }
      const connected = await this._linkedInService.isConnected();
      return {
        ok: true,
        message: connected
          ? 'LinkedIn connected'
          : 'LinkedIn not connected (not an error)',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : 'LinkedIn health check failed',
      };
    }
  }

  /** All IPC channels registered by this plugin. */
  private getLinkedInChannels(): string[] {
    return [
      'linkedin:getStatus',
      'linkedin:startOAuth',
      'linkedin:completeOAuth',
      'linkedin:disconnect',
      'linkedin:getUserProfile',
      'linkedin:getConnections',
      'linkedin:refreshConnection',
      'linkedin:searchWithManualSelection',
      'linkedin:getApiPort',
      'linkedin:healthCheck',
      'linkedin:getExtensionPath',
      'linkedin:openExtensionFolder',
    ];
  }
}
