// SPDX-License-Identifier: EUPL-1.2
/**
 * Microsoft Graph calendar connector.
 *
 * Second provider behind the {@link ICalendarConnector} seam — proves the
 * registry/coordinator abstraction is real. Uses Graph `calendarView/delta`
 * for incremental sync (the `graph-delta` cursor kind), requesting UTC times
 * via the `Prefer: outlook.timezone="UTC"` header so normalized events carry
 * ISO-UTC instants like the Google path.
 *
 * Like the Google connector it honours whatever `accountId` it is handed and
 * obtains a token through the `getValidAccessToken` seam (an oauth-core
 * OAuthTokenProvider configured with the Microsoft profile). Account discovery
 * and OAuth consent are the caller's concern.
 *
 * NOTE: live Outlook use additionally needs a Microsoft OAuth *connect* flow
 * (app registration + consent) to mint the tokens this connector reads — that
 * flow is not wired here. The plugin only registers this connector when
 * Microsoft OAuth credentials are configured, so absent creds it stays dormant.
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

interface MicrosoftOAuthServiceLike {
  getValidAccessToken(integration_id: string): Promise<ServiceResult<string>>;
}

export interface MicrosoftCalendarConnectorDeps {
  /** Resolves a valid Graph access token for a given account id. */
  oauthService: MicrosoftOAuthServiceLike;
}

// --- Graph response shapes (only the fields we read) -------------------------

interface GraphCalendar {
  id?: string;
  name?: string;
  isDefaultCalendar?: boolean;
  canEdit?: boolean;
  hexColor?: string;
}

interface GraphCalendarListResponse {
  value?: GraphCalendar[];
}

interface GraphDateTimeZone {
  dateTime?: string;
  timeZone?: string;
}

interface GraphEmailAddress {
  address?: string;
  name?: string;
}

interface GraphAttendee {
  emailAddress?: GraphEmailAddress;
  status?: { response?: string };
  type?: string;
}

interface GraphEvent {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  location?: { displayName?: string };
  start?: GraphDateTimeZone;
  end?: GraphDateTimeZone;
  isAllDay?: boolean;
  isCancelled?: boolean;
  attendees?: GraphAttendee[];
  organizer?: { emailAddress?: GraphEmailAddress };
  seriesMasterId?: string;
  '@removed'?: { reason?: string };
}

