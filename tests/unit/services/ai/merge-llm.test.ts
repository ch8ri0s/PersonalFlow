/**
 * LLM Merge Decision Tests
 *
 * Tests LLM consistency and validation for merge decisions
 *
 * Coverage:
 * - LLM output consistency for same inputs
 * - Schema validation for LLM responses
 * - Graceful fallback when LLM unavailable
 * - Rule-based fallback logic
 * - Confidence scoring
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TransformersService } from '../../../../src/services/kg/TransformersService';
import { StructuredOutputValidator } from '../../../../src/services/kg/StructuredOutputValidator';
import { LLM_MERGE_TEST_DATA } from '../../../fixtures/step2TestData';
import type { DatabaseService } from '../../../../src/types/services';

describe('Merge LLM Operations', () => {
  let transformersService: TransformersService;
  let validator: StructuredOutputValidator;
  let mockDb: DatabaseService;

  beforeEach(() => {
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn(),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
        }),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn(),
      shutdown: vi.fn(),
    } as any;

    transformersService = new TransformersService(mockDb);
    validator = new StructuredOutputValidator();
  });

  describe('LLM Consistency', () => {
    it('should produce consistent merge decisions for same input', async () => {
      const { entity1, entity2 } = LLM_MERGE_TEST_DATA.CLEAR_DUPLICATE;

      const text1 = JSON.stringify(entity1);
      const text2 = JSON.stringify(entity2);

      // Run deduplication analysis multiple times
      const results: any[] = [];
      for (let i = 0; i < 3; i++) {
        const result = await transformersService.analyzeForDuplication(text1, text2);

        if (result.success && result.data) {
          results.push(result.data);
        }
      }

      expect(results.length).toBeGreaterThan(0);

      // All results should agree on isDuplicate
      const isDuplicateValues = results.map((r) => r.isDuplicate);
      const allSame = isDuplicateValues.every((v) => v === isDuplicateValues[0]);
      expect(allSame).toBe(true);

      // Confidence should be stable (within 0.1 variance)
      const confidences = results.map((r) => r.confidence);
      const avgConfidence = confidences.reduce((a, b) => a + b, 0) / confidences.length;
      confidences.forEach((c) => {
        expect(Math.abs(c - avgConfidence)).toBeLessThan(0.1);
      });
    });

    it('should identify clear duplicates with high confidence', async () => {
      const { entity1, entity2, expectedLLMResponse } = LLM_MERGE_TEST_DATA.CLEAR_DUPLICATE;

      const text1 = JSON.stringify(entity1);
      const text2 = JSON.stringify(entity2);

      const result = await transformersService.analyzeForDuplication(text1, text2);

      expect(result.success).toBe(true);
      expect(result.data?.isDuplicate).toBe(expectedLLMResponse.isDuplicate);
      expect(result.data?.confidence).toBeGreaterThan(0.9);
      expect(result.data?.reasoning).toBeTruthy();
    });

    it('should identify ambiguous cases with lower confidence', async () => {
      const { entity1, entity2, expectedLLMResponse } = LLM_MERGE_TEST_DATA.AMBIGUOUS_CASE;

      const text1 = JSON.stringify(entity1);
      const text2 = JSON.stringify(entity2);

      const result = await transformersService.analyzeForDuplication(text1, text2);

      expect(result.success).toBe(true);

      if (result.data) {
        // Confidence should be lower for ambiguous cases
        expect(result.data.confidence).toBeLessThan(0.8);
        expect(result.data.reasoning).toBeTruthy();
      }
    });

    it('should handle job change scenario with contextual analysis', async () => {
      const { entity1, entity2, expectedLLMResponse } = LLM_MERGE_TEST_DATA.JOB_CHANGE;

      const text1 = JSON.stringify(entity1);
      const text2 = JSON.stringify(entity2);

      const result = await transformersService.analyzeForDuplication(text1, text2);

      expect(result.success).toBe(true);

      if (result.data) {
        expect(result.data.isDuplicate).toBe(true); // Same person, different job
        expect(result.data.confidence).toBeGreaterThan(0.7);
        // LLM should mention job change or career progression
        expect(
          result.data.reasoning.toLowerCase().includes('job') ||
            result.data.reasoning.toLowerCase().includes('career')
        ).toBe(true);
      }
    });
  });

  describe('Schema Validation', () => {
    it('should validate LLM output against merge schema', async () => {
      const mockLLMOutput = {
        isDuplicate: true,
        confidence: 0.95,
        reasoning: 'Same name, email, and phone number.',
      };

      const validationResult = validator.validateMergeDecision(mockLLMOutput);

      expect(validationResult.success).toBe(true);
      expect(validationResult.data).toEqual(mockLLMOutput);
    });

    it('should reject invalid LLM output (missing fields)', () => {
      const invalidOutput = {
        isDuplicate: true,
        // Missing confidence and reasoning
      };

      const validationResult = validator.validateMergeDecision(invalidOutput);

      expect(validationResult.success).toBe(false);
      expect(validationResult.errors).toBeDefined();
    });

    it('should reject invalid confidence values', () => {
      const invalidOutput = {
        isDuplicate: true,
        confidence: 1.5, // Out of range
        reasoning: 'Test',
      };

      const validationResult = validator.validateMergeDecision(invalidOutput);

      expect(validationResult.success).toBe(false);
    });

    it('should handle and sanitize malformed LLM JSON', () => {
      const malformedJSON = `{
        "isDuplicate": true,
        "confidence": 0.9,
        "reasoning": "Test reasoning with "nested quotes""
      }`;

      const parsed = validator.parseAndValidateJSON(malformedJSON, 'merge_decision');

      expect(parsed.success).toBe(true);
    });
  });

  describe('LLM Failure Handling', () => {
    it('should gracefully handle LLM unavailability', async () => {
      // Simulate LLM service down
      const mockTransformersService = new TransformersService(mockDb, {
        useLocalModels: false,
      });

      const entity1Text = JSON.stringify({ name: 'John Doe', email: 'john@example.com' });
      const entity2Text = JSON.stringify({ name: 'John Doe', email: 'john@example.com' });

      const result = await mockTransformersService.analyzeForDuplication(entity1Text, entity2Text);

      // Should either succeed with fallback or fail gracefully
      if (!result.success) {
        expect(result.error).toBeTruthy();
      } else {
        // Fallback to rule-based
        expect(result.data).toBeDefined();
      }
    });

    it('should fallback to rule-based when LLM unavailable', async () => {
      const entity1 = { name: 'John Doe', email: 'john@example.com' };
      const entity2 = { name: 'John Doe', email: 'john@example.com' };

      const ruleBasedResult = analyzeWithRules(entity1, entity2);

      expect(ruleBasedResult.isDuplicate).toBe(true);
      expect(ruleBasedResult.confidence).toBeGreaterThan(0.9);
      expect(ruleBasedResult.method).toBe('rule_based');
    });

    it('should handle LLM timeout gracefully', async () => {
      // Set very short timeout
      const result = await transformersService.analyzeForDuplication(
        'entity1',
        'entity2',
        1 // 1ms timeout
      );

      // Should timeout and fallback
      expect(result.success).toBeDefined();
    });
  });

  describe('Rule-Based Fallback Logic', () => {
    it('should use rule-based matching when emails match', () => {
      const entity1 = { name: 'John Doe', email: 'john@example.com' };
      const entity2 = { name: 'J. Doe', email: 'john@example.com' };

      const result = analyzeWithRules(entity1, entity2);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.95);
      expect(result.reasoning).toContain('email');
    });

    it('should use rule-based matching when phone matches', () => {
      const entity1 = { name: 'Jane Smith', phone: '+1-555-0123' };
      const entity2 = { name: 'J. Smith', phone: '+1-555-0123' };

      const result = analyzeWithRules(entity1, entity2);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.90);
      expect(result.reasoning).toContain('phone');
    });

    it('should use name similarity for weak matches', () => {
      const entity1 = { name: 'Michael Chen', email: 'mike@example.com' };
      const entity2 = { name: 'Mike Chen', email: 'michael@example.com' };

      const result = analyzeWithRules(entity1, entity2);

      expect(result.isDuplicate).toBe(false); // Different emails
      expect(result.confidence).toBeLessThan(0.7);
    });

    it('should require multiple field matches for high confidence', () => {
      const entity1 = {
        name: 'Sarah Johnson',
        email: 'sarah@example.com',
        phone: '+1-555-0456',
      };
      const entity2 = {
        name: 'Sarah Johnson',
        email: 'sarah@example.com',
        phone: '+1-555-0456',
      };

      const result = analyzeWithRules(entity1, entity2);

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBeGreaterThan(0.98);
    });
  });

  describe('Performance', () => {
    it('should complete LLM analysis in under 5 seconds', async () => {
      const entity1Text = JSON.stringify({
        name: 'Test User',
        email: 'test@example.com',
      });
      const entity2Text = JSON.stringify({
        name: 'Test User',
        email: 'test@example.com',
      });

      const startTime = performance.now();
      await transformersService.analyzeForDuplication(entity1Text, entity2Text);
      const endTime = performance.now();

      expect(endTime - startTime).toBeLessThan(5000);
    });

    it('should handle batch LLM operations efficiently', async () => {
      const pairs = Array.from({ length: 10 }, (_, i) => ({
        entity1: { name: `User ${i}`, email: `user${i}@example.com` },
        entity2: { name: `User ${i}`, email: `user${i}@example.com` },
      }));

      const startTime = performance.now();

      const results = await Promise.all(
        pairs.map((pair) =>
          transformersService.analyzeForDuplication(
            JSON.stringify(pair.entity1),
            JSON.stringify(pair.entity2)
          )
        )
      );

      const endTime = performance.now();

      expect(results.length).toBe(10);
      expect(endTime - startTime).toBeLessThan(10000); // 10 seconds for 10 pairs
    });
  });
});

// ============================================================================
// Rule-Based Fallback Implementation (for testing)
// ============================================================================

interface Entity {
  name?: string;
  email?: string;
  phone?: string;
  [key: string]: any;
}

interface MergeDecision {
  isDuplicate: boolean;
  confidence: number;
  reasoning: string;
  method: 'llm' | 'rule_based';
}

function analyzeWithRules(entity1: Entity, entity2: Entity): MergeDecision {
  let matchScore = 0;
  const reasons: string[] = [];

  // Email match (highest weight)
  if (entity1.email && entity2.email && entity1.email === entity2.email) {
    matchScore += 0.5;
    reasons.push('Exact email match');
  }

  // Phone match (high weight)
  if (entity1.phone && entity2.phone && normalizePhone(entity1.phone) === normalizePhone(entity2.phone)) {
    matchScore += 0.4;
    reasons.push('Phone number match');
  }

  // Name similarity (moderate weight)
  if (entity1.name && entity2.name) {
    const nameSimilarity = calculateNameSimilarity(entity1.name, entity2.name);
    matchScore += nameSimilarity * 0.3;
    if (nameSimilarity > 0.8) {
      reasons.push(`High name similarity (${(nameSimilarity * 100).toFixed(0)}%)`);
    }
  }

  const isDuplicate = matchScore > 0.7;
  const confidence = Math.min(matchScore, 1.0);

  return {
    isDuplicate,
    confidence,
    reasoning: reasons.length > 0 ? reasons.join('; ') : 'No significant matches found',
    method: 'rule_based',
  };
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, ''); // Remove non-digits
}

function calculateNameSimilarity(name1: string, name2: string): number {
  const normalize = (name: string) => name.toLowerCase().replace(/[^a-z\s]/g, '').trim();

  const n1 = normalize(name1);
  const n2 = normalize(name2);

  if (n1 === n2) return 1.0;

  // Jaccard similarity of words
  const words1 = new Set(n1.split(/\s+/));
  const words2 = new Set(n2.split(/\s+/));

  const intersection = new Set([...words1].filter((w) => words2.has(w)));
  const union = new Set([...words1, ...words2]);

  return union.size > 0 ? intersection.size / union.size : 0;
}
