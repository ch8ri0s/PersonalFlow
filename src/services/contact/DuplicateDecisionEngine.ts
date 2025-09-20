import { logger } from '../../utils/logger';
import { getDeduplicationConfig } from '../../config/deduplication.config';
import type { WorkflowOptions } from './StreamlinedContactWorkflow';

export interface DuplicateDetectionResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: any[];
}

export type DuplicateAction = 'proceed' | 'merge' | 'confirm';

/**
 * Handles decision logic for duplicate contact detection
 * Determines whether to proceed, merge automatically, or request user confirmation
 * Uses centralized configuration for all thresholds
 */
export class DuplicateDecisionEngine {

  /**
   * Decides what action to take when duplicates are detected
   */
  static decideDuplicateAction(
    duplicateResult: DuplicateDetectionResult,
    options: WorkflowOptions
  ): DuplicateAction {
    if (!duplicateResult.hasDuplicates || !duplicateResult.possibleDuplicates?.length) {
      return 'proceed';
    }

    const config = getDeduplicationConfig();
    const maxConfidence = Math.max(...duplicateResult.possibleDuplicates.map(d => d.confidence || 0));
    
    logger.info('DuplicateDecisionEngine: Deciding duplicate action', {
      hasDuplicates: duplicateResult.hasDuplicates,
      maxConfidence,
      duplicateThreshold: config.duplicateThreshold,
      autoMergeThreshold: config.autoMergeThreshold,
      backgroundMode: options.backgroundMode || false
    });
    
    // Auto-merge disabled for debugging and safety
    // TODO: Re-enable auto-merge after testing is complete
    if (maxConfidence >= config.autoMergeThreshold) {
      logger.info('DuplicateDecisionEngine: Auto-merge disabled - requesting confirmation instead', { maxConfidence });
      return 'confirm'; // Changed from 'merge' to 'confirm'
    }
    
    // Skip if confidence is below threshold
    if (maxConfidence < config.duplicateThreshold) {
      logger.info('DuplicateDecisionEngine: Proceeding - confidence below threshold', { maxConfidence });
      return 'proceed';
    }
    
    // Above threshold - show confirmation unless in background mode
    if (options.backgroundMode) {
      logger.info('DuplicateDecisionEngine: Proceeding in background mode', { maxConfidence });
      return 'proceed';
    }
    
    logger.info('DuplicateDecisionEngine: Requesting user confirmation for duplicates', { maxConfidence });
    return 'confirm';
  }

  /**
   * Formats duplicate data for UI consumption
   */
  static formatDuplicatesForUI(duplicates: any[]): any[] {
    return duplicates.map(dup => ({
      id: dup.id || dup.contact_id,
      name: `${dup.first_name || dup.firstName || ''} ${dup.last_name || dup.lastName || ''}`.trim(),
      confidence: dup.confidence || 85,
      email: dup.email || dup.emails?.[0]?.value || '',
      phone: dup.phone || dup.phones?.[0]?.value || '',
      company: dup.company || '',
      jobTitle: dup.job_title || dup.jobTitle || '',
      ...dup
    }));
  }

  /**
   * Gets the threshold values for UI display
   */
  static getThresholds() {
    const config = getDeduplicationConfig();
    return {
      duplicateThreshold: config.duplicateThreshold,
      autoMergeThreshold: config.autoMergeThreshold
    };
  }
}