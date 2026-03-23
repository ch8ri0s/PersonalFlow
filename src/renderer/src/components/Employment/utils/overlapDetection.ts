// SPDX-License-Identifier: EUPL-1.2
/**
 * Overlap Detection Utility
 * Story 1.9: View Career History Timeline
 *
 * Detects overlapping employment periods for concurrent position display.
 */

import type { EmploymentData } from '../EmploymentHistoryCard';

/**
 * Check if two employment periods overlap.
 * Handles cases: no dates, only start, only end, current position.
 *
 * Two ranges overlap if: start_a <= end_b AND start_b <= end_a
 *
 * @param a - First employment period
 * @param b - Second employment period
 * @returns true if the periods overlap
 */
export function doPeriodsOverlap(
  a: EmploymentData,
  b: EmploymentData
): boolean {
  // If either has no dates at all, can't determine overlap
  if (!a.startDate && !a.endDate && !a.isCurrent) return false;
  if (!b.startDate && !b.endDate && !b.isCurrent) return false;

  // Determine effective start dates (epoch if missing)
  const aStart = a.startDate ? new Date(a.startDate) : new Date(0);
  const bStart = b.startDate ? new Date(b.startDate) : new Date(0);

  // Determine effective end dates (now if current, or use endDate, or now if missing)
  const aEnd = a.isCurrent
    ? new Date()
    : a.endDate
      ? new Date(a.endDate)
      : new Date();

  const bEnd = b.isCurrent
    ? new Date()
    : b.endDate
      ? new Date(b.endDate)
      : new Date();

  // Two ranges overlap if: start_a <= end_b AND start_b <= end_a
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Find employment entries with overlapping date ranges.
 * Two positions overlap if their date ranges intersect.
 *
 * @param employment - Array of employment data
 * @returns Set of indices that have overlapping periods
 * @complexity O(n²) - acceptable for typical 5-15 employment entries
 */
export function findOverlappingEmployment(
  employment: EmploymentData[]
): Set<number> {
  const overlappingIndices = new Set<number>();

  for (let i = 0; i < employment.length; i++) {
    for (let j = i + 1; j < employment.length; j++) {
      if (doPeriodsOverlap(employment[i], employment[j])) {
        overlappingIndices.add(i);
        overlappingIndices.add(j);
      }
    }
  }

  return overlappingIndices;
}
