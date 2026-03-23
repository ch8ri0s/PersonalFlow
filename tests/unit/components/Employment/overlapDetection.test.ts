/**
 * Overlap Detection Tests
 * Story 1.9: View Career History Timeline
 *
 * Tests for findOverlappingEmployment utility function.
 */

import { describe, it, expect } from 'vitest';
import { findOverlappingEmployment } from '../../../../src/renderer/src/components/Employment/utils/overlapDetection';
import type { EmploymentData } from '../../../../src/renderer/src/components/Employment/EmploymentHistoryCard';

// Test data factory
const createEmployment = (
  overrides: Partial<EmploymentData> = {}
): EmploymentData => ({
  relationId: `rel-${Math.random().toString(36).substr(2, 9)}`,
  companyId: `company-${Math.random().toString(36).substr(2, 9)}`,
  companyName: 'Test Company',
  position: 'Software Engineer',
  startDate: undefined,
  endDate: undefined,
  isCurrent: false,
  ...overrides,
});

describe('findOverlappingEmployment', () => {
  describe('Basic Overlap Detection', () => {
    it('returns empty set for empty array', () => {
      const result = findOverlappingEmployment([]);
      expect(result.size).toBe(0);
    });

    it('returns empty set for single employment entry', () => {
      const employment = [
        createEmployment({ startDate: '2020-01-01', endDate: '2022-12-31' }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(0);
    });

    it('returns empty set for non-overlapping periods', () => {
      const employment = [
        createEmployment({ startDate: '2018-01-01', endDate: '2019-12-31' }),
        createEmployment({ startDate: '2020-01-01', endDate: '2022-12-31' }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(0);
    });

    it('detects overlapping periods', () => {
      const employment = [
        createEmployment({ startDate: '2020-01-01', endDate: '2022-12-31' }),
        createEmployment({ startDate: '2021-06-01', endDate: '2023-12-31' }), // Overlaps
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
      expect(result.has(0)).toBe(true);
      expect(result.has(1)).toBe(true);
    });

    it('detects when one period is fully contained in another', () => {
      const employment = [
        createEmployment({ startDate: '2018-01-01', endDate: '2023-12-31' }), // Long period
        createEmployment({ startDate: '2020-01-01', endDate: '2021-12-31' }), // Fully inside
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
      expect(result.has(0)).toBe(true);
      expect(result.has(1)).toBe(true);
    });
  });

  describe('Current Position Handling', () => {
    it('detects overlap between current position and past position', () => {
      const employment = [
        createEmployment({
          startDate: '2023-01-01',
          isCurrent: true,
        }),
        createEmployment({
          startDate: '2022-06-01',
          endDate: '2024-01-01', // Ends after current started
        }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
    });

    it('detects overlap between two current positions', () => {
      const employment = [
        createEmployment({
          startDate: '2023-01-01',
          isCurrent: true,
        }),
        createEmployment({
          startDate: '2022-06-01',
          isCurrent: true, // Both current = both overlap with now
        }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
    });

    it('current position does not overlap with past job that ended before it started', () => {
      const employment = [
        createEmployment({
          startDate: '2023-01-01',
          isCurrent: true,
        }),
        createEmployment({
          startDate: '2018-01-01',
          endDate: '2020-12-31', // Ended before current started
        }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(0);
    });
  });

  describe('Missing Date Handling', () => {
    it('returns no overlap when both entries have no dates and are not current', () => {
      const employment = [
        createEmployment({
          startDate: undefined,
          endDate: undefined,
          isCurrent: false,
        }),
        createEmployment({
          startDate: undefined,
          endDate: undefined,
          isCurrent: false,
        }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(0);
    });

    it('returns no overlap when one entry has no dates and is not current', () => {
      const employment = [
        createEmployment({ startDate: '2020-01-01', endDate: '2022-12-31' }),
        createEmployment({
          startDate: undefined,
          endDate: undefined,
          isCurrent: false,
        }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(0);
    });

    it('handles entry with only start date', () => {
      const employment = [
        createEmployment({
          startDate: '2020-01-01',
          endDate: undefined,
          isCurrent: false,
        }),
        createEmployment({ startDate: '2021-01-01', endDate: '2022-12-31' }),
      ];
      // Entry with only start date defaults to "now" for end
      // So if 2020-01-01 to now overlaps with 2021-01-01 to 2022-12-31
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
    });
  });

  describe('Multiple Overlaps', () => {
    it('detects multiple overlapping pairs', () => {
      const employment = [
        createEmployment({ startDate: '2020-01-01', endDate: '2022-12-31' }), // 0
        createEmployment({ startDate: '2021-01-01', endDate: '2023-12-31' }), // 1 - overlaps 0 and 2
        createEmployment({ startDate: '2022-06-01', endDate: '2024-12-31' }), // 2 - overlaps 0 and 1
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(3);
      expect(result.has(0)).toBe(true);
      expect(result.has(1)).toBe(true);
      expect(result.has(2)).toBe(true);
    });

    it('correctly identifies which entries overlap in complex scenario', () => {
      const employment = [
        createEmployment({ startDate: '2015-01-01', endDate: '2016-12-31' }), // 0 - isolated
        createEmployment({ startDate: '2018-01-01', endDate: '2020-12-31' }), // 1 - overlaps 2
        createEmployment({ startDate: '2019-01-01', endDate: '2021-12-31' }), // 2 - overlaps 1
        createEmployment({ startDate: '2023-01-01', isCurrent: true }), // 3 - isolated
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
      expect(result.has(0)).toBe(false); // No overlap
      expect(result.has(1)).toBe(true); // Overlaps with 2
      expect(result.has(2)).toBe(true); // Overlaps with 1
      expect(result.has(3)).toBe(false); // No overlap
    });
  });

  describe('Edge Cases', () => {
    it('handles same start and end date (single day employment)', () => {
      const employment = [
        createEmployment({ startDate: '2020-06-15', endDate: '2020-06-15' }),
        createEmployment({ startDate: '2020-06-15', endDate: '2020-06-15' }), // Same day
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2); // Same day = overlap
    });

    it('handles adjacent periods (end date equals start date)', () => {
      const employment = [
        createEmployment({ startDate: '2020-01-01', endDate: '2020-06-30' }),
        createEmployment({ startDate: '2020-06-30', endDate: '2020-12-31' }), // Starts on same day
      ];
      const result = findOverlappingEmployment(employment);
      // On the same day, they technically overlap (both valid on 2020-06-30)
      expect(result.size).toBe(2);
    });

    it('handles dates far in the past', () => {
      const employment = [
        createEmployment({ startDate: '1990-01-01', endDate: '1995-12-31' }),
        createEmployment({ startDate: '1993-01-01', endDate: '1998-12-31' }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
    });

    it('handles future dates', () => {
      const employment = [
        createEmployment({ startDate: '2030-01-01', endDate: '2032-12-31' }),
        createEmployment({ startDate: '2031-01-01', endDate: '2033-12-31' }),
      ];
      const result = findOverlappingEmployment(employment);
      expect(result.size).toBe(2);
    });
  });
});
