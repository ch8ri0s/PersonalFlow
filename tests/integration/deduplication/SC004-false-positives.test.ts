/**
 * SC-004 False Positives Integration Test
 *
 * Validates that hash-based deduplication produces zero false positives
 * across 1000+ unique contacts. This ensures the 16-character SHA-256
 * truncation provides sufficient collision resistance.
 *
 * Success Criteria (SC-004):
 * - 0 false positive matches in 1000+ contact dataset
 * - Each unique contact produces a unique hash
 * - No collision between similar but distinct contacts
 *
 * @see specs/009-dedup-improvements/spec.md - SC-004
 * @see specs/009-dedup-improvements/contracts/test-contracts.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  generateDedupeKey,
  generatePrimaryDedupeKey,
  generateDedupeKeys,
} from '../../../src/utils/hashUtils';

describe('SC-004: False Positives Test', () => {
  const CONTACT_COUNT = 1000;
  const uniqueEmails: string[] = [];
  const uniquePhones: string[] = [];
  const uniqueComposites: Array<{ email: string; phone: string }> = [];

  beforeAll(() => {
    // Generate 1000+ unique contact identifiers
    for (let i = 0; i < CONTACT_COUNT; i++) {
      // Generate unique email variations
      uniqueEmails.push(`user${i}@company${i % 100}.com`);
      uniqueEmails.push(`contact.${i}@domain${i % 50}.org`);

      // Generate unique phone variations (US format)
      const areaCode = 200 + (i % 800); // 200-999
      const prefix = 200 + ((i * 7) % 800);
      const line = 1000 + (i % 9000);
      uniquePhones.push(`+1${areaCode}${prefix}${line}`);

      // Generate unique email+phone composites
      uniqueComposites.push({
        email: `user${i}@company${i}.com`,
        phone: `+1${200 + i}5551234`,
      });
    }
  });

  describe('Email Key Collision Resistance', () => {
    it('should produce 0 collisions across 2000 unique emails', () => {
      const hashes = uniqueEmails.map((email) => generateDedupeKey(email));
      const uniqueHashes = new Set(hashes);

      // Each unique email should produce a unique hash
      expect(uniqueHashes.size).toBe(uniqueEmails.length);
    });

    it('should differentiate similar email addresses', () => {
      const similarEmails = [
        'john.doe@company.com',
        'johndoe@company.com',
        'john_doe@company.com',
        'john-doe@company.com',
        'john.doe@company.org',
        'john.doe@companys.com',
      ];

      const hashes = similarEmails.map((email) => generateDedupeKey(email));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(similarEmails.length);
    });

    it('should differentiate emails that differ only in one character', () => {
      const baseEmail = 'testuser@example.com';
      const variations = [
        'testuser@example.com',
        'testuserr@example.com',
        'testuse@example.com',
        'testuser@examplee.com',
        'testuser@exampl.com',
        'aestuser@example.com',
        'testuser@example.co',
      ];

      const hashes = variations.map((email) => generateDedupeKey(email));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(variations.length);
    });
  });

  describe('Phone Key Collision Resistance', () => {
    it('should produce 0 collisions across 1000 unique phones', () => {
      const hashes = uniquePhones.map((phone) => generateDedupeKey(phone));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(uniquePhones.length);
    });

    it('should differentiate phones that differ by one digit', () => {
      const basePhone = '+15551234567';
      const variations = [
        '+15551234567',
        '+15551234568',
        '+15551234566',
        '+15551234577',
        '+15551234467',
        '+15551234667',
        '+15551233567',
        '+15551244567',
        '+15551134567',
        '+15552234567',
        '+15651234567',
        '+16551234567',
      ];

      const hashes = variations.map((phone) => generateDedupeKey(phone));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(variations.length);
    });
  });

  describe('Composite Key Collision Resistance', () => {
    it('should produce 0 collisions across 1000 unique email+phone pairs', () => {
      const hashes = uniqueComposites.map((c) =>
        generatePrimaryDedupeKey(c.email, c.phone)
      );
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(uniqueComposites.length);
    });

    it('should differentiate composites with same email but different phone', () => {
      const email = 'shared@example.com';
      const phones = [
        '+15551234567',
        '+15551234568',
        '+15551234569',
        '+15559876543',
        '+15550000000',
      ];

      const hashes = phones.map((phone) => generatePrimaryDedupeKey(email, phone));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(phones.length);
    });

    it('should differentiate composites with same phone but different email', () => {
      const phone = '+15551234567';
      const emails = [
        'user1@example.com',
        'user2@example.com',
        'user3@example.com',
        'admin@example.com',
        'test@different.org',
      ];

      const hashes = emails.map((email) => generatePrimaryDedupeKey(email, phone));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(emails.length);
    });
  });

  describe('Batch Key Collision Resistance', () => {
    it('should produce unique keys for batch of emails', () => {
      const batchSize = 500;
      const emails = Array.from({ length: batchSize }, (_, i) => `batch${i}@test.com`);

      const hashes = generateDedupeKeys(emails);
      const uniqueHashes = new Set(hashes);

      expect(hashes.length).toBe(batchSize);
      expect(uniqueHashes.size).toBe(batchSize);
    });

    it('should correctly deduplicate identical values in batch', () => {
      const emails = [
        'dup@test.com',
        'unique1@test.com',
        'dup@test.com', // duplicate
        'unique2@test.com',
        'dup@test.com', // duplicate
      ];

      const hashes = generateDedupeKeys(emails);

      expect(hashes.length).toBe(3); // 3 unique values
    });
  });

  describe('Edge Case Collision Resistance', () => {
    it('should not collide on similar-looking domains', () => {
      const domains = [
        'test@example.com',
        'test@examp1e.com', // l -> 1
        'test@exampl3.com', // e -> 3
        'test@examp|e.com', // l -> |
        'test@example.co', // .com -> .co
        'test@examples.com', // example -> examples
      ];

      const hashes = domains.map((d) => generateDedupeKey(d));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(domains.length);
    });

    it('should not collide on international phone formats', () => {
      const phones = [
        '+15551234567',
        '+445551234567',
        '+335551234567',
        '+495551234567',
        '+815551234567',
      ];

      const hashes = phones.map((p) => generateDedupeKey(p));
      const uniqueHashes = new Set(hashes);

      expect(uniqueHashes.size).toBe(phones.length);
    });
  });

  describe('Statistical Collision Analysis', () => {
    it('should have collision probability well below threshold', () => {
      // With 16 hex chars (64 bits), collision probability for n items is ~n²/2^65
      // For 2000 items: (2000)²/2^65 ≈ 1.08e-13 (effectively zero)

      const allHashes = [
        ...uniqueEmails.map((e) => generateDedupeKey(e)),
        ...uniquePhones.map((p) => generateDedupeKey(p)),
      ];

      const uniqueCount = new Set(allHashes).size;
      const collisionCount = allHashes.length - uniqueCount;

      // Zero collisions expected
      expect(collisionCount).toBe(0);
    });
  });
});
