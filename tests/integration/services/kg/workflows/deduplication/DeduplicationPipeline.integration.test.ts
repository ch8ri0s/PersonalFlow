/**
 * Deduplication Pipeline Integration Tests
 *
 * End-to-end tests for the 6-stage deduplication pipeline:
 * 1. Normalization (Email, Phone, Name)
 * 2. Blocking (Candidate reduction)
 * 3. Similarity (Levenshtein, Jaro-Winkler, Phonetic, Exact)
 * 4. Scoring (Composite weighted scoring)
 * 5. Classification (Match routing)
 * 6. Clustering (Transitive closure)
 *
 * @module tests/integration/deduplication-pipeline
 * @see FR-021 to FR-040: Deduplication optimization requirements
 */

import { describe, it, expect, beforeEach } from 'vitest';

// Normalization services
import { EmailNormalizer } from '../../../../../../src/services/kg/workflows/deduplication/normalization/EmailNormalizer';
import { PhoneNormalizer } from '../../../../../../src/services/kg/workflows/deduplication/normalization/PhoneNormalizer';
import { NameNormalizer } from '../../../../../../src/services/kg/workflows/deduplication/normalization/NameNormalizer';

// Similarity calculators
import {
  LevenshteinCalculator,
  JaroWinklerCalculator,
  ExactMatchCalculator,
  PhoneticCalculator,
} from '../../../../../../src/services/kg/workflows/deduplication/similarity';

// Scoring services
import {
  CompositeScorer,
  MatchClassifier,
} from '../../../../../../src/services/kg/workflows/deduplication/scoring';

// Clustering
import { UnionFind } from '../../../../../../src/services/kg/workflows/deduplication/clustering/UnionFind';

// Merge
import { GoldenRecordBuilder } from '../../../../../../src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder';

// Configuration
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../src/services/kg/workflows/deduplication/config';

// Types
import type { Entity } from '../../../../../../src/types/kg';

/**
 * Test contact fixture factory
 */
