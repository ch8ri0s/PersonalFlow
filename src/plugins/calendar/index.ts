// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Plugin — Plugin implementation.
 *
 * Loads:
 *   - SqliteCalendarSyncStateStore (cursor persistence)
 *   - GoogleCalendarConnector (provider implementation — reuses Gmail OAuth)
 *   - CalendarSyncService (provider-agnostic orchestrator)
 *   - CalendarAutoSyncScheduler (15-minute poll)
 *   - 6 IPC handlers (calendar:getStatus / connect / disconnect / syncNow /
 *     listCalendars / refresh) registered via the factory pattern
 *
 * Calendar v1 shares the Gmail Google OAuth grant — there is no separate
 * "connect calendar" flow. The GoogleTokenAdapter built in `onLoad` reads
 * the same `personalflow-gmail-oauth` keychain blob the GmailOAuthService
 * writes, and falls back to the standard refresh-token exchange when the
 * stored access token is expired.
 */

import { logger } from '../../utils/logger';
import type { Plugin, PluginContext } from '../core/types';
import {
  OAuthTokenProvider,
  OAuthTokenStore,
  GOOGLE_OAUTH_KEYCHAIN_SERVICE,
  GOOGLE_OAUTH_PROFILE,
} from '../oauth-core';

import { CalendarSyncService } from '../calendar-core/CalendarSyncService';
import { SqliteCalendarSyncStateStore } from '../calendar-core/SqliteCalendarSyncStateStore';
import { GoogleCalendarConnector } from './connectors/GoogleCalendarConnector';
import {
  CalendarAutoSyncScheduler,
  type SyncTrigger,
} from './services/CalendarAutoSyncScheduler';
import { registerCalendarHandlers } from './handlers/calendarHandlers';
import type { CalendarHandlerServices } from './handlers/handler-services.types';

export class CalendarPlugin implements Plugin {
  readonly name = 'calendar';

  private context: PluginContext | null = null;
  private _syncService: CalendarSyncService | null = null;
  private _connector: GoogleCalendarConnector | null = null;
  private _scheduler: CalendarAutoSyncScheduler | null = null;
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
      //    plugin writes). Unlike the old hand-rolled adapter it deduplicates
      //    concurrent refreshes (single-flight), so a calendar sync and a Gmail
      //    scan hitting an expired token at once cannot race the keychain write.
      const tokenProvider = this.buildTokenProvider(ctx);

      // 2. Cursor persistence backed by the calendar_sync_state table.
      //    The store takes the raw better-sqlite3 handle for synchronous
      //    prepare()/run() calls; pull it from IDatabaseAccess.db. Both
      //    handles (better-sqlite3 vs better-sqlite3-multiple-ciphers) are
      //    structurally identical, so TypeScript accepts the direct pass.
      const stateStore = new SqliteCalendarSyncStateStore(ctx.db.db);

      // 3. Provider implementation — Google in v1. Reuses Gmail tokens.
      this._connector = new GoogleCalendarConnector({
        oauthService: tokenProvider,
        entityService: ctx.entityService,
      });

      // 4. Sync orchestrator — provider-agnostic.
      this._syncService = new CalendarSyncService({
        entityService: ctx.entityService,
        relationshipService: ctx.relationshipService,
        searchService: ctx.searchService,
        syncStateStore: stateStore,
        connector: this._connector,
      });

      // 5. Periodic auto-sync (15-minute default poll).
      const syncTrigger = this.buildSyncTrigger(ctx);
      this._scheduler = new CalendarAutoSyncScheduler({
        syncTrigger,
        settingsService: ctx.settingsService,
      });
      await this._scheduler.start();

      // 6. IPC handlers — capture only the channels actually registered.
      const services = this.buildServicesAdapter(ctx);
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
      this._syncService = null;
      this._connector = null;
      this._scheduler = null;
      this.registeredChannels = [];
      this.context = null;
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

    this._syncService = null;
    this._connector = null;
    this._scheduler = null;
    this.registeredChannels = [];
    this.context = null;

