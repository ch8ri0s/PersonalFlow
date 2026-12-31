// SPDX-License-Identifier: EUPL-1.2
/**
 * Roll back relations the merge copied onto the survivor.
 *
 * Merge transfers (or selectively copies) loser edges onto the target and
 * leaves the target itself current. Undo restores the losers and their
 * snapshot edges, then reverts target *properties* — but until this tap
 * the survivor kept every transferred has_email / works_at / incoming
 * edge. Two live contacts then share an email, which re-triggers dedup
 * and shows the loser's methods on the wrong card.
 *
 * Only edges that appear on a loser snapshot after remapping onto the
 * target, and that the target snapshot did *not* already have, are
 * removed. That keeps the survivor's own pre-merge graph even when its
 * relationship snapshot is missing/empty.
 */

import { logger } from '../../../../utils/logger';
import { DatabaseError } from '../../../../utils/errors';
import type { ContactSnapshot } from '../../../../repositories/ContactSnapshotRepository';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

export interface RevertibleRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
}

export interface RelationshipReverter {
  getEntityRelations(
    entityId: string,
    direction?: 'incoming' | 'outgoing' | 'both'
  ): Promise<ServiceResult<RevertibleRelation[]>>;
  deleteRelation(id: string, userId?: string): Promise<ServiceResult<unknown>>;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
    userId?: string;
  }): Promise<ServiceResult<unknown>>;
}

interface SnapshotEdge {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, unknown>;
}

export function relationIdentityKey(
  fromEntityId: string,
  toEntityId: string,
  relationType: string
): string {
  return `${fromEntityId}\0${toEntityId}\0${relationType}`;
}

function asSnapshotEdge(
  item: unknown,
  fallbackType: string
): SnapshotEdge | null {
  if (!item || typeof item !== 'object') return null;
  const row = item as Record<string, unknown>;
  const from = typeof row.from_entity_id === 'string' ? row.from_entity_id : '';
  const to = typeof row.to_entity_id === 'string' ? row.to_entity_id : '';
  const typed = typeof row.relation_type === 'string' ? row.relation_type : '';
  const type = typed || fallbackType;
  if (!from || !to || !type) return null;
  const properties =
    row.properties && typeof row.properties === 'object'
      ? (row.properties as Record<string, unknown>)
      : undefined;
  return {
    from_entity_id: from,
    to_entity_id: to,
    relation_type: type,
    ...(properties ? { properties } : {}),
  };
}

export function flattenSnapshotRelations(
  grouped: Record<string, unknown> | null | undefined
): SnapshotEdge[] {
  if (!grouped || typeof grouped !== 'object') return [];
  const edges: SnapshotEdge[] = [];
  for (const [fallbackType, raw] of Object.entries(grouped)) {
    if (!Array.isArray(raw)) continue;
    for (const item of raw) {
      const edge = asSnapshotEdge(item, fallbackType);
      if (edge) edges.push(edge);
    }
  }
  return edges;
}

function remapEdgeToTarget(
  edge: SnapshotEdge,
  sourceEntityId: string,
  targetEntityId: string
): SnapshotEdge {
  return {
    from_entity_id:
      edge.from_entity_id === sourceEntityId
        ? targetEntityId
        : edge.from_entity_id,
    to_entity_id:
      edge.to_entity_id === sourceEntityId ? targetEntityId : edge.to_entity_id,
    relation_type: edge.relation_type,
  };
}

/**
 * Edges the merge would have created on the survivor: each loser snapshot
 * edge remapped onto the target, minus edges the target already had.
 */
export function collectTransferredRelationKeys(
  targetEntityId: string,
  sourceEntityIds: readonly string[],
  snapshots: readonly ContactSnapshot[]
): Set<string> {
  const targetSnapshot = snapshots.find((s) => s.entity_id === targetEntityId);
  const targetKeys = new Set(
    flattenSnapshotRelations(targetSnapshot?.snapshot_relationships).map(
      (edge) =>
        relationIdentityKey(
          edge.from_entity_id,
          edge.to_entity_id,
          edge.relation_type
        )
    )
  );

  const transferred = new Set<string>();
  for (const sourceId of sourceEntityIds) {
    const snapshot = snapshots.find((s) => s.entity_id === sourceId);
    if (!snapshot) continue;
    for (const edge of flattenSnapshotRelations(
      snapshot.snapshot_relationships
    )) {
      const remapped = remapEdgeToTarget(edge, sourceId, targetEntityId);
      const key = relationIdentityKey(
        remapped.from_entity_id,
        remapped.to_entity_id,
        remapped.relation_type
      );
      if (!targetKeys.has(key)) transferred.add(key);
    }
  }
  return transferred;
}

