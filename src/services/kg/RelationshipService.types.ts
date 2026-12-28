// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for RelationshipService
 *
 * This file contains all type definitions used by RelationshipService and its specialized services.
 * Import these types for type-only imports to avoid circular dependencies.
 *
 * @module RelationshipService.types
 */

import type {
  PersonRelationSide,
  PersonRelationType,
} from '../../shared/relations/personRelationTypes';

// Common relationship types in the Knowledge Graph
export type RelationType =
  // Person-to-person relationships (Story 95.1): the one shared list —
  // knows, colleague_of, reports_to/manages, mentored_by, …
  | PersonRelationType
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  // Company relationships
  | 'subsidiary_of'
  | 'partner_with'
  | 'competitor_of'
  // Meeting relationships
  | 'participated_in'
  | 'organized'
  | 'invited_to'
  // Inferred connections (promoted from co-attendance / shared signals)
  | 'met_at'
  // Task relationships (M9): Task -> Contact | Company. Hidden from graph views.
  | 'task_for'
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

/**
 * Story 95.1 drift guard (checked by `npm run typecheck`): no person-like
 * literal may sit in `RelationType` beside the shared `PersonRelationType`.
 * Fails to compile when one is added by hand (e.g. `'colleagues'`).
 */
type AssertNever<T extends never> = T;
type PersonLikeLiteral = `${
  | 'knows'
  | 'colleague'
  | 'classmate'
  | 'neighbo'
  | 'family'
  | 'report'
  | 'manage'
  | 'mentor'
  | 'referr'
  | 'introduc'}${string}`;
export type NoStrayPersonRelationType = AssertNever<
  Extract<Exclude<RelationType, PersonRelationType>, PersonLikeLiteral>
>;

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

  // Temporal
  /**
   * @deprecated Column dropped by migration 20260712000000 (Story 56.1 /
   * ADR-015) — always `undefined`. Kept on the type only because several
   * legacy row mappers still assign it; do not read it. Employment start
   * lives in `properties.start_date` (see `works_at_start_date`).
   */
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
  /**
   * When true, return BOTH current AND lifecycle-ended relations (rows whose
   * `is_current` COLUMN was flipped to 0 by `endRelation` — e.g. a `works_at`
   * rotated away by a LinkedIn job change or Apple-Contacts sync). Hard/soft
   * tombstones (`deleted_at` set) are still excluded. Career-history dedup needs
   * this so an ended stint remains visible and is not recreated as a duplicate.
   * Takes precedence over `is_current`.
   */
  includeEnded?: boolean;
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
  isCurrent?: boolean;
  properties?: Record<string, unknown>;
}

export interface NetworkTraversalOptions {
  relationTypes?: string[]; // Filter by specific relation types
  entityTypes?: string[]; // Filter by specific entity types
  includeMetadata?: boolean; // Include path and depth info
}

/**
 * Lean edge projection for graph-rendering consumers (e.g. the "show all"
 * relationship graph view). Mirrors `RelationEdge` from
 * `repositories/interfaces/IRelationRepository` structurally — kept as a
 * separate declaration so this module stays a dependency leaf (see the
 * `RelationshipService` interface doc comment below).
 */
export interface GraphEdgeRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string; // Typically a RelationType value; string to mirror RelationEdge
  properties: Record<string, any>;
}

/**
 * Story 95.2 — one person relation seen from one contact (the profile's
 * Relationships card). Mirrors `ContactPersonRelation` from
 * `repositories/interfaces/IRelationRepository` structurally — a separate
 * declaration keeps this module a dependency leaf.
 */
export interface ContactPersonRelation {
  relation_id: string;
  relation_type: PersonRelationType;
  /** The endpoint the listed contact is on. */
  side: PersonRelationSide;
  other_contact_id: string;
  other_contact_name: string | null;
  is_current: boolean;
  created_at: string;
  /** End date of an ended relation; null while current. */
  valid_to: string | null;
}

/**
 * Story 95.3 — whether the user knows a contact personally ("I know them"):
 * a current `knows` relation from the single `User` entity to the contact.
 */
export interface KnownPersonallyState {
  contact_id: string;
  known_personally: boolean;
}

// Import ServiceResult for use in downstream consumers
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { RequestContext } from '../../types/RequestContext';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';

// Re-export ServiceResult for convenience
export type { ServiceResult };

/**
 * RelationshipService — structural public contract for RelationshipServiceFacade.
 *
 * A hand-written interface (not a `= RelationshipServiceFacade` class alias) so
 * this module stays a dependency leaf and does not import the facade — that
 * alias was a load-bearing edge in a large services/repositories/types import
 * cycle. Drift is prevented structurally: `RelationshipServiceFacade implements
 * RelationshipService`, so the build fails if the facade stops satisfying it.
 * The interface is the subset of the facade surface typed consumers rely on.
 */
/**
 * Story 56.2 (FR-AR40) — one active `works_at` for a contact as of a date.
 * `is_current` reflects the stored JSON (`is_current !== false` && null end).
 */
export interface EmploymentAsOf {
  relation_id: string;
  company_id: string;
  company_name: string | null;
  job_title: string | null;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
}

/**
 * Story 93.2 — the onboarding graph pane's compact snapshot. `contact_total`
 * and `organisation_total` are true `COUNT(*)` totals; the arrays are capped
 * and in arrival order (`created_at, id`). `links` are current `works_at`
 * rows between a returned contact and a returned organisation.
 */
