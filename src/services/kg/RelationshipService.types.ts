// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for RelationshipService
 *
 * This file contains all type definitions used by RelationshipService and its specialized services.
 * Import these types for type-only imports to avoid circular dependencies.
 *
 * @module RelationshipService.types
 */

// Common relationship types in the Knowledge Graph
export type RelationType =
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  | 'reports_to'
  | 'manages'
  // Company relationships
  | 'subsidiary_of'
  | 'partner_with'
  | 'competitor_of'
  // Meeting relationships
  | 'participated_in'
  | 'organized'
  | 'invited_to'
  // Tag relationships
  | 'tagged_with'
  | 'categorized_as'
  // Settings relationships
  | 'configured_for'
  | 'prefers'
  // Generic relationships
  | 'related_to'
  | 'associated_with'
  | 'derived_from';

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string; // Allow custom types
  properties?: Record<string, any>;

  // Relationship metadata
  strength?: number;
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
}

export interface CreateRelationOptions {
  from: string; // from_entity_id
  to: string; // to_entity_id
  type: RelationType | string;
  properties?: Record<string, any>;
  strength?: number; // Stored in properties JSON
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface QueryRelationOptions {
  from_entity_id?: string;
  to_entity_id?: string;
  relation_type?: RelationType | string;
  is_current?: boolean;
  limit?: number;
  offset?: number;
}

export interface NetworkQueryOptions {
  entity_id: string;
  relation_types?: (RelationType | string)[];
  depth?: number; // How many hops to traverse
  direction?: 'incoming' | 'outgoing' | 'both';
}

// New interfaces for recursive CTE network traversal
export interface NetworkGraph {
  rootEntity: any; // Entity from EntityService
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    maxDepth: number;
    cyclesDetected: number;
    executionTimeMs: number;
  };
}

export interface NetworkNode {
  entity: any; // Entity from EntityService
  depth: number;
  path: string[]; // IDs from root to this node
}

export interface NetworkEdge {
  from: string;
  to: string;
  relationType: string;
  properties?: any;
}

export interface NetworkTraversalOptions {
  relationTypes?: string[]; // Filter by specific relation types
  entityTypes?: string[]; // Filter by specific entity types
  includeMetadata?: boolean; // Include path and depth info
}

// Import ServiceResult for use in interface
import type { ServiceResult } from '../../types/services';

// Re-export ServiceResult for convenience
export type { ServiceResult };

/**
 * RelationshipService Interface
 *
 * This interface defines all public methods of RelationshipService/RelationshipServiceFacade.
 * Import this for type annotations.
 */
export interface RelationshipService {
  // Initialization
  initialize(): Promise<void>;
  isInitialized(): boolean;

  // CRUD operations
  createRelation(
    options: CreateRelationOptions
  ): Promise<ServiceResult<Relation>>;
  getRelation(id: string): Promise<ServiceResult<Relation | null>>;
  updateRelation(
    id: string,
    updates: Record<string, any>
  ): Promise<ServiceResult<Relation>>;
  deleteRelation(id: string): Promise<ServiceResult<boolean>>;

  // Query operations
  queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>>;
  getEntityRelations(
    entityId: string,
    options?: Partial<QueryRelationOptions>
  ): Promise<ServiceResult<Relation[]>>;
  relationExists(
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<boolean>;

  // Network operations
  traverseRelations(
    startId: string,
    depth: number,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<any[]>>;
  getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<NetworkGraph>>;
  getNetworkGraph(
    entityId: string,
    depth?: number,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<NetworkGraph>>;
  getEntityNetwork(
    entityId: string,
    depth?: number
  ): Promise<ServiceResult<NetworkGraph>>;
  findPath(
    fromId: string,
    toId: string,
    maxDepth?: number
  ): Promise<ServiceResult<string[]>>;

  // Helper operations
  createSymmetricRelation(options: any): Promise<ServiceResult<Relation[]>>;
  replaceRelationship(options: any): Promise<ServiceResult<Relation>>;
  cloneRelationship(
    relationId: string,
    newFromEntityId: string
  ): Promise<ServiceResult<Relation>>;
  mergeRelationships(options: any): Promise<ServiceResult<Relation[]>>;

  // Contact helper methods
  addEmailToContact(
    contactId: string,
    email: string,
    emailType?: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  addPhoneToContact(
    contactId: string,
    phone: string,
    phoneType?: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  linkContactToCompany(
    contactId: string,
    companyId: string,
    jobTitle?: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  addParticipantToMeeting(
    meetingId: string,
    participantId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  tagEntity(
    entityId: string,
    tagId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;

  // Statistics and analysis
  getRelationshipStats(entityId: string): Promise<
    ServiceResult<{
      total: number;
      byType: Record<string, number>;
      incoming: number;
      outgoing: number;
    }>
  >;
  findOrphanedEntities(entityType?: string): Promise<ServiceResult<any[]>>;
  /**
   * Find distinct to_entity_ids reached from any of the given from_entity_ids
   * via the specified relation type. Chunks the IN-clause to stay under
   * SQLite's parameter limit. Used by orphan-cleanup workflows.
   */
  findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>>;
  /**
   * Filter the given entity IDs down to those still current AND with no
   * active incoming relation of the specified type. Returns the IDs that
   * are now orphans and can safely be deleted.
   */
  findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>>;
  findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: string[]
  ): Promise<ServiceResult<any[]>>;

  // Batch operations
  getBatchRelationships(
    relationIds: string[]
  ): Promise<ServiceResult<Relation[]>>;

  // Validation and events
  setValidationEnabled(enabled: boolean): void;
  setEventsEnabled(enabled: boolean): void;
}
