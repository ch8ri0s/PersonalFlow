// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure scoring primitives for co-attendance inference (design §3.2).
 *
 * Extracted from {@link RelationshipInferenceService} so the math is unit-pure
 * (no `this`, no I/O) and the service file stays focused on orchestration.
 */

import type { Relation } from '../RelationshipService.types';

/** Calendar response status meaning "did not attend" — excluded from pairing. */
export const DECLINED = 'declined';

const MONTH_MS = 1000 * 60 * 60 * 24 * 30.4375;
const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Total invited = matched attendees + unmatched + ambiguous (design / contract). */
export function meetingSize(
  matchedCount: number,
  props: Record<string, unknown>
): number {
  const unmatched = Array.isArray(props.unmatchedAttendees)
    ? props.unmatchedAttendees.length
    : 0;
  const ambiguous =
    props.ambiguousAttendees && typeof props.ambiguousAttendees === 'object'
      ? Object.keys(props.ambiguousAttendees).length
      : 0;
  return matchedCount + unmatched + ambiguous;
}

/** `1/(n−1)` for invited count `n`; `0` above the cap or for unpairable sizes. */
export function sizeFactor(invitedCount: number, sizeCap: number): number {
  if (invitedCount > sizeCap) return 0;
  if (invitedCount < 2) return 0;
  return 1 / (invitedCount - 1);
}

/** Exponential recency decay; future / just-now meetings are fully weighted. */
export function recencyFactor(
  startAt: unknown,
  halfLifeMonths: number,
  nowMs: number
): number {
  if (typeof startAt !== 'string' || !startAt) return 1;
  const start = Date.parse(startAt);
  if (Number.isNaN(start)) return 1;
  const ageMonths = (nowMs - start) / MONTH_MS;
  if (ageMonths <= 0) return 1;
  return Math.min(1, Math.pow(0.5, ageMonths / halfLifeMonths));
}

export function isOrganizer(rel: Relation): boolean {
  return rel.properties?.isOrganizer === true;
}

export function responseStatus(rel: Relation): string | undefined {
  const status = rel.properties?.responseStatus;
  return typeof status === 'string' ? status : undefined;
}

export function pairKey(from: string, to: string, signal: string): string {
  return `${from}|${to}|${signal}`;
}

export function formatMonthYear(iso: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms);
  return `${MONTH_ABBR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Co-attended 3 meetings, most recently 'Q3 Planning' (Mar 2026)". */
export function evidenceText(count: number, title: string, at: string): string {
  const noun = count === 1 ? 'meeting' : 'meetings';
  const when = formatMonthYear(at);
  const safeTitle = title || 'a meeting';
  const whenSuffix = when ? ` (${when})` : '';
  return `Co-attended ${count} ${noun}, most recently '${safeTitle}'${whenSuffix}`;
}
