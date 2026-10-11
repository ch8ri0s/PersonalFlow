// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity-registry wiring for a deduplication pipeline run.
 * Extracted from DeduplicationOrchestrator so the coordinator stays a
 * stage sequencer.
 */
import { computeDeduplicationProgressPercent } from '../progress/deduplicationProgress';
import type { ActivityRegistryService } from '../../../orchestration/ActivityRegistryService';
import type {
  DeduplicationPipelineResult,
  PipelineStage,
  PipelineStageEvent,
} from './DeduplicationOrchestrator.types';

const STAGE_TO_DISPLAY: Record<
  PipelineStage,
  { name: string; completed: number }
> = {
  preprocessing: { name: 'Scan', completed: 0 },
  hash_matching: { name: 'Scan', completed: 0 },
  blocking: { name: 'Scan', completed: 0 },
  comparison: { name: 'Compare', completed: 1 },
  matching: { name: 'Compare', completed: 1 },
  clustering: { name: 'Group', completed: 2 },
};

export function registerDeduplicationActivity(
  registry: ActivityRegistryService | null,
  entityCount: number
): string | null {
  if (!registry) return null;
  const activity = registry.registerActivity({
    workflow_type: 'deduplication',
    title: 'Deduplication',
    status: 'running',
    total_stages: 3,
    items_total: entityCount,
    notification_tier: 'toast',
  });
  registry.updateActivity(activity.id, {
    current_stage: 'Scan',
  });
  return activity.id;
}

/**
 * A user abort is a `cancelled` outcome, not a `failed` one: failActivity
 * would escalate the toast to a persistent error and offer a retry.
 */
export function cancelDeduplicationActivity(
  registry: ActivityRegistryService | null,
  activityId: string | null
): void {
  if (registry && activityId) {
    registry.cancelActivity(activityId);
  }
}

export function failDeduplicationActivity(
  registry: ActivityRegistryService | null,
  activityId: string | null,
  error: unknown
): void {
  if (registry && activityId) {
    registry.failActivity(
      activityId,
      error instanceof Error ? error.message : 'Pipeline execution failed'
    );
  }
}

export function forwardStageToActivity(
  registry: ActivityRegistryService | null,
  activityId: string | null,
  event: PipelineStageEvent
): void {
  if (!registry || !activityId || event.status !== 'started') return;
  const display = STAGE_TO_DISPLAY[event.stage];
  if (display) {
    registry.updateActivity(activityId, {
      current_stage: display.name,
      completed_stages: display.completed,
      progress_percent: computeDeduplicationProgressPercent(event.stage),
    });
  }
}

export function completeDeduplicationActivity(
  registry: ActivityRegistryService | null,
  activityId: string | null,
  result: DeduplicationPipelineResult
): void {
  if (!registry || !activityId) return;
  registry.updateActivity(activityId, {
    current_stage: 'Group',
    completed_stages: 3,
    // Fill the bar before completion so the last tick isn't the clustering
    // band start — a bar that stalls at 92% reads as a hang.
    progress_percent: 100,
    context: {
      clusters: result.clusters.length,
      duplicates_found: result.duplicatesFound,
      total_entities: result.totalEntities,
      truncated: result.truncated,
      dropped_pairs: result.droppedPairs,
    },
  });
  registry.completeActivity(activityId);
}

export function updateDeduplicationProgress(
  registry: ActivityRegistryService | null,
  activityId: string | null,
  percent: number
): void {
  if (registry && activityId) {
    // Only `progress_percent` moves here: `items_total` counts entities
    // for the whole run, while sub-stage counters are pairs. Writing
    // pairs into an entity-denominated counter would make the activity
    // centre read "4000 of 200".
    registry.updateActivity(activityId, {
      progress_percent: percent,
    });
  }
}
