// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Repository Interface
 * Provides Knowledge Graph-specific operations for entity relationships
 */

import { IRepository } from './IRepository';
import type {
  PersonRelationSide,
  PersonRelationType,
} from '../../shared/relations/personRelationTypes';

export interface RelationData {
  id?: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string; // Matches DB column name
  properties?: Record<string, any>;
  confidence?: number;
  source?: string;
  created_by?: string;
  updated_by?: string;
}

export interface Relation extends Required<Omit<RelationData, 'id'>> {
  id: string;
  is_current: boolean;
  /**
   * Lifecycle-end / tombstone timestamp COLUMN (set by
   * `RelationshipCRUDService.endRelation`). Undefined while the relation is
   * still current. Not mirrored into `properties` JSON — read it here for a
   * relation's genuine tenure end (career-history dedup, asOf).
   */
  valid_to?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface RelationSearchOptions {
  from_entity_id?: string;
  to_entity_id?: string;
  relation_type?: string; // Matches DB column name
  relation_types?: string[]; // Matches DB column name
  bidirectional?: boolean;
  limit?: number;
  offset?: number;
  confidence_threshold?: number;
  include_deleted?: boolean;
  orderBy?: 'relation_type' | 'created_at' | 'updated_at' | 'confidence';
  orderDirection?: 'ASC' | 'DESC';
}

export interface RelationCreateData extends Omit<RelationData, 'id'> {
  // All fields from RelationData except id
}

export interface RelationUpdateData extends Partial<
  Omit<RelationData, 'id' | 'from_entity_id' | 'to_entity_id'>
> {
  // Partial update data, cannot change id or entity IDs
}

export interface EntityWithRelations {
  entity_id: string;
  relation_type: string;
  relation_properties: Record<string, any>;
  related_entity_id: string;
  related_entity_type: string;
  related_entity_name: string;
  related_entity_properties: Record<string, any>;
}

/**
 * Lean edge projection for graph-rendering consumers (e.g. the "show all"
 * relationship graph view). Deliberately omits confidence/source/audit/
 * timestamp columns that graph renderers never read — only the fields
 * needed to draw an edge: endpoints, type, and the properties bag (which
 * carries job_title/is_current/start_date/end_date/strength for
 * employment edges).
 */
export interface RelationEdge {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, any>;
}

export interface IRelationRepository extends IRepository<
  Relation,
  RelationCreateData,
  RelationUpdateData
> {
  /**
   * Find relations by entity ID (from or to)
   */
  findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]>;

  /**
   * Find outgoing relations from an entity
   */
  findFromEntity(
    fromEntityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id'>
  ): Promise<Relation[]>;

  /**
   * Find incoming relations to an entity
   */
  findToEntity(
    toEntityId: string,
    options?: Omit<RelationSearchOptions, 'to_entity_id'>
  ): Promise<Relation[]>;

  /**
   * Find relations between two entities
   */
  findBetweenEntities(
    entityId1: string,
    entityId2: string,
    bidirectional?: boolean
  ): Promise<Relation[]>;

  /**
   * Find relations by type
   */
  findByType(
    relationType: string,
    options?: Omit<RelationSearchOptions, 'relation_type'>
  ): Promise<Relation[]>;

  /**
   * Find relations by types
   */
  findByTypes(
    relationTypes: string[],
    options?: Omit<RelationSearchOptions, 'relation_types'>
  ): Promise<Relation[]>;

  /**
   * Search relations with filters
   */
  search(options: RelationSearchOptions): Promise<Relation[]>;

  /**
   * Get entity network (entity with all its relations and related entities)
   */
  getEntityNetwork(
    entityId: string,
    depth?: number,
    relationTypes?: string[]
  ): Promise<EntityWithRelations[]>;

  /**
   * Traverse relations from an entity
   */
  traverseFromEntity(
    entityId: string,
    relationTypes?: string[],
    depth?: number,
    visited?: Set<string>
  ): Promise<Array<{ path: string[]; relation: Relation; depth: number }>>;

  /**
   * Find shortest path between two entities
   */
  findShortestPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number
  ): Promise<Relation[] | null>;

  /**
   * Soft delete relation (set is_current = false)
   */
  softDelete(id: string): Promise<boolean>;

  /**
   * Restore soft-deleted relation
   */
  restore(id: string): Promise<boolean>;

  /**
   * Find deleted relations
   */
  findDeleted(entityId?: string): Promise<Relation[]>;

  /**
   * Delete all relations for an entity
   */
  deleteAllForEntity(entityId: string): Promise<number>;

  /**
   * Count relations by entity
   */
  countByEntity(entityId: string): Promise<number>;

  /**
   * Batch count related entities of a given type for multiple source entities.
   * Used to efficiently count contacts per company without N+1 queries.
   */
  batchCountRelatedEntities(
    entityIds: string[],
    relatedEntityType: string
  ): Promise<Map<string, number>>;

  /**
   * Count relations by type
   */
  countByType(type: string): Promise<number>;

  /**
   * Get all relation types
   */
  getRelationTypes(): Promise<string[]>;

  /**
   * Check if relation exists between entities
   */
  existsBetween(
    fromEntityId: string,
    toEntityId: string,
    relationType?: string
  ): Promise<boolean>;

  /**
   * Validate relation data before creation/update
   */
  validateRelation(
    data: RelationCreateData | RelationUpdateData
  ): Promise<{ valid: boolean; errors: string[] }>;

  /**
   * Count direct (depth-1) connections grouped by relation type, counting
   * relations in either direction (from or to the entity).
   */
  getBidirectionalCountByType(
    entityId: string
  ): Array<{ relation_type: string; count: number }>;

  /**
   * Count distinct second-degree (depth-2) connections for an entity,
   * excluding the source entity itself.
   */
  getSecondDegreeConnectionCount(entityId: string): number;
}

/**
 * Story 95.2 — one person relation as the contact profile lists it: the row
 * seen from one contact (`side` is that contact's endpoint), with the other
 * contact's id and display name. Ended rows (`is_current: false`) carry their
 * end date in `valid_to`; soft-deleted rows are never returned.
 */
export interface ContactPersonRelation {
  relation_id: string;
  relation_type: PersonRelationType;
  side: PersonRelationSide;
  other_contact_id: string;
  other_contact_name: string | null;
  is_current: boolean;
  created_at: string;
  valid_to: string | null;
}
