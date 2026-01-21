import { describe, it, expect, vi } from 'vitest';
import { getDeduplicationConfig } from '../../../src/config/deduplication.config';
import { DuplicateDecisionEngine } from '../../../src/services/contact/DuplicateDecisionEngine';
import { DuplicateDetectionResult } from '../../../src/renderer/src/types/UnifiedContactModal';

/**
 * Unit test to verify Roger Fedrer deduplication configuration
 * This test validates the centralized configuration and decision logic
 */
describe('Roger Fedrer Deduplication Configuration', () => {
  it('should have correct centralized configuration optimized for Roger Fedrer case', () => {
    const config = getDeduplicationConfig();

    console.log('📋 Current deduplication configuration:', {
      duplicateThreshold: config.duplicateThreshold,
      autoMergeThreshold: config.autoMergeThreshold,
      vectorLlmThreshold: config.vector.llmVerificationThreshold,
      vectorSimilarityThreshold: config.vector.similarityThreshold,
      useLLMVerification: config.vector.useLLMVerification,
    });

    // Verify key thresholds are optimized for Roger Fedrer case
    expect(config.duplicateThreshold).toBe(85); // Show merge screen at 85%+
    expect(config.autoMergeThreshold).toBe(99.5); // Only auto-merge at 99.5%+ (very high confidence)
    expect(config.vector.llmVerificationThreshold).toBe(0.7); // Lowered from 0.75 to catch 70.3% similarity
    expect(config.vector.similarityThreshold).toBe(0.85); // High confidence threshold
    expect(config.vector.useLLMVerification).toBe(true); // Enable LLM verification

    console.log(
      '✅ Configuration correctly set for Roger Fedrer deduplication'
    );
  });

  it('should correctly handle Roger Fedrer vector similarity threshold', () => {
    const config = getDeduplicationConfig();

    // Roger Fedrer gets 70.3% vector similarity according to user logs
    const rogerFedrerVectorSimilarity = 0.703;

    // With old threshold (0.75), it would be filtered out
    const oldThreshold = 0.75;
    expect(rogerFedrerVectorSimilarity).toBeLessThan(oldThreshold);
    console.log(
      `❌ With old threshold (${oldThreshold}): Roger Fedrer (${rogerFedrerVectorSimilarity * 100}%) would be filtered out`
    );

    // With new threshold (0.70), it passes to LLM verification
    expect(rogerFedrerVectorSimilarity).toBeGreaterThan(
      config.vector.llmVerificationThreshold
    );
    console.log(
      `✅ With new threshold (${config.vector.llmVerificationThreshold}): Roger Fedrer (${rogerFedrerVectorSimilarity * 100}%) passes to LLM verification`
    );
  });

  it('should make correct decision for Roger Fedrer confidence levels', () => {
    // Test the decision engine with Roger Fedrer scenario

    // Scenario 1: Roger Fedrer gets 97% confidence after LLM processing
    const rogerFedrerResult: DuplicateDetectionResult = {
      hasDuplicates: true,
      confidence: 97,
      possibleDuplicates: [
        {
          id: 'existing-federer-id',
          name: 'Roger Federer',
          email: 'roger.federer@tennis.com',
          phone: '+1-555-TENNIS',
          company: 'ATP Tour',
          confidence: 97,
          matchingFields: ['name', 'email'],
        },
      ],
      reasoning: 'High similarity match after LLM verification',
    };

    const decision = DuplicateDecisionEngine.decideDuplicateAction(
      rogerFedrerResult,
      {}
    );

    // Should trigger confirmation (not auto-merge, not proceed)
    expect(decision).toBe('confirm');
    console.log(
      '✅ Roger Fedrer (97% confidence) correctly triggers confirmation dialog'
    );

    // Scenario 2: Very high confidence (99.5%+) should auto-merge
    const veryHighConfidenceResult: DuplicateDetectionResult = {
      ...rogerFedrerResult,
      confidence: 99.5,
      possibleDuplicates: [
        {
          ...rogerFedrerResult.possibleDuplicates[0],
          confidence: 99.5,
        },
      ],
    };

    const highConfidenceDecision =
      DuplicateDecisionEngine.decideDuplicateAction(
        veryHighConfidenceResult,
        {}
      );
    expect(highConfidenceDecision).toBe('merge');
    console.log(
      '✅ Very high confidence (99.5%) correctly triggers auto-merge'
    );

    // Scenario 3: Low confidence should proceed without merge
    const lowConfidenceResult: DuplicateDetectionResult = {
      hasDuplicates: false,
      confidence: 60,
      possibleDuplicates: [],
      reasoning: 'Similarity below threshold',
    };

    const lowConfidenceDecision = DuplicateDecisionEngine.decideDuplicateAction(
      lowConfidenceResult,
      {}
    );
    expect(lowConfidenceDecision).toBe('proceed');
    console.log('✅ Low confidence (60%) correctly proceeds without merge');
  });

  it('should verify threshold relationships are logically consistent', () => {
    const config = getDeduplicationConfig();

    // Logical consistency checks
    expect(config.duplicateThreshold).toBeLessThan(config.autoMergeThreshold);
    console.log(
      `✅ Duplicate threshold (${config.duplicateThreshold}%) < Auto-merge threshold (${config.autoMergeThreshold}%)`
    );

    expect(config.vector.llmVerificationThreshold).toBeLessThan(
      config.vector.similarityThreshold
    );
    console.log(
      `✅ LLM verification threshold (${config.vector.llmVerificationThreshold * 100}%) < Vector similarity threshold (${config.vector.similarityThreshold * 100}%)`
    );

    // Gap between duplicate and auto-merge should be reasonable (allows for confirmation)
    const gap = config.autoMergeThreshold - config.duplicateThreshold;
    expect(gap).toBeGreaterThanOrEqual(10); // At least 10% gap
    expect(gap).toBeLessThanOrEqual(20); // But not too large
    console.log(`✅ Reasonable gap between thresholds: ${gap}%`);
  });

  it('should handle edge cases around threshold boundaries', () => {
    // Test boundary conditions

    // Exactly at duplicate threshold
    const exactThresholdResult: DuplicateDetectionResult = {
      hasDuplicates: true,
      confidence: 85, // Exactly at threshold
      possibleDuplicates: [
        {
          id: 'test-id',
          name: 'Test Contact',
          email: 'test@example.com',
          phone: '123-456-7890',
          company: 'Test Corp',
          confidence: 85,
          matchingFields: ['name'],
        },
      ],
      reasoning: 'Exact threshold match',
    };

    const exactDecision = DuplicateDecisionEngine.decideDuplicateAction(
      exactThresholdResult,
      {}
    );
    expect(exactDecision).toBe('confirm');
    console.log('✅ Exact threshold boundary (85%) triggers confirmation');

    // Just below duplicate threshold
    const belowThresholdResult: DuplicateDetectionResult = {
      hasDuplicates: false,
      confidence: 84, // Just below threshold
      possibleDuplicates: [],
      reasoning: 'Below threshold',
    };

    const belowDecision = DuplicateDecisionEngine.decideDuplicateAction(
      belowThresholdResult,
      {}
    );
    expect(belowDecision).toBe('proceed');
    console.log('✅ Just below threshold (84%) proceeds without merge');

    // Exactly at auto-merge threshold
    const exactAutoMergeResult: DuplicateDetectionResult = {
      hasDuplicates: true,
      confidence: 99.5, // Exactly at auto-merge threshold
      possibleDuplicates: [
        {
          id: 'test-id',
          name: 'Test Contact',
          email: 'test@example.com',
          phone: '123-456-7890',
          company: 'Test Corp',
          confidence: 99.5,
          matchingFields: ['name', 'email'],
        },
      ],
      reasoning: 'Exact auto-merge threshold match',
    };

    const autoMergeDecision = DuplicateDecisionEngine.decideDuplicateAction(
      exactAutoMergeResult,
      {}
    );
    expect(autoMergeDecision).toBe('merge');
    console.log('✅ Exact auto-merge threshold (99.5%) triggers auto-merge');
  });

  it('should demonstrate the Roger Fedrer fix in action', () => {
    console.log('\n🎾 ROGER FEDRER DEDUPLICATION SCENARIO:');
    console.log('=====================================');

    const config = getDeduplicationConfig();

    // Step 1: Vector similarity check
    const rogerVectorSimilarity = 0.703; // From user logs
    console.log(`1. Vector similarity: ${rogerVectorSimilarity * 100}%`);

    if (rogerVectorSimilarity >= config.vector.llmVerificationThreshold) {
      console.log(
        `   ✅ Passes LLM verification threshold (${config.vector.llmVerificationThreshold * 100}%)`
      );
      console.log('   → Sends to LLM for detailed analysis');
    } else {
      console.log(
        `   ❌ Would be filtered out at LLM threshold (${config.vector.llmVerificationThreshold * 100}%)`
      );
      console.log('   → No further processing');
      return;
    }

    // Step 2: LLM boosts confidence to ~97%
    const llmConfidence = 97;
    console.log(`2. LLM analysis boosts confidence to: ${llmConfidence}%`);

    // Step 3: Decision making
    console.log('3. Decision making:');
    if (llmConfidence >= config.autoMergeThreshold) {
      console.log(
        `   → Auto-merge (${llmConfidence}% ≥ ${config.autoMergeThreshold}%)`
      );
    } else if (llmConfidence >= config.duplicateThreshold) {
      console.log(
        `   → Show merge confirmation (${llmConfidence}% ≥ ${config.duplicateThreshold}%, < ${config.autoMergeThreshold}%)`
      );
      console.log('   🎉 USER GETS MERGE SCREEN TO DECIDE!');
    } else {
      console.log(
        `   → Proceed without merge (${llmConfidence}% < ${config.duplicateThreshold}%)`
      );
    }

    console.log('=====================================\n');

    // Verify the fix works
    expect(rogerVectorSimilarity).toBeGreaterThan(
      config.vector.llmVerificationThreshold
    );
    expect(llmConfidence).toBeGreaterThanOrEqual(config.duplicateThreshold);
    expect(llmConfidence).toBeLessThan(config.autoMergeThreshold);
  });
});
