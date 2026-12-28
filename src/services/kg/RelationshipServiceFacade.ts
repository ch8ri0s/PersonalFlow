// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import { RequestContext } from '../../types/RequestContext';
import { CommonRelationshipHooks } from './events/RelationshipEventEmitter';
import type { RelationshipEventHandler } from './events/RelationshipEventEmitter';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from './graphChange/GraphChangePort';
import { emitEntityChanges } from './graphChange/entityGraphChange';

// Import specialized services
import { RelationshipCRUDService } from './relationship/RelationshipCRUDService';
import { RelationshipHelperService } from './relationship/RelationshipHelperService';
import { RelationshipNetworkService } from './relationship/RelationshipNetworkService';
import { RelationshipQueryService } from './relationship/RelationshipQueryService';
import { KnownPersonallyService } from './relationship/KnownPersonallyService';

// Import types from RelationshipService.types
import type {
  Relation,
  CreateRelationOptions,
  QueryRelationOptions,
  NetworkQueryOptions,
  NetworkGraph,
  NetworkTraversalOptions,
  RelationType,
  RelationshipService,
  GraphEdgeRelation,
  ContactPersonRelation,
  KnownPersonallyState,
  EmploymentAsOf,
  ContactAtCompany,
  OnboardingGraphSnapshot,
} from './RelationshipService.types';

export interface RelationshipServiceFacadeOptions {
  /**
   * Outward channel for committed writes (AD-28; Story 80.2). A relation
   * write is announced as `updated` on its endpoint entities — the renderer
   * caches key on entity types, not on relations. Defaults to the no-op port.
   */
  graphChangePort?: GraphChangePort;
}

/**
 * Facade for RelationshipService that delegates to specialized services.
 * Provides backward compatibility while using the new decomposed architecture.
 *
 * This facade maintains the exact same public API as the original RelationshipService,
 * ensuring zero breaking changes for existing code.
 */
