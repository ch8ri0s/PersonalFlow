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
