// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Plugin — IConnectorPlugin implementation.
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
import type { IConnectorPlugin, IPluginContext } from '../core/types';
import type { ElectronConnectorContext } from '../core/ElectronConnectorContext';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';

import { CalendarSyncService } from '../calendar-core/CalendarSyncService';
import { SqliteCalendarSyncStateStore } from '../calendar-core/SqliteCalendarSyncStateStore';
import { GoogleCalendarConnector } from './connectors/GoogleCalendarConnector';
import {
  CalendarAutoSyncScheduler,
  type SyncTrigger,
} from './services/CalendarAutoSyncScheduler';
import { registerCalendarHandlers } from './handlers/calendarHandlers';
import type { CalendarHandlerServices } from './handlers/handler-services.types';

/**
 * Stored Google OAuth tokens (mirrors the shape the GmailOAuthService writes
 * to the `personalflow-gmail-oauth` keychain blob).
 */
interface StoredGoogleTokens {
  access_token: string;
  refresh_token?: string;
  expires_at?: string;
  [k: string]: unknown;
}

/**
 * The narrow adapter the GoogleCalendarConnector expects.
 *
 * Exposed for the CalendarPlugin only — not part of the public plugin API.
 */
interface GoogleTokenAdapter {
  getValidAccessToken(integration_id: string): Promise<ServiceResult<string>>;
}

export class CalendarPlugin implements IConnectorPlugin {
  readonly name = 'calendar';

  private context: ElectronConnectorContext | null = null;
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

  async onLoad(context: IPluginContext): Promise<void> {
    const ctx = context as ElectronConnectorContext;
    if (!ctx.db) {
      throw new Error(
        'CalendarPlugin requires ctx.db (IDatabaseAccess). Cannot load without database access.'
      );
    }
    this.context = ctx;

    logger.info('Calendar plugin loading...');

    try {
      // 1. Token adapter — reads the shared Gmail OAuth blob from keychain.
      const tokenAdapter = this.buildTokenAdapter(ctx);

      // 2. Cursor persistence backed by the calendar_sync_state table.
      //    The store takes the raw better-sqlite3 handle for synchronous
      //    prepare()/run() calls; pull it from IDatabaseAccess.db. Both
      //    handles (better-sqlite3 vs better-sqlite3-multiple-ciphers) are
      //    structurally identical, so TypeScript accepts the direct pass.
      const stateStore = new SqliteCalendarSyncStateStore(ctx.db.db);

      // 3. Provider implementation — Google in v1. Reuses Gmail tokens.
      this._connector = new GoogleCalendarConnector({
        oauthService: tokenAdapter,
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
  private async rollbackLoad(ctx: ElectronConnectorContext): Promise<void> {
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
  private buildServicesAdapter(
    ctx: ElectronConnectorContext
  ): CalendarHandlerServices {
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
  private buildSyncTrigger(ctx: ElectronConnectorContext): SyncTrigger {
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
   * GoogleTokenAdapter — reads tokens stored by GmailOAuthService and
   * refreshes them on demand using the Google OAuth2 token endpoint.
   *
   * This is a thin shim: it deliberately does NOT attempt to share state
   * with GmailOAuthService's in-memory caches. Each calendar call is one
   * round-trip to the keychain, which is fast enough for the 15-minute
   * poll cadence.
   */
  private buildTokenAdapter(ctx: ElectronConnectorContext): GoogleTokenAdapter {
    const KEYCHAIN_SERVICE = 'personalflow-gmail-oauth';
    return {
      async getValidAccessToken(
        integration_id: string
      ): Promise<ServiceResult<string>> {
        try {
          const raw = await ctx.secureStorage.getPassword(
            KEYCHAIN_SERVICE,
            integration_id
          );
          if (!raw) {
            return {
              success: false,
              error: 'No Google credentials found. Connect Gmail first.',
            };
          }
          const tokens = JSON.parse(raw) as StoredGoogleTokens;
          if (!tokens.access_token) {
            return { success: false, error: 'Invalid stored credentials.' };
          }
          // Still valid (or no expiry stamp) — return as-is.
          if (!tokens.expires_at || new Date() < new Date(tokens.expires_at)) {
            return { success: true, data: tokens.access_token };
          }
          // Expired — must refresh.
          if (!tokens.refresh_token) {
            return {
              success: false,
              error: 'Access token expired. Reconnect Gmail.',
            };
          }
          const clientId = await ctx.secureConfig.getOAuthCredential(
            'google',
            'client_id'
          );
          const clientSecret = await ctx.secureConfig.getOAuthCredential(
            'google',
            'client_secret'
          );
          if (!clientId || !clientSecret) {
            return {
              success: false,
              error: 'Google OAuth credentials not configured.',
            };
          }
          const params = new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokens.refresh_token,
            client_id: clientId,
            client_secret: clientSecret,
          });
          const resp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.toString(),
          });
          if (!resp.ok) {
            return {
              success: false,
              error: `Token refresh failed: ${resp.status}`,
            };
          }
          const refreshed = (await resp.json()) as {
            access_token: string;
            expires_in?: number;
          };
          const newTokens: StoredGoogleTokens = {
            ...tokens,
            access_token: refreshed.access_token,
            expires_at: refreshed.expires_in
              ? new Date(
                  Date.now() + refreshed.expires_in * 1000 - 60_000
                ).toISOString()
              : undefined,
          };
          await ctx.secureStorage.setPassword(
            KEYCHAIN_SERVICE,
            integration_id,
            JSON.stringify(newTokens)
          );
          return { success: true, data: refreshed.access_token };
        } catch (e) {
          return {
            success: false,
            error: e instanceof Error ? e.message : 'Token error',
          };
        }
      },
    };
  }
}
