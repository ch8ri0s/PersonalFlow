import { describe, it, expect } from 'vitest';
import {
  parseNameFromSearch,
  ParsedName,
} from '../../../src/renderer/src/utils/nameParser';

describe('parseNameFromSearch', () => {
  describe('empty and whitespace handling', () => {
    it('returns empty strings for empty input', () => {
      const result = parseNameFromSearch('');
      expect(result).toEqual({ firstName: '', lastName: '' });
    });

    it('returns empty strings for whitespace-only input', () => {
      const result = parseNameFromSearch('   ');
      expect(result).toEqual({ firstName: '', lastName: '' });
    });

    it('returns empty strings for tabs and newlines', () => {
      const result = parseNameFromSearch('\t\n  ');
      expect(result).toEqual({ firstName: '', lastName: '' });
    });
  });

  describe('single word names', () => {
    it('handles single word as firstName only', () => {
      const result = parseNameFromSearch('John');
      expect(result).toEqual({ firstName: 'John', lastName: '' });
    });

    it('handles single word with surrounding whitespace', () => {
      const result = parseNameFromSearch('  Alice  ');
      expect(result).toEqual({ firstName: 'Alice', lastName: '' });
    });

    it('handles single character as firstName', () => {
      const result = parseNameFromSearch('J');
      expect(result).toEqual({ firstName: 'J', lastName: '' });
    });
  });

  describe('two word names', () => {
    it('splits two words into firstName and lastName', () => {
      const result = parseNameFromSearch('John Smith');
      expect(result).toEqual({ firstName: 'John', lastName: 'Smith' });
    });

    it('handles multiple spaces between words', () => {
      const result = parseNameFromSearch('John    Smith');
      expect(result).toEqual({ firstName: 'John', lastName: 'Smith' });
    });
  });

  describe('three or more word names', () => {
    it('treats first word as firstName, rest as lastName', () => {
      const result = parseNameFromSearch('Mary Jane Watson');
      expect(result).toEqual({ firstName: 'Mary', lastName: 'Jane Watson' });
    });

    it('handles four word names', () => {
      const result = parseNameFromSearch('John Paul George Ringo');
      expect(result).toEqual({
        firstName: 'John',
        lastName: 'Paul George Ringo',
      });
    });

    it('preserves spaces in compound last names', () => {
      const result = parseNameFromSearch('Sarah Jessica Parker Jr');
      expect(result).toEqual({
        firstName: 'Sarah',
        lastName: 'Jessica Parker Jr',
      });
    });
  });

  describe('special characters', () => {
    it('preserves special characters in names', () => {
      const result = parseNameFromSearch("O'Brien McDonald");
      expect(result).toEqual({ firstName: "O'Brien", lastName: 'McDonald' });
    });

    it('handles hyphenated names', () => {
      const result = parseNameFromSearch('Jean-Pierre Dupont');
      expect(result).toEqual({ firstName: 'Jean-Pierre', lastName: 'Dupont' });
    });

    it('handles accented characters', () => {
      const result = parseNameFromSearch('José García');
      expect(result).toEqual({ firstName: 'José', lastName: 'García' });
    });

    it('handles emoji in search term', () => {
      const result = parseNameFromSearch('John 🎉 Smith');
      expect(result).toEqual({ firstName: 'John', lastName: '🎉 Smith' });
    });
  });

  describe('type safety', () => {
    it('returns ParsedName type with correct properties', () => {
      const result: ParsedName = parseNameFromSearch('Test');
      expect(result).toHaveProperty('firstName');
      expect(result).toHaveProperty('lastName');
      expect(typeof result.firstName).toBe('string');
      expect(typeof result.lastName).toBe('string');
    });
  });
});