export interface OnboardingGraphSnapshot {
  contact_total: number;
  organisation_total: number;
  contacts: Array<{ id: string }>;
  organisations: Array<{ id: string; name: string }>;
  links: Array<{ contact_id: string; organisation_id: string }>;
}

/** Story 56.2 (FR-AR40) — one contact whose `works_at` at a company was active
 *  on (or overlapped) the queried date/period. */
export interface ContactAtCompany {
  relation_id: string;
  contact_id: string;
  contact_name: string | null;
  job_title: string | null;
  start_date: string | null;
  end_date: string | null;
}

export interface RelationshipService {
  // Inherited from BaseService
  initialize(): Promise<void>;
  isInitialized(): boolean;
  getServiceName(): string;
  shutdown(): Promise<void>;

  // Configuration
  setValidationEnabled(enabled: boolean): void;
  setEventsEnabled(enabled: boolean): void;
  clearStatementCache(): void;

  // CRUD
  createRelation(
    options: CreateRelationOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Relation>>;
  getRelation(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Relation | null>>;
  deleteRelation(
    id: string,
    userId?: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>>;
  updateRelation(
    id: string,
    updates: {
      properties?: Record<string, any>;
      valid_to?: string;
      strength?: number;
      confidence?: number;
    },
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  endRelation(
    id: string,
    asOfDate: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  // Story 95.2 — the contact profile's person relations (both directions)
  listPersonRelationsForContact(
    contactId: string
  ): Promise<ServiceResult<ContactPersonRelation[]>>;
  // Story 95.3 — "I know them" (User → contact `knows`)
  getKnownPersonally(
    contactId: string
  ): Promise<ServiceResult<KnownPersonallyState>>;
  setKnownPersonally(
    contactId: string,
    known: boolean,
    asOfDate: string
  ): Promise<ServiceResult<KnownPersonallyState>>;
  queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>>;
  getEntityRelations(
    entityId: string,
    direction?: 'incoming' | 'outgoing' | 'both',
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[]>>;
  relationExists(
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<ServiceResult<boolean>>;
  getBatchRelationships(
    entityIds: string[],
    relationTypes?: string[]
  ): Promise<ServiceResult<Record<string, Relation[]>>>;
  getGraphEdges(
    entityIds: string[],
    limit?: number
  ): Promise<ServiceResult<GraphEdgeRelation[]>>;

  // Network
  traverseRelations(
    entityId: string,
    depth?: number,
    relationType?: string,
    direction?: 'incoming' | 'outgoing' | 'both'
  ): Promise<ServiceResult<any[]>>;
  findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[][]>>;
  getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<{ entities: Set<string>; relations: Relation[] }>>;
  getNetworkGraph(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<NetworkGraph>>;
  getEntityNetwork(
    entityId: string,
    maxDepth?: number,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<NetworkGraph>>;

  // Helpers
  createSymmetricRelation(options: {
    entity1: string;
    entity2: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<{ forward: Relation; reverse: Relation }>>;
  replaceRelationship(options: {
    from: string;
    oldTo: string;
    newTo: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<Relation>>;
  cloneRelationship(
    relationId: string,
    newFromEntityId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  mergeRelationships(options: {
    sourceEntityIds: string[];
    targetEntityId: string;
    relationTypes?: (RelationType | string)[];
    userId?: string;
  }): Promise<
    ServiceResult<{ merged: number; skipped: number; errors: string[] }>
  >;
  addEmailToContact(
    contactId: string,
    emailId: string,
    isPrimary?: boolean
  ): Promise<ServiceResult<Relation>>;
  addPhoneToContact(
    contactId: string,
    phoneId: string,
    phoneType?: string
  ): Promise<ServiceResult<Relation>>;
  linkContactToCompany(
    contactId: string,
    companyId: string,
    role?: string
  ): Promise<ServiceResult<Relation>>;
  updateContactCompany(
    contactId: string,
    newCompanyId: string,
    jobTitle?: string
  ): Promise<ServiceResult<{ historical?: Relation; current: Relation }>>;
  addParticipantToMeeting(
    meetingId: string,
    contactId: string
  ): Promise<ServiceResult<Relation>>;
  tagEntity(entityId: string, tagId: string): Promise<ServiceResult<Relation>>;

  // Query
  getRelationshipStats(entityId: string): Promise<
    ServiceResult<{
      total: number;
      byType: Record<string, number>;
      incoming: number;
      outgoing: number;
    }>
  >;
  findOrphanedEntities(entityType?: string): Promise<ServiceResult<any[]>>;
  findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>>;
  findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>>;
  findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: (RelationType | string)[],
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<any[]>>;

  // Story 56.2 — point-in-time employment queries (FR-AR40)
  employerAsOf(
    contactId: string,
    date: string
  ): Promise<ServiceResult<EmploymentAsOf[]>>;
  contactsAtCompany(
    companyId: string,
    date: string,
    periodEnd?: string
  ): Promise<ServiceResult<ContactAtCompany[]>>;

  // Story 93.2 — the onboarding graph pane's compact read
  getOnboardingGraph(
    limit?: number
  ): Promise<ServiceResult<OnboardingGraphSnapshot>>;

  // Batch
  batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>>;
}
