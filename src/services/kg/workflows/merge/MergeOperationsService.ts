// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Operations Service
 * Handles property merging and relationship transfer operations
 */

import type { Entity } from '../../EntityService.types';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { RelationMergeResult } from '../../../../types/merge';
import {
  isPersonRelationType,
  reversePersonRelationType,
} from '../../../../shared/relations/personRelationTypes';

/**
 * Represents a relation to be processed during merge
 */
interface RelationToProcess {
  id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, unknown>;
}

type SelectiveRelationKind = 'email' | 'phone' | 'meeting';

const SELECTIVE_RELATION_KIND: Record<string, SelectiveRelationKind> = {
  has_email: 'email',
  has_phone: 'phone',
  has_meeting_id: 'meeting',
};

/**
 * Tracks existing relations on the representative entity
 */
interface ExistingRelationSets {
  email: Set<string>;
  phone: Set<string>;
  meeting: Set<string>;
}

/**
 * Options for processing duplicate relations
 */
interface ProcessDuplicateOptions {
  duplicateId: string;
  representativeId: string;
  selectedIds: Record<SelectiveRelationKind, string[]>;
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

/**
 * Options for processing a single relation
 */
interface ProcessRelationOptions {
  relation: RelationToProcess;
  representativeId: string;
  selectedIds: Record<SelectiveRelationKind, string[]>;
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

function transferredIdsFor(
  result: RelationMergeResult,
  kind: SelectiveRelationKind
): string[] {
  if (kind === 'email') return result.transferred_email_ids;
  if (kind === 'phone') return result.transferred_phone_ids;
  return result.transferred_meeting_ids;
}

function deletedIdsFor(
  result: RelationMergeResult,
  kind: SelectiveRelationKind
): string[] {
  if (kind === 'email') return result.deleted_email_ids;
  if (kind === 'phone') return result.deleted_phone_ids;
  return result.deleted_meeting_ids;
}

function isEmptyRelationProperty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Fills-only merge for nested plain objects (e.g. `dedupe_keys`).
 * Top-level `shouldMergeProperty('properties')` treats a present object as
 * populated, so a Gmail/Apple survivor's `email_keys` blocked the loser's
 * `linkedin_url_key` and LinkedIn lookup created a duplicate after auto-merge.
 */
function fillEmptyPlainObject(
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>
): Record<string, unknown> | null {
  const current: Record<string, unknown> = { ...existing };
  let changed = false;
  for (const [key, value] of Object.entries(incoming)) {
    if (isPlainObject(value) && isPlainObject(current[key])) {
      const nested = fillEmptyPlainObject(current[key], value);
      if (nested) {
        current[key] = nested;
        changed = true;
      }
      continue;
    }
    if (value && (!current[key] || current[key] === '')) {
      current[key] = value;
      changed = true;
    }
  }
  return changed ? current : null;
}

/**
 * Fills-only survivorship for relation properties: an incoming value is
 * written only onto a key the survivor leaves empty.
 *
 * Deliberately STRICTER than `shouldMergeProperty` (strategy `'properties'`),
 * which tests `!currentValue` and so treats `false` and `0` as empty. Here
 * only `undefined | null | ''` count. That difference matters for `works_at`:
 * a survivor carrying `is_current: false` has explicitly left the job, and the
 * looser rule would let a stale `is_current: true` from the duplicate
 * resurrect it. Returns a new object when at least one empty key was filled;
 * otherwise null.
 */
function fillEmptyRelationProperties(
  existing: Record<string, unknown> | undefined,
  incoming: Record<string, unknown> | undefined
): Record<string, unknown> | null {
  const current: Record<string, unknown> = { ...(existing ?? {}) };
  let changed = false;
  for (const [key, value] of Object.entries(incoming ?? {})) {
    if (value && isEmptyRelationProperty(current[key])) {
      current[key] = value;
      changed = true;
    }
  }
  return changed ? current : null;
}

export class MergeOperationsService {
  constructor(private readonly relationshipService: any) {}

