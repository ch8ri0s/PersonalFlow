// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Core Type Definitions
 *
 * Shared types for calendar-provider plugins (Google, Microsoft Graph, CalDAV).
 * Pure type file — no runtime imports from provider plugins.
 *
 * Design notes:
 * - `ICalendarConnector` is the provider-agnostic seam. Each provider plugin
 *   implements it and registers its plugin-level wrapper via IConnectorPlugin.
 * - `CalendarEvent` is the normalized shape that feeds `eventToMeeting()`.
 *   Provider-specific fields live in `raw` for later reinterpretation.
 * - `SyncCursor` is a tagged union so the persistence layer can round-trip
 *   cursors without the provider plugins knowing about each other.
 */

// ---------------------------------------------------------------------------
// Provider identity
// ---------------------------------------------------------------------------

/** The three calendar providers supported in v1. */
export type CalendarProviderId = 'google' | 'microsoft' | 'caldav';

// ---------------------------------------------------------------------------
// Calendar list
// ---------------------------------------------------------------------------

/** A calendar exposed by a provider account (primary, shared, secondary, etc.). */
export interface CalendarList {
  /** Provider-side calendar id (e.g. Google calendarId, Graph calendar id, CalDAV URL). */
  externalId: string;
  /** Human-readable name. */
  displayName: string;
  /** Provider considers this the user's primary/default calendar. */
  isPrimary: boolean;
  /** User's access level, if the provider exposes it ("reader", "owner", etc.). */
  accessRole?: string;
  /** iCal timezone id (e.g. "Europe/Zurich"). */
  timeZone?: string;
  /** Hex color assigned by the provider, if any. */
  colorHex?: string;
}

// ---------------------------------------------------------------------------
// Normalized event shape (provider-agnostic)
// ---------------------------------------------------------------------------

/** Attendee as exposed by providers, normalized. */
export interface CalendarAttendee {
  /** Lowercase, trimmed email address. Empty string is not allowed. */
  email: string;
  /** Display name, if provided. */
  name?: string;
  /** Normalized response status. `unknown` when provider value doesn't map cleanly. */
  responseStatus?:
    | 'accepted'
    | 'declined'
    | 'tentative'
    | 'needsAction'
    | 'unknown';
  /** True when this attendee is also the organizer. */
  isOrganizer?: boolean;
  /** True when this attendee is a resource (room, equipment), not a person. */
  isResource?: boolean;
}

/**
 * Normalized calendar event from any provider.
 *
 * All timestamps are stored as ISO-8601 strings. For events with a provider
 * timezone (Google/Graph), `startAt`/`endAt` are converted to UTC and the
 * original zone is preserved in `originalTimeZone` so display can render
 * the event in its native zone regardless of the user's current locale.
 *
 * For all-day events, `startAt`/`endAt` are date-only ISO strings
 * (`YYYY-MM-DD`) and `isAllDay` is true.
 */
export interface CalendarEvent {
  /** Provider's stable event id — used for dedup across sync cycles. */
  externalId: string;
  /** Provider's calendar id this event belongs to. */
  calendarExternalId: string;
  title: string;
  description?: string;
  location?: string;
  /** ISO-8601 UTC instant, or `YYYY-MM-DD` when `isAllDay` is true. */
  startAt: string;
  /** ISO-8601 UTC instant, or `YYYY-MM-DD` when `isAllDay` is true. */
  endAt: string;
  isAllDay: boolean;
  /** IANA timezone id from the provider (for display). */
  originalTimeZone?: string;
  attendees: CalendarAttendee[];
  organizerEmail?: string;
  /**
   * For recurring series instances: the provider's recurrence id
   * (Google `recurringEventId`, Graph `seriesMasterId`, CalDAV RECURRENCE-ID).
   */
  recurrenceId?: string;
  /** Event was cancelled upstream — consumers should soft-delete. */
  isCancelled?: boolean;
  /**
   * Unparsed provider payload. Consumers MUST NOT rely on its shape — it is
   * preserved only for debugging and future reinterpretation.
   */
  raw: unknown;
}

// ---------------------------------------------------------------------------
// Sync cursors (tagged union, per-provider)
// ---------------------------------------------------------------------------

/**
 * Provider-specific cursor for incremental sync.
 *
 * Persisted as JSON in `calendar_sync_state.cursor_data`. The `kind`
 * discriminator tells the provider plugin how to interpret the payload.
 */
export type SyncCursor =
  | { kind: 'google-sync-token'; token: string }
  | { kind: 'graph-delta'; deltaLink: string }
  | {
      kind: 'caldav-ctag';
      /** Collection ctag at last successful pull. */
      ctag: string;
      /** Map of event href -> etag at last successful pull. */
      etags: Record<string, string>;
    };

// ---------------------------------------------------------------------------
// Pull result
// ---------------------------------------------------------------------------

export interface PullEventsResult {
  events: CalendarEvent[];
  /** New cursor to persist. Callers MUST persist this before the next pull. */
  nextCursor: SyncCursor;
  /**
   * True when the provider asked for a full resync (e.g. Google 410 GONE,
   * expired Graph deltaLink, changed CalDAV ctag with lost state).
   */
  isFullResync: boolean;
}

// ---------------------------------------------------------------------------
// Connector interface (per-provider implementation)
// ---------------------------------------------------------------------------

export interface ICalendarConnector {
  readonly providerId: CalendarProviderId;

  /** List calendars visible to the authenticated account. */
  listCalendars(accountId: string): Promise<CalendarList[]>;

  /**
   * Pull events since `cursor` (null = full initial sync).
   *
   * Implementations MUST:
   *  - Honour provider pagination internally and return ALL events for this cycle
   *  - Set `isFullResync = true` when the cursor was rejected and a fresh pull
   *    replaced it — callers use this to know they should soft-delete locally
   *    any previously-synced events no longer present in the result
   */
  pullEvents(
    accountId: string,
    calendarExternalId: string,
    cursor: SyncCursor | null
  ): Promise<PullEventsResult>;

  /** Light health check — verifies credentials still work. */
  testConnection(accountId: string): Promise<{ ok: boolean; message?: string }>;
}

// ---------------------------------------------------------------------------
// Account descriptor (UI + persistence)
// ---------------------------------------------------------------------------

/** Row shape for the renderer's account list. */
export interface CalendarAccountSummary {
  /** Internal PersonalFLOW account id (the `integrations.id`). */
  accountId: string;
  provider: CalendarProviderId;
  /** User's login email on the provider, if known. */
  userEmail?: string;
  /** `active`, `pending`, `expired`, `revoked`, `disconnected`. */
  status: string;
  /** ISO-8601 timestamp of last successful sync across any of this account's calendars. */
  lastSyncAt?: string;
  /** Most recent sync error message, if any. */
  lastError?: string;
  calendarsCount: number;
}
