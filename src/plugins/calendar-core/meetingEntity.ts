// SPDX-License-Identifier: EUPL-1.2
/**
 * Meeting Entity — Calendar-Sync Property Schema
 *
 * The KG already defines the `Meeting` entity type (see
 * `src/types/kg/entity.types.ts:19`). This file documents the exact shape
 * calendar-sync plugins store in `Entity.properties` when importing events.
 *
 * The shape is intentionally flat and JSON-serializable — `Entity.properties`
 * is persisted as a JSON blob. Every field is optional EXCEPT `startAt`,
 * `endAt`, `externalId`, `calendarAccountId`, and `source` because those
 * are what incremental-sync relies on.
 *
 * This is a TYPE-ONLY module. It MUST NOT be imported from outside the
 * calendar-core package — the KG is the canonical persistence surface,
 * so callers should use `EntityService` for any read/write.
 */

import type { CalendarProviderId } from './types';

/**
 * Exact shape written to `Meeting.properties` by calendar-sync plugins.
 *
 * Do NOT add fields that could cost more to serialize/deserialize than they
 * save during read. If you need richer data, put it in an observation on the
 * Meeting entity instead.
 */
export interface MeetingProperties {
  /** Provider-side event id. Used for dedup on re-sync. */
  externalId: string;
  /** PersonalFLOW `integrations.id` that owns this event. */
  calendarAccountId: string;
  /** Provider's calendar id this event belongs to. */
  calendarExternalId: string;
  /** Which provider this event came from. */
  provider: CalendarProviderId;

  /** ISO-8601 UTC instant, or `YYYY-MM-DD` for all-day events. */
  startAt: string;
  /** ISO-8601 UTC instant, or `YYYY-MM-DD` for all-day events. */
  endAt: string;
  isAllDay: boolean;
  /** IANA zone id from the provider, preserved for display. */
  originalTimeZone?: string;

  /** Free-form location string (physical or virtual). */
  location?: string;
  /** Plain-text description / agenda. Providers often return HTML; strip it. */
  description?: string;
  /** Organizer's email, if known. Lowercase + trimmed. */
  organizerEmail?: string;

  /** Provider recurrence id for recurring series instances. */
  recurrenceId?: string;
  /** True if the provider reported the event as cancelled. */
  isCancelled?: boolean;

  /**
   * Attendees the sync pass could not match to an existing `Person`/`Contact`
   * entity. Stored here (rather than as relations) to avoid creating dangling
   * contact entities. UI can surface a "promote to contact" action.
   */
  unmatchedAttendees?: Array<{
    email: string;
    name?: string;
    responseStatus?: string;
    isOrganizer?: boolean;
  }>;

  /**
   * Attendee emails that matched more than one candidate entity. Stored as
   * `email → candidate entity ids`. A future dedup/merge pass resolves these.
   */
  ambiguousAttendees?: Record<string, string[]>;
}

/**
 * `relation_type` written when a Meeting is linked to a matched Person/Contact.
 * Reuses the existing `participated_in` value in `RelationType` (see
 * `src/services/kg/RelationshipService.types.ts:24`).
 *
 * Canonical direction is Contact -> Meeting (contact = from_entity_id,
 * meeting = to_entity_id). All contact-list cache consumers — the rebuild in
 * ContactListService, trigger 12b in migration 20260609000000, and
 * EntityCacheService.recalculateActivityFields — expect the contact on the
 * from side (#589).
 */
export const MEETING_ATTENDED_BY_RELATION = 'participated_in' as const;

/** `source` string written on Meeting entities, keyed by provider. */
export function meetingSource(provider: CalendarProviderId): string {
  return `calendar:${provider}`;
}
