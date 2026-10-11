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
import {
  ExtensionCaptureConsentGate,
  registerExtensionCaptureConsentHandlers,
} from './extensionCaptureConsent';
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
 * Settings key holding the trust-on-first-use pin: the Chrome extension IDs
 * this install has approved to request an API session token. An array of
 * strings; empty/absent means "nothing pinned yet — the next extension to ask
 * claims the pin".
 *
 * PF_LINKEDIN_EXTENSION_IDS, when set, overrides this entirely (see
 * `evaluateExtensionOrigin` in ./server/linkedinApiServer.ts).
 */
export const LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY =
  'linkedin_extension_allowed_ids';

/**
 * Renderer event fired when an extension OTHER than the pinned one asks for a
 * token and is refused. Payload: `{ extensionId }`.
 *
 * NOTE: event channels must also be listed in `VALID_EVENT_CHANNELS`
 * (src/main/preload/helpers/channels.ts) before the renderer can subscribe —
 * that, and the approve/deny UI, are a deliberate follow-up. Emission here is
 * harmless until then (webContents.send with no listener).
 */
export const LINKEDIN_EXTENSION_APPROVAL_REQUIRED_EVENT =
  'linkedin:extension-approval-required';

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
  /**
   * Warm in-memory copy of the TOFU pin list. The HTTP router reads this
   * synchronously while writing a response, so it cannot await settings.
   */
  private approvedExtensionIds: string[] = [];
  /**
   * Explicit `linkedin_extension_capture` opt-in gate. Seeded FALSE and only
   * ever raised by an in-app grant — the HTTP capture routes read it
   * synchronously (see `LinkedinApiHandlers.isCaptureConsentGranted`).
   */
  private captureConsentGate: ExtensionCaptureConsentGate | null = null;

  async onLoad(ctx: PluginContext): Promise<void> {
    this.context = ctx;

    logger.info('LinkedIn plugin loading...');

    // Load the extension pin BEFORE routes are registered — a request that
    // arrives with an empty cache would otherwise be treated as "first".
    await this.loadApprovedExtensionIds(ctx);

    // Hydrate the capture-consent gate BEFORE routes are registered, for the
    // same reason. hydrate() is a pure read: it NEVER writes a consent record,
    // and it leaves the gate closed on any failure.
    const captureConsentGate = new ExtensionCaptureConsentGate(
      ctx.entityService
    );
    this.captureConsentGate = captureConsentGate;
    try {
      await captureConsentGate.hydrate();
    } catch (error) {
      // Fail closed — capture stays refused until the user opts in again.
      logger.warn(
        'LinkedIn plugin: could not read extension capture consent; capture stays disabled',
        { error: error instanceof Error ? error.message : 'unknown' }
      );
    }

    // Build LinkedInService using context-provided services
    this._linkedInService = new LinkedInService(ctx);
    await this._linkedInService.initialize();

    // Register LinkedIn HTTP routes on the shared OAuth callback server.
    // The handler receives service callbacks via closure from this._linkedInService.
    const linkedInService = this._linkedInService;
    const httpHandlers = this.buildHttpHandlers(ctx, captureConsentGate);
    ctx.httpServer.registerRoutes(LINKEDIN_HTTP_PREFIX, (req, res, url) =>
      routeLinkedinApi(req, res, url, httpHandlers)
    );

    // Register LinkedIn IPC handlers via the factory.
    // The return value gives us the exact channels registered — no static list needed.
    this.registeredChannels = registerLinkedInHandlers(
      ctx.ipcFactory,
      linkedInService,
      ctx
    );

    // In-app opt-in surface for the capture consent (Settings → Integrations
    // → LinkedIn). These two channels are the ONLY way `granted: true` is ever
    // written for `linkedin_extension_capture`.
    this.registeredChannels.push(
      ...registerExtensionCaptureConsentHandlers(
        ctx.ipcFactory,
        captureConsentGate
      )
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

  /**
   * Build the HTTP handler set the extension-facing routes close over.
   * Extracted from `onLoad` purely to keep that method under the
   * `max-lines-per-function` budget: the capture-consent gate and the
   * Story 57.2 diagnostics sink both wire in here and together pushed
   * `onLoad` past it. Behavior is unchanged — same object, built once.
   */
  private buildHttpHandlers(
    ctx: PluginContext,
    captureConsentGate: ExtensionCaptureConsentGate
  ): Parameters<typeof routeLinkedinApi>[3] {
    return {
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
      // Trust-on-first-use extension pinning: the first chrome-extension://
      // origin to fetch a session token is remembered; any other extension
      // is refused and surfaced to the renderer for approval.
      getApprovedExtensionIds: () => this.approvedExtensionIds,
      // Explicit opt-in gate for every knowledge-graph-touching route.
      // /health and /auth stay open so the extension can still report
      // status and explain the refusal.
      isCaptureConsentGranted: () => captureConsentGate.isGranted(),
      recordApprovedExtensionId: (extensionId: string) =>
        this.recordApprovedExtensionId(ctx, extensionId),
      onExtensionApprovalRequired: (extensionId: string) => {
        void Promise.resolve(
          ctx.electron.sendToRenderer(
            LINKEDIN_EXTENSION_APPROVAL_REQUIRED_EVENT,
            { extensionId }
          )
        ).catch((error: unknown) => {
          logger.warn(
            'LinkedIn plugin: failed to emit extension approval event',
            { error: error instanceof Error ? error.message : 'unknown' }
          );
        });
      },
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
    };
  }

  /**
   * Hydrate the TOFU pin cache from settings. A read failure degrades to an
   * empty pin list (i.e. the next extension to ask claims the pin) rather
   * than locking the extension out of a working install — a settings hiccup
   * must not break contact capture.
   */
  private async loadApprovedExtensionIds(ctx: PluginContext): Promise<void> {
    this.approvedExtensionIds = [];
    try {
      const result = await ctx.settingsService.getSetting(
        LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY
      );
      if (result?.success && Array.isArray(result.data)) {
        this.approvedExtensionIds = (result.data as unknown[])
          .filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
          .map((id) => id.trim());
      }
    } catch (error) {
      logger.warn(
        'LinkedIn plugin: could not read approved extension IDs; falling back to trust-on-first-use',
        { error: error instanceof Error ? error.message : 'unknown' }
      );
    }
  }

  /**
   * Pin an extension ID. The in-memory cache is updated first and
   * synchronously — the very next request may arrive before the settings
   * write resolves, and it must already see the new pin.
   */
  private recordApprovedExtensionId(
    ctx: PluginContext,
    extensionId: string
  ): void {
    if (!extensionId || this.approvedExtensionIds.includes(extensionId)) return;

    this.approvedExtensionIds = [...this.approvedExtensionIds, extensionId];
    const value = [...this.approvedExtensionIds];

    void Promise.resolve(
      ctx.settingsService.setSetting({
        key: LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY,
        value,
        category: 'integrations',
      })
    )
      .then((result) => {
        if (result?.success === false) {
          logger.warn(
            'LinkedIn plugin: failed to persist approved extension ID',
            { extension_id: extensionId }
          );
          return;
        }
        logger.info(
          'LinkedIn plugin: pinned Chrome extension ID (trust on first use)',
          { extension_id: extensionId }
        );
      })
      .catch((error: unknown) => {
        logger.warn(
          'LinkedIn plugin: failed to persist approved extension ID',
          {
            extension_id: extensionId,
            error: error instanceof Error ? error.message : 'unknown',
          }
        );
      });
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
    // The pin itself lives in settings; only the warm cache is dropped, and
    // onLoad re-hydrates it before any route is served again.
    this.approvedExtensionIds = [];
    // Same for consent: the Consent entity survives, the warm boolean does
    // not — a reloaded plugin re-reads it and stays closed until it does.
    this.captureConsentGate?.reset();
    this.captureConsentGate = null;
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
