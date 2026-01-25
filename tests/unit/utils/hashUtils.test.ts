/**
 * Hash Utils Unit Tests
 *
 * Tests for SHA-256 hash generation utilities used in deduplication.
 * Validates:
 * - FR-001: 16-character hex output
 * - FR-002: Consistent hashing (same input = same output)
 * - FR-003: Empty/whitespace handling
 * - FR-004: Composite key generation
 *
 * @see specs/009-dedup-improvements/contracts/hash-utils.ts
 * @see specs/009-dedup-improvements/contracts/test-contracts.ts
 */

import { describe, it, expect } from 'vitest';
import {
  generateDedupeKey,
  generatePrimaryDedupeKey,
  generateDedupeKeys,
  isValidDedupeKey,
  areValidDedupeKeys,
} from '../../../src/utils/hashUtils';

describe('hashUtils', () => {
  // ==========================================================================
  // T008: Unit tests for generateDedupeKey()
  // ==========================================================================

  describe('generateDedupeKey()', () => {
    it('should generate 16-character hex string for valid input (FR-001)', () => {
      const result = generateDedupeKey('test@example.com');

      expect(result).toHaveLength(16);
      expect(result).toMatch(/^[a-f0-9]{16}$/);
    });

    it('should generate same hash for same input (FR-002: deterministic)', () => {
      const input = 'john@example.com';

      const result1 = generateDedupeKey(input);
      const result2 = generateDedupeKey(input);
      const result3 = generateDedupeKey(input);

      expect(result1).toBe(result2);
      expect(result2).toBe(result3);
    });

    it('should generate different hashes for different inputs', () => {
      const hash1 = generateDedupeKey('john@example.com');
      const hash2 = generateDedupeKey('jane@example.com');
      const hash3 = generateDedupeKey('bob@company.com');

      expect(hash1).not.toBe(hash2);
      expect(hash2).not.toBe(hash3);
      expect(hash1).not.toBe(hash3);
    });

    it('should return empty string for empty input (FR-003)', () => {
      expect(generateDedupeKey('')).toBe('');
    });

    it('should return empty string for null/undefined input', () => {
      expect(generateDedupeKey(null as any)).toBe('');
      expect(generateDedupeKey(undefined as any)).toBe('');
    });

    it('should return empty string for whitespace-only input (FR-003)', () => {
      expect(generateDedupeKey('   ')).toBe('');
      expect(generateDedupeKey('\t')).toBe('');
      expect(generateDedupeKey('\n')).toBe('');
      expect(generateDedupeKey('  \t  \n  ')).toBe('');
    });

    it('should trim input before hashing', () => {
      const core = 'test@example.com';
      const trimmed = generateDedupeKey(core);
      const withSpaces = generateDedupeKey(`  ${core}  `);
      const withTabs = generateDedupeKey(`\t${core}\t`);

      expect(trimmed).toBe(withSpaces);
      expect(trimmed).toBe(withTabs);
    });

    it('should handle special characters', () => {
      const result = generateDedupeKey('test+tag@example.com');

      expect(result).toHaveLength(16);
      expect(result).toMatch(/^[a-f0-9]{16}$/);
    });

    it('should handle unicode characters', () => {
      const result = generateDedupeKey('用户@example.com');

      expect(result).toHaveLength(16);
      expect(result).toMatch(/^[a-f0-9]{16}$/);
    });

    it('should handle very long inputs', () => {
      const longInput = 'a'.repeat(10000);
      const result = generateDedupeKey(longInput);

      expect(result).toHaveLength(16);
      expect(result).toMatch(/^[a-f0-9]{16}$/);
    });
  });

  // ==========================================================================
  // T009: Unit tests for generatePrimaryDedupeKey()
  // ==========================================================================

  describe('generatePrimaryDedupeKey()', () => {
    it('should generate 16-character hex for email+phone composite (FR-004)', () => {
      const result = generatePrimaryDedupeKey('john@example.com', '+15551234567');

      expect(result).toHaveLength(16);
      expect(result).toMatch(/^[a-f0-9]{16}$/);
    });

    it('should return empty string when email is missing', () => {
      expect(generatePrimaryDedupeKey('', '+15551234567')).toBe('');
      expect(generatePrimaryDedupeKey(null as any, '+15551234567')).toBe('');
      expect(generatePrimaryDedupeKey(undefined as any, '+15551234567')).toBe('');
    });

    it('should return empty string when phone is missing', () => {
      expect(generatePrimaryDedupeKey('john@example.com', '')).toBe('');
      expect(generatePrimaryDedupeKey('john@example.com', null as any)).toBe('');
      expect(generatePrimaryDedupeKey('john@example.com', undefined as any)).toBe('');
    });

    it('should return empty string when both are missing', () => {
      expect(generatePrimaryDedupeKey('', '')).toBe('');
    });

    it('should generate same hash for same email+phone combination (deterministic)', () => {
      const email = 'john@example.com';
      const phone = '+15551234567';

      const result1 = generatePrimaryDedupeKey(email, phone);
      const result2 = generatePrimaryDedupeKey(email, phone);

      expect(result1).toBe(result2);
    });

    it('should generate different hashes when email differs', () => {
      const phone = '+15551234567';

      const hash1 = generatePrimaryDedupeKey('john@example.com', phone);
      const hash2 = generatePrimaryDedupeKey('jane@example.com', phone);

      expect(hash1).not.toBe(hash2);
    });

    it('should generate different hashes when phone differs', () => {
      const email = 'john@example.com';

      const hash1 = generatePrimaryDedupeKey(email, '+15551234567');
      const hash2 = generatePrimaryDedupeKey(email, '+15559876543');

      expect(hash1).not.toBe(hash2);
    });

    it('should trim email and phone before hashing', () => {
      const hash1 = generatePrimaryDedupeKey('john@example.com', '+15551234567');
      const hash2 = generatePrimaryDedupeKey('  john@example.com  ', '  +15551234567  ');

      expect(hash1).toBe(hash2);
    });

    it('should return empty string for whitespace-only inputs', () => {
      expect(generatePrimaryDedupeKey('   ', '+15551234567')).toBe('');
      expect(generatePrimaryDedupeKey('john@example.com', '   ')).toBe('');
    });
  });

  // ==========================================================================
  // T010: Unit tests for generateDedupeKeys() (batch)
  // ==========================================================================

  describe('generateDedupeKeys()', () => {
    it('should generate array of hashes for array of values', () => {
      const values = ['email1@example.com', 'email2@example.com', 'email3@example.com'];
      const result = generateDedupeKeys(values);

      expect(result).toHaveLength(3);
      result.forEach((hash) => {
        expect(hash).toHaveLength(16);
        expect(hash).toMatch(/^[a-f0-9]{16}$/);
      });
    });

    it('should return empty array for empty input', () => {
      expect(generateDedupeKeys([])).toEqual([]);
    });

    it('should return empty array for non-array input', () => {
      expect(generateDedupeKeys(null as any)).toEqual([]);
      expect(generateDedupeKeys(undefined as any)).toEqual([]);
      expect(generateDedupeKeys('string' as any)).toEqual([]);
    });

    it('should filter out empty values', () => {
      const values = ['email1@example.com', '', '   ', 'email2@example.com'];
      const result = generateDedupeKeys(values);

      expect(result).toHaveLength(2);
    });

    it('should deduplicate hashes from same normalized values', () => {
      // Same value repeated
      const values = ['john@example.com', 'john@example.com', 'john@example.com'];
      const result = generateDedupeKeys(values);

      expect(result).toHaveLength(1);
    });

    it('should preserve unique hashes', () => {
      const values = [
        'john@example.com',
        'jane@example.com',
        'bob@example.com',
      ];
      const result = generateDedupeKeys(values);

      expect(result).toHaveLength(3);
      const uniqueHashes = new Set(result);
      expect(uniqueHashes.size).toBe(3);
    });

    it('should handle mixed valid and invalid inputs', () => {
      const values = ['valid@email.com', '', null as any, 'another@email.com', undefined as any];
      const result = generateDedupeKeys(values);

      expect(result).toHaveLength(2);
    });
  });

  // ==========================================================================
  // T011: Unit tests for isValidDedupeKey()
  // ==========================================================================

  describe('isValidDedupeKey()', () => {
    it('should return true for valid 16-char hex string', () => {
      expect(isValidDedupeKey('a1b2c3d4e5f6a7b8')).toBe(true);
      expect(isValidDedupeKey('0000000000000000')).toBe(true);
      expect(isValidDedupeKey('ffffffffffffffff')).toBe(true);
    });

    it('should return false for uppercase hex', () => {
      expect(isValidDedupeKey('A1B2C3D4E5F6A7B8')).toBe(false);
      expect(isValidDedupeKey('a1b2c3d4E5F6A7B8')).toBe(false);
    });

    it('should return false for wrong length', () => {
      expect(isValidDedupeKey('a1b2c3d4e5f6a7b')).toBe(false); // 15 chars
      expect(isValidDedupeKey('a1b2c3d4e5f6a7b89')).toBe(false); // 17 chars
      expect(isValidDedupeKey('')).toBe(false);
    });

    it('should return false for non-hex characters', () => {
      expect(isValidDedupeKey('a1b2c3d4e5f6g7h8')).toBe(false); // g and h
      expect(isValidDedupeKey('a1b2c3d4e5f6a7b!')).toBe(false); // special char
    });

    it('should return false for null/undefined', () => {
      expect(isValidDedupeKey(null as any)).toBe(false);
      expect(isValidDedupeKey(undefined as any)).toBe(false);
    });

    it('should return false for non-string types', () => {
      expect(isValidDedupeKey(123 as any)).toBe(false);
      expect(isValidDedupeKey({} as any)).toBe(false);
      expect(isValidDedupeKey([] as any)).toBe(false);
    });
  });

  // ==========================================================================
  // T012: Unit tests for areValidDedupeKeys()
  // ==========================================================================

  describe('areValidDedupeKeys()', () => {
    it('should return true for array of valid keys', () => {
      const keys = [
        'a1b2c3d4e5f6a7b8',
        'b2c3d4e5f6a7b8c9',
        'c3d4e5f6a7b8c9d0',
      ];
      expect(areValidDedupeKeys(keys)).toBe(true);
    });

    it('should return true for empty array', () => {
      expect(areValidDedupeKeys([])).toBe(true);
    });

    it('should return false if any key is invalid', () => {
      const keys = [
        'a1b2c3d4e5f6a7b8',
        'invalid',
        'c3d4e5f6a7b8c9d0',
      ];
      expect(areValidDedupeKeys(keys)).toBe(false);
    });

    it('should return false for non-array input', () => {
      expect(areValidDedupeKeys(null as any)).toBe(false);
      expect(areValidDedupeKeys(undefined as any)).toBe(false);
      expect(areValidDedupeKeys('string' as any)).toBe(false);
    });
  });

  // ==========================================================================
  // T013-T014: Hash collision and edge case tests
  // ==========================================================================

  describe('Hash collision resistance', () => {
    it('should produce unique hashes for similar but different inputs', () => {
      const inputs = [
        'john@example.com',
        'john@example.org',
        'john@examples.com',
        'johna@example.com',
        'ajohn@example.com',
      ];

      const hashes = inputs.map(generateDedupeKey);
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(inputs.length);
    });

    it('should produce different hashes for case variations (if input is case-sensitive)', () => {
      // Note: actual normalization happens elsewhere, this tests raw hash behavior
      const hash1 = generateDedupeKey('JOHN@EXAMPLE.COM');
      const hash2 = generateDedupeKey('john@example.com');

      // Without normalization, different cases = different hashes
      expect(hash1).not.toBe(hash2);
    });

    it('should handle boundary delimiter collision attempts', () => {
      // Test delimiter handling in composite keys
      // The composite format is: email|phone, so these should differ
      const hash1 = generatePrimaryDedupeKey('a@example.com', '+15551234567');
      const hash2 = generatePrimaryDedupeKey('b@example.com', '+15551234567');

      // Different emails = different hashes
      expect(hash1).not.toBe(hash2);

      // Same email+phone = same hash
      const hash3 = generatePrimaryDedupeKey('a@example.com', '+15551234567');
      expect(hash1).toBe(hash3);
    });
  });

  // ==========================================================================
  // Integration with actual SHA-256 output verification
  // ==========================================================================

  describe('SHA-256 output verification', () => {
    it('should produce consistent SHA-256 truncated output', () => {
      // Known SHA-256 of "test" is "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
      // First 16 chars: "9f86d081884c7d65"
      const result = generateDedupeKey('test');
      expect(result).toBe('9f86d081884c7d65');
    });

    it('should produce correct hash for empty trimmed input', () => {
      // Whitespace-only should return empty, not hash of whitespace
      expect(generateDedupeKey('  ')).toBe('');
    });
  });
});