  /**
   * Merge properties from multiple entities based on strategy
   *
   * When customProperties is a FieldSelections map (field name → entity ID),
   * the values are resolved to actual property values from the matching entity.
   */
  mergeProperties(
    primary: Entity,
    duplicates: Entity[],
    strategy: 'properties' | 'confidence' | 'manual',
    customProperties?: Record<string, any>
  ): Record<string, any> {
    let merged = { ...(primary.properties || {}) };

    // Apply custom properties (highest priority)
    // customProperties may be a FieldSelections map where values are entity IDs
    // indicating which entity's value to use for each field.
    if (customProperties) {
      const allEntities = [primary, ...duplicates];
      const entityMap = new Map(allEntities.map((e) => [e.id, e]));

      for (const [field, value] of Object.entries(customProperties)) {
        // Check if the value is an entity ID (resolve to actual property value)
        const sourceEntity = entityMap.get(value as string);
        if (sourceEntity) {
          merged[field] = sourceEntity.properties?.[field] ?? merged[field];
        } else {
          // Not an entity ID — use as a literal value
          merged[field] = value;
        }
      }
    }

    for (const duplicate of duplicates) {
      merged = this.mergeDuplicateProperties(
        merged,
        duplicate,
        primary,
        strategy
      );
    }

    return merged;
  }

  /**
   * Merge properties from a single duplicate entity
   */
  private mergeDuplicateProperties(
    merged: Record<string, any>,
    duplicate: Entity,
    primary: Entity,
    strategy: 'properties' | 'confidence' | 'manual'
  ): Record<string, any> {
    const dupProps = duplicate.properties || {};

    for (const [key, value] of Object.entries(dupProps)) {
      if (
        strategy === 'properties' &&
        isPlainObject(value) &&
        isPlainObject(merged[key])
      ) {
        const filled = fillEmptyPlainObject(merged[key], value);
        if (filled) merged[key] = filled;
        continue;
      }
      if (
        this.shouldMergeProperty(
          value,
          merged[key],
          duplicate,
          primary,
          strategy
        )
      ) {
        merged[key] = value;
      }
    }

    return merged;
  }

  /**
   * Determine if a property should be merged based on strategy
   */
  private shouldMergeProperty(
    value: any,
    currentValue: any,
    duplicate: Entity,
    primary: Entity,
    strategy: 'properties' | 'confidence' | 'manual'
  ): boolean {
    if (strategy === 'properties') {
      return value && (!currentValue || currentValue === '');
    }

    if (strategy === 'confidence') {
      return (duplicate.confidence || 0) > (primary.confidence || 0);
    }

    // For 'manual' strategy, keep primary values unless overridden by customProperties
    return false;
  }

  /**
   * Transfer relations from source entity to target entity.
   * `skipTypes` leaves already-handled selective types (email/phone/meeting)
   * on the source so a later cascade-delete is not a second transfer.
   *
   * When the target already has the same edge (common for `works_at` after
   * company dedup), fill empty properties on the surviving relation before
   * deleting the source edge. Skipping that fill permanently drops
   * employment title / `is_current` / dates that only lived on the loser.
   */
  async transferEntityRelations(
    sourceEntityId: string,
    targetEntityId: string,
    userId?: string,
    skipTypes: ReadonlySet<string> = new Set()
  ): Promise<number> {
    let transferCount = 0;

    // Failures below must throw so the enclosing merge transaction rolls
    // back: catching and continuing here used to delete the original
    // relation even when re-creating it on the target had failed,
    // permanently losing the relation while the merge still committed.
    const relationsResult = await this.relationshipService.getEntityRelations(
      sourceEntityId,
      'both'
    );

    if (!relationsResult.success) {
      throw new Error(
        `Failed to load relations of ${sourceEntityId} for merge: ${relationsResult.error ?? 'unknown error'}`
      );
    }

    const relations = relationsResult.data ?? [];

    // Transfer relations
    for (const relation of relations) {
      if (skipTypes.has(relation.relation_type)) continue;
      // Determine if this is an outgoing or incoming relation
      const isOutgoing = relation.from_entity_id === sourceEntityId;
      const newFromId = isOutgoing ? targetEntityId : relation.from_entity_id;
      const newToId = isOutgoing ? relation.to_entity_id : targetEntityId;

      // Check if relation already exists — for a person type also as its
      // current reverse / inverse (Story 95.1: one row per fact; the
      // validator would refuse the re-created edge and roll the merge back).
      const existing = await this.findExistingFact(
        newFromId,
        newToId,
        relation.relation_type
      );

      if (!existing) {
        await this.createTransferredRelation({
          fromId: newFromId,
          toId: newToId,
          incoming: relation,
          userId,
        });
        transferCount++;
      } else {
        await this.fillExistingRelationProperties({
          fromId: existing.fromId,
          toId: existing.toId,
          incoming: { ...relation, relation_type: existing.type },
        });
      }

      // Delete the original only once the target side is guaranteed to exist
      const deleteResult = await this.relationshipService.deleteRelation(
        relation.id
      );
      if (!deleteResult.success) {
        throw new Error(
          `Failed to delete original relation ${relation.id} during merge: ${deleteResult.error ?? 'unknown error'}`
        );
      }
    }

    return transferCount;
  }

