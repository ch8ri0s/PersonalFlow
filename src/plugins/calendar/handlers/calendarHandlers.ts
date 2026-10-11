// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar IPC Handlers — factory-pattern registration.
 *
 * Six channels. All return `{ success: boolean; data: ... }` and follow the
 * Gmail handler error-result pattern: a missing coordinator returns
 * `{ success: true, data: { connected: false, reason: ... } }` rather than
 * throwing, so the renderer can branch on status without race-prone exception
 * handling.
 *
 * Handlers are thin: every provider/account decision lives in the
 * {@link CalendarSyncCoordinator}. `getStatus`/`connect`/`listCalendars` act on
 * the primary connected account (v1 has one Google account); `syncNow` syncs
 * every connected account across all registered providers.
 */

import type { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { CalendarHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import type { CalendarList } from '../../calendar-core/types';

// ---------------------------------------------------------------------------
// Response shapes (kept local — these are IPC payloads, not domain types)
// ---------------------------------------------------------------------------

interface CalendarStatusData {
  connected: boolean;
  calendarSyncEnabled: boolean;
  reason?: string;
  integration_id?: string;
  lastSyncAt?: string;
  calendarCount?: number;
}

interface CalendarConnectData {
  connected: boolean;
  reason?: string;
  integration_id?: string;
}

interface CalendarDisconnectData {
  disconnected: boolean;
}

interface CalendarSyncSummary {
  synced: number;
  created: number;
  updated: number;
  cancelled: number;
  attendeesLinked: number;
  isFullResync: boolean;
  calendarCount: number;
  errors: number;
}

interface CalendarListData {
  calendars: CalendarList[];
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export function registerCalendarHandlers(
  factory: IPCHandlerFactory,
  services: CalendarHandlerServices
): string[] {
  const channels: string[] = [];

  /**
   * getStatus/refresh share this shape. A cheap KG lookup (no network probe) —
   * "is there a connected account?". `connected` and `lastSyncAt` are the only
   * fields the renderer reads; the rest are retained for wire-compat.
   */
  const buildStatus = async (): Promise<CalendarStatusData> => {
    // Real auto-sync state: the scheduler runs iff auto-sync is enabled
    // (default-on, explicit-false opt-out) — not a hardcoded false.
    const calendarSyncEnabled = services.scheduler?.isRunning() ?? false;
    if (!services.coordinator) {
      return {
        connected: false,
        calendarSyncEnabled,
        reason: 'Calendar service not available',
      };
    }
    const probe = await services.coordinator.getConnectionStatus();
    if (!probe.connected || !probe.account) {
      return {
        connected: false,
        calendarSyncEnabled,
        reason: 'No connected calendar account',
      };
    }
    return {
      connected: true,
      calendarSyncEnabled,
      integration_id: probe.account.accountId,
      lastSyncAt: probe.lastSyncAt,
    };
  };

  // -----------------------------------------------------------------------
  // calendar:getStatus
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:getStatus',
    schema: schemas.calendar.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async (): Promise<{
      success: boolean;
      data: CalendarStatusData;
    }> => ({ success: true, data: await buildStatus() }),
  });
  channels.push('calendar:getStatus');

  // -----------------------------------------------------------------------
  // calendar:connect — no new OAuth flow in v1; reuses the Google grant.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:connect',
    schema: schemas.calendar.connect,
    handler: async (): Promise<{
      success: boolean;
      data?: CalendarConnectData;
      error?: string;
    }> => {
      if (!services.coordinator) {
        return { success: false, error: 'Calendar service not available' };
      }
      const account = await services.coordinator.getPrimaryAccount();
      if (!account) {
        return {
          success: false,
          error: 'Connect Gmail first — calendar reuses the Google grant.',
        };
      }
      return {
        success: true,
        data: { connected: true, integration_id: account.accountId },
      };
    },
  });
  channels.push('calendar:connect');

  // -----------------------------------------------------------------------
  // calendar:disconnect — stop the scheduler. Tokens remain (Gmail owns them).
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:disconnect',
    schema: schemas.calendar.disconnect,
    handler: async (): Promise<{
      success: boolean;
      data: CalendarDisconnectData;
    }> => {
      services.scheduler?.stop();
      return { success: true, data: { disconnected: true } };
    },
  });
  channels.push('calendar:disconnect');

  // -----------------------------------------------------------------------
  // calendar:syncNow — sync every connected account across all providers.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:syncNow',
    schema: schemas.calendar.syncNow,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async (): Promise<{
      success: boolean;
      data?: CalendarSyncSummary;
      error?: string;
    }> => {
      if (!services.coordinator) {
        return { success: false, error: 'Calendar service not available' };
      }
      const totals = await services.coordinator.syncAllConnected();
      // Mutations must broadcast: invalidate the renderer's contact cache so
      // meeting_count / last_interaction_date refresh after a manual sync.
      // Payload mirrors the scheduler-path broadcast in ../index.ts exactly.
      if (totals.synced > 0 && services.broadcastKgChange) {
        await services.broadcastKgChange({
          entityType: 'contact',
          operation: 'updated',
          entityId: 'calendar-sync',
        });
      }
      return { success: true, data: totals };
    },
  });
  channels.push('calendar:syncNow');

  // -----------------------------------------------------------------------
  // calendar:listCalendars — calendars of the primary connected account.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:listCalendars',
    schema: schemas.calendar.listCalendars,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
    handler: async (): Promise<{
      success: boolean;
      data?: CalendarListData;
      error?: string;
    }> => {
      if (!services.coordinator) {
        return { success: false, error: 'Calendar service not available' };
      }
      const account = await services.coordinator.getPrimaryAccount();
      if (!account) {
        return { success: false, error: 'No connected calendar account' };
      }
      const calendars = await services.coordinator.listCalendars(account);
      return { success: true, data: { calendars } };
    },
  });
  channels.push('calendar:listCalendars');

  // -----------------------------------------------------------------------
  // calendar:refresh — same shape as getStatus, distinct channel so the UI can
  // wire a manual refresh button without colliding on rate limits.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:refresh',
    schema: schemas.calendar.refresh,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
    handler: async (): Promise<{
      success: boolean;
      data: CalendarStatusData;
    }> => ({ success: true, data: await buildStatus() }),
  });
  channels.push('calendar:refresh');

  return channels;
}
