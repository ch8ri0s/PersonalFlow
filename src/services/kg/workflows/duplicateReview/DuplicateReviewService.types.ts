// SPDX-License-Identifier: EUPL-1.2
/**
 * Public type contracts for the Duplicate Review workflow.
 *
 * Extracted from DuplicateReviewService so the orchestrator and its
 * delegate helpers share one definition. The original module re-exports
 * these so existing importers keep their import paths unchanged.
 *
 * @module duplicateReview/DuplicateReviewService.types
 */
import type { Entity } from '../../../../types/kg/entity.types';
import type {
  DuplicateGroup,
  DuplicateGroupMember,
} from '../../../../repositories/DuplicateGroupRepository';

/**
 * Options for duplicate detection
 */
export interface DetectDuplicatesOptions {
  entity_type: 'Contact' | 'Company';
  threshold?: number;
  detection_method?: 'vector' | 'fuzzy';
  create_groups?: boolean;
  batch_id?: string;
  /** PERF-02 — abort long find-all detection without waiting for completion */
  signal?: AbortSignal;
}

/**
 * Result of duplicate detection
 */
export interface DetectDuplicatesResult {
  duplicate_groups: DuplicateGroup[];
  total_groups: number;
  total_entities_affected: number;
  detection_time_ms: number;
}

/**
 * Batch session for review workflow
 */
export interface BatchSession {
  batch_id: string;
  entity_type: 'Contact' | 'Company';
  group_count: number;
  created_at: string;
}

/**
 * Duplicate group with hydrated entity members
 */
export interface DuplicateGroupWithEntities extends DuplicateGroup {
  members: Array<
    DuplicateGroupMember & {
      entity: Entity | null;
    }
  >;
}
