// SPDX-License-Identifier: EUPL-1.2
/**
 * Google Calendar connector for the calendar plugin.
 *
 * Reuses the Gmail/Google OAuth integration entity (single Google grant covers
 * both Gmail and Calendar v3 read scopes — no separate consent needed).
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  CalendarAttendee,
  CalendarEvent,
  CalendarList,
  CalendarProviderId,
  ICalendarConnector,
  PullEventsResult,
  SyncCursor,
} from '../../calendar-core/types';

interface GoogleOAuthServiceLike {
  getValidAccessToken(integration_id: string): Promise<ServiceResult<string>>;
}

import type { EntityType } from '../../../types/kg/entity.types';

interface GoogleEntityServiceLike {
  queryEntities(
    filter: {
      type: EntityType;
      is_current?: boolean;
      properties?: Record<string, unknown>;
    },
    opts?: { limit?: number }
  ): Promise<ServiceResult<{ entities: Array<{ id: string }> }>>;
}

export interface GoogleCalendarConnectorDeps {
  oauthService: GoogleOAuthServiceLike;
  entityService: GoogleEntityServiceLike;
}

interface GoogleCalendarListItem {
  id?: string;
  summary?: string;
  primary?: boolean;
  accessRole?: string;
  timeZone?: string;
  backgroundColor?: string;
}

interface GoogleCalendarListResponse {
  items?: GoogleCalendarListItem[];
}

interface GoogleEventTimeWindow {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

interface GoogleEventOrganizer {
  email?: string;
  displayName?: string;
}

interface GoogleEventAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
  resource?: boolean;
  organizer?: boolean;
}

interface GoogleEventItem {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleEventTimeWindow;
  end?: GoogleEventTimeWindow;
  attendees?: GoogleEventAttendee[];
  organizer?: GoogleEventOrganizer;
  recurringEventId?: string;
}

interface GoogleEventsResponse {
  items?: GoogleEventItem[];
  nextPageToken?: string;
  nextSyncToken?: string;
}

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const INITIAL_LOOKBACK_DAYS = 7;
const PAGE_SIZE = 250;
const EMPTY_CURSOR: SyncCursor = { kind: 'google-sync-token', token: '' };

const RESPONSE_STATUS_MAP: Record<string, CalendarAttendee['responseStatus']> =
  {
    accepted: 'accepted',
    declined: 'declined',
    tentative: 'tentative',
    needsAction: 'needsAction',
  };

function normalizeResponseStatus(
  raw?: string
): CalendarAttendee['responseStatus'] {
  if (!raw) return undefined;
  return RESPONSE_STATUS_MAP[raw] ?? 'unknown';
}

function mapAttendees(
  item: GoogleEventItem,
  organizerEmail?: string
): CalendarAttendee[] {
  if (!Array.isArray(item.attendees)) return [];
  const result: CalendarAttendee[] = [];
  for (const a of item.attendees) {
    const email = a.email?.toLowerCase().trim();
    if (!email) continue;
    const attendee: CalendarAttendee = {
      email,
      name: a.displayName,
      responseStatus: normalizeResponseStatus(a.responseStatus),
      isOrganizer: organizerEmail ? organizerEmail === email : !!a.organizer,
      isResource: !!a.resource,
    };
    result.push(attendee);
  }
  return result;
}

function mapEvent(
  item: GoogleEventItem,
  calendarExternalId: string
): CalendarEvent | null {
  if (!item.id) return null;
  const startSource = item.start?.dateTime ?? item.start?.date;
  const endSource = item.end?.dateTime ?? item.end?.date;
  if (!startSource || !endSource) return null;
  const organizerEmail = item.organizer?.email?.toLowerCase();
  return {
    externalId: item.id,
    calendarExternalId,
    title: item.summary ?? '',
    description: item.description,
    location: item.location,
    startAt: startSource,
    endAt: endSource,
    isAllDay: !item.start?.dateTime,
    originalTimeZone: item.start?.timeZone,
    attendees: mapAttendees(item, organizerEmail),
    organizerEmail,
    recurrenceId: item.recurringEventId,
    isCancelled: item.status === 'cancelled',
    raw: item,
  };
}

export class GoogleCalendarConnector implements ICalendarConnector {
  readonly providerId: CalendarProviderId = 'google';

  constructor(private readonly deps: GoogleCalendarConnectorDeps) {}

  async listCalendars(_accountId: string): Promise<CalendarList[]> {
    try {
      const token = await this.resolveAccessToken();
      if (!token) return [];

      const params = new URLSearchParams({
        fields: 'items(id,summary,primary,accessRole,timeZone,backgroundColor)',
      });
      const response = await fetch(
        `${CALENDAR_API_BASE}/users/me/calendarList?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        logger.error('Google Calendar listCalendars failed', {
          status: response.status,
          statusText: response.statusText,
        });
        return [];
      }

      const data = (await response.json()) as GoogleCalendarListResponse;
      const items = data.items ?? [];
      return items
        .filter((it): it is GoogleCalendarListItem & { id: string } => !!it.id)
        .map((it) => ({
          externalId: it.id,
          displayName: it.summary ?? '',
          isPrimary: !!it.primary,
          accessRole: it.accessRole,
          timeZone: it.timeZone,
          colorHex: it.backgroundColor,
        }));
    } catch (error) {
      logger.error('Google Calendar listCalendars error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  async pullEvents(
    _accountId: string,
    calendarExternalId: string,
    cursor: SyncCursor | null
  ): Promise<PullEventsResult> {
    try {
      const token = await this.resolveAccessToken();
      if (!token) {
        return { events: [], nextCursor: EMPTY_CURSOR, isFullResync: false };
      }
      return await this.collectEvents(calendarExternalId, cursor, token);
    } catch (error) {
      logger.error('Google Calendar pullEvents error', {
        error: error instanceof Error ? error.message : String(error),
        calendarExternalId,
      });
      return { events: [], nextCursor: EMPTY_CURSOR, isFullResync: false };
    }
  }

  private async collectEvents(
    calendarExternalId: string,
    cursor: SyncCursor | null,
    token: string
  ): Promise<PullEventsResult> {
    const useSyncToken =
      cursor?.kind === 'google-sync-token' && cursor.token.length > 0;
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      // useSyncToken is only true when cursor is non-null and has a token,
      // but flow analysis doesn't carry that across statements; read the
      // token explicitly to keep TS narrowing honest and drop the `!`.
      const syncToken =
        useSyncToken && cursor?.kind === 'google-sync-token'
          ? cursor.token
          : undefined;
      const page = await this.fetchEventsPage(calendarExternalId, token, {
        useSyncToken,
        syncToken,
        pageToken,
      });
      if (page.status === 'full_resync') {
        return { events: [], nextCursor: EMPTY_CURSOR, isFullResync: true };
      }
      if (page.status === 'error') {
        return { events: [], nextCursor: EMPTY_CURSOR, isFullResync: false };
      }
      events.push(...page.events);
      pageToken = page.nextPageToken;
      if (page.nextSyncToken) nextSyncToken = page.nextSyncToken;
    } while (pageToken);

    const nextCursor: SyncCursor = nextSyncToken
      ? { kind: 'google-sync-token', token: nextSyncToken }
      : EMPTY_CURSOR;
    return { events, nextCursor, isFullResync: false };
  }

  private async fetchEventsPage(
    calendarExternalId: string,
    token: string,
    opts: { useSyncToken: boolean; syncToken?: string; pageToken?: string }
  ): Promise<
    | {
        status: 'ok';
        events: CalendarEvent[];
        nextPageToken?: string;
        nextSyncToken?: string;
      }
    | { status: 'full_resync' }
    | { status: 'error' }
  > {
    const params = this.buildEventsQuery(opts);
    const url = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(
      calendarExternalId
    )}/events?${params.toString()}`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 410) return { status: 'full_resync' };
    if (!response.ok) {
      logger.error('Google Calendar pullEvents failed', {
        status: response.status,
        statusText: response.statusText,
        calendarExternalId,
      });
      return { status: 'error' };
    }
    const data = (await response.json()) as GoogleEventsResponse;
    const pageEvents: CalendarEvent[] = [];
    for (const item of data.items ?? []) {
      const ev = mapEvent(item, calendarExternalId);
      if (ev) pageEvents.push(ev);
    }
    return {
      status: 'ok',
      events: pageEvents,
      nextPageToken: data.nextPageToken,
      nextSyncToken: data.nextSyncToken,
    };
  }

  async testConnection(
    _accountId: string
  ): Promise<{ ok: boolean; message?: string }> {
    try {
      const token = await this.resolveAccessToken();
      if (!token) return { ok: false, message: 'No valid access token' };
      const response = await fetch(
        `${CALENDAR_API_BASE}/users/me/calendarList?maxResults=1&fields=items(id)`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) {
        return {
          ok: false,
          message: `${response.status} ${response.statusText}`,
        };
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private buildEventsQuery(opts: {
    useSyncToken: boolean;
    syncToken?: string;
    pageToken?: string;
  }): URLSearchParams {
    const params = new URLSearchParams({
      maxResults: String(PAGE_SIZE),
      singleEvents: 'true',
      fields:
        'items(id,status,summary,description,location,start,end,attendees,organizer,recurringEventId),nextPageToken,nextSyncToken',
    });
    if (opts.useSyncToken && opts.syncToken) {
      params.set('syncToken', opts.syncToken);
    } else {
      const since = new Date(
        Date.now() - INITIAL_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
      ).toISOString();
      params.set('timeMin', since);
      params.set('orderBy', 'startTime');
    }
    if (opts.pageToken) params.set('pageToken', opts.pageToken);
    return params;
  }

  private async resolveAccessToken(): Promise<string | null> {
    const integrationId = await this.resolveIntegrationId();
    if (!integrationId) return null;
    const tokenResult =
      await this.deps.oauthService.getValidAccessToken(integrationId);
    if (!tokenResult.success || !tokenResult.data) {
      logger.error('Google Calendar: failed to obtain access token', {
        integrationId,
      });
      return null;
    }
    return tokenResult.data;
  }

  private async resolveIntegrationId(): Promise<string | null> {
    const result = await this.deps.entityService.queryEntities(
      {
        type: 'Integration',
        is_current: true,
        // Filter by status:'connected' (mirrors Gmail's
        // getConnectedIntegrationId) so that with multiple gmail Integration
        // entities we resolve the connected one — not an unordered entities[0]
        // that may point at a stale/disconnected id with no keychain token.
        properties: { provider: 'gmail', status: 'connected' },
      },
      { limit: 1 }
    );
    if (!result.success || !result.data) {
      logger.error('Google Calendar: integration lookup failed');
      return null;
    }
    const entity = result.data.entities[0];
    if (!entity) {
      logger.error('Google Calendar: no active Google integration found');
      return null;
    }
    return entity.id;
  }
}