export class RelationshipServiceFacade
  extends BaseService
  implements RelationshipService
{
  private readonly crudService: RelationshipCRUDService;
  private readonly helperService: RelationshipHelperService;
  private readonly networkService: RelationshipNetworkService;
  private readonly queryService: RelationshipQueryService;
  private readonly knownPersonally: KnownPersonallyService;
  private readonly graphChangePort: GraphChangePort;

  constructor(
    db: IDatabaseAccess,
    options: RelationshipServiceFacadeOptions = {}
  ) {
    super('RelationshipService', db as any); // Keep original service name for compatibility
    this.graphChangePort = options.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;

    // Initialize specialized services
    this.crudService = new RelationshipCRUDService(db);
    this.helperService = new RelationshipHelperService(db);
    this.networkService = new RelationshipNetworkService(db);
    this.queryService = new RelationshipQueryService(db);
    this.knownPersonally = new KnownPersonallyService(this.crudService);
  }

  protected async initializeService(): Promise<void> {
    // Initialize all specialized services
    await this.crudService.initialize();
    await this.helperService.initialize();
    await this.networkService.initialize();
    await this.queryService.initialize();

    // Register default hooks (same as original)
    this.registerDefaultHooks();
  }

  /**
   * Register default lifecycle hooks for relationships
   */
  private registerDefaultHooks(): void {
    const eventEmitter = this.crudService.getEventEmitter();
    // Pass the canonical IDatabaseAccess (the hooks only call db.prepare) instead
    // of the raw better-sqlite3 handle — single-hop, no reach-through.
    const db = this.db!;

    // Update entity timestamps when relationships change
    eventEmitter.on(
      'afterCreate',
      CommonRelationshipHooks.updateEntityTimestamps(db)
    );
    eventEmitter.on(
      'afterUpdate',
      CommonRelationshipHooks.updateEntityTimestamps(db)
    );

    // Log relationship changes to observations
    eventEmitter.on(
      'afterCreate',
      CommonRelationshipHooks.logToObservations(db)
    );
    eventEmitter.on(
      'afterUpdate',
      CommonRelationshipHooks.logToObservations(db)
    );
    eventEmitter.on(
      'afterDelete',
      CommonRelationshipHooks.logToObservations(db)
    );

    // Validate consistency after creation
    eventEmitter.on(
      'afterCreate',
      CommonRelationshipHooks.validateConsistency(db)
    );
  }

  // ==========================================
  // CONFIGURATION METHODS
  // ==========================================

  /**
   * Enable or disable relationship validation
   */
  setValidationEnabled(enabled: boolean): void {
    this.crudService.setValidationEnabled(enabled);
  }

  /**
   * Enable or disable relationship events
   */
  setEventsEnabled(enabled: boolean): void {
    this.crudService.setEventsEnabled(enabled);
  }

  /**
   * Register event handler for relationship lifecycle
   */
  onRelationshipEvent(
    event:
      | 'beforeCreate'
      | 'afterCreate'
      | 'beforeUpdate'
      | 'afterUpdate'
      | 'beforeDelete'
      | 'afterDelete',
    handler: RelationshipEventHandler
  ): void {
    this.crudService.getEventEmitter().on(event, handler);
  }

  /**
   * Get the event emitter instance
   */
  getEventEmitter() {
    return this.crudService.getEventEmitter();
  }

  /**
   * Get the validator instance
   */
  getValidator() {
    return this.crudService.getValidator();
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.crudService.clearStatementCache();
    this.networkService.clearStatementCache();
  }

  /**
   * Announce a committed relation write as `updated` on both endpoints,
   * grouped by endpoint type (AD-28). Runs inside the write method's await
   * chain so a surrounding transaction scope holds it until COMMIT. Endpoints
   * that no longer resolve are skipped; a lookup failure never fails the
   * write that already happened.
   */
  private announceEndpoints(
    relation:
      Pick<Relation, 'from_entity_id' | 'to_entity_id'> | null | undefined
  ): void {
    if (!relation) return;
    try {
      const ids = [relation.from_entity_id, relation.to_entity_id];
      const types = this.crudService.getEntityTypes(ids);
      emitEntityChanges(
        this.graphChangePort,
        'updated',
        ids.map((id) => ({ id, type: types.get(id) ?? '' }))
      );
    } catch (error) {
      logger.warn('Relation change announcement skipped', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // ==========================================
  // CRUD OPERATIONS (delegate to RelationshipCRUDService)
  // ==========================================

  async createRelation(
    options: CreateRelationOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Relation>> {
    const result = await this.crudService.createRelation(options, context);
    if (result.success) this.announceEndpoints(result.data);
    return result;
  }

  async getRelation(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Relation | null>> {
    return this.crudService.getRelation(id, context);
  }

  async deleteRelation(
    id: string,
    userId?: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>> {
    // Endpoints are read before the soft-delete hides the row. The read
    // includes ended rows: an ended relation can be deleted too (Story 95.2).
    const before = this.crudService.getUndeletedRelationEndpoints(id);
    const result = await this.crudService.deleteRelation(id, userId, context);
    if (result.success) this.announceEndpoints(before);
    return result;
  }

  async updateRelation(
    id: string,
    updates: {
      properties?: Record<string, any>;
      valid_to?: string;
      strength?: number;
      confidence?: number;
    },
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    const result = await this.crudService.updateRelation(id, updates, userId);
    if (result.success) this.announceEndpoints(result.data);
    return result;
  }

  /**
   * Atomically end a relation as of a given date — sets `valid_to = asOfDate`
   * and `is_current = 0` in one SQL statement. See
   * {@link RelationshipCRUDService.endRelation} for full semantics.
   */
  async endRelation(
    id: string,
    asOfDate: string,
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    const result = await this.crudService.endRelation(id, asOfDate, userId);
    if (result.success) this.announceEndpoints(result.data);
    return result;
  }

  /**
   * Story 95.2 — person relations of one contact, both directions, current
   * and ended, for the profile's Relationships card.
   */
  async listPersonRelationsForContact(
    contactId: string
  ): Promise<ServiceResult<ContactPersonRelation[]>> {
    return this.queryService.listPersonRelationsForContact(contactId);
  }

  /** Story 95.3 — whether the user knows this contact ("I know them"). */
  async getKnownPersonally(
    contactId: string
  ): Promise<ServiceResult<KnownPersonallyState>> {
    return this.knownPersonally.get(contactId);
  }

  /**
   * Story 95.3 — switch "I know them" on (create or reopen the User →
   * contact `knows` row) or off (end it as of `asOfDate`). A no-op writes and
   * announces nothing; a write announces both endpoints.
   */
  async setKnownPersonally(
    contactId: string,
    known: boolean,
    asOfDate: string
  ): Promise<ServiceResult<KnownPersonallyState>> {
    const result = await this.knownPersonally.set(contactId, known, asOfDate);
    if (!result.success || !result.data) return { ...result, data: undefined };
    this.announceEndpoints(result.data.written);
    return { success: true, data: result.data.state };
  }

  async queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>> {
    return this.crudService.queryRelations(options);
  }

  async getEntityRelations(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both',
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[]>> {
    return this.crudService.getEntityRelations(
      entityId,
      direction,
      agent_scope
    );
  }

  async relationExists(
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<ServiceResult<boolean>> {
    return this.crudService.relationExists(from, to, type);
  }

  async getBatchRelationships(
    entityIds: string[],
    relationTypes?: string[]
  ): Promise<ServiceResult<Record<string, Relation[]>>> {
    return this.crudService.getBatchRelationships(entityIds, relationTypes);
  }

  async getGraphEdges(
    entityIds: string[],
    limit?: number
  ): Promise<ServiceResult<GraphEdgeRelation[]>> {
    return this.queryService.getGraphEdges(entityIds, limit);
  }

  // ==========================================
  // NETWORK OPERATIONS (delegate to RelationshipNetworkService)
  // ==========================================

  async traverseRelations(
    entityId: string,
    depth: number = 1,
    relationType?: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<any[]>> {
    return this.networkService.traverseRelations(
      entityId,
      depth,
      relationType,
      direction
    );
  }

  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 3,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[][]>> {
    return this.networkService.findPath(
      fromEntityId,
      toEntityId,
      maxDepth,
      agent_scope
    );
  }

  async getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<{ entities: Set<string>; relations: Relation[] }>> {
    return this.networkService.getNetwork(options);
  }

  async getNetworkGraph(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return this.networkService.getNetworkGraph(options);
  }

  async getEntityNetwork(
    entityId: string,
    maxDepth: number = 3,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return this.networkService.getEntityNetwork(entityId, maxDepth, options);
  }

  // ==========================================
  // HELPER METHODS (delegate to RelationshipHelperService)
  // ==========================================

  async createSymmetricRelation(options: {
    entity1: string;
    entity2: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<{ forward: Relation; reverse: Relation }>> {
    return this.helperService.createSymmetricRelation(options);
  }

  async replaceRelationship(options: {
    from: string;
    oldTo: string;
    newTo: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<Relation>> {
    return this.helperService.replaceRelationship(options);
  }

  async cloneRelationship(
    relationId: string,
    newFromEntityId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.cloneRelationship(
      relationId,
      newFromEntityId,
      userId
    );
  }

  async mergeRelationships(options: {
    sourceEntityIds: string[];
    targetEntityId: string;
    relationTypes?: (RelationType | string)[];
    userId?: string;
  }): Promise<
    ServiceResult<{ merged: number; skipped: number; errors: string[] }>
  > {
    return this.helperService.mergeRelationships(options);
  }

  async addEmailToContact(
    contactId: string,
    emailId: string,
    isPrimary: boolean = false
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.addEmailToContact(contactId, emailId, isPrimary);
  }

  async addPhoneToContact(
    contactId: string,
    phoneId: string,
    phoneType: string = 'mobile'
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.addPhoneToContact(contactId, phoneId, phoneType);
  }

  async linkContactToCompany(
    contactId: string,
    companyId: string,
    role?: string
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.linkContactToCompany(contactId, companyId, role);
  }

  async updateContactCompany(
    contactId: string,
    newCompanyId: string,
    jobTitle?: string
  ): Promise<ServiceResult<{ historical?: Relation; current: Relation }>> {
    return this.helperService.updateContactCompany(
      contactId,
      newCompanyId,
      jobTitle
    );
  }

  async addParticipantToMeeting(
    meetingId: string,
    contactId: string
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.addParticipantToMeeting(meetingId, contactId);
  }

  async tagEntity(
    entityId: string,
    tagId: string
  ): Promise<ServiceResult<Relation>> {
    return this.helperService.tagEntity(entityId, tagId);
  }

  // ==========================================
  // QUERY OPERATIONS (delegate to RelationshipQueryService)
  // ==========================================

  async getRelationshipStats(entityId: string): Promise<
    ServiceResult<{
      total: number;
      byType: Record<string, number>;
      incoming: number;
      outgoing: number;
    }>
  > {
    return this.queryService.getRelationshipStats(entityId);
  }

  // Story 56.2 (FR-AR40) — point-in-time employment queries.
  async employerAsOf(
    contactId: string,
    date: string
  ): Promise<ServiceResult<EmploymentAsOf[]>> {
    return this.queryService.employerAsOf(contactId, date);
  }

  async contactsAtCompany(
    companyId: string,
    date: string,
    periodEnd?: string
  ): Promise<ServiceResult<ContactAtCompany[]>> {
    return this.queryService.contactsAtCompany(companyId, date, periodEnd);
  }

  // Story 93.2 — the onboarding graph pane's compact read.
  async getOnboardingGraph(
    limit?: number
  ): Promise<ServiceResult<OnboardingGraphSnapshot>> {
    return this.queryService.getOnboardingGraph(limit);
  }

  async findOrphanedEntities(
    entityType?: string
  ): Promise<ServiceResult<any[]>> {
    return this.queryService.findOrphanedEntities(entityType);
  }

  async findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return this.queryService.findToEntityIdsByFromIds(
      fromEntityIds,
      relationType
    );
  }

  async findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return this.queryService.findOrphanedEntityIds(
      candidateEntityIds,
      relationType
    );
  }

  async findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: (RelationType | string)[],
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<any[]>> {
    return this.queryService.findCommonConnections(
      entity1Id,
      entity2Id,
      relationTypes,
      agent_scope
    );
  }

  // ==========================================
  // BATCH OPERATIONS (exposed for internal use)
  // ==========================================

  async batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>> {
    return this.queryService.batchCheckRelationExists(checks);
  }
}
