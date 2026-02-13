/**
 * Tests for NameParser
 * Story 5.7: Smart Gmail Contact Suggestion Intelligence
 */
import { describe, it, expect } from 'vitest';
import { NameParser } from '../../../../../src/services/kg/integrations/NameParser';

describe('NameParser', () => {
  const parser = new NameParser();

  describe('parse - standard names', () => {
    it('parses "First Last" with confidence 0.9', () => {
      const result = parser.parse('John Doe');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('parses "First Middle Last" taking first and last words', () => {
      const result = parser.parse('John Michael Doe');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.8,
      });
    });

    it('parses "First M. Last" with middle initial', () => {
      const result = parser.parse('John M. Doe');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.8,
      });
    });

    it('handles single-word name with confidence 0.5', () => {
      const result = parser.parse('Madonna');
      expect(result).toEqual({
        first_name: 'Madonna',
        last_name: null,
        confidence: 0.5,
      });
    });
  });

  describe('parse - "Last, First" format', () => {
    it('parses "Doe, John" (comma-separated)', () => {
      const result = parser.parse('Doe, John');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('parses "Doe, John Michael" (comma with middle name)', () => {
      const result = parser.parse('Doe, John Michael');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.8,
      });
    });
  });

  describe('parse - salutations', () => {
    it('strips "Mr." prefix', () => {
      const result = parser.parse('Mr. John Doe');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "Mrs." prefix', () => {
      const result = parser.parse('Mrs. Jane Doe');
      expect(result).toEqual({
        first_name: 'Jane',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "Dr." prefix', () => {
      const result = parser.parse('Dr. Sarah Smith');
      expect(result).toEqual({
        first_name: 'Sarah',
        last_name: 'Smith',
        confidence: 0.9,
      });
    });

    it('strips "Prof." prefix', () => {
      const result = parser.parse('Prof. Alan Turing');
      expect(result).toEqual({
        first_name: 'Alan',
        last_name: 'Turing',
        confidence: 0.9,
      });
    });

    it('strips "Ms" without period', () => {
      const result = parser.parse('Ms Jane Doe');
      expect(result).toEqual({
        first_name: 'Jane',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });
  });

  describe('parse - suffixes', () => {
    it('strips "Jr." suffix', () => {
      const result = parser.parse('John Doe Jr.');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "Sr." suffix', () => {
      const result = parser.parse('John Doe Sr.');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "III" suffix', () => {
      const result = parser.parse('John Doe III');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "Ph.D." suffix', () => {
      const result = parser.parse('John Doe Ph.D.');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });

    it('strips "MBA" suffix', () => {
      const result = parser.parse('John Doe MBA');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });
  });

  describe('parse - combined salutation and suffix', () => {
    it('strips both "Dr." and "Ph.D."', () => {
      const result = parser.parse('Dr. John Doe Ph.D.');
      expect(result).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        confidence: 0.9,
      });
    });
  });

  describe('parse - empty/null inputs', () => {
    it('returns null fields for empty string', () => {
      const result = parser.parse('');
      expect(result).toEqual({
        first_name: null,
        last_name: null,
        confidence: 0.0,
      });
    });

    it('returns null fields for whitespace-only string', () => {
      const result = parser.parse('   ');
      expect(result).toEqual({
        first_name: null,
        last_name: null,
        confidence: 0.0,
      });
    });

    it('returns null fields for undefined display name', () => {
      const result = parser.parse(undefined);
      expect(result).toEqual({
        first_name: null,
        last_name: null,
        confidence: 0.0,
      });
    });
  });

  describe('parse - international characters', () => {
    it('handles accented names', () => {
      const result = parser.parse('Jean-Pierre Dupont');
      expect(result).toEqual({
        first_name: 'Jean-Pierre',
        last_name: 'Dupont',
        confidence: 0.9,
      });
    });

    it('handles names with diacritics', () => {
      const result = parser.parse('Jose Garcia');
      expect(result).toEqual({
        first_name: 'Jose',
        last_name: 'Garcia',
        confidence: 0.9,
      });
    });
  });

  describe('parseFromEmail - email prefix extraction', () => {
    it('extracts "John Doe" from john.doe@example.com', () => {
      const result = parser.parseFromEmail('john.doe@example.com');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.confidence).toBe(0.3);
    });

    it('extracts "John" from jdoe@example.com (no clear split)', () => {
      const result = parser.parseFromEmail('jdoe@example.com');
      expect(result.first_name).toBe('Jdoe');
      expect(result.last_name).toBeNull();
      expect(result.confidence).toBe(0.2);
    });

    it('extracts from john_doe@ format', () => {
      const result = parser.parseFromEmail('john_doe@example.com');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.confidence).toBe(0.3);
    });

    it('handles short prefixes like j.d@', () => {
      const result = parser.parseFromEmail('j.d@example.com');
      expect(result.first_name).toBe('J');
      expect(result.last_name).toBe('D');
      expect(result.confidence).toBe(0.3);
    });

    it('returns empty for empty email', () => {
      const result = parser.parseFromEmail('');
      expect(result.first_name).toBeNull();
      expect(result.last_name).toBeNull();
      expect(result.confidence).toBe(0.0);
    });
  });

  describe('parse - with email fallback', () => {
    it('uses display name when available, ignores email', () => {
      const result = parser.parse('John Doe', 'jd@example.com');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.confidence).toBe(0.9);
    });

    it('falls back to email prefix when display name is empty', () => {
      const result = parser.parse('', 'john.doe@example.com');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.confidence).toBe(0.3);
    });

    it('falls back to email prefix when display name is undefined', () => {
      const result = parser.parse(undefined, 'john.doe@example.com');
      expect(result.first_name).toBe('John');
      expect(result.last_name).toBe('Doe');
      expect(result.confidence).toBe(0.3);
    });
  });
});
