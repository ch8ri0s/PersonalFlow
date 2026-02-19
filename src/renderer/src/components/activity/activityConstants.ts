/**
 * Shared workflow stage name mappings.
 * Extracted from StageIndicators.tsx for reuse across ActivityStepList and StageIndicators.
 *
 * NOTE: Stage names are hardcoded English (pre-existing tech debt from Story 15.2).
 * A future story should convert these to i18n keys.
 */

export const WORKFLOW_STAGES: Record<string, string[]> = {
  gmail_scan: ['Scanning', 'Extract', 'Suggest'],
  data_source_scan: ['Initialize', 'Scan', 'Process'],
  bulk_import: ['Validate', 'Import', 'Link'],
  deduplication: ['Scan', 'Compare', 'Group'],
  embedding_generation: ['Queue', 'Process'],
  suggestion_pipeline: ['Classify', 'Score', 'Create'],
};
