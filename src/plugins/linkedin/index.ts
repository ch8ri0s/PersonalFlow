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
import {
  routeLinkedinApi,
  resetLinkedinApiToken,
} from './server/linkedinApiServer';
import {
  LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY,
  isEquivalentDiagnosticsSnapshot,
} from './diagnostics/captureDiagnosticsContract';
import { registerLinkedInHandlers } from './handlers/linkedinHandlers';
import { normalizeLinkedInUrlOrNull } from '../../shared/linkedin/normalizeUrl';
import { generateDedupeKey } from '../../utils/hashUtils';
import { LinkedInDmaService } from './dma/LinkedInDmaService';
import { LinkedInDmaConnector } from './dma/LinkedInDmaConnector';
import { registerLinkedInDmaHandlers } from './dma/dmaHandlers';
import { LinkedInDmaSnapshotScheduler } from './dma/LinkedInDmaSnapshotScheduler';
import { getDmaConsent } from './dma/dmaConsent';
import { checkDmaEligibility } from './dma/dmaGeoGate';
// Story 59.4 — relative import precedent (LinkedInDmaService.ts, same
// dir): plugins may construct a repository over `ctx.db` via a relative
// import; they may not import repositories directly (ESLint boundary).
import { LinkedInDmaSnapshotRepository } from '../../repositories/LinkedInDmaSnapshotRepository';
import { LinkedInDmaLifecycleEventRepository } from '../../repositories/LinkedInDmaLifecycleEventRepository';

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
  /** Story 59.1: the DMA connector is a SECOND, fully independent OAuth
   * identity — see `./dma/LinkedInDmaService.ts`. */
  private _dmaService: LinkedInDmaService | null = null;
  private _dmaConnector: LinkedInDmaConnector | null = null;
  /** Story 59.4: cadence + consent lifecycle scheduler. `null` when
   * `ctx.db` is unavailable (db-gated feature, mirrored from the calendar
   * plugin's own db requirement) — the plugin still loads, just without
   * automatic pulls. */
  private _dmaScheduler: LinkedInDmaSnapshotScheduler | null = null;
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
        createContact: (options) =>
          ctx.contactWorkflowService.createContact(options),
        searchByLinkedinUrl: async (linkedinUrl: string) => {
          // Story 50.3 (AC10): match on the normalized dedupe key — Story
          // 50.2's O(1) index — instead of a raw `linkedin_url` string
          // match that fails on formatting variants.
          const canonical = normalizeLinkedInUrlOrNull(linkedinUrl);
          if (!canonical) return null;
          const key = generateDedupeKey(canonical);
          if (!key) return null;
          const result = await ctx.searchService.findByProperty(
            'Contact',
            'dedupe_keys.linkedin_url_key',
            key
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
        // Story 50.5: route a matched capture's company/job_title/location
        // through the shared diff/apply reconciliation engine. `null` when
        // the host hasn't wired `captureReconciler` yet — the routing layer
        // falls back to the pre-50.5 blind update in that case.
        reconcileCapture: ctx.captureReconciler
          ? (contactId: string, captureData: Record<string, unknown>) =>
              ctx.captureReconciler!.reconcileCapture(contactId, captureData)
          : null,
        // Story 57.2: land the extension's aggregate capture-diagnostics
        // snapshot in a single JSON settings row (latest-wins, no history).
        //
        // Change guard: the extension pushes on a ~60s alarm, and a
        // settings write is not cheap — setSetting runs queryEntities +
        // updateEntity (which itself re-reads the entity) and emits an
        // 'updated' entity event that fans out to EVERY plugin listener.
        // Writing a byte-identical snapshot once a minute forever would
        // churn the graph for no new information, so skip the write when
        // nothing but the arrival timestamp changed. The extension has its
        // own fingerprint check; this is the durable guard that also holds
        // for any other (or future, or misbehaving) client.
        saveDiagnostics: async (snapshot) => {
          const current = await ctx.settingsService.getSetting(
            LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY
          );
          if (
            current.success &&
            isEquivalentDiagnosticsSnapshot(current.data, snapshot)
          ) {
            return;
          }

          const result = await ctx.settingsService.setSetting({
            key: LINKEDIN_CAPTURE_DIAGNOSTICS_SETTING_KEY,
            value: snapshot,
            category: 'integrations',
            description: 'Latest LinkedIn capture diagnostics snapshot',
          });
          if (!result.success) {
            throw new Error(
              result.error || 'Failed to persist capture diagnostics'
            );
          }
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

    // Story 59.1: LinkedIn DMA — a SECOND, fully independent OAuth identity.
    // Zero behavioral change to the extension path above.
    this._dmaService = new LinkedInDmaService(ctx);

    // Story 59.4: the cadence + consent lifecycle scheduler, db-gated like
    // other repository-backed features (skip with a log, never throw, when
    // ctx.db is unavailable — mirrors CalendarPlugin's requirement).
    if (ctx.db) {
      const dmaService = this._dmaService;
      const snapshotRepo = new LinkedInDmaSnapshotRepository(ctx.db);
      const lifecycleEventRepo = new LinkedInDmaLifecycleEventRepository(
        ctx.db
      );
      const scheduler = new LinkedInDmaSnapshotScheduler({
        pull: () =>
          dmaService.pullConnectionsSnapshot({ trigger: 'scheduled' }),
        getStatus: () => dmaService.getDmaStatus(),
        getConsent: () => getDmaConsent(ctx.entityService),
        checkEligibility: () => checkDmaEligibility(ctx.settingsService),
        snapshotRepo,
        settingsService: ctx.settingsService,
        onRevoked: () => dmaService.handleConsentRevoked(),
        recordLifecycleEvent: (event, detail) =>
          lifecycleEventRepo.record(event, detail),
      });
      this._dmaScheduler = scheduler;

      // Story 59.4 (Task 6): connect-mid-session / disconnect symmetry — a
      // fresh OAuth connect arms the scheduler and a disconnect disarms it,
      // without requiring an app restart either way.
      dmaService.onDidConnect(() => {
        void scheduler.start();
      });
      dmaService.onDidDisconnect(() => {
        scheduler.stop();
      });

      // start() self-gates (disconnected/disabled -> logs and stays
      // un-armed), mirroring CalendarAutoSyncScheduler's "not connected,
      // not starting".
      await scheduler.start();
    } else {
      logger.info(
        'LinkedIn plugin: ctx.db unavailable, skipping DMA scheduler (db-gated feature)'
      );
    }

    const dmaChannels = registerLinkedInDmaHandlers(
      ctx.ipcFactory,
      this._dmaService,
      ctx,
      this._dmaScheduler
    );
    this.registeredChannels.push(...dmaChannels);

    this._dmaConnector = new LinkedInDmaConnector(ctx, this._dmaService);
    ctx.connectorRegistry.register(this._dmaConnector);

    logger.info(
      `LinkedIn plugin loaded — ${this.registeredChannels.length} IPC channels registered`
    );
  }

  async onUnload(): Promise<void> {
    logger.info('LinkedIn plugin unloading...');

    if (this._dmaScheduler) {
      this._dmaScheduler.stop();
    }

    if (this.context) {
      // Unregister HTTP routes
      this.context.httpServer.unregisterRoutes(LINKEDIN_HTTP_PREFIX);

      // Invalidate the session auth token so a disabled-then-re-enabled
      // plugin (or a stale extension holding an old token) can't keep
      // talking to the server with credentials minted before unload.
      resetLinkedinApiToken();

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

      // Story 59.1: mirror the extension connector's unregister-by-own-name
      // symmetry for the DMA connector.
      if (this._dmaConnector) {
        this.context.connectorRegistry.unregister(
          this._dmaConnector.metadata.name
        );
      }
    }

    this._linkedInService = null;
    this._connector = null;
    this._dmaService = null;
    this._dmaConnector = null;
    this._dmaScheduler = null;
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