interface GraphEventsDeltaResponse {
  value?: GraphEvent[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const INITIAL_LOOKBACK_DAYS = 7;
const LOOKAHEAD_DAYS = 90;
const EMPTY_CURSOR: SyncCursor = { kind: 'graph-delta', deltaLink: '' };

const RESPONSE_STATUS_MAP: Record<string, CalendarAttendee['responseStatus']> =
  {
    accepted: 'accepted',
    organizer: 'accepted',
    declined: 'declined',
    tentativelyAccepted: 'tentative',
    notResponded: 'needsAction',
    none: 'needsAction',
  };

function normalizeResponseStatus(
  raw?: string
): CalendarAttendee['responseStatus'] {
  if (!raw) return undefined;
  return RESPONSE_STATUS_MAP[raw] ?? 'unknown';
}

/** Convert a Graph UTC date-time (no offset) to an ISO-UTC instant. */
function toIsoUtc(dateTime: string): string {
  // Graph returns e.g. "2026-05-01T10:00:00.0000000" with a separate timeZone;
  // we request UTC via the Prefer header, so append Z and normalize.
  const withZ = dateTime.endsWith('Z') ? dateTime : `${dateTime}Z`;
  const parsed = new Date(withZ);
  return Number.isNaN(parsed.getTime()) ? dateTime : parsed.toISOString();
}

function mapAttendees(item: GraphEvent): CalendarAttendee[] {
  if (!Array.isArray(item.attendees)) return [];
  const organizerEmail = item.organizer?.emailAddress?.address
    ?.toLowerCase()
    .trim();
  const result: CalendarAttendee[] = [];
  for (const a of item.attendees) {
    const email = a.emailAddress?.address?.toLowerCase().trim();
    if (!email) continue;
    result.push({
      email,
      name: a.emailAddress?.name,
      responseStatus: normalizeResponseStatus(a.status?.response),
      isOrganizer: organizerEmail ? organizerEmail === email : false,
      isResource: a.type === 'resource',
    });
  }
  return result;
}

function mapEvent(
  item: GraphEvent,
  calendarExternalId: string
): CalendarEvent | null {
  if (!item.id) return null;

  // Deleted upstream (delta '@removed'): surface as a cancellation so the sync
  // service soft-deletes the local Meeting. start/end are unused on this path.
  if (item['@removed']) {
    return {
      externalId: item.id,
      calendarExternalId,
      title: '',
      startAt: '',
      endAt: '',
      isAllDay: false,
      attendees: [],
      isCancelled: true,
      raw: item,
    };
  }

  const startSource = item.start?.dateTime;
  const endSource = item.end?.dateTime;
  if (!startSource || !endSource) return null;
  const isAllDay = item.isAllDay === true;
  const organizerEmail = item.organizer?.emailAddress?.address
    ?.toLowerCase()
    .trim();

  return {
    externalId: item.id,
    calendarExternalId,
    title: item.subject ?? '',
    description: item.bodyPreview,
    location: item.location?.displayName,
    startAt: isAllDay ? startSource.slice(0, 10) : toIsoUtc(startSource),
    endAt: isAllDay ? endSource.slice(0, 10) : toIsoUtc(endSource),
    isAllDay,
    originalTimeZone: item.start?.timeZone,
    attendees: mapAttendees(item),
    organizerEmail,
    recurrenceId: item.seriesMasterId,
    isCancelled: item.isCancelled === true,
    raw: item,
  };
}

/** Map a page of Graph events into the accumulator, dropping unmappable ones. */
function appendMappedEvents(
  pageEvents: GraphEvent[],
  calendarExternalId: string,
  into: CalendarEvent[]
): void {
  for (const item of pageEvents) {
    const ev = mapEvent(item, calendarExternalId);
    if (ev) into.push(ev);
  }
}

export class MicrosoftCalendarConnector implements ICalendarConnector {
  readonly providerId: CalendarProviderId = 'microsoft';

  constructor(private readonly deps: MicrosoftCalendarConnectorDeps) {}

  async listCalendars(accountId: string): Promise<CalendarList[]> {
    try {
      const token = await this.resolveAccessToken(accountId);
      if (!token) return [];

      const response = await fetch(
        `${GRAPH_BASE}/me/calendars?$select=id,name,isDefaultCalendar,canEdit,hexColor`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) {
        logger.error('Microsoft Calendar listCalendars failed', {
          status: response.status,
          statusText: response.statusText,
        });
        return [];
      }
      const data = (await response.json()) as GraphCalendarListResponse;
      return (data.value ?? [])
        .filter((c): c is GraphCalendar & { id: string } => !!c.id)
        .map((c) => ({
          externalId: c.id,
          displayName: c.name ?? '',
          isPrimary: c.isDefaultCalendar === true,
          accessRole: c.canEdit ? 'writer' : 'reader',
          colorHex: c.hexColor,
        }));
    } catch (error) {
      logger.error('Microsoft Calendar listCalendars error', {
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
    // Failures MUST propagate: a fake-success empty result would let
    // CalendarSyncService.saveCursor overwrite a valid deltaLink with the
    // empty cursor and record a bogus successful sync. The caller's
    // recordFailure path owns error bookkeeping.
    try {
      const token = await this.resolveAccessToken(accountId);
      if (!token) {
        throw new Error('Microsoft Calendar pullEvents: no valid access token');
      }
      return await this.collectEvents(calendarExternalId, cursor, token);
    } catch (error) {
      logger.error('Microsoft Calendar pullEvents error', {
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
    const events: CalendarEvent[] = [];
    let url: string | undefined =
      cursor?.kind === 'graph-delta' && cursor.deltaLink
        ? cursor.deltaLink
        : this.buildInitialDeltaUrl(calendarExternalId);
    let deltaLink: string | undefined;

    while (url) {
      const page = await this.fetchDeltaPage(url, token, calendarExternalId);
      if (page.status === 'full_resync') {
        return { events: [], nextCursor: EMPTY_CURSOR, isFullResync: true };
      }
      appendMappedEvents(page.events, calendarExternalId, events);
      if (page.nextLink) {
        url = page.nextLink;
      } else {
        deltaLink = page.deltaLink;
        url = undefined;
      }
    }

    const nextCursor: SyncCursor = deltaLink
      ? { kind: 'graph-delta', deltaLink }
      : EMPTY_CURSOR;
    return { events, nextCursor, isFullResync: false };
  }

  private buildInitialDeltaUrl(calendarExternalId: string): string {
    const timeMin = new Date(
      Date.now() - INITIAL_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const timeMax = new Date(
      Date.now() + LOOKAHEAD_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const params = new URLSearchParams({
      startDateTime: timeMin,
      endDateTime: timeMax,
    });
    return `${GRAPH_BASE}/me/calendars/${encodeURIComponent(
      calendarExternalId
    )}/calendarView/delta?${params.toString()}`;
  }

  private async fetchDeltaPage(
    url: string,
    token: string,
    calendarExternalId: string
  ): Promise<
    | {
        status: 'ok';
        events: GraphEvent[];
        nextLink?: string;
        deltaLink?: string;
      }
    | { status: 'full_resync' }
  > {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Prefer: 'outlook.timezone="UTC"',
      },
    });
    // A rejected/expired deltaLink returns 410 GONE — restart with a full pull.
    if (response.status === 410) return { status: 'full_resync' };
    if (!response.ok) {
      logger.error('Microsoft Calendar pullEvents failed', {
        status: response.status,
        statusText: response.statusText,
        calendarExternalId,
      });
      throw new Error(
        `Microsoft Calendar pullEvents failed: ${response.status} ${response.statusText}`
      );
    }
    const data = (await response.json()) as GraphEventsDeltaResponse;
    return {
      status: 'ok',
      events: data.value ?? [],
      nextLink: data['@odata.nextLink'],
      deltaLink: data['@odata.deltaLink'],
    };
  }

  async testConnection(
    accountId: string
  ): Promise<{ ok: boolean; message?: string }> {
    try {
      const token = await this.resolveAccessToken(accountId);
      if (!token) return { ok: false, message: 'No valid access token' };
      const response = await fetch(
        `${GRAPH_BASE}/me/calendars?$top=1&$select=id`,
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

  private async resolveAccessToken(accountId: string): Promise<string | null> {
    const tokenResult =
      await this.deps.oauthService.getValidAccessToken(accountId);
    if (!tokenResult.success || !tokenResult.data) {
      logger.error('Microsoft Calendar: failed to obtain access token', {
        accountId,
      });
      return null;
    }
    return tokenResult.data;
  }
}
