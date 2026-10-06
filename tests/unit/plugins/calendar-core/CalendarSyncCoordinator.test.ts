// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for CalendarSyncCoordinator — the multi-provider dispatch layer.
 */
import { describe, it, expect, vi } from 'vitest';
import { CalendarSyncCoordinator } from '../../../../src/plugins/calendar-core/CalendarSyncCoordinator';
import { ConnectorRegistry } from '../../../../src/plugins/calendar-core/ConnectorRegistry';
import { CalendarAccountResolver } from '../../../../src/plugins/calendar-core/CalendarAccountResolver';
import type {
  CalendarList,
  CalendarProviderId,
  ICalendarConnector,
} from '../../../../src/plugins/calendar-core/types';
import type { CalendarSyncService } from '../../../../src/plugins/calendar-core/CalendarSyncService';

function outcome(over: Partial<Record<string, number | boolean>> = {}) {
  return {
    synced: 1,
    created: 1,
    updated: 0,
    cancelled: 0,
    attendeesLinked: 0,
    isFullResync: false,
    ...over,
  };
}

function fakeConnector(
  providerId: CalendarProviderId,
  calendars: CalendarList[]
): ICalendarConnector {
  return {
    providerId,
    listCalendars: vi.fn().mockResolvedValue(calendars),
    pullEvents: vi.fn(),
    testConnection: vi.fn().mockResolvedValue({ ok: true }),
  };
}

function fakeSyncService(): CalendarSyncService {
  return {
    syncCalendar: vi.fn().mockResolvedValue(outcome()),
  } as unknown as CalendarSyncService;
}

function entityServiceReturning(
  byProvider: Record<string, Array<{ id: string }>>
) {
  return {
    queryEntities: vi.fn(
      async (filter: { properties?: { provider?: string } }) => ({
        success: true,
        data: { entities: byProvider[filter.properties?.provider ?? ''] ?? [] },
      })
    ),
  };
}

const PRIMARY: CalendarList = {
  externalId: 'cal-primary',
  displayName: 'Primary',
  isPrimary: true,
};
const SECONDARY: CalendarList = {
  externalId: 'cal-other',
  displayName: 'Other',
  isPrimary: false,
};

function buildCoordinator(opts: {
  connectors: ICalendarConnector[];
  accountsByProvider: Record<
    string,
    Array<{ id: string; properties?: Record<string, unknown> }>
  >;
  syncService?: CalendarSyncService;
}) {
  const registry = new ConnectorRegistry();
  for (const c of opts.connectors) registry.register(c);
  const resolver = new CalendarAccountResolver({
    entityService: entityServiceReturning(opts.accountsByProvider) as never,
    providers: () => registry.providers(),
  });
  const syncService = opts.syncService ?? fakeSyncService();
  const coordinator = new CalendarSyncCoordinator({
    registry,
    resolver,
    getSyncService: () => syncService,
  });
  return { coordinator, syncService, registry };
}

