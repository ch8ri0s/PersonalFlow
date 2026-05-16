// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar IPC Handlers — factory-pattern registration.
 *
 * Six channels. All return `{ success: boolean; data: ... }` and follow the
 * Gmail handler error-result pattern: a missing service returns
 * `{ success: true, data: { connected: false, reason: 'Service not available' } }`
 * rather than throwing, so the renderer can branch on status without
 * race-prone exception handling.
 *
 * The Google integration entity (created during Gmail OAuth) is the single
 * source of truth — calendar v1 reuses the Gmail grant, so there is no
 * separate "calendar connect" OAuth flow.
 */

import type { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type {
  CalendarEntityServiceLike,
  CalendarHandlerServices,
} from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import type {
  CalendarList,
  ICalendarConnector,
} from '../../calendar-core/types';
import type { SyncOutcome } from '../../calendar-core/CalendarSyncService';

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
// Helpers
// ---------------------------------------------------------------------------

interface IntegrationLookup {
  id: string;
  properties?: Record<string, unknown>;
}

/**
 * Return the Gmail Integration entity, or null if the integration entity is
 * absent or the EntityService dependency is unwired.
 *
 * Calendar shares the Gmail integration (single Google grant covers both
 * scopes), so the row keyed by `provider: 'gmail'` is the source of truth
 * for "is the user connected to Google?".
 */
async function getGmailIntegration(
  entityService: CalendarEntityServiceLike | null
): Promise<IntegrationLookup | null> {
  if (!entityService) return null;
  const result = await entityService.queryEntities(
    { type: 'Integration', is_current: true, properties: { provider: 'gmail' } },
    { limit: 1 }
  );
  if (!result?.success || !result.data?.entities?.length) return null;
  return result.data.entities[0];
}

/**
 * Pick the calendars to sync: prefer the provider-flagged primary; fall
 * back to the only entry when the account exposes a single calendar.
 * Returns an empty array when neither rule matches (caller logs).
 */
function selectSyncTargets(calendars: CalendarList[]): CalendarList[] {
  if (calendars.length === 0) return [];
  if (calendars.length === 1) return calendars;
  const primary = calendars.filter((c) => c.isPrimary);
  return primary.length > 0 ? primary : [];
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

// eslint-disable-next-line max-lines-per-function -- six channel registrations are intentionally inlined for locality.
export function registerCalendarHandlers(
  factory: IPCHandlerFactory,
  services: CalendarHandlerServices
): string[] {
  const channels: string[] = [];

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
    }> => {
      const integration = await getGmailIntegration(services.entityService);
      if (!integration || !services.connector) {
        return {
          success: true,
          data: {
            connected: false,
            calendarSyncEnabled: false,
            reason: integration
              ? 'Calendar connector not available'
              : 'No integration configured',
          },
        };
      }
      const props = integration.properties ?? {};
      const calendarCountRaw = props.calendar_count;
      const lastSyncAtRaw = props.calendar_last_sync_at;
      return {
        success: true,
        data: {
          connected: true,
          calendarSyncEnabled: props.calendar_sync_enabled === true,
          integration_id: integration.id,
          lastSyncAt:
            typeof lastSyncAtRaw === 'string' ? lastSyncAtRaw : undefined,
          calendarCount:
            typeof calendarCountRaw === 'number' ? calendarCountRaw : undefined,
        },
      };
    },
  });
  channels.push('calendar:getStatus');

  // -----------------------------------------------------------------------
  // calendar:connect — no new OAuth flow; reuses Gmail tokens.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:connect',
    schema: schemas.calendar.connect,
    handler: async (): Promise<{
      success: boolean;
      data?: CalendarConnectData;
      error?: string;
    }> => {
      if (!services.connector) {
        return { success: false, error: 'Calendar connector not available' };
      }
      const integration = await getGmailIntegration(services.entityService);
      if (!integration) {
        return {
          success: false,
          error: 'Connect Gmail first — calendar reuses the Google grant.',
        };
      }
      return {
        success: true,
        data: { connected: true, integration_id: integration.id },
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
  // calendar:syncNow — list calendars, sync primary (or the single entry).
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
      const { syncService, connector } = services;
      if (!syncService || !connector) {
        return {
          success: false,
          error: 'Calendar services not initialized',
        };
      }
      const integration = await getGmailIntegration(services.entityService);
      if (!integration) {
        return { success: false, error: 'No Google integration configured' };
      }
      const calendars = await safeListCalendars(connector, integration.id);
      const targets = selectSyncTargets(calendars);
      const summary: CalendarSyncSummary = {
        synced: 0,
        created: 0,
        updated: 0,
        cancelled: 0,
        attendeesLinked: 0,
        isFullResync: false,
        calendarCount: targets.length,
        errors: 0,
      };
      for (const cal of targets) {
        try {
          const outcome: SyncOutcome = await syncService.syncCalendar({
            accountId: integration.id,
            calendarExternalId: cal.externalId,
          });
          summary.synced += outcome.synced;
          summary.created += outcome.created;
          summary.updated += outcome.updated;
          summary.cancelled += outcome.cancelled;
          summary.attendeesLinked += outcome.attendeesLinked;
          summary.isFullResync = summary.isFullResync || outcome.isFullResync;
        } catch (error) {
          summary.errors += 1;
          logger.error('calendar:syncNow — calendar sync failed', {
            calendarExternalId: cal.externalId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      return { success: true, data: summary };
    },
  });
  channels.push('calendar:syncNow');

  // -----------------------------------------------------------------------
  // calendar:listCalendars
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
      if (!services.connector) {
        return { success: false, error: 'Calendar connector not available' };
      }
      const integration = await getGmailIntegration(services.entityService);
      if (!integration) {
        return { success: false, error: 'No Google integration configured' };
      }
      const calendars = await safeListCalendars(
        services.connector,
        integration.id
      );
      return { success: true, data: { calendars } };
    },
  });
  channels.push('calendar:listCalendars');

  // -----------------------------------------------------------------------
  // calendar:refresh — same shape as getStatus, distinct channel so the UI
  // can wire a manual refresh button without colliding on rate limits.
  // -----------------------------------------------------------------------
  factory.register({
    channel: 'calendar:refresh',
    schema: schemas.calendar.refresh,
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
    handler: async (): Promise<{
      success: boolean;
      data: CalendarStatusData;
    }> => {
      const integration = await getGmailIntegration(services.entityService);
      if (!integration || !services.connector) {
        return {
          success: true,
          data: {
            connected: false,
            calendarSyncEnabled: false,
            reason: integration
              ? 'Calendar connector not available'
              : 'No integration configured',
          },
        };
      }
      const props = integration.properties ?? {};
      const calendarCountRaw = props.calendar_count;
      const lastSyncAtRaw = props.calendar_last_sync_at;
      return {
        success: true,
        data: {
          connected: true,
          calendarSyncEnabled: props.calendar_sync_enabled === true,
          integration_id: integration.id,
          lastSyncAt:
            typeof lastSyncAtRaw === 'string' ? lastSyncAtRaw : undefined,
          calendarCount:
            typeof calendarCountRaw === 'number' ? calendarCountRaw : undefined,
        },
      };
    },
  });
  channels.push('calendar:refresh');

  return channels;
}

/**
 * listCalendars wrapper that logs but never throws — the renderer prefers an
 * empty list with a separate error count to an exception that aborts the
 * whole status check.
 */
async function safeListCalendars(
  connector: ICalendarConnector,
  accountId: string
): Promise<CalendarList[]> {
  try {
    return await connector.listCalendars(accountId);
  } catch (error) {
    logger.warn('CalendarHandlers: listCalendars failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}
