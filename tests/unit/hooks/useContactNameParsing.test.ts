// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useContactNameParsing.
 *
 * The hook is pure name-parsing logic wrapped in useCallback. Tests target the
 * branching in parseContactName / parseFromEmail / parseFromGmailSuggestion /
 * isValidName / compareNames — the paths a Gmail-import regression would hit.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useContactNameParsing } from '../../../src/renderer/src/components/ContactIntelligence/hooks/useContactNameParsing';

type Api = ReturnType<typeof useContactNameParsing>;

describe('useContactNameParsing', () => {
  let api: Api;

  beforeEach(() => {
    api = renderHook(() => useContactNameParsing()).result.current;
  });

  describe('parseContactName', () => {
    it('returns empty parts for non-string / empty input', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(api.parseContactName(null as any)).toEqual({
        firstName: '',
        lastName: '',
      });
      expect(api.parseContactName('   ')).toEqual({
        firstName: '',
        lastName: '',
      });
    });

    it('treats a single token as first name only', () => {
      expect(api.parseContactName('Madonna')).toEqual({
        firstName: 'Madonna',
        lastName: '',
      });
    });

    it('splits two tokens into first + last', () => {
      expect(api.parseContactName('John Doe')).toEqual({
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    it('uses first and last token for 3+ parts, dropping the middle', () => {
      expect(api.parseContactName('John Michael Smith')).toEqual({
        firstName: 'John',
        lastName: 'Smith',
      });
    });

    it('strips angle brackets, quotes and collapses whitespace', () => {
      expect(api.parseContactName('  "John"   <Doe>  ')).toEqual({
        firstName: 'John',
        lastName: 'Doe',
      });
    });
  });

  describe('parseFromEmail', () => {
    it('extracts the display name from "Name <addr>" form', () => {
      expect(api.parseFromEmail('John Doe <john@acme.com>')).toEqual({
        firstName: 'John',
        lastName: 'Doe',
        name: 'John Doe',
      });
    });

    it('derives a capitalised name from a dotted local-part', () => {
      const result = api.parseFromEmail('john.doe@acme.com');
      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Doe');
      expect(result.name).toBe('John Doe');
    });

    it('strips digits from the local-part', () => {
      expect(api.parseFromEmail('jane99@acme.com').name).toBe('Jane');
    });

    it('returns empty result for a string without an @', () => {
      expect(api.parseFromEmail('not-an-email')).toEqual({
        firstName: '',
        lastName: '',
        name: '',
      });
    });
  });

  describe('parseFromGmailSuggestion', () => {
    it('prefers suggested first/last names from additionalData', () => {
      const result = api.parseFromGmailSuggestion({
        name: 'ignored',
        email: 'x@y.com',
        additionalData: {
          suggestedFirstName: 'Ada',
          suggestedLastName: 'Lovelace',
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      expect(result).toEqual({
        firstName: 'Ada',
        lastName: 'Lovelace',
        name: 'Ada Lovelace',
      });
    });

    it('falls back to parsing the suggestion name', () => {
      const result = api.parseFromGmailSuggestion({
        name: 'Grace Hopper',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      expect(result).toEqual({
        firstName: 'Grace',
        lastName: 'Hopper',
        name: 'Grace Hopper',
      });
    });

    it('falls back to the email when no name is present', () => {
      const result = api.parseFromGmailSuggestion({
        email: 'alan.turing@acme.com',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);
      expect(result.firstName).toBe('Alan');
      expect(result.lastName).toBe('Turing');
    });
  });

  describe('isValidName', () => {
    it('rejects short strings, emails and mostly-symbol junk', () => {
      expect(api.isValidName('J')).toBe(false);
      expect(api.isValidName('john@acme.com')).toBe(false);
      expect(api.isValidName('123456')).toBe(false);
      expect(api.isValidName('@#$%^&*')).toBe(false);
    });

    it('accepts a normal human name', () => {
      expect(api.isValidName("Mary-Jane O'Neil")).toBe(true);
    });
  });

  describe('parseFromAnyFormat', () => {
    it('routes @-containing input through email parsing', () => {
      expect(api.parseFromAnyFormat('john.doe@acme.com').name).toBe('John Doe');
    });

    it('treats plain input as a name', () => {
      expect(api.parseFromAnyFormat('Jane Roe')).toEqual({
        firstName: 'Jane',
        lastName: 'Roe',
        name: 'Jane Roe',
      });
    });
  });

  describe('getNameSuggestions', () => {
    it('collects a valid existing name plus the email-derived name without duplicates', () => {
      const suggestions = api.getNameSuggestions(
        'john.doe@acme.com',
        'John Doe'
      );
      // 'John Doe' appears from existing name; email derives 'John Doe' too -> deduped
      expect(suggestions).toEqual(['John Doe']);
    });

    it('drops an invalid existing name but still suggests from email', () => {
      const suggestions = api.getNameSuggestions(
        'jane.roe@acme.com',
        'x@y.com'
      );
      expect(suggestions).toEqual(['Jane Roe']);
    });
  });

  describe('compareNames', () => {
    it('returns 1 for names equal after normalisation and 0 when one is empty', () => {
      expect(api.compareNames('John Doe', 'johndoe')).toBe(1);
      expect(api.compareNames('', 'John')).toBe(0);
    });

    it('returns a fractional score for near matches', () => {
      const score = api.compareNames('Jon', 'John');
      expect(score).toBeGreaterThan(0);
      expect(score).toBeLessThan(1);
    });
  });

  describe('formatNameForDisplay / getInitials', () => {
    it('joins available name parts and handles missing halves', () => {
      expect(api.formatNameForDisplay('John', 'Doe')).toBe('John Doe');
      expect(api.formatNameForDisplay('', 'Doe')).toBe('Doe');
      expect(api.formatNameForDisplay('John', '')).toBe('John');
      expect(api.formatNameForDisplay('', '')).toBe('');
    });

    it('builds uppercase initials', () => {
      expect(api.getInitials('john', 'doe')).toBe('JD');
    });
  });
});