interface RevertRelationshipsOptions {
  relationshipService: RelationshipReverter;
  targetEntityId: string;
  sourceEntityIds: readonly string[];
  snapshots: readonly ContactSnapshot[];
  userId: string;
}

async function dropTransferredRelation(
  opts: RevertRelationshipsOptions,
  relation: RevertibleRelation
): Promise<void> {
  const deleteResult = await opts.relationshipService.deleteRelation(
    relation.id,
    opts.userId
  );
  if (deleteResult.success) return;

  logger.error('Failed to drop a merge-transferred relation during undo', {
    targetEntityId: opts.targetEntityId,
    relationId: relation.id,
    relationType: relation.relation_type,
    operation: 'undoMerge',
    error: deleteResult.error,
  });
  throw new DatabaseError(
    `Failed to revert transferred relation ${relation.id} on ${opts.targetEntityId}`,
    {
      targetEntityId: opts.targetEntityId,
      relationId: relation.id,
      operation: 'undoMerge',
      error: deleteResult.error,
    }
  );
}

export async function revertTargetRelationshipsFromSnapshot(
  opts: RevertRelationshipsOptions
): Promise<void> {
  const transferred = collectTransferredRelationKeys(
    opts.targetEntityId,
    opts.sourceEntityIds,
    opts.snapshots
  );
  if (transferred.size === 0) return;

  const currentResult = await opts.relationshipService.getEntityRelations(
    opts.targetEntityId,
    'both'
  );
  if (!currentResult.success) {
    throw new DatabaseError(
      `Failed to load survivor relations for merge undo: ${currentResult.error ?? 'unknown error'}`,
      {
        targetEntityId: opts.targetEntityId,
        operation: 'undoMerge',
        error: currentResult.error,
      }
    );
  }

  for (const relation of currentResult.data ?? []) {
    const key = relationIdentityKey(
      relation.from_entity_id,
      relation.to_entity_id,
      relation.relation_type
    );
    if (!transferred.has(key)) continue;

    // Sequential on purpose: undo runs inside TransactionManager's manual
    // BEGIN/ROLLBACK. With Promise.all, the first failure would reject and
    // roll back while sibling deletes are still pending; they would then land
    // outside the transaction and auto-commit.
    await dropTransferredRelation(opts, relation); // NOSONAR S9382
  }
}

/** Contact-method edges a field-selection merge may drop from the survivor. */
const SURVIVOR_METHOD_RELATION_TYPES = new Set([
  'has_email',
  'has_phone',
  'has_meeting_id',
]);

/**
 * DW-1317: a field-selection merge drops the survivor's own unticked
 * email / phone / meeting-id edges. Re-create every such edge of the
 * survivor's pre-merge snapshot that is no longer current. Sequential for
 * the same transaction reason as {@link revertTargetRelationshipsFromSnapshot};
 * a failed create throws so the undo rolls back.
 */
export async function restoreTargetDroppedMethodRelations(
  opts: RevertRelationshipsOptions
): Promise<void> {
  const targetSnapshot = opts.snapshots.find(
    (snapshot) => snapshot.entity_id === opts.targetEntityId
  );
  const wanted = flattenSnapshotRelations(
    targetSnapshot?.snapshot_relationships
  ).filter(
    (edge) =>
      edge.from_entity_id === opts.targetEntityId &&
      SURVIVOR_METHOD_RELATION_TYPES.has(edge.relation_type)
  );
  if (wanted.length === 0) return;

  const currentResult = await opts.relationshipService.getEntityRelations(
    opts.targetEntityId,
    'outgoing'
  );
  if (!currentResult.success) {
    throw new DatabaseError(
      `Failed to load survivor relations for merge undo: ${currentResult.error ?? 'unknown error'}`,
      { targetEntityId: opts.targetEntityId, operation: 'undoMerge' }
    );
  }
  const current = new Set(
    (currentResult.data ?? []).map((relation) =>
      relationIdentityKey(
        relation.from_entity_id,
        relation.to_entity_id,
        relation.relation_type
      )
    )
  );

  for (const edge of wanted) {
    const key = relationIdentityKey(
      edge.from_entity_id,
      edge.to_entity_id,
      edge.relation_type
    );
    if (current.has(key)) continue;
    const created = await opts.relationshipService.createRelation({
      from: edge.from_entity_id,
      to: edge.to_entity_id,
      type: edge.relation_type,
      properties: edge.properties,
      userId: opts.userId,
    }); // NOSONAR S9382 — sequential inside the undo transaction
    if (!created.success) {
      throw new DatabaseError(
        `Failed to restore relation ${key} on ${opts.targetEntityId} during merge undo`,
        {
          targetEntityId: opts.targetEntityId,
          operation: 'undoMerge',
          error: created.error,
        }
      );
    }
    current.add(key);
  }
}