  /**
   * The current edge that already holds this fact on the merge target: the
   * same direction, else (person types only) the reverse direction under
   * the symmetric type or the inverse (`reports_to`↔`manages`).
   */
  private async findExistingFact(
    fromId: string,
    toId: string,
    type: string
  ): Promise<{ fromId: string; toId: string; type: string } | null> {
    const same = await this.relationshipService.relationExists(
      fromId,
      toId,
      type
    );
    if (same.data) return { fromId, toId, type };

    const reverseType = isPersonRelationType(type)
      ? reversePersonRelationType(type)
      : null;
    if (!reverseType) return null;
    const reverse = await this.relationshipService.relationExists(
      toId,
      fromId,
      reverseType
    );
    return reverse.data
      ? { fromId: toId, toId: fromId, type: reverseType }
      : null;
  }

  private async createTransferredRelation(options: {
    fromId: string;
    toId: string;
    incoming: {
      id: string;
      relation_type: string;
      properties?: Record<string, unknown>;
    };
    userId?: string;
  }): Promise<void> {
    const { fromId, toId, incoming, userId } = options;
    const newRelationResult = await this.relationshipService.createRelation({
      from: fromId,
      to: toId,
      type: incoming.relation_type,
      properties: incoming.properties,
      userId,
    });

    if (!newRelationResult.success || !newRelationResult.data) {
      throw new Error(
        `Failed to transfer relation ${incoming.id} (${fromId} -[${incoming.relation_type}]-> ${toId}) during merge: ${newRelationResult.error ?? 'unknown error'}`
      );
    }
  }

  /**
   * Copy duplicate-only relation properties onto the surviving same-type
   * edge. Uses the same fills-only rule as `mergeProperties('properties')`.
   */
  private async fillExistingRelationProperties(options: {
    fromId: string;
    toId: string;
    incoming: {
      id: string;
      relation_type: string;
      properties?: Record<string, unknown>;
    };
  }): Promise<void> {
    const { fromId, toId, incoming } = options;
    const existingResult = await this.relationshipService.getEntityRelations(
      fromId,
      'outgoing'
    );
    if (!existingResult.success) {
      throw new Error(
        `Failed to load existing ${incoming.relation_type} on merge target ${fromId}: ${existingResult.error ?? 'unknown error'}`
      );
    }

    const existing = (existingResult.data ?? []).find(
      (candidate: {
        to_entity_id: string;
        relation_type: string;
        properties?: Record<string, unknown>;
        id: string;
      }) =>
        candidate.to_entity_id === toId &&
        candidate.relation_type === incoming.relation_type
    );
    if (!existing) {
      // `relationExists` and `getEntityRelationsByDirection` share the same
      // predicate (from/to/type + is_current = 1), so reaching this branch
      // means they disagreed. Returning quietly would fall through to the
      // `deleteRelation` below and drop the duplicate's properties — exactly
      // the data loss this fill exists to prevent — so fail the merge instead.
      throw new Error(
        `Merge target ${fromId} reports an existing ${incoming.relation_type} to ${toId} but it was not found when filling properties from relation ${incoming.id}`
      );
    }

    const filled = fillEmptyRelationProperties(
      existing.properties,
      incoming.properties
    );
    if (!filled) return;

    const updateResult = await this.relationshipService.updateRelation(
      existing.id,
      { properties: filled }
    );
    if (!updateResult?.success) {
      throw new Error(
        `Failed to merge properties onto existing relation ${existing.id} (${fromId} -[${incoming.relation_type}]-> ${toId}) during merge: ${updateResult?.error ?? 'unknown error'}`
      );
    }
  }

