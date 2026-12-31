// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared shapes of the N-way merge's selective relation handling
 * (email / phone / meeting-id edges), split out of `MergeOperationsService`
 * to keep that file under the `max-lines` budget.
 *
 * @module merge/selectiveRelations
 */
import type { RelationMergeResult } from '../../../../types/merge';

/**
 * Represents a relation to be processed during merge
 */
export interface RelationToProcess {
  id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, unknown>;
}

export type SelectiveRelationKind = 'email' | 'phone' | 'meeting';

export const SELECTIVE_RELATION_KIND: Record<string, SelectiveRelationKind> = {
  has_email: 'email',
  has_phone: 'phone',
  has_meeting_id: 'meeting',
};

/**
 * Tracks existing relations on the representative entity
 */
export interface ExistingRelationSets {
  email: Set<string>;
  phone: Set<string>;
  meeting: Set<string>;
}

/**
 * Options for processing duplicate relations
 */
export interface ProcessDuplicateOptions {
  duplicateId: string;
  representativeId: string;
  selectedIds: Record<SelectiveRelationKind, string[]>;
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

/**
 * Options for processing a single relation
 */
export interface ProcessRelationOptions {
  relation: RelationToProcess;
  representativeId: string;
  selectedIds: Record<SelectiveRelationKind, string[]>;
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

export function transferredIdsFor(
  result: RelationMergeResult,
  kind: SelectiveRelationKind
): string[] {
  if (kind === 'email') return result.transferred_email_ids;
  if (kind === 'phone') return result.transferred_phone_ids;
  return result.transferred_meeting_ids;
}

export function deletedIdsFor(
  result: RelationMergeResult,
  kind: SelectiveRelationKind
): string[] {
  if (kind === 'email') return result.deleted_email_ids;
  if (kind === 'phone') return result.deleted_phone_ids;
  return result.deleted_meeting_ids;
}
