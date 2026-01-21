import { describe, it, expect } from 'vitest';
import { DuplicateDecisionEngine } from '../../../src/services/contact/DuplicateDecisionEngine';

describe('DuplicateDecisionEngine - Roger Fedrer Fix', () => {
  it('should show confirmation for Roger Fedrer (97% confidence)', () => {
    const duplicateResult = {
      hasDuplicates: true,
      confidence: 97,
      possibleDuplicates: [
        {
          id: 'roger-federer-123',
          first_name: 'Roger',
          last_name: 'Federer',
          confidence: 97,
        },
      ],
    };

    const workflowOptions = {
      backgroundMode: false,
    };

    const action = DuplicateDecisionEngine.decideDuplicateAction(
      duplicateResult,
      workflowOptions
    );

    // With threshold at 98%, Roger Fedrer (97%) should show confirmation, not auto-merge
    expect(action).toBe('confirm');
  });

  it('should confirm for high confidence (99%)', () => {
    const duplicateResult = {
      hasDuplicates: true,
      confidence: 99,
      possibleDuplicates: [
        {
          id: 'perfect-match-123',
          confidence: 99,
        },
      ],
    };

    const workflowOptions = {
      backgroundMode: false,
    };

    const action = DuplicateDecisionEngine.decideDuplicateAction(
      duplicateResult,
      workflowOptions
    );

    // 99% should show confirmation (below 99.5% auto-merge threshold)
    expect(action).toBe('confirm');
  });

  it('should auto-merge for extremely high confidence (99.5%+)', () => {
    const duplicateResult = {
      hasDuplicates: true,
      confidence: 99.5,
      possibleDuplicates: [
        {
          id: 'exact-match-123',
          confidence: 99.5,
        },
      ],
    };

    const workflowOptions = {
      backgroundMode: false,
    };

    const action = DuplicateDecisionEngine.decideDuplicateAction(
      duplicateResult,
      workflowOptions
    );

    // 99.5% should auto-merge (at or above 99.5% threshold)
    expect(action).toBe('merge');
  });

  it('should proceed for low confidence (80%)', () => {
    const duplicateResult = {
      hasDuplicates: true,
      confidence: 80,
      possibleDuplicates: [
        {
          id: 'weak-match-123',
          confidence: 80,
        },
      ],
    };

    const workflowOptions = {
      backgroundMode: false,
    };

    const action = DuplicateDecisionEngine.decideDuplicateAction(
      duplicateResult,
      workflowOptions
    );

    // Below 85% threshold should proceed
    expect(action).toBe('proceed');
  });

  it('should verify threshold values', () => {
    const thresholds = DuplicateDecisionEngine.getThresholds();

    expect(thresholds.duplicateThreshold).toBe(85);
    expect(thresholds.autoMergeThreshold).toBe(99.5); // Increased from 95
  });
});