  /**
   * Selectively merge relations from duplicate contacts to representative.
   *
   * Transfers selected email/phone/meeting-id relations to the representative
   * contact, deletes non-selected relations of those types, then moves every
   * remaining relation (notes, employment, interactions, incoming edges)
   * so they are not cascade-deleted with the duplicate.
   *
   * @param representativeId - Contact ID to receive transferred relations
   * @param duplicateIds - Contact IDs whose relations will be processed
   * @param selectedEmailIds - Email entity IDs to transfer to representative
   * @param selectedPhoneIds - Phone entity IDs to transfer to representative
   * @param selectedMeetingIds - MeetingID entity IDs to transfer to representative
   * @returns Result with counts of transferred and deleted relations
   */
  async mergeRelationsSelectively(
    representativeId: string,
    duplicateIds: string[],
    selectedEmailIds: string[],
    selectedPhoneIds: string[],
    selectedMeetingIds: string[] = []
  ): Promise<ServiceResult<RelationMergeResult>> {
    const result: RelationMergeResult = {
      transferred_count: 0,
      deleted_count: 0,
      transferred_email_ids: [],
      transferred_phone_ids: [],
      transferred_meeting_ids: [],
      deleted_email_ids: [],
      deleted_phone_ids: [],
      deleted_meeting_ids: [],
    };

    // Failures propagate as throws so the caller's merge transaction rolls
    // back — converting them to a failure result here let the caller (which
    // only reads `.data`) commit a partial merge silently.
    const selectedIds = {
      email: selectedEmailIds,
      phone: selectedPhoneIds,
      meeting: selectedMeetingIds,
    };
    // DW-1317: the selection covers the representative's own emails, phones
    // and meeting ids too (the dialog lists and pre-ticks every candidate's),
    // so an unticked one of the representative is dropped as well. Undo
    // re-creates it from the representative's snapshot.
    const existingSets = await this.getExistingRepRelations(
      representativeId,
      selectedIds,
      result
    );

    for (const duplicateId of duplicateIds) {
      await this.processDuplicateRelations({
        duplicateId,
        representativeId,
        selectedIds,
        existingSets,
        result,
      });
      // Email/phone/meeting were already transferred or deleted. Everything
      // else still hangs off the duplicate and would vanish on cascade delete.
      await this.transferEntityRelations(
        duplicateId,
        representativeId,
        undefined,
        new Set(Object.keys(SELECTIVE_RELATION_KIND))
      );
    }

    return { success: true, data: result };
  }