describe('CalendarSyncCoordinator', () => {
  it('getConnectionStatus reports connected with the primary account (no network)', async () => {
    const google = fakeConnector('google', [PRIMARY]);
    const { coordinator } = buildCoordinator({
      connectors: [google],
      accountsByProvider: { gmail: [{ id: 'acct-google' }] },
    });

    const status = await coordinator.getConnectionStatus();

    expect(status.connected).toBe(true);
    expect(status.account?.accountId).toBe('acct-google');
    // No probe — testConnection must not be called by a status check.
    expect(google.testConnection).not.toHaveBeenCalled();
  });

  it('getConnectionStatus surfaces lastSyncAt from the provided resolver', async () => {
    const registry = new ConnectorRegistry();
    registry.register(fakeConnector('google', [PRIMARY]));
    const resolver = new CalendarAccountResolver({
      entityService: entityServiceReturning({
        gmail: [{ id: 'acct-google' }],
      }) as never,
      providers: () => registry.providers(),
    });
    const coordinator = new CalendarSyncCoordinator({
      registry,
      resolver,
      getSyncService: () => fakeSyncService(),
      getLastSyncAt: async () => '2026-06-15T09:00:00Z',
    });

    const status = await coordinator.getConnectionStatus();
    expect(status.connected).toBe(true);
    expect(status.lastSyncAt).toBe('2026-06-15T09:00:00Z');
  });

  it('getConnectionStatus reports disconnected when no account exists', async () => {
    const { coordinator } = buildCoordinator({
      connectors: [fakeConnector('google', [])],
      accountsByProvider: {},
    });
    const status = await coordinator.getConnectionStatus();
    expect(status.connected).toBe(false);
    expect(status.account).toBeNull();
  });

  it('testPrimaryConnection probes the connector and returns ok=true', async () => {
    const google = fakeConnector('google', [PRIMARY]);
    const { coordinator } = buildCoordinator({
      connectors: [google],
      accountsByProvider: { gmail: [{ id: 'acct-google' }] },
    });

    const probe = await coordinator.testPrimaryConnection();

    expect(probe).toMatchObject({ connected: true, ok: true });
    expect(google.testConnection).toHaveBeenCalledWith('acct-google');
  });

  it('testPrimaryConnection returns ok=true / not-connected when there is no account', async () => {
    const { coordinator } = buildCoordinator({
      connectors: [fakeConnector('google', [])],
      accountsByProvider: {},
    });
    const probe = await coordinator.testPrimaryConnection();
    expect(probe).toMatchObject({ connected: false, ok: true });
  });

  it('syncAllConnected syncs the primary calendar of each connected account', async () => {
    const google = fakeConnector('google', [SECONDARY, PRIMARY]);
    const syncService = fakeSyncService();
    const { coordinator } = buildCoordinator({
      connectors: [google],
      accountsByProvider: { gmail: [{ id: 'acct-google' }] },
      syncService,
    });

    const totals = await coordinator.syncAllConnected();

    // Only the primary calendar is a sync target (2 calendars → primary wins).
    expect(syncService.syncCalendar).toHaveBeenCalledTimes(1);
    expect(syncService.syncCalendar).toHaveBeenCalledWith({
      accountId: 'acct-google',
      calendarExternalId: 'cal-primary',
    });
    expect(totals.synced).toBe(1);
    expect(totals.calendarCount).toBe(1);
    expect(totals.errors).toBe(0);
  });

  it('syncAllConnected aggregates across multiple providers', async () => {
    const google = fakeConnector('google', [PRIMARY]);
    const microsoft = fakeConnector('microsoft', [PRIMARY]);
    const syncService = fakeSyncService();
    const { coordinator } = buildCoordinator({
      connectors: [google, microsoft],
      accountsByProvider: {
        gmail: [{ id: 'acct-google' }],
        outlook: [
          { id: 'acct-ms', properties: { scopes: ['Calendars.Read'] } },
        ],
      },
      syncService,
    });

    const totals = await coordinator.syncAllConnected();

    expect(syncService.syncCalendar).toHaveBeenCalledTimes(2);
    expect(totals.synced).toBe(2);
    expect(totals.calendarCount).toBe(2);
  });

  // DW-2 — the Outlook contacts grant (Story 54.1) records only Contacts.Read
  // and has no token in the calendar connector's keychain blob; with the
  // Microsoft connector registered it must never be synced as a calendar.
  it('never syncs a contacts-only outlook integration as a calendar account', async () => {
    const google = fakeConnector('google', [PRIMARY]);
    const microsoft = fakeConnector('microsoft', [PRIMARY]);
    const syncService = fakeSyncService();
    const { coordinator } = buildCoordinator({
      connectors: [google, microsoft],
      accountsByProvider: {
        gmail: [{ id: 'acct-google' }],
        outlook: [
          {
            id: 'acct-outlook-contacts',
            properties: {
              scopes: ['Contacts.Read', 'offline_access', 'User.Read'],
            },
          },
        ],
      },
      syncService,
    });

    const totals = await coordinator.syncAllConnected();

    expect(microsoft.listCalendars).not.toHaveBeenCalled();
    expect(syncService.syncCalendar).toHaveBeenCalledTimes(1);
    expect(totals.errors).toBe(0);
  });

  it('counts an error (not throw) when a connector listCalendars fails', async () => {
    const google = fakeConnector('google', []);
    (google.listCalendars as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('boom')
    );
    const { coordinator } = buildCoordinator({
      connectors: [google],
      accountsByProvider: { gmail: [{ id: 'acct-google' }] },
    });

    const totals = await coordinator.syncAllConnected();

    expect(totals.errors).toBe(1);
    expect(totals.synced).toBe(0);
  });
});
