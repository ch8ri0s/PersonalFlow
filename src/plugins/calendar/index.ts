// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Plugin — Plugin implementation.
 *
 * Wires the provider-agnostic calendar stack:
 *   - SqliteCalendarSyncStateStore (cursor persistence)
 *   - GoogleCalendarConnector (Google provider — reuses the Gmail grant)
 *   - ConnectorRegistry (provider → connector; Microsoft/CalDAV register here too)
 *   - CalendarAccountResolver (connected accounts across registered providers)
 *   - CalendarSyncService (one per provider, bound to that provider's connector)
 *   - CalendarSyncCoordinator (multi-provider dispatch the handlers/scheduler use)
 *   - CalendarAutoSyncScheduler (15-minute poll)
 *   - 6 IPC handlers (calendar:getStatus / connect / disconnect / syncNow /
 *     listCalendars / refresh) registered via the factory pattern
 *
 * Calendar v1 shares the Gmail Google OAuth grant — there is no separate
 * "connect calendar" flow. The Google token provider (oauth-core) reads the
 * same `personalflow-gmail-oauth` keychain blob the Gmail plugin writes and
 * refreshes on demand with single-flight dedup. Token acquisition is wrapped
 * with the Gmail consent gate so withdrawal stops Calendar the same way it
 * stops Gmail (Story 62.3 / 62.5).
 */

import { logger } from '../../utils/logger';
import type { Plugin, PluginContext } from '../core/types';
import {
  OAuthTokenProvider,
  OAuthTokenStore,
  GOOGLE_OAUTH_KEYCHAIN_SERVICE,
  GOOGLE_OAUTH_PROFILE,
  MICROSOFT_OAUTH_KEYCHAIN_SERVICE,
  MICROSOFT_OAUTH_PROFILE,
} from '../oauth-core';

import { CalendarSyncService } from '../calendar-core/CalendarSyncService';
import { SqliteCalendarSyncStateStore } from '../calendar-core/SqliteCalendarSyncStateStore';
// Story 55.4 — relative import (not the blocked `**/src/repositories/**`
// absolute form) so the plugin can construct the shared interaction store from
// ctx.db and inject it into the sync service.
import { ContactInteractionRepository } from '../../repositories/ContactInteractionRepository';
import { ConnectorRegistry } from '../calendar-core/ConnectorRegistry';
import { CalendarAccountResolver } from '../calendar-core/CalendarAccountResolver';
import { CalendarSyncCoordinator } from '../calendar-core/CalendarSyncCoordinator';
import type { CalendarProviderId } from '../calendar-core/types';
import { GoogleCalendarConnector } from './connectors/GoogleCalendarConnector';
import { MicrosoftCalendarConnector } from './connectors/MicrosoftCalendarConnector';
import {
  CalendarAutoSyncScheduler,
  type SyncTrigger,
} from './services/CalendarAutoSyncScheduler';
import { registerCalendarHandlers } from './handlers/calendarHandlers';
import type { CalendarHandlerServices } from './handlers/handler-services.types';
import { createGmailConsentGate } from '../gmail/services/gmailConsentGate';
import {
  wrapWithGmailConsentGate,
  type AccessTokenProvider,
} from './services/gmailConsentGatedTokenProvider';

export class CalendarPlugin implements Plugin {
  readonly name = 'calendar';

  private context: PluginContext | null = null;
  private _syncService: CalendarSyncService | null = null;
  private _connector: GoogleCalendarConnector | null = null;
  private _scheduler: CalendarAutoSyncScheduler | null = null;
  private _registry: ConnectorRegistry | null = null;
  private _resolver: CalendarAccountResolver | null = null;
  private _coordinator: CalendarSyncCoordinator | null = null;
  private _stateStore: SqliteCalendarSyncStateStore | null = null;
  private _interactionRepo: ContactInteractionRepository | null = null;
  private readonly _syncServices = new Map<
    CalendarProviderId,
    CalendarSyncService
  >();
  private registeredChannels: string[] = [];

  /** Exposed for tests + composition root introspection. Null when unloaded. */
  get syncService(): CalendarSyncService | null {
    return this._syncService;
  }
  get connector(): GoogleCalendarConnector | null {
    return this._connector;
  }
  get scheduler(): CalendarAutoSyncScheduler | null {
    return this._scheduler;
  }

  async onLoad(ctx: PluginContext): Promise<void> {
    if (!ctx.db) {
      throw new Error(
        'CalendarPlugin requires ctx.db (IDatabaseAccess). Cannot load without database access.'
      );
    }
    this.context = ctx;

    logger.info('Calendar plugin loading...');

    try {
      // 1. Token provider — shared oauth-core kit reading the Google grant
      //    blob (the same `personalflow-gmail-oauth` keychain entry the Gmail
      //    plugin writes). Single-flight refresh, so a calendar sync and a
      //    Gmail scan hitting an expired token at once cannot race the write.
      const tokenProvider = this.buildTokenProvider(ctx);

      // 2. Cursor persistence backed by the calendar_sync_state table. Both
      //    better-sqlite3 handle variants are structurally identical, so the
      //    raw handle from IDatabaseAccess.db passes without a cast.
      this._stateStore = new SqliteCalendarSyncStateStore(ctx.db.db);

      // Story 55.4 — interaction store fed alongside `participated_in` writes.
      this._interactionRepo = new ContactInteractionRepository(ctx.db);

      // 3. Provider registry — Google in v1. The connector honours whatever
      //    accountId it is handed; account discovery is the resolver's job.
      this._registry = new ConnectorRegistry();
      this._connector = new GoogleCalendarConnector({
        oauthService: tokenProvider,
      });
      this._registry.register(this._connector);

      // Microsoft (Outlook/Graph) — registered only when Microsoft OAuth
      // credentials are configured, so it never advertises a calendar the user
      // has no way to connect. Same ICalendarConnector seam as Google.
      await this.maybeRegisterMicrosoft(ctx);

      // 4. Account resolver — connected accounts across registered providers.
      this._resolver = new CalendarAccountResolver({
        entityService: ctx.entityService,
        providers: () => this._registry?.providers() ?? [],
      });

      // 5. Sync coordinator — the multi-provider dispatch the handlers and
      //    scheduler talk to. Each provider gets a CalendarSyncService bound
      //    to its connector, built lazily and cached.
      this._coordinator = new CalendarSyncCoordinator({
        registry: this._registry,
        resolver: this._resolver,
        getSyncService: (provider) => this.getSyncService(provider),
        getLastSyncAt: (accountId) =>
          this._stateStore?.getLastSyncAt(accountId) ?? Promise.resolve(null),
      });
      // Eagerly build Google's sync service so the `syncService` getter (used
      // by tests + introspection) is populated for v1's single provider.
      this._syncService = this.getSyncService('google');

      // 6. Periodic auto-sync (15-minute default poll).
      const syncTrigger = this.buildSyncTrigger(ctx);
      this._scheduler = new CalendarAutoSyncScheduler({
        syncTrigger,
        settingsService: ctx.settingsService,
      });
      await this._scheduler.start();

      // 7. IPC handlers — capture only the channels actually registered.
      const services = this.buildServicesAdapter();
      const beforeChannels = new Set<string>(
        ctx.ipcFactory.getMetrics().registeredChannels as string[]
      );
      registerCalendarHandlers(ctx.ipcFactory, services);
      const afterChannels = ctx.ipcFactory.getMetrics()
        .registeredChannels as string[];
      this.registeredChannels = afterChannels.filter(
        (c) => !beforeChannels.has(c)
      );

      logger.info(
        `Calendar plugin loaded — ${this.registeredChannels.length} IPC channels registered`
      );
    } catch (error) {
      logger.error('Calendar plugin onLoad failed, rolling back', { error });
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
      if (this._scheduler) {
        this._scheduler.stop();
      }
    } catch (cleanupError) {
      logger.warn('Calendar plugin rollback encountered errors', {
        cleanupError,
      });
    } finally {
      this.resetState();
    }
  }

  async onUnload(): Promise<void> {
    logger.info('Calendar plugin unloading...');

    if (this._scheduler) {
      this._scheduler.stop();
    }

    if (this.context) {
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }
    }

    this.resetState();

    logger.info('Calendar plugin unloaded');
  }

  private resetState(): void {
    this._syncService = null;
    this._connector = null;
    this._scheduler = null;
    this._registry = null;
    this._resolver = null;
    this._coordinator = null;
    this._stateStore = null;
    this._interactionRepo = null;
    this._syncServices.clear();
    this.registeredChannels = [];
    this.context = null;
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this._coordinator) {
      return { ok: false, message: 'Calendar coordinator not initialized' };
    }
    try {
      const probe = await this._coordinator.testPrimaryConnection();
      if (!probe.connected) {
        return { ok: true, message: 'Calendar not connected (not an error)' };
      }
      return { ok: probe.ok ?? false, message: probe.message };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : 'Calendar health check failed',
      };
    }
  }

  /**
   * Build (or reuse) the sync orchestrator bound to a provider's connector.
   * One CalendarSyncService per provider, sharing the KG service deps + the
   * cursor store. Returns null when the provider has no connector yet.
   */
  private getSyncService(
    provider: CalendarProviderId
  ): CalendarSyncService | null {
    const existing = this._syncServices.get(provider);
    if (existing) return existing;
    const connector = this._registry?.get(provider);
    if (!connector || !this.context || !this._stateStore) return null;
    const service = new CalendarSyncService({
      entityService: this.context.entityService,
      relationshipService: this.context.relationshipService,
      searchService: this.context.searchService,
      syncStateStore: this._stateStore,
      connector,
      interactionRepo: this._interactionRepo ?? undefined,
    });
    this._syncServices.set(provider, service);
    return service;
  }

  /**
   * Build the narrow {@link CalendarHandlerServices} the handler factories
   * accept. If you add a field here, also update `CalendarHandlerServices` in
   * `./handlers/handler-services.types.ts`.
   */
  private buildServicesAdapter(): CalendarHandlerServices {
    const ctx = this.context;
    return {
      coordinator: this._coordinator,
      scheduler: this._scheduler,
      broadcastKgChange: ctx
        ? (payload) => ctx.electron.sendToRenderer('kg:change', payload)
        : null,
    };
  }

  /**
   * Build the auto-sync trigger. Delegates to the coordinator so a revoked
   * account propagates without restart and every connected account (any
   * provider) is synced each tick.
   */
  private buildSyncTrigger(ctx: PluginContext): SyncTrigger {
    return {
      syncAll: async () => {
        const coordinator = this._coordinator;
        if (!coordinator) return { synced: 0, errors: 0 };
        const totals = await coordinator.syncAllConnected();
        // Invalidate the renderer's contact cache so meeting_count and
        // last_interaction_date update in live list views without a manual
        // refresh. One broadcast per sync pass is sufficient — the renderer
        // clears the entire 'contact' type-level cache on any kg:change.
        if (totals.synced > 0) {
          await ctx.electron.sendToRenderer('kg:change', {
            entityType: 'contact',
            operation: 'updated',
            entityId: 'calendar-sync',
          });
        }
        return { synced: totals.synced, errors: totals.errors };
      },
      isConnected: async () => {
        const coordinator = this._coordinator;
        if (!coordinator) return false;
        const accounts = await coordinator.listAccounts();
        return accounts.length > 0;
      },
    };
  }

  /**
   * Register the Microsoft (Outlook/Graph) connector, but only when Microsoft
   * OAuth credentials are configured. Absent creds, the provider stays
   * unregistered — the resolver never queries `outlook` entities and the app
   * advertises no Microsoft calendar the user cannot connect. Reuses the exact
   * same oauth-core kit as Google with the Microsoft profile + keychain blob.
   */
  private async maybeRegisterMicrosoft(ctx: PluginContext): Promise<void> {
    const clientId = await ctx.secureConfig.getOAuthCredential(
      'microsoft',
      'client_id'
    );
    if (!clientId) return;

    const tokenProvider = new OAuthTokenProvider({
      tokenStore: new OAuthTokenStore(
        ctx.secureStorage,
        MICROSOFT_OAUTH_KEYCHAIN_SERVICE
      ),
      profile: MICROSOFT_OAUTH_PROFILE,
      getClientCredentials: async () => ({
        client_id: await ctx.secureConfig.getOAuthCredential(
          'microsoft',
          'client_id'
        ),
        client_secret: await ctx.secureConfig.getOAuthCredential(
          'microsoft',
          'client_secret'
        ),
      }),
    });
    this._registry?.register(
      new MicrosoftCalendarConnector({ oauthService: tokenProvider })
    );
    logger.info('Calendar plugin: Microsoft connector registered');
  }

  /**
   * Build the Google access-token provider from the shared oauth-core kit.
   *
   * Reads/writes the same `personalflow-gmail-oauth` keychain blob the Gmail
   * plugin owns (Calendar v1 reuses the Google grant), refreshes on demand via
   * the Google token endpoint, and deduplicates concurrent refreshes for the
   * same account (single-flight). Wrapped with the Gmail consent gate so a
   * withdrawn `gmail` consent cannot keep Calendar syncing or rotating the
   * shared refresh token. Swapping providers later means swapping this
   * construction, not the connector.
   */
  private buildTokenProvider(ctx: PluginContext): AccessTokenProvider {
    const provider = new OAuthTokenProvider({
      tokenStore: new OAuthTokenStore(
        ctx.secureStorage,
        GOOGLE_OAUTH_KEYCHAIN_SERVICE
      ),
      profile: GOOGLE_OAUTH_PROFILE,
      getClientCredentials: async () => ({
        client_id: await ctx.secureConfig.getOAuthCredential(
          'google',
          'client_id'
        ),
        client_secret: await ctx.secureConfig.getOAuthCredential(
          'google',
          'client_secret'
        ),
      }),
    });
    return wrapWithGmailConsentGate(
      provider,
      createGmailConsentGate({
        consentService: ctx.consentService,
        settingsService: ctx.settingsService,
      })
    );
  }
}
