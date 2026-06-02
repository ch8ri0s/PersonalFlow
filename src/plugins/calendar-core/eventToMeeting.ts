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
/**
 * Drop `<tag>...</tag>` blocks (CSS, JS) from an HTML string using a single
 * O(n) forward scan — no regex backtracking, no `*?` lazy quantifiers, so
 * Sonar's S5852 (super-linear regex) doesn't apply.
 */
function dropBlock(input: string, tag: string): string {
  const lc = input.toLowerCase();
  const openMarker = '<' + tag;
  const closeMarker = '</' + tag;
  let out = '';
  let i = 0;
  while (i < input.length) {
    const openIdx = lc.indexOf(openMarker, i);
    if (openIdx === -1) {
      out += input.slice(i);
      break;
    }
    // openMarker must be followed by '>' or whitespace (not e.g. <styles).
    const afterOpen = lc.codePointAt(openIdx + openMarker.length);
    const isTagBoundary =
      afterOpen === 0x3e /* > */ ||
      afterOpen === 0x20 /* space */ ||
      afterOpen === 0x09 /* tab */ ||
      afterOpen === 0x0a /* \n */ ||
      afterOpen === 0x0d; /* \r */
    if (!isTagBoundary) {
      out += input.slice(i, openIdx + openMarker.length);
      i = openIdx + openMarker.length;
      continue;
    }
    const tagEnd = input.indexOf('>', openIdx);
    if (tagEnd === -1) {
      out += input.slice(i, openIdx);
      break;
    }
    const closeIdx = lc.indexOf(closeMarker, tagEnd);
    if (closeIdx === -1) {
      out += input.slice(i, openIdx);
      break;
    }
    const closeEnd = input.indexOf('>', closeIdx);
    if (closeEnd === -1) {
      out += input.slice(i, openIdx);
      break;
    }
    out += input.slice(i, openIdx);
    i = closeEnd + 1;
  }
  return out;
}

/**
 * Strip individual `<…>` tags from an HTML string using a forward `indexOf`
 * scan. Each iteration advances past one tag boundary, so the function is
 * provably O(n) and never backtracks — no regex involved, so Sonar's S5852
 * (super-linear regex) cannot apply.
 */
function stripTags(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out += input.slice(i);
      break;
    }
    out += input.slice(i, lt);
    out += ' ';
    const gt = input.indexOf('>', lt);
    if (gt === -1) break; // unclosed final tag — drop the remainder
    i = gt + 1;
  }
  return out;
}

function stripHtml(input: string): string {
  if (!input) return '';
  // 1. Drop <style>/<script> blocks (content + tags) via a linear scanner so
  //    CSS/JS bodies don't leak into the plain-text description.
  // 2. Strip remaining tags via a second linear scanner — no regex, no
  //    backtracking, Sonar S5852 cannot fire on either pass.
  // 3. Decode the named entities providers actually emit + re-strip in case
  //    they encoded a tag (e.g. `&lt;script&gt;`).
  let result = dropBlock(input, 'style');
  result = dropBlock(result, 'script');
  result = stripTags(result);
  result = result
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
  result = stripTags(result);
  return result.replace(/\s+/g, ' ').trim();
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
