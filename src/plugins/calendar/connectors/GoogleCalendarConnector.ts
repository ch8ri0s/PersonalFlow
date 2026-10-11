// SPDX-License-Identifier: EUPL-1.2
/**
 * Google Calendar connector for the calendar plugin.
 *
 * Reuses the Gmail/Google OAuth integration entity (single Google grant covers
 * both Gmail and Calendar v3 read scopes). Gmail consent is the consent —
 * CalendarPlugin wraps this connector's token provider with
 * `createGmailConsentGate` so withdrawal stops Calendar API calls too.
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

export interface GoogleCalendarConnectorDeps {
  /**
   * Resolves a valid access token for a given account id. In v1 this is an
   * oauth-core `OAuthTokenProvider` reading the shared Google grant blob, but
   * the connector only depends on the `getValidAccessToken` seam. Account
   * discovery is the caller's job (CalendarAccountResolver) — the connector
   * honours whatever `accountId` it is handed rather than looking one up.
   */
  oauthService: GoogleOAuthServiceLike;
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

/**
 * Cancellation stubs carry no start/end, so they are surfaced BEFORE the
 * start/end guard (mirrors the Microsoft '@removed' path) — the sync
 * service only needs externalId + isCancelled to soft-delete the Meeting.
 */
function mapCancelledEvent(
  item: GoogleEventItem & { id: string },
  calendarExternalId: string
): CalendarEvent {
  return {
    externalId: item.id,
    calendarExternalId,
    title: item.summary ?? '',
    startAt: item.start?.dateTime ?? item.start?.date ?? '',
    endAt: item.end?.dateTime ?? item.end?.date ?? '',
    isAllDay: false,
    attendees: [],
    isCancelled: true,
    raw: item,
  };
}

function eventTimeSources(
  item: GoogleEventItem
): { startSource: string; endSource: string } | null {
  const startSource = item.start?.dateTime ?? item.start?.date;
  const endSource = item.end?.dateTime ?? item.end?.date;
  if (!startSource || !endSource) return null;
  return { startSource, endSource };
}

function mapEvent(
  item: GoogleEventItem,
  calendarExternalId: string
): CalendarEvent | null {
  if (!item.id) return null;

  if (item.status === 'cancelled') {
    return mapCancelledEvent({ ...item, id: item.id }, calendarExternalId);
  }

  const times = eventTimeSources(item);
  if (!times) return null;
  const { startSource, endSource } = times;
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
    isCancelled: false,
    raw: item,
  };
}

export class GoogleCalendarConnector implements ICalendarConnector {
  readonly providerId: CalendarProviderId = 'google';

  constructor(private readonly deps: GoogleCalendarConnectorDeps) {}

  async listCalendars(accountId: string): Promise<CalendarList[]> {
    try {
      const token = await this.resolveAccessToken(accountId);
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
    accountId: string,
    calendarExternalId: string,
    cursor: SyncCursor | null
  ): Promise<PullEventsResult> {
    // Failures MUST propagate: returning a fake-success empty result would let
    // CalendarSyncService.saveCursor overwrite a valid cursor with the empty
    // one and record a bogus successful sync. The caller's recordFailure path
    // owns error bookkeeping.
    try {
      const token = await this.resolveAccessToken(accountId);
      if (!token) {
        throw new Error('Google Calendar pullEvents: no valid access token');
      }
      return await this.collectEvents(calendarExternalId, cursor, token);
    } catch (error) {
      logger.error('Google Calendar pullEvents error', {
        error: error instanceof Error ? error.message : String(error),
        calendarExternalId,
      });
      throw error;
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
      throw new Error(
        `Google Calendar pullEvents failed: ${response.status} ${response.statusText}`
      );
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
    accountId: string
  ): Promise<{ ok: boolean; message?: string }> {
    try {
      const token = await this.resolveAccessToken(accountId);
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
    // showDeleted so cancelled events are delivered (the sync service turns
    // them into Meeting soft-deletes). NEVER add orderBy here: per the Google
    // Calendar API, orderBy=startTime suppresses nextSyncToken in the
    // response, which permanently disables incremental sync.
    const params = new URLSearchParams({
      maxResults: String(PAGE_SIZE),
      singleEvents: 'true',
      showDeleted: 'true',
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
    }
    if (opts.pageToken) params.set('pageToken', opts.pageToken);
    return params;
  }

  private async resolveAccessToken(accountId: string): Promise<string | null> {
    const tokenResult =
      await this.deps.oauthService.getValidAccessToken(accountId);
    if (!tokenResult.success || !tokenResult.data) {
      logger.error('Google Calendar: failed to obtain access token', {
        accountId,
      });
      return null;
    }
    return tokenResult.data;
  }
}
