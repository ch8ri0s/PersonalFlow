// SPDX-License-Identifier: EUPL-1.2
/**
 * Transform a normalized CalendarEvent into Meeting entity inputs.
 *
 * This is a pure function — no DB access, no service calls. The caller wires
 * the returned `properties` + `name` into `EntityService.createEntity('Meeting', …)`
 * or `updateEntity(id, …)`. Relations are created by `attendeeLinker`.
 */

import type { CalendarEvent, CalendarProviderId } from './types';
import type { MeetingProperties } from './meetingEntity';
import { meetingSource } from './meetingEntity';

/**
 * Strip HTML tags from a description. Providers (Graph especially) return
 * rich HTML bodies; we want plain text in the KG. Very conservative — does
 * NOT attempt to preserve formatting, just drops tags and decodes a handful
 * of common entities. If you need the original, consult `raw` on the event.
 */
function stripHtml(input: string): string {
  if (!input) return '';
  // Remove <style>/<script> blocks entirely, then strip all tags.
  // Two separate patterns (no backreference) avoids the S5852 ReDoS hotspot on
  // attacker-controlled HTML — backreferenced lazy quantifiers can backtrack
  // polynomially on crafted input.
  const withoutBlocks = input
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ');
  // Decode a minimal set of named entities we actually see from providers.
  const decoded = withoutBlocks
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  // Collapse whitespace.
  return decoded.replace(/\s+/g, ' ').trim();
}

export interface MeetingEntityInput {
  /** Goes into `Entity.name`. */
  name: string;
  /** Goes into `Entity.properties`. */
  properties: MeetingProperties;
  /** Goes into `Entity.source`. */
  source: string;
  /** Goes into `Entity.source_metadata`. */
  sourceMetadata: {
    providerEventId: string;
    calendarId: string;
    recurrenceId?: string;
  };
}

export interface EventToMeetingOptions {
  accountId: string;
  provider: CalendarProviderId;
}

/**
 * Convert a `CalendarEvent` to the inputs a caller needs to upsert a Meeting
 * entity. Attendee linking (and thus `unmatchedAttendees` / `ambiguousAttendees`)
 * is NOT done here — the caller runs `attendeeLinker` separately and merges
 * the result into `properties` before writing.
 *
 * Guarantees:
 *  - `name` is non-empty (falls back to `(no title)`).
 *  - `startAt` / `endAt` are preserved verbatim from the input.
 *  - `description` is HTML-stripped.
 *  - `organizerEmail` is lowercase + trimmed when present.
 */
export function eventToMeeting(
  event: CalendarEvent,
  opts: EventToMeetingOptions
): MeetingEntityInput {
  const name = event.title?.trim() || '(no title)';

  const properties: MeetingProperties = {
    externalId: event.externalId,
    calendarAccountId: opts.accountId,
    calendarExternalId: event.calendarExternalId,
    provider: opts.provider,
    startAt: event.startAt,
    endAt: event.endAt,
    isAllDay: event.isAllDay,
  };

  if (event.originalTimeZone) {
    properties.originalTimeZone = event.originalTimeZone;
  }
  if (event.location?.trim()) {
    properties.location = event.location.trim();
  }
  if (event.description) {
    const stripped = stripHtml(event.description);
    if (stripped.length > 0) {
      properties.description = stripped;
    }
  }
  if (event.organizerEmail) {
    const normalized = event.organizerEmail.trim().toLowerCase();
    if (normalized.length > 0) {
      properties.organizerEmail = normalized;
    }
  }
  if (event.recurrenceId) {
    properties.recurrenceId = event.recurrenceId;
  }
  if (event.isCancelled) {
    properties.isCancelled = true;
  }

  return {
    name,
    properties,
    source: meetingSource(opts.provider),
    sourceMetadata: {
      providerEventId: event.externalId,
      calendarId: event.calendarExternalId,
      ...(event.recurrenceId ? { recurrenceId: event.recurrenceId } : {}),
    },
  };
}
