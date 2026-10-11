/**
 * Deduplication Pipeline Integration Tests
 *
 * Integration tests for the parts of the deduplication pipeline backed by
 * live production code:
 * 1. Normalization (Email, Phone, Name)
 * 5. Golden Record Building (field-selection merge)
 *
 * The similarity (Levenshtein/Jaro-Winkler/Phonetic/Exact calculators),
 * composite scoring (`CompositeScorer`/`MatchClassifier`), and clustering
 * (shared `UnionFind`) stages this file used to cover were deleted as dead
 * code: `DeduplicationService`/`ClusteringService` never wired to these
 * modules and used their own inline scoring/clustering instead, so this
 * "6-stage pipeline" only ever exercised itself. See the audit removal for
 * `src/services/kg/workflows/deduplication/{similarity,scoring}` and
 * `clustering/UnionFind.ts`.
 *
 * @module tests/integration/deduplication-pipeline
 * @see FR-021 to FR-040: Deduplication optimization requirements
 */

import { describe, it, expect, beforeEach } from 'vitest';

// Normalization services
import {
  EmailNormalizer,
  PhoneNormalizer,
  NameNormalizer,
} from '../../../../../../src/shared/matching/normalize';

// Merge
import { GoldenRecordBuilder } from '../../../../../../src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder';

// Configuration
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../src/services/kg/workflows/deduplication/config';

