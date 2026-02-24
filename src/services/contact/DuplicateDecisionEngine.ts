// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateDecisionEngine - Decision logic for duplicate handling
 *
 * Provides backward-compatible API for duplicate decision making.
 * Uses the centralized deduplication config for threshold values.
 *
 * This module bridges the old DuplicateDecisionEngine API with the new
 * centralized configuration system.
 */

import {
  getDeduplicationConfig,
  DEFAULT_DEDUPLICATION_CONFIG,
} from '../../config/deduplication.config';

export type DuplicateAction = 'proceed' | 'confirm' | 'merge';

export interface DuplicateResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: Array<{
    id: string;
    confidence: number;
    [key: string]: unknown;
  }>;
  reasoning?: string;
}

export interface WorkflowOptions {
  backgroundMode?: boolean;
  skipConfirmation?: boolean;
  [key: string]: unknown;
}

/**
 * DuplicateDecisionEngine - Determines action based on duplicate detection results
 *
 * Tri-state decision logic:
 * - PROCEED: No significant duplicates found (confidence < duplicateThreshold)
 * - CONFIRM: Potential duplicates found, user should decide (duplicateThreshold <= confidence < autoMergeThreshold)
 * - MERGE: High confidence duplicates found, auto-merge (confidence >= autoMergeThreshold)
 */
export class DuplicateDecisionEngine {
  /**
   * Decide what action to take based on duplicate detection results
   *
   * @param duplicateResult - The result from duplicate detection
   * @param workflowOptions - Options that may affect the decision
   * @returns The recommended action: 'proceed', 'confirm', or 'merge'
   */
  static decideDuplicateAction(
    duplicateResult: DuplicateResult,
    workflowOptions: WorkflowOptions = {}
  ): DuplicateAction {
    const config = getDeduplicationConfig();

    // No duplicates detected
    if (!duplicateResult.hasDuplicates) {
      return 'proceed';
    }

    const confidence = duplicateResult.confidence;

    // Background mode always auto-merges if above threshold
    if (workflowOptions.backgroundMode) {
      if (confidence >= config.autoMergeThreshold) {
        return 'merge';
      }
      // Background mode proceeds if below auto-merge threshold
      return 'proceed';
    }

    // Very high confidence - auto-merge
    if (confidence >= config.autoMergeThreshold) {
      return 'merge';
    }

    // Above duplicate threshold but below auto-merge - show confirmation
    if (confidence >= config.duplicateThreshold) {
      return 'confirm';
    }

    // Below duplicate threshold - proceed without merge
    return 'proceed';
  }

  /**
   * Get the current threshold values
   *
   * @returns The current duplicate and auto-merge thresholds
   */
  static getThresholds(): {
    duplicateThreshold: number;
    autoMergeThreshold: number;
  } {
    const config = getDeduplicationConfig();
    return {
      duplicateThreshold: config.duplicateThreshold,
      autoMergeThreshold: config.autoMergeThreshold,
    };
  }

  /**
   * Get the default threshold values (from DEFAULT_DEDUPLICATION_CONFIG)
   *
   * @returns The default duplicate and auto-merge thresholds
   */
  static getDefaultThresholds(): {
    duplicateThreshold: number;
    autoMergeThreshold: number;
  } {
    return {
      duplicateThreshold: DEFAULT_DEDUPLICATION_CONFIG.duplicateThreshold,
      autoMergeThreshold: DEFAULT_DEDUPLICATION_CONFIG.autoMergeThreshold,
    };
  }

  /**
   * Check if a confidence level would trigger a merge confirmation
   *
   * @param confidence - The confidence level to check
   * @returns True if this confidence would show a merge confirmation screen
   */
  static wouldShowConfirmation(confidence: number): boolean {
    const config = getDeduplicationConfig();
    return (
      confidence >= config.duplicateThreshold &&
      confidence < config.autoMergeThreshold
    );
  }

  /**
   * Check if a confidence level would trigger auto-merge
   *
   * @param confidence - The confidence level to check
   * @returns True if this confidence would trigger auto-merge
   */
  static wouldAutoMerge(confidence: number): boolean {
    const config = getDeduplicationConfig();
    return confidence >= config.autoMergeThreshold;
  }
}

// Export for default import compatibility
export default DuplicateDecisionEngine;
