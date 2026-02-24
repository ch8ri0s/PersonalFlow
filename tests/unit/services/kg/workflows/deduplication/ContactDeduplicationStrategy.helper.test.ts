/**
 * Contact Deduplication Strategy - Helper Method Tests (TDD)
 *
 * Tests for normalizeField helper method to eliminate code duplication
 * These tests are written BEFORE implementation to follow TDD methodology
 */

import { describe, it, expect } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';

describe('ContactDeduplicationStrategy - normalizeField helper', () => {
  const strategy = new ContactDeduplicationStrategy();

  // Access private method for testing
  // @ts-expect-error - Accessing private method for unit testing
  const normalizeField = strategy.normalizeField?.bind(strategy);

  describe('Null and undefined handling', () => {
    it('should return undefined for null value', () => {
      const result = normalizeField(null, (v: string) => v.toLowerCase());
      expect(result).toBeUndefined();
    });

    it('should return undefined for undefined value', () => {
      const result = normalizeField(undefined, (v: string) => v.toLowerCase());
      expect(result).toBeUndefined();
    });
  });

  describe('Empty string handling', () => {
    it('should preserve empty string', () => {
      const result = normalizeField('', (v: string) => v.toLowerCase());
      expect(result).toBe('');
    });

    it('should not call normalizer for empty string', () => {
      let called = false;
      normalizeField('', () => {
        called = true;
        return 'should not happen';
      });
      expect(called).toBe(false);
    });
  });

  describe('Value normalization', () => {
    it('should apply lowercase normalizer', () => {
      const result = normalizeField('HELLO', (v: string) => v.toLowerCase());
      expect(result).toBe('hello');
    });

    it('should apply custom normalizer function', () => {
      const normalizer = (v: string) => v.toUpperCase().trim();
      const result = normalizeField('  hello  ', normalizer);
      expect(result).toBe('HELLO');
    });

    it('should handle complex normalizer (phone)', () => {
      const phoneNormalizer = (v: string) => v.replace(/\D/g, '');
      const result = normalizeField('+1 (555) 123-4567', phoneNormalizer);
      expect(result).toBe('15551234567');
    });
  });

  describe('Type safety', () => {
    it('should handle non-string values gracefully', () => {
      // If normalizer expects string, it should work with toString
      const result = normalizeField(123 as any, (v: string) =>
        String(v).toLowerCase()
      );
      expect(result).toBe('123');
    });

    it('should work with boolean values', () => {
      const result = normalizeField(true as any, (v: string) =>
        String(v).toUpperCase()
      );
      expect(result).toBe('TRUE');
    });
  });

  describe('Edge cases', () => {
    it('should handle normalizer that returns empty string', () => {
      const result = normalizeField('  ', (v: string) => v.trim());
      expect(result).toBe('');
    });

    it('should handle normalizer that throws error', () => {
      const badNormalizer = () => {
        throw new Error('Normalizer error');
      };
      expect(() => normalizeField('value', badNormalizer)).toThrow(
        'Normalizer error'
      );
    });

    it('should handle whitespace-only strings', () => {
      const result = normalizeField('   ', (v: string) => v.toLowerCase());
      expect(result).toBe('   ');
    });

    it('should handle unicode characters', () => {
      const result = normalizeField('Café Münchën', (v: string) =>
        v.toLowerCase()
      );
      expect(result).toBe('café münchën');
    });
  });

  describe('Real-world normalizers', () => {
    it('should work with email normalizer', () => {
      const emailNormalizer = (v: string) => v.toLowerCase().trim();
      const result = normalizeField(
        '  John.Doe@EXAMPLE.COM  ',
        emailNormalizer
      );
      expect(result).toBe('john.doe@example.com');
    });

    it('should work with name normalizer', () => {
      const nameNormalizer = (v: string) => v.trim().toLowerCase();
      const result = normalizeField('  John DOE  ', nameNormalizer);
      expect(result).toBe('john doe');
    });

    it('should handle identity normalizer (no-op)', () => {
      const identity = (v: string) => v;
      const result = normalizeField('unchanged', identity);
      expect(result).toBe('unchanged');
    });
  });
});
