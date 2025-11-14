/**
 * Normalization Utils - Infinite Loop Safeguard Tests (TDD)
 *
 * Tests to verify normalizeCompanyName has safeguard against infinite loops.
 * PROBLEM: do-while loop (lines 165-172) could theoretically run forever
 * if suffix replacement doesn't reduce length but still triggers condition.
 *
 * EXPECTED: Maximum iteration limit prevents infinite loops.
 */

import { describe, it, expect } from 'vitest';
import { normalizeCompanyName } from '../../../src/utils/normalizationUtils';

describe('normalizeCompanyName - Infinite Loop Safeguard (TDD)', () => {
  describe('Iteration limit safeguard', () => {
    it('should terminate after maximum iterations', () => {
      // This tests that we have a safety mechanism
      // Even with malicious input, should not hang
      const maliciousInput = 'A'.repeat(1000) + ' Inc.';

      const start = Date.now();
      const result = normalizeCompanyName(maliciousInput);
      const duration = Date.now() - start;

      // Should complete quickly (< 100ms even with safeguard)
      expect(duration).toBeLessThan(100);
      expect(result).toBeDefined();
    });

    it('should handle normal cases with iteration limit', () => {
      // Normal usage should be unaffected by safeguard
      const result = normalizeCompanyName('Apple Computer Inc. Corp.');
      expect(result).toBe('apple computer');
    });

    it('should handle edge case: many nested suffixes', () => {
      // Pathological case: many suffixes
      const result = normalizeCompanyName(
        'Company Inc. Corp. LLC Ltd. Co. Company Inc.'
      );
      // Should process what it can within iteration limit
      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
    });

    it('should not hang on whitespace-heavy input', () => {
      const input = '   '.repeat(100) + 'Test Inc.' + '   '.repeat(100);

      const start = Date.now();
      const result = normalizeCompanyName(input);
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(100);
      expect(result).toBe('test');
    });

    it('should handle empty string gracefully', () => {
      const result = normalizeCompanyName('');
      expect(result).toBe('');
    });

    it('should handle suffix-only input', () => {
      const result = normalizeCompanyName('Inc.');
      // Note: Regex requires space before suffix, so 'Inc.' stays as 'inc.'
      // This is expected behavior - standalone suffixes without space aren't legal company names
      expect(result).toBe('inc.');
    });

    it('should handle multiple same suffixes', () => {
      const result = normalizeCompanyName('Test Inc. Inc. Inc.');
      // Should eventually strip all suffixes
      expect(result).toBe('test');
    });
  });

  describe('Performance under safeguard', () => {
    it('should process normal company names quickly', () => {
      const testCases = [
        'Apple Inc.',
        'Microsoft Corporation',
        'Google LLC',
        'Amazon.com, Inc.',
        'Meta Platforms, Inc.',
      ];

      const start = Date.now();
      testCases.forEach((name) => normalizeCompanyName(name));
      const duration = Date.now() - start;

      // Should process 5 names in < 50ms
      expect(duration).toBeLessThan(50);
    });

    it('should not degrade with moderate complexity', () => {
      const result = normalizeCompanyName(
        'International Business Machines Corporation'
      );

      expect(result).toBe('international business machines');
    });
  });

  describe('Correctness after safeguard', () => {
    it('should still produce correct results for typical cases', () => {
      expect(normalizeCompanyName('Apple Inc.')).toBe('apple');
      expect(normalizeCompanyName('Microsoft Corporation')).toBe('microsoft');
      expect(normalizeCompanyName('Acme, LLC')).toBe('acme');
      expect(normalizeCompanyName('Test Co.')).toBe('test');
    });

    it('should handle multiple suffixes correctly', () => {
      expect(normalizeCompanyName('Apple Computer Inc. Corp.')).toBe(
        'apple computer'
      );
    });

    it('should preserve company name core', () => {
      expect(normalizeCompanyName('Johnson & Johnson Inc.')).toBe(
        'johnson & johnson'
      );
    });
  });

  describe('Edge cases with safeguard', () => {
    it('should handle very long company names', () => {
      const longName = 'A'.repeat(500) + ' Inc.';
      const result = normalizeCompanyName(longName);

      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
    });

    it('should handle special characters', () => {
      const result = normalizeCompanyName('AT&T Inc.');
      expect(result).toBe('at&t');
    });

    it('should handle unicode characters', () => {
      const result = normalizeCompanyName('Café Inc.');
      expect(result).toBe('café');
    });

    it('should handle mixed case suffixes', () => {
      const result = normalizeCompanyName('Test INC. CORP. llc');
      // Should strip all case variations
      expect(result).toBe('test');
    });
  });
});