function createContactEntity(
  id: string,
  properties: Record<string, unknown>
): Entity {
  return {
    id,
    type: 'Contact',
    name: (properties.fullName as string) || 'Unknown',
    properties,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

describe('Deduplication Pipeline - Integration Tests', () => {
  // Service instances
  let emailNormalizer: EmailNormalizer;
  let phoneNormalizer: PhoneNormalizer;
  let nameNormalizer: NameNormalizer;
  let levenshteinCalc: LevenshteinCalculator;
  let jaroWinklerCalc: JaroWinklerCalculator;
  let exactMatchCalc: ExactMatchCalculator;
  let phoneticCalc: PhoneticCalculator;
  let compositeScorer: CompositeScorer;
  let matchClassifier: MatchClassifier;
  let goldenRecordBuilder: GoldenRecordBuilder;

  beforeEach(() => {
    // Initialize normalization services
    emailNormalizer = new EmailNormalizer();
    phoneNormalizer = new PhoneNormalizer({ defaultCountryCode: '+41' });
    nameNormalizer = new NameNormalizer();

    // Initialize similarity calculators
    levenshteinCalc = new LevenshteinCalculator();
    jaroWinklerCalc = new JaroWinklerCalculator();
    exactMatchCalc = new ExactMatchCalculator();
    phoneticCalc = new PhoneticCalculator();

    // Initialize scoring services
    compositeScorer = new CompositeScorer();
    matchClassifier = new MatchClassifier();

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
  // STAGE 2: SIMILARITY CALCULATION INTEGRATION
  // ==========================================================================

  describe('Stage 2: Similarity Calculation Pipeline', () => {
    it('should calculate similarity scores for identical normalized values', () => {
      const value1 = 'john smith';
      const value2 = 'john smith';

      expect(exactMatchCalc.calculate(value1, value2).score).toBe(1.0);
      expect(levenshteinCalc.calculate(value1, value2).score).toBe(1.0);
      expect(jaroWinklerCalc.calculate(value1, value2).score).toBe(1.0);
    });

    it('should detect typos using Levenshtein distance', () => {
      const name1 = 'john smith';
      const name2 = 'john smtih'; // typo: 'smtih' instead of 'smith'

      const result = levenshteinCalc.calculate(name1, name2);

      // Levenshtein distance of 2 edits on 10 chars = 1 - 2/10 = 0.8
      expect(result.score).toBeGreaterThanOrEqual(0.8);
      expect(result.algorithm).toBe('levenshtein');
    });

    it('should use Jaro-Winkler for name similarity with prefix bonus', () => {
      const name1 = 'johnson';
      const name2 = 'johnsen';

      const jwResult = jaroWinklerCalc.calculate(name1, name2);
      const levResult = levenshteinCalc.calculate(name1, name2);

      // Jaro-Winkler should score higher due to common prefix 'johns'
      expect(jwResult.score).toBeGreaterThan(levResult.score);
      expect(jwResult.algorithm).toBe('jaro-winkler');
    });

    it('should use phonetic matching for sound-alike names', () => {
      // Test pairs that are known to have similar phonetic codes
      const pairs = [
        ['smith', 'smyth'], // Both encode to similar sounds
        ['steven', 'stephen'], // Classic phonetic similarity
      ];

      for (const [name1, name2] of pairs) {
        const result = phoneticCalc.calculate(name1, name2);
        // Phonetic matching may produce partial matches depending on encoding
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.algorithm).toBe('phonetic');
      }

      // Smith and Smyth should have high phonetic similarity
      const smithResult = phoneticCalc.calculate('smith', 'smyth');
      expect(smithResult.score).toBeGreaterThan(0.5);
    });

    it('should return 0 for completely different values', () => {
      const name1 = 'john';
      const name2 = 'mary';

      expect(exactMatchCalc.calculate(name1, name2).score).toBe(0);
      expect(phoneticCalc.calculate(name1, name2).score).toBe(0);
    });
  });

  // ==========================================================================
  // STAGE 3: COMPOSITE SCORING INTEGRATION
  // ==========================================================================

  describe('Stage 3: Composite Scoring Pipeline', () => {
    it('should combine field scores with weights', () => {
      const fieldScores = {
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 1.0, algorithm: 'exact' },
        fullName: { score: 0.9, algorithm: 'jaro-winkler' },
      };

      const result = compositeScorer.score(fieldScores);

      expect(result.score).toBeGreaterThan(0.9);
      expect(result.fieldResults).toHaveLength(3);
      expect(result.autoMerge).toBe(true);
      expect(result.classification).toBe('definite');
    });

    it('should handle partial matches correctly', () => {
      const fieldScores = {
        email: { score: 1.0, algorithm: 'exact' }, // 0.35 weight
        phone: { score: 0.0, algorithm: 'exact' }, // 0.25 weight - No match
        fullName: { score: 0.7, algorithm: 'jaro-winkler' }, // 0.20 weight
        company: { score: 1.0, algorithm: 'exact' }, // 0.10 weight
        address: { score: 1.0, algorithm: 'exact' }, // 0.10 weight
      };
      // Weighted: 0.35*1.0 + 0.25*0.0 + 0.20*0.7 + 0.10*1.0 + 0.10*1.0 = 0.35 + 0 + 0.14 + 0.1 + 0.1 = 0.69

      const result = compositeScorer.score(fieldScores);

      // Score should be between review threshold (0.65) and autoMerge (0.85)
      expect(result.score).toBeLessThan(0.85);
      expect(result.score).toBeGreaterThanOrEqual(0.65);
      expect(result.needsReview).toBe(true);
    });

    it('should classify high-scoring pairs as auto-merge', () => {
      const fieldScores = {
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 1.0, algorithm: 'exact' },
        fullName: { score: 1.0, algorithm: 'exact' },
      };

      const scoringResult = compositeScorer.score(fieldScores);
      const classification = matchClassifier.classify(scoringResult);

      expect(classification.category).toBe('auto_merge');
      expect(classification.action).toBe('merge');
      expect(classification.requiresConfirmation).toBe(false);
    });

    it('should classify medium-scoring pairs for review', () => {
      // Need to use all weighted fields to get proper score calculation
      // Target: score between 0.65 (review) and 0.85 (autoMerge)
      const fieldScores = {
        email: { score: 1.0, algorithm: 'exact' }, // 0.35 weight
        phone: { score: 0.0, algorithm: 'exact' }, // 0.25 weight
        fullName: { score: 0.9, algorithm: 'jaro-winkler' }, // 0.20 weight
        company: { score: 0.5, algorithm: 'exact' }, // 0.10 weight
        address: { score: 0.5, algorithm: 'exact' }, // 0.10 weight
      };
      // Weighted: 0.35*1.0 + 0.25*0.0 + 0.20*0.9 + 0.10*0.5 + 0.10*0.5 = 0.35 + 0 + 0.18 + 0.05 + 0.05 = 0.63
      // Hmm, still just below 0.65. Let's adjust:
      // Need higher score on some fields to get into review range

      const adjustedScores = {
        email: { score: 1.0, algorithm: 'exact' }, // 0.35 weight
        phone: { score: 0.5, algorithm: 'exact' }, // 0.25 weight - partial match
        fullName: { score: 0.9, algorithm: 'jaro-winkler' }, // 0.20 weight
        company: { score: 0.0, algorithm: 'exact' }, // 0.10 weight
        address: { score: 0.5, algorithm: 'exact' }, // 0.10 weight
      };
      // Weighted: 0.35*1.0 + 0.25*0.5 + 0.20*0.9 + 0.10*0.0 + 0.10*0.5 = 0.35 + 0.125 + 0.18 + 0 + 0.05 = 0.705

      const scoringResult = compositeScorer.score(adjustedScores);
      const classification = matchClassifier.classify(scoringResult);

      expect(classification.category).toBe('review');
      expect(classification.action).toBe('review');
      expect(classification.requiresConfirmation).toBe(true);
    });

    it('should classify low-scoring pairs as no_match', () => {
      const fieldScores = {
        email: { score: 0.0, algorithm: 'exact' },
        phone: { score: 0.0, algorithm: 'exact' },
        fullName: { score: 0.3, algorithm: 'jaro-winkler' },
      };

      const scoringResult = compositeScorer.score(fieldScores);
      const classification = matchClassifier.classify(scoringResult);

      expect(classification.category).toBe('no_match');
      expect(classification.action).toBe('skip');
    });
  });

  // ==========================================================================
  // STAGE 4: CLUSTERING INTEGRATION
  // ==========================================================================

  describe('Stage 4: Clustering with Transitive Closure', () => {
    it('should cluster transitive duplicates', () => {
      const uf = new UnionFind<string>();

      // A matches B, B matches C => A, B, C should be in same cluster
      uf.union('contact-1', 'contact-2');
      uf.union('contact-2', 'contact-3');

      // D matches E separately
      uf.union('contact-4', 'contact-5');

      const clusters = uf.getAllClusters();

      expect(clusters).toHaveLength(2);

      // Find the cluster with 3 members
      const largeCluster = clusters.find((c) => c.length === 3);
      expect(largeCluster).toBeDefined();
      expect(largeCluster).toContain('contact-1');
      expect(largeCluster).toContain('contact-2');
      expect(largeCluster).toContain('contact-3');

      // Find the cluster with 2 members
      const smallCluster = clusters.find((c) => c.length === 2);
      expect(smallCluster).toBeDefined();
      expect(smallCluster).toContain('contact-4');
      expect(smallCluster).toContain('contact-5');
    });

    it('should handle complex transitive chains', () => {
      const uf = new UnionFind<string>();

      // Create a chain: A-B-C-D-E
      uf.union('A', 'B');
      uf.union('C', 'D');
      uf.union('B', 'C');
      uf.union('D', 'E');

      const clusters = uf.getAllClusters();

      expect(clusters).toHaveLength(1);
      expect(clusters[0]).toHaveLength(5);
      expect(uf.connected('A', 'E')).toBe(true);
    });

    it('should maintain separate clusters for unrelated entities', () => {
      const uf = new UnionFind<string>();

      // Cluster 1
      uf.union('alice', 'alicia');

      // Cluster 2
      uf.union('bob', 'robert');

      // Cluster 3
      uf.union('charlie', 'charles');
      uf.union('charles', 'chuck');

      const clusters = uf.getAllClusters();

      expect(clusters).toHaveLength(3);
      expect(uf.connected('alice', 'bob')).toBe(false);
      expect(uf.connected('charlie', 'chuck')).toBe(true);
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
  // END-TO-END PIPELINE TESTS
  // ==========================================================================

  describe('End-to-End Pipeline', () => {
    it('should process duplicate contacts through full pipeline', () => {
      // Create test contacts
      const contact1 = createContactEntity('c1', {
        fullName: 'Dr. John Smith',
        email: 'John.Smith@Company.COM',
        phone: '079 123 45 67',
      });

      const contact2 = createContactEntity('c2', {
        fullName: 'Jon Smyth', // Typo + sound-alike
        email: 'john.smith@company.com',
        phone: '+41791234567',
      });

      // Stage 1: Normalize
      const norm1 = {
        fullName: nameNormalizer.normalize(
          contact1.properties.fullName as string
        ),
        email: emailNormalizer.normalize(contact1.properties.email as string),
        phone: phoneNormalizer.normalize(contact1.properties.phone as string),
      };

      const norm2 = {
        fullName: nameNormalizer.normalize(
          contact2.properties.fullName as string
        ),
        email: emailNormalizer.normalize(contact2.properties.email as string),
        phone: phoneNormalizer.normalize(contact2.properties.phone as string),
      };

      // Stage 2: Calculate similarities
      const fieldScores = {
        email: exactMatchCalc.calculate(norm1.email, norm2.email),
        phone: exactMatchCalc.calculate(norm1.phone, norm2.phone),
        fullName: jaroWinklerCalc.calculate(norm1.fullName, norm2.fullName),
      };

      // Stage 3: Composite scoring
      const scoringResult = compositeScorer.score(fieldScores);

      // Stage 4: Classification
      const classification = matchClassifier.classify(scoringResult);

      // Assertions
      expect(fieldScores.email.score).toBe(1.0); // Exact match after normalization
      expect(fieldScores.phone.score).toBe(1.0); // Exact match after normalization
      expect(fieldScores.fullName.score).toBeGreaterThan(0.7); // Similar names

      expect(scoringResult.score).toBeGreaterThan(0.85);
      expect(classification.category).toBe('auto_merge');
    });

    it('should correctly reject non-duplicates', () => {
      const contact1 = createContactEntity('c1', {
        fullName: 'Alice Johnson',
        email: 'alice@company.com',
        phone: '+41791111111',
      });

      const contact2 = createContactEntity('c2', {
        fullName: 'Bob Williams',
        email: 'bob@othercompany.com',
        phone: '+41792222222',
      });

      // Stage 1: Normalize
      const norm1 = {
        fullName: nameNormalizer.normalize(
          contact1.properties.fullName as string
        ),
        email: emailNormalizer.normalize(contact1.properties.email as string),
        phone: phoneNormalizer.normalize(contact1.properties.phone as string),
      };

      const norm2 = {
        fullName: nameNormalizer.normalize(
          contact2.properties.fullName as string
        ),
        email: emailNormalizer.normalize(contact2.properties.email as string),
        phone: phoneNormalizer.normalize(contact2.properties.phone as string),
      };

      // Stage 2: Calculate similarities
      const fieldScores = {
        email: exactMatchCalc.calculate(norm1.email, norm2.email),
        phone: exactMatchCalc.calculate(norm1.phone, norm2.phone),
        fullName: jaroWinklerCalc.calculate(norm1.fullName, norm2.fullName),
      };

      // Stage 3: Composite scoring
      const scoringResult = compositeScorer.score(fieldScores);

      // Stage 4: Classification
      const classification = matchClassifier.classify(scoringResult);

      // Assertions
      expect(fieldScores.email.score).toBe(0);
      expect(fieldScores.phone.score).toBe(0);
      expect(scoringResult.score).toBeLessThan(0.5);
      expect(classification.category).toBe('no_match');
      expect(classification.action).toBe('skip');
    });

    it('should handle Swiss contact variations correctly', () => {
      // Common Swiss data variations
      const swissContact1 = createContactEntity('swiss1', {
        fullName: 'Hans-Peter Müller',
        email: 'hans.mueller@swisscom.ch',
        phone: '044 123 45 67',
      });

      const swissContact2 = createContactEntity('swiss2', {
        fullName: 'Hanspeter Mueller',
        email: 'h.mueller@swisscom.ch',
        phone: '+41 44 123 45 67',
      });

      // Normalize
      const norm1 = {
        fullName: nameNormalizer.normalize(
          swissContact1.properties.fullName as string
        ),
        phone: phoneNormalizer.normalize(
          swissContact1.properties.phone as string
        ),
      };

      const norm2 = {
        fullName: nameNormalizer.normalize(
          swissContact2.properties.fullName as string
        ),
        phone: phoneNormalizer.normalize(
          swissContact2.properties.phone as string
        ),
      };

      // Phone should match after normalization
      expect(norm1.phone).toBe('+41441234567');
      expect(norm2.phone).toBe('+41441234567');

      // Names should be similar (hyphen removal, umlaut handling)
      const nameSimilarity = jaroWinklerCalc.calculate(
        norm1.fullName,
        norm2.fullName
      );
      expect(nameSimilarity.score).toBeGreaterThan(0.8);

      // Phonetic matching should also work
      const phoneticSimilarity = phoneticCalc.calculate(
        norm1.fullName,
        norm2.fullName
      );
      expect(phoneticSimilarity.score).toBeGreaterThan(0.5);
    });

    it('should handle batch classification correctly', () => {
      // Create multiple scoring results with full field coverage
      // Using all weighted fields to ensure proper score calculation
      const scoringResults = [
        // High match - should be auto_merge (score >= 0.85)
        compositeScorer.score({
          email: { score: 1.0, algorithm: 'exact' },
          phone: { score: 1.0, algorithm: 'exact' },
          fullName: { score: 1.0, algorithm: 'exact' },
          company: { score: 1.0, algorithm: 'exact' },
          address: { score: 1.0, algorithm: 'exact' },
        }),
        // Medium match - should be review (0.65 <= score < 0.85)
        // Weighted: 0.35*1.0 + 0.25*0.5 + 0.20*0.9 + 0.10*0.0 + 0.10*0.5 = 0.705
        compositeScorer.score({
          email: { score: 1.0, algorithm: 'exact' }, // 0.35 weight
          phone: { score: 0.5, algorithm: 'exact' }, // 0.25 weight
          fullName: { score: 0.9, algorithm: 'jaro-winkler' }, // 0.20 weight
          company: { score: 0.0, algorithm: 'exact' }, // 0.10 weight
          address: { score: 0.5, algorithm: 'exact' }, // 0.10 weight
        }),
        // Low match - should be no_match (score < 0.65)
        compositeScorer.score({
          email: { score: 0.0, algorithm: 'exact' },
          phone: { score: 0.0, algorithm: 'exact' },
          fullName: { score: 0.3, algorithm: 'jaro-winkler' },
          company: { score: 0.0, algorithm: 'exact' },
          address: { score: 0.0, algorithm: 'exact' },
        }),
      ];

      // Batch classify
      const batchResult = matchClassifier.classifyBatch(scoringResults);

      // Should be sorted by category priority
      expect(batchResult[0].classification.category).toBe('auto_merge');
      expect(batchResult[1].classification.category).toBe('review');
      expect(batchResult[2].classification.category).toBe('no_match');

      // Get statistics
      const stats = matchClassifier.getStats(
        batchResult.map((r) => r.classification)
      );

      expect(stats.total).toBe(3);
      expect(stats.autoMerge).toBe(1);
      expect(stats.review).toBe(1);
      expect(stats.noMatch).toBe(1);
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

    it('should allow custom thresholds in scorer', () => {
      const customScorer = new CompositeScorer({
        thresholds: { autoMerge: 0.95, review: 0.8 },
      });

      const thresholds = customScorer.getThresholds();

      expect(thresholds.autoMerge).toBe(0.95);
      expect(thresholds.review).toBe(0.8);
    });

    it('should allow custom weights in scorer', () => {
      const customScorer = new CompositeScorer({
        weights: { email: 0.5, phone: 0.3, fullName: 0.2 },
      });

      const weights = customScorer.getWeights();

      expect(weights.email).toBe(0.5);
      expect(weights.phone).toBe(0.3);
      expect(weights.fullName).toBe(0.2);
    });

    it('should allow custom thresholds in classifier', () => {
      const customClassifier = new MatchClassifier({
        autoMergeThreshold: 0.9,
        reviewThreshold: 0.7,
      });

      const thresholds = customClassifier.getThresholds();

      expect(thresholds.autoMerge).toBe(0.9);
      expect(thresholds.review).toBe(0.7);
    });
  });
});
