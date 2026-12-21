/**
 * Entity Merge Service Types
 * Extracted interfaces and types for EntityMergeService
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { DeleteEntityOptions, Entity } from '../EntityService.types';
import type { MergeHistoryRepository } from '../../../repositories/MergeHistoryRepository';
import type { ContactSnapshotRepository } from '../../../repositories/ContactSnapshotRepository';
import type { FieldProvenanceRepository } from '../../../repositories/FieldProvenanceRepository';
import type { TransactionManager } from '../TransactionManager';
import type { GraphChangePort } from '../graphChange/GraphChangePort';
import type { BlockingKeyRekeyer } from './deduplication/blocking/rekeyContacts';
import type {
  QueryRelationOptions,
  Relation,
} from '../RelationshipService.types';

export type { BlockingKeyRekeyer };

type CreateEntityOptions = { userId?: string };

/** Minimal interface for EntityService dependency (avoids circular imports) */
export interface EntityServiceLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  createEntity(
    type: string,
    data: Record<string, unknown>,
    options?: CreateEntityOptions
  ): Promise<ServiceResult<Entity>>;
  updateEntity(
    idOrOptions:
      string | { id: string; data: Record<string, unknown>; userId?: string },
    updates?: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
  deleteEntity(
    id: string,
    userId?: string,
    options?: DeleteEntityOptions
  ): Promise<ServiceResult<{ deleted: boolean; entityId: string }>>;
  getEntitiesByType(type: string): Promise<ServiceResult<Entity[]>>;
  /**
   * Flip is_current=1 on the most recent soft-deleted row for this entity ID.
   * Used by undoMerge to restore source entities to their original UUIDs
   * (rather than creating clones via createEntity).
   */
  restoreSoftDeletedEntityById(
    id: string,
    userId?: string
  ): Promise<ServiceResult<boolean>>;
}

/** Minimal interface for RelationshipService dependency */
export interface RelationshipServiceLike {
  getEntityRelations(
    entityId: string,
    directionOrOptions?:
      'incoming' | 'outgoing' | 'both' | Partial<QueryRelationOptions>
  ): Promise<ServiceResult<Relation[]>>;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
    userId?: string;
  }): Promise<ServiceResult<unknown>>;
  deleteRelation(id: string, userId?: string): Promise<ServiceResult<unknown>>;
}

/** Minimal interface for DeduplicationService dependency (avoids circular imports) */
export interface DeduplicationServiceLike {
  findDuplicatesFlat(
    entity: Entity,
    options?: {
      threshold?: number;
      entityType?: string;
      maxCandidates?: number;
      candidates?: Entity[];
    }
  ): Promise<ServiceResult<Entity[]>>;
}

/** Entity merge options */
export interface EntityMergeOptions {
  primary_entity_id: string;
  duplicate_entity_ids: string[];
  merge_strategy: 'properties' | 'confidence' | 'manual';
  merge_relations?: boolean;
  custom_properties?: Record<string, unknown>;
  user_id?: string;
}

/** Entity merge result */
export interface EntityMergeResult {
  merged_entity: Entity;
  merged_count: number;
  transferred_relations: number;
  deleted_entities: string[];
  warnings: string[];
  merge_history_id?: string;
}

/** Dependencies for EntityMergeService */
export interface EntityMergeServiceDependencies {
  entityService: EntityServiceLike;
  relationshipService: RelationshipServiceLike;
  transactionManager: TransactionManager;
  mergeHistoryRepo: MergeHistoryRepository;
  snapshotRepo: ContactSnapshotRepository;
  fieldProvenanceRepo: FieldProvenanceRepository;
  /** Canonical duplicate-finding pipeline (Epic A3.1 — required). */
  deduplicationService: DeduplicationServiceLike;
  /** Announces the survivor after undo (AD-28). Defaults to the no-op port. */
  graphChangePort?: GraphChangePort;
  /**
   * DW-301: the stored-state blocking-key service. When given, the survivor
   * and the losers of a committed merge (and every contact an undo restores)
   * are re-keyed after commit. Omitted → keys are left as they were.
   */
  blockingKeyService?: BlockingKeyRekeyer;
}
