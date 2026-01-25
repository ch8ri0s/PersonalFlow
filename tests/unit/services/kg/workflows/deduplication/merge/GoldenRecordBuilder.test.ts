/**
 * GoldenRecordBuilder Unit Tests
 *
 * Tests for the golden record creation strategy used during merge operations.
 *
 * @see FR-035: Golden record creation with configurable precedence rules
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  GoldenRecordBuilder,
  type MergeCandidate,
  type MergeResult,
} from '../../../../../../../src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../../src/services/kg/workflows/deduplication/config';

describe('GoldenRecordBuilder', () => {
  let builder: GoldenRecordBuilder;

  beforeEach(() => {
    builder = new GoldenRecordBuilder();
  });

  describe('Basic Merge Operations', () => {
    it('should merge two simple records', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John', lastName: 'Smith' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            firstName: 'John',
            lastName: 'Smith',
            phone: '+41791234567',
          },
          source: 'import',
          updatedAt: new Date('2024-01-02'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord).toBeDefined();
      expect(result.mergedIds).toEqual(['contact-1', 'contact-2']);
      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.lastName).toBe('Smith');
      expect(result.goldenRecord.properties.phone).toBe('+41791234567');
    });

    it('should handle single record (no merge needed)', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John', lastName: 'Smith' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties).toEqual(candidates[0].properties);
      expect(result.mergedIds).toEqual(['contact-1']);
    });

    it('should return empty result for no candidates', () => {
      const result = builder.build([]);

      expect(result.goldenRecord.properties).toEqual({});
      expect(result.mergedIds).toEqual([]);
    });
  });

  describe('Recency Preference (preferRecent)', () => {
    it('should prefer more recent values when preferRecent is true', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'Johnny', email: 'old@example.com' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John', email: 'new@example.com' },
          source: 'manual',
          updatedAt: new Date('2024-06-01'), // More recent
        },
      ];

      const result = builder.build(candidates);

      // More recent value wins
      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.email).toBe('new@example.com');
    });

    it('should handle records with same timestamp', () => {
      const sameDate = new Date('2024-01-01');
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John' },
          source: 'manual',
          updatedAt: sameDate,
        },
        {
          id: 'contact-2',
          properties: { firstName: 'Johnny' },
          source: 'import',
          updatedAt: sameDate,
        },
      ];

      const result = builder.build(candidates);

      // Should fall back to source priority when timestamps are equal
      expect(result.goldenRecord.properties.firstName).toBeDefined();
    });
  });

  describe('Completeness Preference (preferComplete)', () => {
    it('should prefer non-null values over null', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John', phone: null },
          source: 'manual',
          updatedAt: new Date('2024-06-01'), // More recent but phone is null
        },
        {
          id: 'contact-2',
          properties: { firstName: null, phone: '+41791234567' },
          source: 'import',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.phone).toBe('+41791234567');
    });

    it('should prefer non-empty string over empty string', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: '', lastName: 'Smith' },
          source: 'manual',
          updatedAt: new Date('2024-06-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John', lastName: '' },
          source: 'import',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.lastName).toBe('Smith');
    });

    it('should prefer non-empty array over empty array', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { emails: [] },
          source: 'manual',
          updatedAt: new Date('2024-06-01'),
        },
        {
          id: 'contact-2',
          properties: { emails: ['john@example.com'] },
          source: 'import',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.emails).toEqual([
        'john@example.com',
      ]);
    });
  });

  describe('Source Priority', () => {
    it('should prefer manual over import when values conflict', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          ...DEFAULT_DEDUP_CONFIG.merge,
          preferRecent: false, // Disable recency to test source priority
        },
      });

      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John-Manual' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John-Import' },
          source: 'import',
          updatedAt: new Date('2024-06-01'), // More recent but lower source priority
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John-Manual');
    });

    it('should prefer import over api when values conflict', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          ...DEFAULT_DEDUP_CONFIG.merge,
          preferRecent: false,
        },
      });

      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John-API' },
          source: 'api',
          updatedAt: new Date('2024-06-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John-Import' },
          source: 'import',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John-Import');
    });

    it('should use custom source priority order', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          ...DEFAULT_DEDUP_CONFIG.merge,
          preferRecent: false,
          sourcePriority: ['api', 'import', 'manual'], // Reversed priority
        },
      });

      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John-Manual' },
          source: 'manual',
          updatedAt: new Date('2024-06-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John-API' },
          source: 'api',
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John-API');
    });
  });

  describe('Array Merging', () => {
    it('should merge arrays and deduplicate', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { emails: ['john@work.com', 'john@gmail.com'] },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { emails: ['john@gmail.com', 'john@personal.com'] },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      const emails = result.goldenRecord.properties.emails as string[];
      expect(emails).toContain('john@work.com');
      expect(emails).toContain('john@gmail.com');
      expect(emails).toContain('john@personal.com');
      expect(emails.length).toBe(3); // No duplicates
    });

    it('should merge object arrays by matching key', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: {
            phones: [
              { value: '+41791234567', type: 'mobile' },
              { value: '+41441234567', type: 'work' },
            ],
          },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            phones: [
              { value: '+41791234567', type: 'mobile', isPrimary: true },
              { value: '+41311234567', type: 'home' },
            ],
          },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      const phones = result.goldenRecord.properties.phones as Array<{
        value: string;
        type: string;
        isPrimary?: boolean;
      }>;

      // Should have 3 unique phones
      expect(phones.length).toBe(3);

      // The +41791234567 should have isPrimary merged from second record
      const mobile = phones.find((p) => p.value === '+41791234567');
      expect(mobile?.isPrimary).toBe(true);
    });
  });

  describe('Merge History', () => {
    it('should track field sources in merge result', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { lastName: 'Smith' },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.fieldSources).toBeDefined();
      expect(result.fieldSources.firstName).toBe('contact-1');
      expect(result.fieldSources.lastName).toBe('contact-2');
    });

    it('should track confidence for each field', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John', lastName: 'Smith' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John', lastName: 'Smyth' },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      // firstName should have high confidence (same value)
      // lastName should have lower confidence (different values)
      expect(result.fieldConfidence).toBeDefined();
      expect(result.fieldConfidence.firstName).toBe(1.0); // Identical
      expect(result.fieldConfidence.lastName).toBeLessThan(1.0); // Conflict
    });
  });

  describe('Multi-Record Merge', () => {
    it('should merge 3+ records correctly', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { lastName: 'Smith', phone: '+41791234567' },
          source: 'import',
          updatedAt: new Date('2024-03-01'),
        },
        {
          id: 'contact-3',
          properties: { email: 'john@example.com', company: 'Acme Corp' },
          source: 'api',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.mergedIds).toHaveLength(3);
      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.lastName).toBe('Smith');
      expect(result.goldenRecord.properties.phone).toBe('+41791234567');
      expect(result.goldenRecord.properties.email).toBe('john@example.com');
      expect(result.goldenRecord.properties.company).toBe('Acme Corp');
    });

    it('should respect cluster size limit', () => {
      const candidates: MergeCandidate[] = Array.from(
        { length: 15 },
        (_, i) => ({
          id: `contact-${i}`,
          properties: { firstName: `Name${i}` },
          source: 'import' as const,
          updatedAt: new Date(`2024-01-${i + 1}`),
        })
      );

      // Default max is 10
      expect(() => builder.build(candidates)).toThrow(
        /exceeds maximum cluster size/i
      );
    });
  });

  describe('Field-Specific Merge Rules', () => {
    it('should preserve primary designation for emails', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: {
            emails: [{ value: 'john@work.com', isPrimary: true }],
          },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            emails: [{ value: 'john@personal.com', isPrimary: true }],
          },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      const emails = result.goldenRecord.properties.emails as Array<{
        value: string;
        isPrimary?: boolean;
      }>;

      // Only one should be primary (most recent)
      const primaryCount = emails.filter((e) => e.isPrimary).length;
      expect(primaryCount).toBe(1);
    });

    it('should handle nested object properties', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: {
            address: { street: '123 Main St', city: 'Zurich' },
          },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            address: { city: 'Zürich', country: 'Switzerland' },
          },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      const address = result.goldenRecord.properties.address as Record<
        string,
        string
      >;
      expect(address.street).toBe('123 Main St');
      expect(address.country).toBe('Switzerland');
      // City should be from more recent (Zürich)
      expect(address.city).toBe('Zürich');
    });
  });

  describe('Configuration Options', () => {
    it('should disable recency preference', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          ...DEFAULT_DEDUP_CONFIG.merge,
          preferRecent: false,
          preferComplete: false,
        },
      });

      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John-Old' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'John-New' },
          source: 'api', // Lower priority than manual
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      // Should use source priority since recency is disabled
      expect(result.goldenRecord.properties.firstName).toBe('John-Old');
    });

    it('should disable completeness preference', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          ...DEFAULT_DEDUP_CONFIG.merge,
          preferRecent: true,
          preferComplete: false,
        },
      });

      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John', phone: '+41791234567' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { firstName: 'Johnny', phone: null },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      // More recent wins even if null (completeness disabled)
      expect(result.goldenRecord.properties.phone).toBeNull();
    });
  });

  describe('Edge Cases', () => {
    it('should handle undefined properties', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { lastName: 'Smith' },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.properties.firstName).toBe('John');
      expect(result.goldenRecord.properties.lastName).toBe('Smith');
    });

    it('should handle boolean false values correctly', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { isVip: true },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { isVip: false },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      // More recent value (false) should win
      expect(result.goldenRecord.properties.isVip).toBe(false);
    });

    it('should handle numeric zero values correctly', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { score: 100 },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { score: 0 },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      // More recent value (0) should win
      expect(result.goldenRecord.properties.score).toBe(0);
    });

    it('should generate a new ID for the golden record', () => {
      const candidates: MergeCandidate[] = [
        {
          id: 'contact-1',
          properties: { firstName: 'John' },
          source: 'manual',
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: { lastName: 'Smith' },
          source: 'import',
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = builder.build(candidates);

      expect(result.goldenRecord.id).toBeDefined();
      expect(result.goldenRecord.id).not.toBe('contact-1');
      expect(result.goldenRecord.id).not.toBe('contact-2');
    });
  });
});
