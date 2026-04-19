// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * NL Query Detection Tests (Story 29.3)
 *
 * Tests the isNaturalLanguageQuery heuristic that decides whether user input
 * in the Command Palette should trigger an NL query or a keyword search.
 *
 * Key behavior: uses word-boundary matching, NOT greedy startsWith.
 * "findlay" must NOT trigger, but "find alice" must.
 */

import { describe, it, expect } from 'vitest';
import { isNaturalLanguageQuery } from '../../../../src/renderer/src/components/CommandPalette/useCommandPaletteLogic';

describe('isNaturalLanguageQuery', () => {
  // ─── Short / empty input ──────────────────────────────────────────

  describe('short and empty inputs', () => {
    it('returns false for empty string', () => {
      expect(isNaturalLanguageQuery('')).toBe(false);
    });

    it('returns false for whitespace-only', () => {
      expect(isNaturalLanguageQuery('   ')).toBe(false);
    });

    it('returns false for input shorter than 5 chars', () => {
      expect(isNaturalLanguageQuery('who')).toBe(false);
      expect(isNaturalLanguageQuery('find')).toBe(false);
      expect(isNaturalLanguageQuery('abc')).toBe(false);
    });

    it('returns false for exactly 4 chars without question mark', () => {
      expect(isNaturalLanguageQuery('test')).toBe(false);
    });
  });

  // ─── Question mark ────────────────────────────────────────────────

  describe('question mark ending', () => {
    it('returns true when input ends with "?"', () => {
      expect(isNaturalLanguageQuery('alice?')).toBe(true);
    });

    it('returns true for full questions', () => {
      expect(isNaturalLanguageQuery('who is alice?')).toBe(true);
    });

    it('returns true for non-prefix questions', () => {
      expect(isNaturalLanguageQuery('contacts at Google?')).toBe(true);
    });
  });

  // ─── Prefix triggers ─────────────────────────────────────────────

  describe('prefix triggers', () => {
    const prefixCases = [
      { prefix: 'who', example: 'who works at Google' },
      { prefix: 'what', example: 'what companies are tagged' },
      { prefix: 'show', example: 'show me all contacts' },
      { prefix: 'find', example: 'find alice smith' },
      { prefix: 'which', example: 'which contacts work at Acme' },
      { prefix: 'how many', example: 'how many contacts at Google' },
      { prefix: 'list', example: 'list all companies' },
      { prefix: 'get', example: 'get contacts from marketing' },
      { prefix: 'search for', example: 'search for alice' },
    ];

    for (const { prefix, example } of prefixCases) {
      it(`returns true for "${prefix}" prefix: "${example}"`, () => {
        expect(isNaturalLanguageQuery(example)).toBe(true);
      });
    }
  });

  // ─── Word boundary matching ───────────────────────────────────────

  describe('word boundary matching', () => {
    it('"findlay" returns false — "find" is not at a word boundary', () => {
      expect(isNaturalLanguageQuery('findlay smith')).toBe(false);
    });

    it('"find alice" returns true — "find" followed by space', () => {
      expect(isNaturalLanguageQuery('find alice')).toBe(true);
    });

    it('"getting" returns false — "get" is not at a word boundary', () => {
      expect(isNaturalLanguageQuery('getting started')).toBe(false);
    });

    it('"get contacts" returns true — "get" followed by space', () => {
      expect(isNaturalLanguageQuery('get contacts')).toBe(true);
    });

    it('"showcase" returns false — "show" is not at a word boundary', () => {
      expect(isNaturalLanguageQuery('showcase demo')).toBe(false);
    });

    it('"show contacts" returns true', () => {
      expect(isNaturalLanguageQuery('show contacts')).toBe(true);
    });

    it('"whoever" returns false — "who" is not at a word boundary', () => {
      expect(isNaturalLanguageQuery('whoever cares')).toBe(false);
    });

    it('"who works here" returns true', () => {
      expect(isNaturalLanguageQuery('who works here')).toBe(true);
    });

    it('"listing all" returns false — "list" is not at a word boundary', () => {
      expect(isNaturalLanguageQuery('listing all items')).toBe(false);
    });

    it('"list all contacts" returns true', () => {
      expect(isNaturalLanguageQuery('list all contacts')).toBe(true);
    });

    it('"whichever" returns false', () => {
      expect(isNaturalLanguageQuery('whichever works')).toBe(false);
    });

    it('"which contacts" returns true', () => {
      expect(isNaturalLanguageQuery('which contacts')).toBe(true);
    });
  });

  // ─── Multi-word prefixes ──────────────────────────────────────────

  describe('multi-word prefixes', () => {
    it('"how many contacts" returns true', () => {
      expect(isNaturalLanguageQuery('how many contacts')).toBe(true);
    });

    it('"search for alice" returns true', () => {
      expect(isNaturalLanguageQuery('search for alice')).toBe(true);
    });

    it('"however many" returns false — "how" alone without "many"', () => {
      // "how" is not in the prefix list by itself, only "how many"
      expect(isNaturalLanguageQuery('however many things')).toBe(false);
    });
  });

  // ─── Case insensitive ────────────────────────────────────────────

  describe('case insensitivity', () => {
    it('handles uppercase "WHO WORKS HERE"', () => {
      expect(isNaturalLanguageQuery('WHO WORKS HERE')).toBe(true);
    });

    it('handles mixed case "Find Alice"', () => {
      expect(isNaturalLanguageQuery('Find Alice Smith')).toBe(true);
    });

    it('handles mixed case "How Many contacts"', () => {
      expect(isNaturalLanguageQuery('How Many contacts')).toBe(true);
    });
  });

  // ─── Command mode exclusion ───────────────────────────────────────

  describe('command mode prefix "/"', () => {
    it('does not trigger for "/" command mode prefix', () => {
      // In the actual CommandPalette, "/" prefix is handled separately.
      // isNaturalLanguageQuery would receive the raw input, and if it starts
      // with "/" the palette enters command mode BEFORE checking NL.
      // However, the function itself should not match "/" prefixed input.
      expect(isNaturalLanguageQuery('/find contacts')).toBe(false);
    });

    it('does not trigger for slash commands', () => {
      expect(isNaturalLanguageQuery('/create-contact')).toBe(false);
    });
  });

  // ─── Edge cases ───────────────────────────────────────────────────

  describe('edge cases', () => {
    it('returns false for a simple name search (no prefix)', () => {
      expect(isNaturalLanguageQuery('alice smith')).toBe(false);
    });

    it('returns false for a company name search', () => {
      expect(isNaturalLanguageQuery('Google Inc')).toBe(false);
    });

    it('handles leading/trailing whitespace via trim', () => {
      expect(isNaturalLanguageQuery('  find alice smith  ')).toBe(true);
    });

    it('"find " (trailing space) returns false — trimmed to "find" which is 4 chars', () => {
      // After trim, "find " becomes "find" (4 chars) which is below the 5-char minimum
      expect(isNaturalLanguageQuery('find ')).toBe(false);
    });

    it('"find x" (6 chars) triggers — prefix at word boundary with content', () => {
      expect(isNaturalLanguageQuery('find x')).toBe(true);
    });
  });
});