    logger.info('Calendar plugin unloaded');
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this._connector) {
      return { ok: false, message: 'Calendar connector not initialized' };
    }
    if (!this.context) {
      return { ok: false, message: 'Calendar plugin context missing' };
    }
    try {
      const lookup = await this.context.entityService.queryEntities(
        {
          type: 'Integration',
          is_current: true,
          properties: { provider: 'gmail' },
        },
        { limit: 1 }
      );
      if (!lookup.success || !lookup.data?.entities?.length) {
        return {
          ok: true,
          message: 'Calendar not connected (not an error)',
        };
      }
      const accountId = lookup.data.entities[0].id;
      const probe = await this._connector.testConnection(accountId);
      return {
        ok: probe.ok,
        message: probe.message,
      };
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
   * Build the narrow {@link CalendarHandlerServices} object the handler
   * factories accept. If you add a field here, also update
   * `CalendarHandlerServices` in `./handlers/handler-services.types.ts`.
   */
  private buildServicesAdapter(ctx: PluginContext): CalendarHandlerServices {
    return {
      syncService: this._syncService,
      connector: this._connector,
      scheduler: this._scheduler,
      entityService: ctx.entityService,
    };
  }

  /**
   * Build the auto-sync trigger — finds the Gmail integration entity each
   * tick (so revoking Gmail propagates without restart) and syncs the
   * primary calendar (or the only calendar) for that account.
   */
  private buildSyncTrigger(ctx: PluginContext): SyncTrigger {
    const findAccountId = async (): Promise<string | null> => {
      const r = await ctx.entityService.queryEntities(
        {
          type: 'Integration',
          is_current: true,
          properties: { provider: 'gmail' },
        },
        { limit: 1 }
      );
      if (!r.success || !r.data?.entities?.length) return null;
      return r.data.entities[0].id;
    };
    const connectorRef = (): GoogleCalendarConnector | null => this._connector;
    const syncRef = (): CalendarSyncService | null => this._syncService;
    return {
      syncAll: async () => {
        const accountId = await findAccountId();
        const connector = connectorRef();
        const syncService = syncRef();
        if (!accountId || !connector || !syncService) {
          return { synced: 0, errors: accountId ? 1 : 0 };
        }
        let synced = 0;
        let errors = 0;
        let calendars;
        try {
          calendars = await connector.listCalendars(accountId);
        } catch {
          return { synced: 0, errors: 1 };
        }
        const targets =
          calendars.length === 1
            ? calendars
            : calendars.filter((c) => c.isPrimary);
        for (const cal of targets) {
          try {
            const outcome = await syncService.syncCalendar({
              accountId,
              calendarExternalId: cal.externalId,
            });
            synced += outcome.synced;
          } catch {
            errors += 1;
          }
        }
        // Invalidate the renderer's contact cache so meeting_count and
        // last_interaction_date update in live list views without a manual
        // refresh. One broadcast per sync pass is sufficient — the renderer
        // clears the entire 'contact' type-level cache on any kg:change.
        if (synced > 0) {
          await ctx.electron.sendToRenderer('kg:change', {
            entityType: 'contact',
            operation: 'updated',
            entityId: 'calendar-sync',
          });
        }
        return { synced, errors };
      },
      isConnected: async () => {
        const accountId = await findAccountId();
        return accountId !== null;
      },
    };
  }

  /**
   * Build the Google access-token provider from the shared oauth-core kit.
   *
   * Reads/writes the same `personalflow-gmail-oauth` keychain blob the Gmail
   * plugin owns (Calendar v1 reuses the Google grant), refreshes on demand via
   * the Google token endpoint, and — crucially — deduplicates concurrent
   * refreshes for the same account (single-flight). The connector consumes it
   * through the `getValidAccessToken` seam, so swapping providers later means
   * swapping this construction, not the connector.
   */
  private buildTokenProvider(ctx: PluginContext): OAuthTokenProvider {
    return new OAuthTokenProvider({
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
  }
}
