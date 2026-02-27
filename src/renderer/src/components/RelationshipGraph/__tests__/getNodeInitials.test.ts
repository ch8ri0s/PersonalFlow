/**
 * getNodeInitials - Unit Tests
 *
 * Tests the node initial rendering logic:
 * - Contact: two-letter initials from first two words
 * - Company: first letter
 * - Tag: always '#'
 * - Edge cases: single-word names, empty strings
 */

import { describe, it, expect } from 'vitest';
import { getNodeInitials } from '../ReactFlowGraph';

describe('getNodeInitials', () => {
  describe('Contact initials', () => {
    it('returns two-letter initials for "James Brown"', () => {
      expect(getNodeInitials('James Brown', 'Contact')).toBe('JB');
    });

    it('returns two-letter initials for "Emily Rodriguez"', () => {
      expect(getNodeInitials('Emily Rodriguez', 'Contact')).toBe('ER');
    });

    it('returns two-letter initials for "Sarah Johnson"', () => {
      expect(getNodeInitials('Sarah Johnson', 'Contact')).toBe('SJ');
    });

    it('returns single letter for single-word name "Madonna"', () => {
      expect(getNodeInitials('Madonna', 'Contact')).toBe('M');
    });

    it('returns uppercase initials even when name is lowercase', () => {
      expect(getNodeInitials('john doe', 'Contact')).toBe('JD');
    });

    it('uses first two words only for three-word names', () => {
      expect(getNodeInitials('Mary Jane Watson', 'Contact')).toBe('MJ');
    });

    it('handles extra whitespace', () => {
      expect(getNodeInitials('  Alice   Bob  ', 'Contact')).toBe('AB');
    });

    it('returns "?" for empty string', () => {
      expect(getNodeInitials('', 'Contact')).toBe('?');
    });
  });

  describe('Company initials', () => {
    it('returns first letter for "Acme Corp"', () => {
      expect(getNodeInitials('Acme Corp', 'Company')).toBe('A');
    });

    it('returns first letter for "StartupCo"', () => {
      expect(getNodeInitials('StartupCo', 'Company')).toBe('S');
    });

    it('returns uppercase even for lowercase company name', () => {
      expect(getNodeInitials('google', 'Company')).toBe('G');
    });

    it('returns "?" for empty string', () => {
      expect(getNodeInitials('', 'Company')).toBe('?');
    });
  });

  describe('Tag initials', () => {
    it('always returns "#" for Tag "VIP"', () => {
      expect(getNodeInitials('VIP', 'Tag')).toBe('#');
    });

    it('always returns "#" for Tag "Sales"', () => {
      expect(getNodeInitials('Sales', 'Tag')).toBe('#');
    });

    it('always returns "#" even for empty tag name', () => {
      expect(getNodeInitials('', 'Tag')).toBe('#');
    });
  });
});
