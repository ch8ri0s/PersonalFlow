// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar → envelope adapter (Epic 46, calendar extension).
 *
 * The email-metadata tag workflow consumes a source-agnostic
 * `EmailHeaderEnvelope`. A calendar event carries the same signal a mail
 * header does — a title (≈ subject) and a set of participant emails
 * (organizer + attendees ≈ from + to) — so we adapt it into the same shape
 * and reuse the identical matcher + suggestion pipeline.
 *
 * Privacy parity with the email path: only the title + participant emails are
 * read. The event description, location, and `raw` provider payload are NEVER
 * surfaced into the envelope (NFR-EM1 — metadata only, no body).
 */

import type { CalendarEvent } from '../../../../plugins/calendar-core/types';
import type { EmailHeaderEnvelope } from '../../../../plugins/core/types';

const normalizeEmail = (email: string): string => email.toLowerCase().trim();

/**
 * Map a normalized `CalendarEvent` into an `EmailHeaderEnvelope`.
 *
 * - `subject`   ← event title (trimmed, empty string when absent)
 * - `fromEmail` ← organizer email (lowercased; empty string when absent)
 * - `toEmails`  ← attendee emails, excluding the organizer and resources
 *                 (rooms/equipment), deduped + lowercased
 * - `ccEmails`  ← always `[]` (calendars have no CC concept)
 * - `sourcePlugin` ← `'calendar'`
 */
export function calendarEventToEnvelope(
  event: CalendarEvent
): EmailHeaderEnvelope {
  const fromEmail = event.organizerEmail
    ? normalizeEmail(event.organizerEmail)
    : '';

  const seen = new Set<string>();
  const toEmails: string[] = [];
  for (const attendee of event.attendees ?? []) {
    if (attendee.isResource) continue; // rooms/equipment carry no tag signal
    const email = normalizeEmail(attendee.email ?? '');
    if (!email) continue;
    if (email === fromEmail) continue; // organizer already captured in fromEmail
    if (seen.has(email)) continue;
    seen.add(email);
    toEmails.push(email);
  }

  return {
    messageId: event.externalId,
    internalDate: event.startAt,
    subject: (event.title ?? '').trim(),
    fromEmail,
    toEmails,
    ccEmails: [],
    sourcePlugin: 'calendar',
  };
}