  /**
   * Get existing email/phone/meeting-id relations on the representative
   * entity, dropping the ones the user did not select (DW-1317) — only the
   * kept ones count as existing.
   */
  private async getExistingRepRelations(
    representativeId: string,
    selectedIds: Record<SelectiveRelationKind, string[]>,
    mergeResult: RelationMergeResult
  ): Promise<ExistingRelationSets> {
    const result: ExistingRelationSets = {
      email: new Set<string>(),
      phone: new Set<string>(),
      meeting: new Set<string>(),
    };

    const repRelationsResult =
      await this.relationshipService.getEntityRelations(
        representativeId,
        'outgoing'
      );

    if (!repRelationsResult.success) {
      throw new Error(
        `Failed to load existing relations of ${representativeId} for merge: ${repRelationsResult.error ?? 'unknown error'}`
      );
    }

    if (!repRelationsResult.data) {
      return result;
    }

    for (const rel of repRelationsResult.data) {
      const kind = SELECTIVE_RELATION_KIND[rel.relation_type];
      if (!kind) continue;
      if (selectedIds[kind].includes(rel.to_entity_id)) {
        result[kind].add(rel.to_entity_id);
      } else {
        await this.deleteUnselectedRelation(rel, kind, mergeResult);
      }
    }

    return result;
  }

  /**
   * Process all relations from a single duplicate entity
   */
  private async processDuplicateRelations(
    options: ProcessDuplicateOptions
  ): Promise<void> {
    const { duplicateId, ...restOptions } = options;

    const relationsResult = await this.relationshipService.getEntityRelations(
      duplicateId,
      'outgoing'
    );

    if (!relationsResult.success) {
      throw new Error(
        `Failed to load relations of ${duplicateId} for selective merge: ${relationsResult.error ?? 'unknown error'}`
      );
    }

    if (!relationsResult.data) {
      return;
    }

    for (const relation of relationsResult.data) {
      await this.processSingleRelation({ relation, ...restOptions });
    }
  }

  /**
   * Process a single relation: either transfer or delete it
   */
  private async processSingleRelation(
    options: ProcessRelationOptions
  ): Promise<void> {
    const { relation, representativeId, selectedIds, existingSets, result } =
      options;

    const kind = SELECTIVE_RELATION_KIND[relation.relation_type];
    if (!kind) {
      return;
    }

    if (selectedIds[kind].includes(relation.to_entity_id)) {
      await this.transferRelation(
        relation,
        representativeId,
        kind,
        existingSets,
        result
      );
      return;
    }

    await this.deleteUnselectedRelation(relation, kind, result);
  }

  /**
   * Transfer a selected relation to the representative entity
   */
  private async transferRelation(
    relation: RelationToProcess,
    representativeId: string,
    kind: SelectiveRelationKind,
    existingSets: ExistingRelationSets,
    result: RelationMergeResult
  ): Promise<void> {
    const {
      id,
      to_entity_id: toEntityId,
      relation_type,
      properties,
    } = relation;
    const existingSet = existingSets[kind];
    const alreadyExists = existingSet.has(toEntityId);

    if (!alreadyExists) {
      const createResult = await this.relationshipService.createRelation({
        from: representativeId,
        to: toEntityId,
        type: relation_type,
        properties,
      });

      if (!createResult.success || !createResult.data) {
        throw new Error(
          `Failed to transfer relation ${id} (${representativeId} -[${relation_type}]-> ${toEntityId}) during merge: ${createResult.error ?? 'unknown error'}`
        );
      }

      result.transferred_count++;
      existingSet.add(toEntityId); // Prevent duplicates within same merge
      transferredIdsFor(result, kind).push(toEntityId);
    }

    // Delete the original only once the representative side is guaranteed
    const deleteResult = await this.relationshipService.deleteRelation(id);
    if (!deleteResult.success) {
      throw new Error(
        `Failed to delete original relation ${id} during merge: ${deleteResult.error ?? 'unknown error'}`
      );
    }
  }

  /**
   * Delete an unselected relation
   */
  private async deleteUnselectedRelation(
    relation: RelationToProcess,
    kind: SelectiveRelationKind,
    result: RelationMergeResult
  ): Promise<void> {
    const deleteResult = await this.relationshipService.deleteRelation(
      relation.id
    );
    if (!deleteResult.success) {
      throw new Error(
        `Failed to delete unselected relation ${relation.id} during merge: ${deleteResult.error ?? 'unknown error'}`
      );
    }
    result.deleted_count++;
    deletedIdsFor(result, kind).push(relation.to_entity_id);
  }
}
