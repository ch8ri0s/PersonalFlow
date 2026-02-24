import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatRelativeTime,
  formatShortDate,
} from '../../../src/renderer/src/utils/dateFormatters';

describe('dateFormatters', () => {
  describe('formatRelativeTime', () => {
    // Fixed "now" timestamp for consistent testing
    const NOW = new Date('2026-02-07T12:00:00.000Z');

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('returns empty string for null input', () => {
      expect(formatRelativeTime(null)).toBe('');
    });

    it('returns empty string for undefined input', () => {
      expect(formatRelativeTime(undefined)).toBe('');
    });

    it('returns empty string for invalid date string', () => {
      expect(formatRelativeTime('not-a-date')).toBe('');
    });

    it('returns "Just now" for dates less than 60 seconds ago', () => {
      const thirtySecondsAgo = new Date(NOW.getTime() - 30 * 1000);
      expect(formatRelativeTime(thirtySecondsAgo)).toBe('Just now');
    });

    it('returns "1 min ago" for exactly 1 minute ago', () => {
      const oneMinuteAgo = new Date(NOW.getTime() - 60 * 1000);
      expect(formatRelativeTime(oneMinuteAgo)).toBe('1 min ago');
    });

    it('returns "5 mins ago" for 5 minutes ago (plural)', () => {
      const fiveMinutesAgo = new Date(NOW.getTime() - 5 * 60 * 1000);
      expect(formatRelativeTime(fiveMinutesAgo)).toBe('5 mins ago');
    });

    it('returns "1 hour ago" for exactly 1 hour ago', () => {
      const oneHourAgo = new Date(NOW.getTime() - 60 * 60 * 1000);
      expect(formatRelativeTime(oneHourAgo)).toBe('1 hour ago');
    });

    it('returns "3 hours ago" for 3 hours ago (plural)', () => {
      const threeHoursAgo = new Date(NOW.getTime() - 3 * 60 * 60 * 1000);
      expect(formatRelativeTime(threeHoursAgo)).toBe('3 hours ago');
    });

    it('returns "Yesterday" for exactly 24 hours ago', () => {
      const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
      expect(formatRelativeTime(yesterday)).toBe('Yesterday');
    });

    it('returns "3 days ago" for 3 days ago', () => {
      const threeDaysAgo = new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000);
      expect(formatRelativeTime(threeDaysAgo)).toBe('3 days ago');
    });

    it('returns localized date for 7+ days ago', () => {
      const sevenDaysAgo = new Date(NOW.getTime() - 7 * 24 * 60 * 60 * 1000);
      const result = formatRelativeTime(sevenDaysAgo);
      // Should be a localized date string, not a relative time
      expect(result).not.toContain('ago');
      expect(result).not.toBe('');
    });

    it('returns "In the future" for future dates', () => {
      const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
      expect(formatRelativeTime(tomorrow)).toBe('In the future');
    });

    it('handles ISO date string input', () => {
      const isoString = new Date(
        NOW.getTime() - 2 * 60 * 60 * 1000
      ).toISOString();
      expect(formatRelativeTime(isoString)).toBe('2 hours ago');
    });

    it('handles Date object input', () => {
      const dateObj = new Date(NOW.getTime() - 30 * 60 * 1000);
      expect(formatRelativeTime(dateObj)).toBe('30 mins ago');
    });

    it('handles numeric timestamp input', () => {
      const timestamp = NOW.getTime() - 10 * 60 * 1000;
      expect(formatRelativeTime(timestamp)).toBe('10 mins ago');
    });
  });

  describe('formatShortDate', () => {
    it('returns empty string for null input', () => {
      expect(formatShortDate(null)).toBe('');
    });

    it('returns empty string for undefined input', () => {
      expect(formatShortDate(undefined)).toBe('');
    });

    it('returns empty string for invalid date string', () => {
      expect(formatShortDate('not-a-date')).toBe('');
    });

    it('formats a valid date correctly', () => {
      const date = new Date('2026-02-07T12:00:00.000Z');
      const result = formatShortDate(date);
      // Result should contain month, day, and year
      expect(result).toContain('2026');
      expect(result.length).toBeGreaterThan(0);
    });

    it('handles ISO date string input', () => {
      const result = formatShortDate('2026-01-15T10:30:00.000Z');
      expect(result).toContain('2026');
      expect(result.length).toBeGreaterThan(0);
    });

    it('handles numeric timestamp input', () => {
      const timestamp = new Date('2026-03-20T08:00:00.000Z').getTime();
      const result = formatShortDate(timestamp);
      expect(result).toContain('2026');
      expect(result.length).toBeGreaterThan(0);
    });
  });
});
