/**
 * Deduplication Strategy Interface Tests (TDD)
 *
 * Tests for deduplication strategy interfaces and type definitions
 * These tests are written BEFORE implementation to follow TDD methodology
 */

import { describe, it, expect } from 'vitest';
import type {
  DeduplicationStrategy,
  DeduplicationOptions,
  DeduplicationResult,
  SimilarityScore,
  FieldWeights,
  NormalizedEntity,
  DuplicateMatch,
  MatchType,
} from '../../../../../../src/services/kg/workflows/deduplication/interfaces';
import {
  validateDeduplicationOptions,
  validateSimilarityScore,
  isValidMatchType,
} from '../../../../../../src/services/kg/workflows/deduplication/interfaces';

describe('Deduplication Interfaces - TDD', () => {
  describe('NormalizedEntity type', () => {
    it('should accept valid normalized entity structure', () => {
      const normalizedEntity: NormalizedEntity = {
        id: 'contact-123',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          phone: '5551234567',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: ['email_domain:example.com', 'phone_area:555'],
      };

      expect(normalizedEntity).toBeDefined();
      expect(normalizedEntity.type).toBe('Contact');
      expect(normalizedEntity.normalizedFields).toBeDefined();
      expect(normalizedEntity.blockingKeys).toBeInstanceOf(Array);
    });

    it('should allow optional original entity', () => {
      const normalizedEntity: NormalizedEntity = {
        id: 'contact-123',
        type: 'Contact',
        normalizedFields: {},
        blockingKeys: [],
        originalEntity: {
          id: 'contact-123',
          type: 'Contact',
          properties: { first_name: 'John' },
        },
      };

      expect(normalizedEntity.originalEntity).toBeDefined();
    });
  });

  describe('SimilarityScore type', () => {
    it('should accept valid similarity score structure', () => {
      const score: SimilarityScore = {
        overall: 0.85,
        fieldScores: {
          email: 1.0,
          firstName: 0.9,
          lastName: 0.8,
          phone: 0.0,
        },
      };

      expect(score.overall).toBeGreaterThanOrEqual(0);
      expect(score.overall).toBeLessThanOrEqual(1);
      expect(score.fieldScores).toBeDefined();
    });

    it('should allow explanation field', () => {
      const score: SimilarityScore = {
        overall: 0.92,
        fieldScores: {
          email: 1.0,
        },
        explanation: 'Exact email match with high name similarity',
      };

      expect(score.explanation).toBe('Exact email match with high name similarity');
    });
  });

  describe('FieldWeights type', () => {
    it('should accept valid field weights', () => {
      const weights: FieldWeights = {
        email: 0.35,
        phone: 0.15,
        firstName: 0.2,
        lastName: 0.2,
        company: 0.1,
      };

      expect(Object.values(weights).reduce((sum, w) => sum + w, 0)).toBeCloseTo(
        1.0,
        1
      );
    });

    it('should allow weights that sum to 1.0', () => {
      const weights: FieldWeights = {
        domain: 0.5,
        name: 0.4,
        industry: 0.1,
      };

      const sum = Object.values(weights).reduce((sum, w) => sum + w, 0);
      expect(sum).toBeCloseTo(1.0);
    });
  });

  describe('MatchType type', () => {
    it('should accept exact match type', () => {
      const matchType: MatchType = 'exact';
      expect(matchType).toBe('exact');
    });

    it('should accept high match type', () => {
      const matchType: MatchType = 'high';
      expect(matchType).toBe('high');
    });

    it('should accept medium match type', () => {
      const matchType: MatchType = 'medium';
      expect(matchType).toBe('medium');
    });

    it('should accept llm_verified match type', () => {
      const matchType: MatchType = 'llm_verified';
      expect(matchType).toBe('llm_verified');
    });
  });

  describe('DuplicateMatch type', () => {
    it('should accept valid duplicate match structure', () => {
      const match: DuplicateMatch = {
        entityId: 'contact-456',
        confidence: 0.92,
        matchType: 'high',
        similarityScore: {
          overall: 0.92,
          fieldScores: {
            email: 1.0,
            firstName: 0.85,
          },
        },
      };

      expect(match.entityId).toBe('contact-456');
      expect(match.confidence).toBeGreaterThanOrEqual(0);
      expect(match.confidence).toBeLessThanOrEqual(1);
      expect(match.matchType).toBe('high');
    });

    it('should allow optional reasoning field', () => {
      const match: DuplicateMatch = {
        entityId: 'contact-789',
        confidence: 0.78,
        matchType: 'llm_verified',
        similarityScore: {
          overall: 0.78,
          fieldScores: {},
        },
        reasoning: 'LLM detected typo in last name: "Fedrer" → "Federer"',
      };

      expect(match.reasoning).toContain('typo');
    });

    it('should allow optional matchedFields array', () => {
      const match: DuplicateMatch = {
        entityId: 'contact-999',
        confidence: 1.0,
        matchType: 'exact',
        similarityScore: {
          overall: 1.0,
          fieldScores: { email: 1.0 },
        },
        matchedFields: ['email', 'phone'],
      };

      expect(match.matchedFields).toContain('email');
      expect(match.matchedFields).toContain('phone');
    });
  });

  describe('DeduplicationResult type', () => {
    it('should accept valid deduplication result with no duplicates', () => {
      const result: DeduplicationResult<any> = {
        duplicates: [],
        recommendedAction: 'create',
        processingTime: 45,
      };

      expect(result.duplicates).toHaveLength(0);
      expect(result.recommendedAction).toBe('create');
      expect(result.processingTime).toBeGreaterThan(0);
    });

    it('should accept result with duplicate matches', () => {
      const result: DeduplicationResult<any> = {
        duplicates: [
          {
            entity: { id: 'contact-1', type: 'Contact', properties: {} },
            match: {
              entityId: 'contact-1',
              confidence: 0.95,
              matchType: 'high',
              similarityScore: { overall: 0.95, fieldScores: {} },
            },
          },
        ],
        recommendedAction: 'merge',
        processingTime: 120,
      };

      expect(result.duplicates).toHaveLength(1);
      expect(result.duplicates[0].match.confidence).toBe(0.95);
      expect(result.recommendedAction).toBe('merge');
    });

    it('should support review action for borderline cases', () => {
      const result: DeduplicationResult<any> = {
        duplicates: [
          {
            entity: { id: 'contact-2', type: 'Contact', properties: {} },
            match: {
              entityId: 'contact-2',
              confidence: 0.75,
              matchType: 'medium',
              similarityScore: { overall: 0.75, fieldScores: {} },
            },
          },
        ],
        recommendedAction: 'review',
        processingTime: 150,
      };

      expect(result.recommendedAction).toBe('review');
    });

    it('should allow optional metadata', () => {
      const result: DeduplicationResult<any> = {
        duplicates: [],
        recommendedAction: 'create',
        processingTime: 50,
        metadata: {
          blockingKeysUsed: ['email_domain:example.com'],
          candidatesEvaluated: 10,
          llmVerificationsPerformed: 2,
        },
      };

      expect(result.metadata).toBeDefined();
      expect(result.metadata?.candidatesEvaluated).toBe(10);
    });
  });

  describe('DeduplicationOptions type', () => {
    it('should accept minimal deduplication options', () => {
      const options: DeduplicationOptions = {
        confidenceThresholds: {
          high: 0.9,
          low: 0.7,
        },
      };

      expect(options.confidenceThresholds.high).toBe(0.9);
      expect(options.confidenceThresholds.low).toBe(0.7);
    });

    it('should accept full deduplication options', () => {
      const options: DeduplicationOptions = {
        confidenceThresholds: {
          high: 0.85,
          low: 0.7,
        },
        useLLMVerification: true,
        useBlocking: true,
        maxCandidates: 50,
        fieldWeights: {
          email: 0.4,
          phone: 0.2,
          firstName: 0.2,
          lastName: 0.2,
        },
      };

      expect(options.useLLMVerification).toBe(true);
      expect(options.useBlocking).toBe(true);
      expect(options.maxCandidates).toBe(50);
      expect(options.fieldWeights).toBeDefined();
    });

    it('should validate confidence threshold ordering', () => {
      const options: DeduplicationOptions = {
        confidenceThresholds: {
          high: 0.9,
          low: 0.7,
        },
      };

      expect(options.confidenceThresholds.high).toBeGreaterThan(
        options.confidenceThresholds.low
      );
    });
  });

  describe('DeduplicationStrategy interface', () => {
    it('should define strategy with required methods', () => {
      // Mock implementation to test interface structure
      const mockStrategy: DeduplicationStrategy<any> = {
        entityType: 'Contact',
        normalizeEntity: (entity: any) => ({
          id: entity.id,
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [],
        }),
        calculateSimilarity: (e1: any, e2: any) => ({
          overall: 0.8,
          fieldScores: {},
        }),
        getFieldWeights: () => ({
          email: 0.5,
          phone: 0.5,
        }),
        getBlockingKeys: (entity: any) => ['test_key'],
      };

      expect(mockStrategy.entityType).toBe('Contact');
      expect(typeof mockStrategy.normalizeEntity).toBe('function');
      expect(typeof mockStrategy.calculateSimilarity).toBe('function');
      expect(typeof mockStrategy.getFieldWeights).toBe('function');
      expect(typeof mockStrategy.getBlockingKeys).toBe('function');
    });

    it('should normalize entity correctly', () => {
      const mockStrategy: DeduplicationStrategy<any> = {
        entityType: 'Contact',
        normalizeEntity: (entity: any) => ({
          id: entity.id,
          type: 'Contact',
          normalizedFields: {
            email: entity.properties?.email?.toLowerCase(),
          },
          blockingKeys: [],
        }),
        calculateSimilarity: () => ({ overall: 0, fieldScores: {} }),
        getFieldWeights: () => ({}),
        getBlockingKeys: () => [],
      };

      const normalized = mockStrategy.normalizeEntity({
        id: 'test-1',
        properties: { email: 'TEST@EXAMPLE.COM' },
      });

      expect(normalized.normalizedFields.email).toBe('test@example.com');
    });

    it('should calculate similarity scores', () => {
      const mockStrategy: DeduplicationStrategy<any> = {
        entityType: 'Contact',
        normalizeEntity: () => ({
          id: '',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [],
        }),
        calculateSimilarity: (e1: any, e2: any) => {
          const emailMatch = e1.properties?.email === e2.properties?.email ? 1.0 : 0.0;
          return {
            overall: emailMatch,
            fieldScores: { email: emailMatch },
          };
        },
        getFieldWeights: () => ({}),
        getBlockingKeys: () => [],
      };

      const score = mockStrategy.calculateSimilarity(
        { properties: { email: 'john@example.com' } },
        { properties: { email: 'john@example.com' } }
      );

      expect(score.overall).toBe(1.0);
      expect(score.fieldScores.email).toBe(1.0);
    });

    it('should return field weights', () => {
      const mockStrategy: DeduplicationStrategy<any> = {
        entityType: 'Contact',
        normalizeEntity: () => ({
          id: '',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [],
        }),
        calculateSimilarity: () => ({ overall: 0, fieldScores: {} }),
        getFieldWeights: () => ({
          email: 0.35,
          phone: 0.15,
          firstName: 0.25,
          lastName: 0.25,
        }),
        getBlockingKeys: () => [],
      };

      const weights = mockStrategy.getFieldWeights();
      const sum = Object.values(weights).reduce((s, w) => s + w, 0);

      expect(sum).toBeCloseTo(1.0);
    });

    it('should generate blocking keys', () => {
      const mockStrategy: DeduplicationStrategy<any> = {
        entityType: 'Contact',
        normalizeEntity: () => ({
          id: '',
          type: 'Contact',
          normalizedFields: {},
          blockingKeys: [],
        }),
        calculateSimilarity: () => ({ overall: 0, fieldScores: {} }),
        getFieldWeights: () => ({}),
        getBlockingKeys: (entity: any) => {
          const keys: string[] = [];
          if (entity.properties?.email) {
            const domain = entity.properties.email.split('@')[1];
            keys.push(`email_domain:${domain}`);
          }
          return keys;
        },
      };

      const keys = mockStrategy.getBlockingKeys({
        properties: { email: 'john@example.com' },
      });

      expect(keys).toContain('email_domain:example.com');
    });
  });

  describe('Validation functions', () => {
    describe('validateDeduplicationOptions', () => {
      it('should validate valid options', () => {
        const options: DeduplicationOptions = {
          confidenceThresholds: {
            high: 0.9,
            low: 0.7,
          },
        };

        const result = validateDeduplicationOptions(options);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should reject invalid threshold ordering', () => {
        const options: DeduplicationOptions = {
          confidenceThresholds: {
            high: 0.7,
            low: 0.9, // Invalid: low > high
          },
        };

        const result = validateDeduplicationOptions(options);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          'High threshold must be greater than low threshold'
        );
      });

      it('should reject thresholds out of range', () => {
        const options: DeduplicationOptions = {
          confidenceThresholds: {
            high: 1.5, // Invalid: > 1.0
            low: -0.1, // Invalid: < 0.0
          },
        };

        const result = validateDeduplicationOptions(options);
        expect(result.valid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
      });

      it('should validate field weights sum to 1.0', () => {
        const options: DeduplicationOptions = {
          confidenceThresholds: { high: 0.9, low: 0.7 },
          fieldWeights: {
            email: 0.5,
            phone: 0.3,
            name: 0.1, // Sum: 0.9, invalid
          },
        };

        const result = validateDeduplicationOptions(options);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Field weights must sum to 1.0');
      });
    });

    describe('validateSimilarityScore', () => {
      it('should validate valid similarity score', () => {
        const score: SimilarityScore = {
          overall: 0.85,
          fieldScores: {
            email: 1.0,
            name: 0.7,
          },
        };

        const result = validateSimilarityScore(score);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it('should reject overall score out of range', () => {
        const score: SimilarityScore = {
          overall: 1.5, // Invalid
          fieldScores: {},
        };

        const result = validateSimilarityScore(score);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Overall score must be between 0 and 1');
      });

      it('should reject field scores out of range', () => {
        const score: SimilarityScore = {
          overall: 0.8,
          fieldScores: {
            email: 1.2, // Invalid
            name: -0.1, // Invalid
          },
        };

        const result = validateSimilarityScore(score);
        expect(result.valid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
      });
    });

    describe('isValidMatchType', () => {
      it('should validate exact match type', () => {
        expect(isValidMatchType('exact')).toBe(true);
      });

      it('should validate high match type', () => {
        expect(isValidMatchType('high')).toBe(true);
      });

      it('should validate medium match type', () => {
        expect(isValidMatchType('medium')).toBe(true);
      });

      it('should validate llm_verified match type', () => {
        expect(isValidMatchType('llm_verified')).toBe(true);
      });

      it('should reject invalid match type', () => {
        expect(isValidMatchType('invalid' as MatchType)).toBe(false);
      });

      it('should reject empty string', () => {
        expect(isValidMatchType('' as MatchType)).toBe(false);
      });
    });
  });
});
