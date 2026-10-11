// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarSyncCoordinator — the multi-provider dispatch layer.
 *
 * Owns the connector registry + account resolver and, per provider, a
 * {@link CalendarSyncService} bound to that provider's connector. The IPC
 * handlers and the auto-sync scheduler talk only to this coordinator, so they
 * are provider-agnostic and thin: they never reach for a specific connector or
 * hardcode `provider: 'gmail'`.
 *
 * `CalendarSyncService` itself stays single-connector and unchanged — the
 * coordinator hands each account to the sync service built for its provider.
 */
import type { CalendarProviderId, CalendarList } from './types';
import type {
  CalendarAccount,
  CalendarAccountResolver,
} from './CalendarAccountResolver';
import type { ConnectorRegistry } from './ConnectorRegistry';
import type { CalendarSyncService, SyncOutcome } from './CalendarSyncService';
import { logger } from '../../utils/logger';

/** Aggregated result of a sync pass across accounts + calendars. */
export interface CalendarSyncTotals {
  synced: number;
  created: number;
  updated: number;
  cancelled: number;
  attendeesLinked: number;
  isFullResync: boolean;
  /** Number of (account, calendar) targets attempted this pass. */
  calendarCount: number;
  /** Count of failed calendars/accounts (logged, not thrown). */
  errors: number;
}

/** Result of the lightweight status probe used by getStatus/healthCheck. */
export interface CalendarConnectionProbe {
  connected: boolean;
  account: CalendarAccount | null;
  /** Most recent successful sync (ISO-8601), when known. */
  lastSyncAt?: string;
  /** Only set by {@link testPrimaryConnection} (network probe), not getStatus. */
  ok?: boolean;
  message?: string;
}

export interface CalendarSyncCoordinatorDeps {
  registry: ConnectorRegistry;
  resolver: CalendarAccountResolver;
  /**
   * Resolve (build or reuse) the sync orchestrator bound to a given provider's
   * connector. Returns null when the provider has no connector/sync service.
   */
  getSyncService: (provider: CalendarProviderId) => CalendarSyncService | null;
  /**
   * Most recent successful sync timestamp for an account (ISO-8601), surfaced
   * as `lastSyncAt` in status. Optional — omitted in tests/fakes that don't
   * need it.
   */
  getLastSyncAt?: (accountId: string) => Promise<string | null>;
}

function emptyTotals(): CalendarSyncTotals {
  return {
    synced: 0,
    created: 0,
    updated: 0,
    cancelled: 0,
    attendeesLinked: 0,
    isFullResync: false,
    calendarCount: 0,
    errors: 0,
  };
}

/**
 * Pick the calendars to sync for an account: prefer the provider-flagged
 * primary; fall back to the only entry when the account exposes a single
 * calendar. Empty when neither rule matches (caller counts it as a skip).
 */
function selectSyncTargets(calendars: CalendarList[]): CalendarList[] {
  if (calendars.length === 0) return [];
  if (calendars.length === 1) return calendars;
  const primary = calendars.filter((c) => c.isPrimary);
  return primary.length > 0 ? primary : [];
}

export class CalendarSyncCoordinator {
  constructor(private readonly deps: CalendarSyncCoordinatorDeps) {}

  /** Every connected account across all registered providers. */
  listAccounts(): Promise<CalendarAccount[]> {
    return this.deps.resolver.listAccounts();
  }

  /** The account the single-account UI surfaces (status/connect/list). */
  getPrimaryAccount(): Promise<CalendarAccount | null> {
    return this.deps.resolver.getPrimaryAccount();
  }

  /** List calendars for an account via its provider's connector. */
  async listCalendars(account: CalendarAccount): Promise<CalendarList[]> {
    const connector = this.deps.registry.get(account.provider);
    if (!connector) return [];
    try {
      return await connector.listCalendars(account.accountId);
    } catch (error) {
      logger.warn('CalendarSyncCoordinator: listCalendars failed', {
        provider: account.provider,
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /**
   * Sync the primary (or single) calendar of every connected account, across
   * all providers. This is what both the manual "sync now" IPC and the
   * auto-sync scheduler drive.
   */
  async syncAllConnected(): Promise<CalendarSyncTotals> {
    const totals = emptyTotals();
    const accounts = await this.listAccounts();
    for (const account of accounts) {
      await this.syncAccount(account, totals);
    }
    return totals;
  }

  private async syncAccount(
    account: CalendarAccount,
    totals: CalendarSyncTotals
  ): Promise<void> {
    const syncService = this.deps.getSyncService(account.provider);
    const connector = this.deps.registry.get(account.provider);
    if (!syncService || !connector) {
      totals.errors += 1;
      return;
    }

    let calendars: CalendarList[];
    try {
      calendars = await connector.listCalendars(account.accountId);
    } catch (error) {
      logger.warn('CalendarSyncCoordinator: listCalendars failed during sync', {
        provider: account.provider,
        error: error instanceof Error ? error.message : String(error),
      });
      totals.errors += 1;
      return;
    }

    const targets = selectSyncTargets(calendars);
    totals.calendarCount += targets.length;
    for (const cal of targets) {
      try {
        const outcome: SyncOutcome = await syncService.syncCalendar({
          accountId: account.accountId,
          calendarExternalId: cal.externalId,
        });
        totals.synced += outcome.synced;
        totals.created += outcome.created;
        totals.updated += outcome.updated;
        totals.cancelled += outcome.cancelled;
        totals.attendeesLinked += outcome.attendeesLinked;
        totals.isFullResync = totals.isFullResync || outcome.isFullResync;
      } catch (error) {
        totals.errors += 1;
        logger.error('CalendarSyncCoordinator: calendar sync failed', {
          provider: account.provider,
          calendarExternalId: cal.externalId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * Cheap connectivity check for getStatus: is there a connected account? No
   * network call — just the KG lookup.
   */
  async getConnectionStatus(): Promise<CalendarConnectionProbe> {
    const account = await this.getPrimaryAccount();
    if (!account) return { connected: false, account: null };
    const lastSyncAt =
      (await this.deps.getLastSyncAt?.(account.accountId)) ?? undefined;
    return { connected: true, account, lastSyncAt };
  }

  /**
   * Network probe for healthCheck: verify the primary account's credentials
   * still work against the provider.
   */
  async testPrimaryConnection(): Promise<CalendarConnectionProbe> {
    const account = await this.getPrimaryAccount();
    if (!account) {
      return { connected: false, account: null, ok: true };
    }
    const connector = this.deps.registry.get(account.provider);
    if (!connector) {
      return {
        connected: true,
        account,
        ok: false,
        message: `No connector registered for ${account.provider}`,
      };
    }
    const probe = await connector.testConnection(account.accountId);
    return { connected: true, account, ok: probe.ok, message: probe.message };
  }
}