describe('Deduplication Pipeline - Integration Tests', () => {
  // Service instances
  let emailNormalizer: EmailNormalizer;
  let phoneNormalizer: PhoneNormalizer;
  let nameNormalizer: NameNormalizer;
  let goldenRecordBuilder: GoldenRecordBuilder;

  beforeEach(() => {
    // Initialize normalization services
    emailNormalizer = new EmailNormalizer();
    phoneNormalizer = new PhoneNormalizer({ defaultCountryCode: '+41' });
    nameNormalizer = new NameNormalizer();

    // Initialize merge service
    goldenRecordBuilder = new GoldenRecordBuilder();
  });

  // ==========================================================================
  // STAGE 1: NORMALIZATION INTEGRATION
  // ==========================================================================

  describe('Stage 1: Normalization Pipeline', () => {
    it('should normalize email, phone, and name together for a contact', () => {
      const rawContact = {
        email: 'John.DOE+work@Gmail.Com',
        phone: '079 123 45 67',
        fullName: 'Dr. Jean-François MÜLLER',
      };

      const normalized = {
        email: emailNormalizer.normalize(rawContact.email),
        phone: phoneNormalizer.normalize(rawContact.phone),
        fullName: nameNormalizer.normalize(rawContact.fullName),
      };

      expect(normalized.email).toBe('john.doe@gmail.com');
      expect(normalized.phone).toBe('+41791234567');
      // Name normalizer preserves hyphens but removes titles, lowercases, and normalizes accents
      expect(normalized.fullName).toBe('jean-francois muller');
    });

    it('should handle missing fields gracefully', () => {
      const rawContact = {
        email: '',
        phone: null as unknown as string,
        fullName: undefined as unknown as string,
      };

      const normalized = {
        email: emailNormalizer.normalize(rawContact.email),
        phone: phoneNormalizer.normalize(rawContact.phone || ''),
        fullName: nameNormalizer.normalize(rawContact.fullName || ''),
      };

      expect(normalized.email).toBe('');
      expect(normalized.phone).toBe('');
      expect(normalized.fullName).toBe('');
    });

    it('should normalize international phone formats consistently', () => {
      const phoneFormats = [
        '+41 79 123 45 67',
        '0041791234567',
        '079 123 45 67',
        '+41-79-123-45-67',
        '(079) 123 45 67',
      ];

      const normalized = phoneFormats.map((p) => phoneNormalizer.normalize(p));

      // All should normalize to the same value
      expect(new Set(normalized).size).toBe(1);
      expect(normalized[0]).toBe('+41791234567');
    });

    it('should strip titles and normalize accents in names', () => {
      const names = [
        'Dr. François Müller',
        'Prof. Francois Mueller',
        'Mr. FRANCOIS MULLER',
        'Mrs. françois müller',
      ];

      const normalized = names.map((n) => nameNormalizer.normalize(n));

      // All should produce similar base names
      expect(normalized[0]).toBe('francois muller');
      expect(normalized[1]).toBe('francois mueller');
      expect(normalized[2]).toBe('francois muller');
      expect(normalized[3]).toBe('francois muller');
    });
  });

  // ==========================================================================
  // STAGE 5: GOLDEN RECORD BUILDING
  // ==========================================================================

  describe('Stage 5: Golden Record Building', () => {
    it('should merge two contacts with field selection', () => {
      const candidates = [
        {
          id: 'contact-1',
          properties: {
            fullName: 'John Smith',
            email: 'john@company.com',
            phone: '+41791234567',
            company: 'Acme Inc',
          },
          source: 'manual' as const,
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            fullName: 'John J. Smith',
            email: 'jsmith@company.com',
            phone: '+41791234567',
            title: 'CEO',
          },
          source: 'import' as const,
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = goldenRecordBuilder.build(candidates);

      expect(result.goldenRecord).toBeDefined();
      expect(result.mergedIds).toHaveLength(2);

      // Should have merged phone (same value)
      expect(result.goldenRecord.properties.phone).toBe('+41791234567');

      // Should have email from first record (manual source has priority)
      expect(result.goldenRecord.properties.email).toBeDefined();

      // Should have title from second record (only source with title)
      expect(result.goldenRecord.properties.title).toBe('CEO');

      // Field sources should be tracked
      expect(result.fieldSources).toBeDefined();
      expect(result.fieldConfidence).toBeDefined();
    });

    it('should prefer more recent values when configured', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          preferRecent: true,
          preferComplete: true,
          sourcePriority: ['import', 'manual', 'api', 'sync'], // Import first to test recency
          preserveHistory: true,
          historyRetentionDays: 90,
        },
      });

      const candidates = [
        {
          id: 'old',
          properties: { title: 'Manager' },
          source: 'manual' as const,
          updatedAt: new Date('2023-01-01'),
        },
        {
          id: 'new',
          properties: { title: 'Director' },
          source: 'import' as const,
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      // With preferRecent: true and the 'new' record being more recent,
      // it gets sorted first, so Director is selected
      expect(result.goldenRecord.properties.title).toBe('Director');
    });

    it('should prefer manual source when configured via sourcePriority', () => {
      const builder = new GoldenRecordBuilder({
        merge: {
          preferRecent: false, // Don't prefer recency
          preferComplete: true,
          sourcePriority: ['manual', 'import', 'api', 'sync'], // Manual first
          preserveHistory: true,
          historyRetentionDays: 90,
        },
      });

      const candidates = [
        {
          id: 'old',
          properties: { title: 'Manager' },
          source: 'manual' as const,
          updatedAt: new Date('2023-01-01'),
        },
        {
          id: 'new',
          properties: { title: 'Director' },
          source: 'import' as const,
          updatedAt: new Date('2024-01-01'),
        },
      ];

      const result = builder.build(candidates);

      // Manual source has higher priority, so Manager is selected
      expect(result.goldenRecord.properties.title).toBe('Manager');
    });

    it('should merge array fields without duplicates', () => {
      const candidates = [
        {
          id: 'contact-1',
          properties: {
            emails: [
              { value: 'john@work.com', isPrimary: true },
              { value: 'john@personal.com' },
            ],
          },
          source: 'manual' as const,
          updatedAt: new Date('2024-01-01'),
        },
        {
          id: 'contact-2',
          properties: {
            emails: [
              { value: 'john@work.com' }, // Duplicate by value
              { value: 'john@other.com' },
            ],
          },
          source: 'import' as const,
          updatedAt: new Date('2024-06-01'),
        },
      ];

      const result = goldenRecordBuilder.build(candidates);

      // Deduplicated: john@work.com, john@personal.com, john@other.com = 3
      expect(result.goldenRecord.properties.emails).toHaveLength(3);
    });
  });

  // ==========================================================================
  // CONFIGURATION VALIDATION
  // ==========================================================================

  describe('Configuration Validation', () => {
    it('should use default configuration values', () => {
      expect(DEFAULT_DEDUP_CONFIG.thresholds.autoMerge).toBe(0.93);
      expect(DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold).toBe(0.65);
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.email).toBe(0.35);
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.phone).toBe(0.25);
    });
  });
});
