// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.3 (AC2) — classify a candidate backfill position against a contact's
 * existing `works_at` relations by company identity + period overlap. Pure; the
 * orchestrator resolves company entities to ids first, then calls this.
 *
 * Per Open Question 1 (ADR-015 follow-up): a SAME-company overlap is a dedupe
 * (skip, keeps idempotency); a DIFFERENT-company overlap for the same window is
 * a conflict (→ Review Inbox card, never overwrite, AC4); no overlap is new.
 */
import {
  periodsOverlap,
  samePeriod,
  periodContains,
  type Period,
} from './employmentOverlap';

export interface ExistingEmployment {
  relationId: string;
  companyId: string;
  companyName?: string | null;
  period: Period;
  /** Story 56.3 (AC6) — whether this works_at is the contact's CURRENT role.
   *  Used by the backfill to decide whether an `is_current` experience needs a
   *  rotation (new current employer) or is already satisfied (idempotent skip).
   *  Absent on candidates and irrelevant to {@link classifyEmployment}. */
  isCurrent?: boolean;
}

export interface CandidateEmployment {
  companyId: string;
  period: Period;
}

export type EmploymentClassification =
  | { kind: 'identical'; matched: ExistingEmployment }
  | { kind: 'conflict'; conflictsWith: ExistingEmployment }
  | { kind: 'new' };

export function classifyEmployment(
  candidate: CandidateEmployment,
  existing: ExistingEmployment[]
): EmploymentClassification {
  // Same-company dedup matches on overlap OR an identical period (the latter
  // catches zero-length "YYYY==YYYY" positions that half-open overlap misses,
  // preserving idempotency).
  const sameCompany = existing.find(
    (e) =>
      e.companyId === candidate.companyId &&
      (periodsOverlap(candidate.period, e.period) ||
        samePeriod(candidate.period, e.period) ||
        periodContains(e.period, candidate.period) ||
        periodContains(candidate.period, e.period))
  );
  if (sameCompany) return { kind: 'identical', matched: sameCompany };
  // A conflict is a DIFFERENT company genuinely concurrent for the window
  // (abutting consecutive jobs are excluded by half-open overlap).
  const conflict = existing.find(
    (e) =>
      e.companyId !== candidate.companyId &&
      periodsOverlap(candidate.period, e.period)
  );
  if (conflict) return { kind: 'conflict', conflictsWith: conflict };
  return { kind: 'new' };
}
