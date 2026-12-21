// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar IPC handler tests — factory-pattern registration + behavior.
 *
 * Uses the shared handlerTestKit mock factory (same style as the LinkedIn DMA
 * handler tests). Covers:
 *   - the exact channel set registered
 *   - calendar:getStatus reporting the REAL auto-sync state (scheduler
 *     isRunning), not a hardcoded false
 *   - calendar:syncNow announcing contacts through the graph-change port
 *     when the pass touched data, and staying silent otherwise
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCalendarHandlers } from '../../../../src/plugins/calendar/handlers/calendarHandlers';
import type { CalendarHandlerServices } from '../../../../src/plugins/calendar/handlers/handler-services.types';
import { createRecordingGraphChangePort } from '../../../../src/services/kg/graphChange';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import {
  makeMockFactory,
  expectRegisteredChannels,
  type RegisteredHandlerConfig,
} from '../../handlers/helpers/handlerTestKit';

const CALENDAR_CHANNELS = [
  'calendar:getStatus',
  'calendar:connect',
  'calendar:disconnect',
  'calendar:syncNow',
  'calendar:listCalendars',
  'calendar:refresh',
];

function makeCoordinator(overrides: Record<string, unknown> = {}) {
  return {
    getConnectionStatus: vi.fn(async () => ({
      connected: true,
      account: { accountId: 'acct-1', provider: 'google' },
      lastSyncAt: '2026-05-01T10:00:00Z',
    })),
    getPrimaryAccount: vi.fn(async () => ({
      accountId: 'acct-1',
      provider: 'google',
    })),
    listCalendars: vi.fn(async () => []),
    syncAllConnected: vi.fn(async () => ({
      synced: 0,
      created: 0,
      updated: 0,
      cancelled: 0,
      attendeesLinked: 0,
      isFullResync: false,
      calendarCount: 1,
      errors: 0,
    })),
    ...overrides,
  };
}

function makeScheduler(running = true) {
  return {
    start: vi.fn(async () => undefined),
    stop: vi.fn(),
    isRunning: vi.fn(() => running),
    enable: vi.fn(async () => undefined),
    disable: vi.fn(),
  };
}

describe('registerCalendarHandlers', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, RegisteredHandlerConfig>;

  function register(services: Partial<CalendarHandlerServices>) {
    registerCalendarHandlers(factory, {
      coordinator: null,
      scheduler: null,
      graphChangePort: null,
      ...services,
    } as CalendarHandlerServices);
  }

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());
  });

  it('registers exactly the 6 calendar channels', () => {
    register({});
    expectRegisteredChannels(factory, CALENDAR_CHANNELS);
  });

  describe('calendar:getStatus', () => {
    it('reports calendarSyncEnabled=true when the scheduler is running', async () => {
      register({
        coordinator: makeCoordinator() as never,
        scheduler: makeScheduler(true) as never,
      });

      const result = await registeredHandlers
        .get('calendar:getStatus')!
        .handler({});

      expect(result).toEqual({
        success: true,
        data: {
          connected: true,
          calendarSyncEnabled: true,
          integration_id: 'acct-1',
          lastSyncAt: '2026-05-01T10:00:00Z',
        },
      });
    });

    it('reports calendarSyncEnabled=false when the scheduler is stopped', async () => {
      register({
        coordinator: makeCoordinator() as never,
        scheduler: makeScheduler(false) as never,
      });

      const result = await registeredHandlers
        .get('calendar:getStatus')!
        .handler({});

      expect(result.data.calendarSyncEnabled).toBe(false);
    });

    it('still reports the auto-sync state when no account is connected', async () => {
      register({
        coordinator: makeCoordinator({
          getConnectionStatus: vi.fn(async () => ({
            connected: false,
            account: null,
          })),
        }) as never,
        scheduler: makeScheduler(true) as never,
      });

      const result = await registeredHandlers
        .get('calendar:getStatus')!
        .handler({});

      expect(result.data.connected).toBe(false);
      expect(result.data.calendarSyncEnabled).toBe(true);
    });
  });

  describe('calendar:refresh', () => {
    it('returns the same status shape as getStatus', async () => {
      register({
        coordinator: makeCoordinator() as never,
        scheduler: makeScheduler(true) as never,
      });

      const result = await registeredHandlers
        .get('calendar:refresh')!
        .handler({});

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.calendarSyncEnabled).toBe(true);
    });
  });

  describe('calendar:syncNow', () => {
    it('announces contacts with the scheduler-path change when events were synced', async () => {
      const graphChangePort = createRecordingGraphChangePort();
      register({
        coordinator: makeCoordinator({
          syncAllConnected: vi.fn(async () => ({
            synced: 3,
            created: 2,
            updated: 1,
            cancelled: 0,
            attendeesLinked: 2,
            isFullResync: false,
            calendarCount: 1,
            errors: 0,
          })),
        }) as never,
        graphChangePort,
      });

      const result = await registeredHandlers
        .get('calendar:syncNow')!
        .handler({});

      expect(result.success).toBe(true);
      // Same change as the scheduler path in src/plugins/calendar/index.ts
      // (both go through announceCalendarSync).
      expect(graphChangePort.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['calendar-sync'],
        },
      ]);
    });

    it('announces nothing when the pass synced nothing', async () => {
      const graphChangePort = createRecordingGraphChangePort();
      register({
        coordinator: makeCoordinator() as never, // synced: 0
        graphChangePort,
      });

      const result = await registeredHandlers
        .get('calendar:syncNow')!
        .handler({});

      expect(result.success).toBe(true);
      expect(graphChangePort.changes).toEqual([]);
    });

    it('survives a null graph-change port (plugin unloaded mid-flight)', async () => {
      register({
        coordinator: makeCoordinator({
          syncAllConnected: vi.fn(async () => ({
            synced: 1,
            created: 1,
            updated: 0,
            cancelled: 0,
            attendeesLinked: 0,
            isFullResync: false,
            calendarCount: 1,
            errors: 0,
          })),
        }) as never,
        graphChangePort: null,
      });

      const result = await registeredHandlers
        .get('calendar:syncNow')!
        .handler({});

      expect(result.success).toBe(true);
      expect(result.data.synced).toBe(1);
    });

    it('returns an error when the coordinator is unavailable', async () => {
      register({ coordinator: null });

      const result = await registeredHandlers
        .get('calendar:syncNow')!
        .handler({});

      expect(result.success).toBe(false);
    });
  });
});
