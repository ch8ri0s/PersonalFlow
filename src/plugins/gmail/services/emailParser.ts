// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Email Header Parser
 * Story 5.2: Discover Contacts from Gmail
 *
 * Parses email addresses from RFC 2822 header values.
 * Handles formats like:
 *   - "John Doe <john@example.com>"
 *   - "john@example.com"
 *   - "<john@example.com>"
 *   - "John Doe" <john@example.com>, Jane <jane@example.com>
 */

import type { ParsedEmailAddress } from './GmailScanService.types';

/** Regex for "Name <email>" or "<email>" format */
const ANGLE_BRACKET_REGEX =
  /^"?([^"<>]*?)"?\s*<([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>$/;

/** Regex for bare email address */
const BARE_EMAIL_REGEX = /^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;

/**
 * Split a header value on commas, respecting quoted strings.
 * e.g. `"Doe, John" <john@example.com>, Jane <jane@example.com>`
 * correctly produces two parts, not three.
 */
function splitHeaderAddresses(headerValue: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < headerValue.length; i++) {
    const ch = headerValue[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === ',' && !inQuotes) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }

  if (current) {
    parts.push(current);
  }

  return parts;
}

/**
 * Parse a single email header value into an array of email addresses.
 * Multiple addresses may be comma-separated.
 */
export function parseEmailHeader(headerValue: string): ParsedEmailAddress[] {
  if (!headerValue || typeof headerValue !== 'string') {
    return [];
  }

  const results: ParsedEmailAddress[] = [];
  const parts = splitHeaderAddresses(headerValue);

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    // Try "Name <email>" or "<email>" format first
    const angleMatch = ANGLE_BRACKET_REGEX.exec(trimmed);
    if (angleMatch) {
      const rawName = angleMatch[1]?.trim();
      const email = angleMatch[2].toLowerCase().trim();
      const name = rawName && rawName.length > 0 ? rawName : undefined;
      results.push({ email, name });
      continue;
    }

    // Try bare email format
    const bareMatch = BARE_EMAIL_REGEX.exec(trimmed);
    if (bareMatch) {
      results.push({
        email: bareMatch[1].toLowerCase().trim(),
        name: undefined,
      });
    }
  }

  return results;
}

/**
 * Normalize an email address to lowercase, trimmed form.
 */
export function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * Check if an email address looks valid (basic check).
 */
export function isValidEmail(email: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);
}

/**
 * Strict subset of automated prefixes for early-stage pre-filtering.
 * Only includes patterns that are unambiguously machine-generated senders.
 *
 * Role-based addresses (notifications, newsletter, info, support, team, etc.)
 * are intentionally NOT included — they pass through to ContactClassifier
 * which properly categorises and counts them as noise_filtered.
 *
 * See also: AUTOMATED_LOCAL_PARTS in src/shared/matching/roleEmailAddresses.ts (used by ContactClassifier) for the full list.
 */
const MACHINE_SENDER_PREFIXES = [
  'noreply',
  'no-reply',
  'no.reply',
  'donotreply',
  'do-not-reply',
  'mailer-daemon',
  'postmaster',
  'bounce',
  'daemon',
  'root',
];

/**
 * Filter out obviously automated/machine-generated email addresses.
 */
export function isHumanEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  const prefix = normalized.split('@')[0] || '';
  return !MACHINE_SENDER_PREFIXES.includes(prefix);
}
