// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Plugin — Plugin implementation
 *
 * Extracts LinkedIn integration from the core and registers it as the second
 * architectural connector plugin, with a commercial license boundary.
 *
 * Story 35.1: LinkedIn Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type { Plugin, PluginContext } from '../core/types';
import { LinkedInService } from './services/LinkedInService';
import { LinkedInConnector } from './LinkedInConnector';
import { routeLinkedinApi } from './server/linkedinApiServer';
import { registerLinkedInHandlers } from './handlers/linkedinHandlers';

const LINKEDIN_HTTP_PREFIX = '/api/linkedin/';

/**
 * LinkedIn plugin — loads LinkedIn service, HTTP server routes, IPC handlers,
 * and deep link handler when the plugin is enabled in settings.
 */
export class LinkedInPlugin implements Plugin {
  readonly name = 'linkedin';

  private context: PluginContext | null = null;
  private _linkedInService: LinkedInService | null = null;
  private _connector: LinkedInConnector | null = null;
  private registeredChannels: string[] = [];

  async onLoad(ctx: PluginContext): Promise<void> {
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
        createContact: async (options) => {
          const result = await ctx.contactWorkflowService.createContact(options);
          const contactId = result?.data?.contact?.id;
          if (result?.success && contactId && ctx.structuralRelationService) {
            try {
              await ctx.structuralRelationService.wireRelations({
                entityId: contactId,
                fields: options.contact_data as Record<
                  string,
                  string | undefined
                >,
                source: 'linkedin-import',
              });
            } catch (err) {
              logger.warn('LinkedIn structural wiring failed', { contactId, err });
            }
          }
          return result;
        },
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

    // Register LinkedIn IPC handlers via the factory.
    // The return value gives us the exact channels registered — no static list needed.
    this.registeredChannels = registerLinkedInHandlers(
      ctx.ipcFactory,
      linkedInService,
      ctx
    );

    // Register deep link handler for com.personalflow.app://linkedin/import
    ctx.oauth.registerLinkedinImportHandler(async (contactData) => {
      logger.info('LinkedIn deep link import received', {
        hasData: !!contactData,
      });
      // The renderer handles the actual contact creation via IPC
      await ctx.electron.sendToRenderer(
        'linkedin:deep-link-import',
        contactData
      );
    });

    // Register LinkedInConnector on the ConnectorRegistry.
    // Pass the existing service instance to avoid creating a duplicate.
    this._connector = new LinkedInConnector(ctx, this._linkedInService);
    ctx.connectorRegistry.register(this._connector);

    logger.info(
      `LinkedIn plugin loaded — ${this.registeredChannels.length} IPC channels registered`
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

      // Clear deep link handler slot — does NOT drain pending imports,
      // preserving any queued contacts for when the plugin reloads.
      this.context.oauth.clearLinkedinImportHandler();

      // Deregister connector from ConnectorRegistry using the connector's own name
      // to avoid silent no-ops if connector metadata ever diverges from plugin name.
      if (this._connector) {
        this.context.connectorRegistry.unregister(
          this._connector.metadata.name
        );
      }
    }

    this._linkedInService = null;
    this._connector = null;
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
}
