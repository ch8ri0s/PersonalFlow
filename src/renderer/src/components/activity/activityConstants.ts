// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared workflow stage name mappings.
 * Extracted from StageIndicators.tsx for reuse across ActivityStepList and StageIndicators.
 *
 * Values are i18n keys under the "activity.stages" namespace.
 */

export const WORKFLOW_STAGES: Record<string, string[]> = {
  gmail_scan: [
    'activity.stages.scanning',
    'activity.stages.extract',
    'activity.stages.suggest',
  ],
  data_source_scan: [
    'activity.stages.initialize',
    'activity.stages.scan',
    'activity.stages.process',
  ],
  bulk_import: [
    'activity.stages.validate',
    'activity.stages.import',
    'activity.stages.link',
  ],
  deduplication: [
    'activity.stages.scan',
    'activity.stages.compare',
    'activity.stages.group',
  ],
  embedding_generation: ['activity.stages.queue', 'activity.stages.process'],
  suggestion_pipeline: [
    'activity.stages.classify',
    'activity.stages.score',
    'activity.stages.create',
  ],
};
