// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook Plugin — Story 54.1: connect a Microsoft 365 account; Story 54.2:
 * sync its contacts.
 *
 * Connection: OAuth (PKCE, public client, read-only `Contacts.Read`),
 * keychain token storage, a metadata-only `Integration{provider:'outlook'}`
 * entity, the ConnectorRegistry entry and the connect/status/disconnect IPC
 * channels.
 *
 * Sync (manual "Sync now", `outlook:sync`): an `OutlookSyncRunner` walks the
 * Graph per-folder contact deltas through the host-composed engine handed
 * over as `ctx.contactSync` — the plugin never constructs a core service.
 * Story 54.5: an `OutlookAutoSyncScheduler` adds the interval and app-focus
 * triggers through the same runner, gated on the `autoSync` plugin setting;
 * its timers and focus subscription are released on unload and rollback.
 *
 * Epic-62 activation consent: the `outlook` gate is built here from
 * `ctx.consentService` / `ctx.settingsService` and injected into the OAuth
 * service, which consults it before any flow start or token acquisition.
 *
 * Every host capability arrives through `PluginContext`; nothing here imports
 * Electron, the OAuth redirect handler, another plugin, or `src/services/**`.
 */
import { logger } from '../../utils/logger';
import {
  OUTLOOK_OAUTH_COMPLETED_EVENT,
  OUTLOOK_SYNC_PROGRESS_EVENT,
} from '../../shared/ipcChannelAllowlist';
import type { Plugin, PluginContext } from '../core/types';
import { createActivationConsentGate } from '../core/activationConsent';
import { OutlookOAuthService } from './services/oauth/OutlookOAuthService';
import { OutlookConnector } from './OutlookConnector';
import { registerOutlookHandlers } from './handlers/outlookHandlers';
import { OutlookSyncRunner } from './sync/OutlookSyncRunner';
import { OutlookAutoSyncScheduler } from './sync/OutlookAutoSyncScheduler';

export { OUTLOOK_OAUTH_COMPLETED_EVENT, OUTLOOK_SYNC_PROGRESS_EVENT };

export class OutlookPlugin implements Plugin {
  readonly name = 'outlook';

  private context: PluginContext | null = null;
  private oauthService: OutlookOAuthService | null = null;
  private connector: OutlookConnector | null = null;
  private syncRunner: OutlookSyncRunner | null = null;
  private autoSync: OutlookAutoSyncScheduler | null = null;
  private registeredChannels: string[] = [];
  private unsubscribeCompleted: (() => void) | null = null;

  async onLoad(ctx: PluginContext): Promise<void> {
    this.context = ctx;
    logger.info('Outlook plugin loading...');

    try {
      this.oauthService = new OutlookOAuthService({
        entityService: ctx.entityService,
        secureStorage: ctx.secureStorage,
        secureConfig: ctx.secureConfig,
        oauth: ctx.oauth,
        electron: ctx.electron,
        consentGate: createActivationConsentGate(
          'outlook',
          {
            consentService: ctx.consentService,
            settingsService: ctx.settingsService,
          },
          'Outlook'
        ),
      });

      // No client id yet (none entered while approving the sync, no
      // build-time fallback) → no connector in the registry, so
      // `connector:list` never advertises a data source that cannot connect.
      // `outlook:setAppRegistration` registers it once the id is saved.
      if (await this.oauthService.isConfigured()) {
        this.registerConnector();
      } else {
        logger.info(
          'Outlook connector not registered yet — no Microsoft application ID'
        );
      }

      this.syncRunner = new OutlookSyncRunner({
        oauth: this.oauthService,
        entityService: ctx.entityService,
        contactSync: ctx.contactSync,
        settings: ctx.settings,
      });

      this.registeredChannels.push(
        ...registerOutlookHandlers(ctx.ipcFactory, {
          outlookOAuthService: this.oauthService,
          outlookSyncRunner: this.syncRunner,
          onAppRegistrationSaved: () => this.registerConnector(),
        })
      );

      // The loopback flow completes in the main process — the renderer never
      // sees the code — so forward the completion for an immediate status
      // refresh instead of a stale "not connected" card.
      this.unsubscribeCompleted = this.oauthService.onOAuthCompleted((data) => {
        Promise.resolve(
          ctx.electron.sendToRenderer(OUTLOOK_OAUTH_COMPLETED_EVENT, data)
        ).catch((error: unknown) => {
          logger.warn('Failed to forward Outlook OAuth completion', {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      });

      this.autoSync = new OutlookAutoSyncScheduler({
        runner: this.syncRunner,
        settings: ctx.settings,
        emitProgress: (event) =>
          ctx.electron.sendToRenderer(OUTLOOK_SYNC_PROGRESS_EVENT, event),
        onWindowFocus: (callback) => ctx.electron.onWindowFocus(callback),
      });
      this.autoSync.start();

      logger.info(
        `Outlook plugin loaded — ${this.registeredChannels.length} IPC channels registered`
      );
    } catch (error) {
      logger.error('Outlook plugin failed to load', { error });
      this.rollbackLoad(ctx);
      throw error;
    }
  }

  onUnload(): Promise<void> {
    logger.info('Outlook plugin unloading...');
    try {
      try {
        if (this.context) this.releaseRegistrations(this.context);
      } finally {
        this.resetRefs();
      }
    } catch (error) {
      // Stay a rejected promise, not a synchronous throw, for the registry.
      return Promise.reject(
        error instanceof Error ? error : new Error(String(error))
      );
    }
    logger.info('Outlook plugin unloaded');
    return Promise.resolve();
  }

  /**
   * Keychain-aware: an entity flagged `connected` whose token blob is gone is
   * reconciled to `disconnected` (same as `outlook:getStatus`).
   */
  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    const service = this.oauthService;
    if (!service) {
      return { ok: false, message: 'Outlook services not initialized' };
    }
    try {
      const integration = await service.getIntegration();
      if (integration?.properties?.status !== 'connected') {
        return { ok: true, message: 'Outlook not connected (not an error)' };
      }
      if (!(await service.hasStoredCredentials(integration.id))) {
        await service.reconcileMissingCredentials(integration.id);
        return { ok: true, message: 'Outlook reconnect required' };
      }
      return { ok: true, message: 'Outlook connected' };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : 'Outlook health check failed',
      };
    }
  }

  /** Register the connector once; a no-op when it already is. */
  private registerConnector(): void {
    if (this.connector || !this.context || !this.oauthService) return;
    const connector = new OutlookConnector(this.oauthService);
    this.context.connectorRegistry.register(connector);
    this.connector = connector;
  }

  /** Undo every registration made so far, then null the refs. */
  private rollbackLoad(ctx: PluginContext): void {
    try {
      this.releaseRegistrations(ctx);
    } catch (cleanupError) {
      logger.warn('Outlook plugin rollback encountered errors', {
        cleanupError,
      });
    } finally {
      this.resetRefs();
    }
  }

  private releaseRegistrations(ctx: PluginContext): void {
    this.autoSync?.stop();
    this.unsubscribeCompleted?.();
    this.oauthService?.dispose();
    for (const channel of this.registeredChannels) {
      ctx.ipcFactory.unregister(channel);
    }
    if (this.connector) {
      ctx.connectorRegistry.unregister(this.connector.metadata.name);
    }
  }

  private resetRefs(): void {
    this.unsubscribeCompleted = null;
    this.oauthService = null;
    this.connector = null;
    this.syncRunner = null;
    this.autoSync = null;
    this.registeredChannels = [];
    this.context = null;
  }
}
