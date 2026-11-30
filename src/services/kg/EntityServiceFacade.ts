// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityServiceFacade — the EntityService implementation.
 *
 * Delegates CRUD, batch, query, cache, contact-list, and validation to
 * specialized services. Persistence for version history is injected
 * (`entityRepository`); this class must not construct repositories.
 * Add new public methods on a specialist, not here.
 */

import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type {
  Entity,
  EntityType,
  EntityCreateData,
  EntityUpdateData,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
  ContactListOptions,
  ContactListResult,
  ContactListStats,
  CacheStats,
  DeleteEntityResult,
} from '../../types/kg';
import type { DeleteEntityOptions, EntityService } from './EntityService.types';
import type { FieldUpdateSource } from '../../types/kg/fieldUpdate.types';

import { EntityCRUDFacade, type DuplicateCheckCreateResult } from './crud';
import {
  EntityEventEmitter,
  type EntityEventHandler,
  type EntityEventPayload,
  type EntityEventType,
} from './events/EntityEventEmitter';
import {
  EntityBatchService,
  BatchCreateResult,
  BatchUpdateResult,
  BatchDeleteResult,
} from './batch/EntityBatchService';
import { EntityQueryBuilder } from './query/EntityQueryBuilder';
import { EntityCacheService } from './cache/EntityCacheService';
import { ContactListService } from './contacts/ContactListService';
import { EntityValidationService } from './validation/EntityValidationService';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from './graphChange/GraphChangePort';
import { emitEntityChanges } from './graphChange/entityGraphChange';
import { deferToCommit } from './graphChange/graphChangeScope';

/**
 * Version-history persistence used by getEntityHistory.
 * Satisfied by EntityRepository at the composition root.
 */
export interface EntityHistoryStore {
  getEntityHistory(id: string): Promise<Entity[]>;
}

export interface EntityServiceFacadeOptions {
  entityRepository: EntityHistoryStore;
  entityEventEmitter?: EntityEventEmitter;
  /**
   * Outward channel for committed writes (AD-28; Story 80.2). The Electron
   * composition injects the after-commit-wrapped `kg:change` adapter; every
   * other composition gets the no-op port.
   */
  graphChangePort?: GraphChangePort;
}

/**
 * EntityServiceFacade
 *
 * Delegates to specialized services:
 * - EntityCRUDService: Basic CRUD operations
 * - EntityBatchService: Batch operations
 * - EntityQueryBuilder: Complex queries
 * - EntityCacheService: Caching
 * - ContactListService: Contact list management
 * - EntityValidationService: Validation
 */

export class EntityServiceFacade extends BaseService implements EntityService {
  private readonly entityRepository: EntityHistoryStore;
  private readonly entityEventEmitter: EntityEventEmitter;
  private readonly graphChangePort: GraphChangePort;

  // eslint-disable-next-line max-params -- Facade pattern requires multiple specialized services
  constructor(
    db: IDatabaseAccess,
    private readonly entityCRUD: EntityCRUDFacade,
    private readonly entityBatch: EntityBatchService,
    private readonly entityQuery: EntityQueryBuilder,
    private readonly entityCache: EntityCacheService,
    private readonly contactList: ContactListService,
    private readonly entityValidation: EntityValidationService,
    options: EntityServiceFacadeOptions
  ) {
    super('EntityServiceFacade', db as any);
    this.entityRepository = options.entityRepository;
    this.entityEventEmitter =
      options.entityEventEmitter ?? new EntityEventEmitter();
    this.graphChangePort = options.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
  }

  /**
   * Announce a committed write through the port (AD-28). Called inside the
   * write method's own await chain, so a surrounding `TransactionManager`
   * scope buffers it until COMMIT and drops it on ROLLBACK.
   */
  private announce(
    operation: 'created' | 'updated' | 'deleted',
    entity: { id: string; type: string } | null | undefined
  ): void {
    if (!entity) return;
    emitEntityChanges(this.graphChangePort, operation, [entity]);
  }

  /**
   * Fire an in-process entity event after the surrounding transaction commits
   * (DW-365). Inside a `TransactionManager` / approval scope the event waits
   * for the outermost COMMIT and is dropped on ROLLBACK, like `announce()`;
   * outside any scope it fires at once. Not awaited: emit must not block the
   * caller (NFR-SE1), and a failing handler never fails the write.
   */
  private emitAfterCommit(
    event: EntityEventType,
    payload: EntityEventPayload
  ): void {
    deferToCommit(
      () => this.entityEventEmitter.emitAsync(event, payload),
      `entity ${event} event`
    );
  }

  /**
   * Subscribe to entity lifecycle events ('created' | 'updated' | 'deleted').
   * Used by EntityEmbeddingService (Story 45.3) and future consumers.
   */
  onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void {
    this.entityEventEmitter.on(event, handler);
  }

  /** Remove a handler previously registered via {@link onEntityEvent}. */
  offEntityEvent(event: EntityEventType, handler: EntityEventHandler): void {
    this.entityEventEmitter.off(event, handler);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  // ==================== CRUD Operations ====================

  // Overloads reflect the runtime reality: callers pass either
  // (type, data) or the legacy options-bag {type, data, ...}.
  // The wider `string` overload exists because some plugin-side callers
  // (typed via the narrow EntityServiceLike) pass `string` rather than
  // the strict EntityType union — the facade still routes through
  // EntityCRUD.create which accepts both at runtime.
  async createEntity(
    type: EntityType,
    data: EntityCreateData
  ): Promise<ServiceResult<Entity>>;
  async createEntity(
    type: string,
    data: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
  async createEntity(options: {
    type: EntityType;
    name?: string;
    data: EntityCreateData;
    userId?: string;
    confidence?: number;
    source?: string;
  }): Promise<ServiceResult<Entity>>;
  async createEntity(
    typeOrOptions:
      | EntityType
      | string
      | {
          type: EntityType;
          name?: string;
          data: EntityCreateData;
          userId?: string;
          confidence?: number;
          source?: string;
        },
    data?: EntityCreateData | Record<string, unknown>
  ): Promise<ServiceResult<Entity>> {
    // Support both signatures:
    // 1. createEntity(type, data) - new signature
    // 2. createEntity({ type, name, data, userId, confidence, source }) - legacy signature
    let result: ServiceResult<Entity>;
    if (typeof typeOrOptions === 'string') {
      // New signature: createEntity(type, data). Cast at the boundary
      // because the loose `string` overload accepts any string at the
      // public API (see overload comment above), while EntityCRUD.create
      // requires the strict EntityType union internally.
      result = await this.entityCRUD.create(
        typeOrOptions as EntityType,
        data as EntityCreateData
      );
    } else {
      // Legacy signature: createEntity({ type, name, data, userId })
      result = await this.entityCRUD.create(
        typeOrOptions.type,
        typeOrOptions.data,
        {
          userId: typeOrOptions.userId,
          confidence: typeOrOptions.confidence,
          source: typeOrOptions.source,
        }
      );
    }

    // Emit after successful create, once the surrounding transaction commits
    // (Story 45.1 / FR-SE1, FR-SE2; DW-365).
    if (result.success && result.data) {
      this.announce('created', result.data);
      this.emitAfterCommit('created', {
        entity: result.data,
        timestamp: new Date(),
      });
    }

    return result;
  }

  /**
   * Create entity with optional duplicate detection
   * Returns duplicates if found, allowing caller to decide action (skip, merge, or create anyway)
   *
   * @param type - Entity type (Contact, Company, etc.)
   * @param data - Entity data to create
   * @param options - Create options including duplicate check settings
   * @returns Result containing either created entity or duplicate information
   */
  async createEntityWithDuplicateCheck(
    type: EntityType,
    data: EntityCreateData,
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
      /** Skip duplicate check and create anyway (default: false) */
      skipDuplicateCheck?: boolean;
      /** Similarity threshold for duplicate detection (0-1, default: 0.7) */
      similarityThreshold?: number;
      /** Maximum duplicates to return (default: 5) */
      maxDuplicates?: number;
    }
  ): Promise<ServiceResult<DuplicateCheckCreateResult>> {
    const result = await this.entityCRUD.createWithDuplicateCheck(
      type,
      data,
      options
    );
    if (result.success) this.announce('created', result.data?.entity);
    return result;
  }

  async getEntity(id: string): Promise<ServiceResult<Entity | null>> {
    return this.entityCRUD.getById(id);
  }

  // Overloads reflect the auto-wrap behavior at runtime: passing a raw
  // property bag (e.g. { first_name: 'John' }) is accepted and wrapped
  // into { properties: {...} } by the implementation below. Many plugin
  // callers (apple-contacts, gmail OAuth, linkedin) rely on this; the
  // type system should declare it explicitly rather than have callers
  // discover it at runtime.
  //
  // Story 40.2: `source` (default 'system') is recorded on the
  // `field_update` observations the write emits (ADR-0048).
  async updateEntity(
    id: string,
    updates: EntityUpdateData,
    options?: { source?: FieldUpdateSource }
  ): Promise<ServiceResult<Entity>>;
  async updateEntity(
    id: string,
    updates: Record<string, unknown>,
    options?: { source?: FieldUpdateSource }
  ): Promise<ServiceResult<Entity>>;
  async updateEntity(options: {
    id: string;
    data: EntityUpdateData;
    userId?: string;
    source?: FieldUpdateSource;
  }): Promise<ServiceResult<Entity>>;
  async updateEntity(
    idOrOptions:
      | string
      | {
          id: string;
          data: EntityUpdateData;
          userId?: string;
          source?: FieldUpdateSource;
        },
    updates?: EntityUpdateData | Record<string, unknown>,
    callOptions?: { source?: FieldUpdateSource }
  ): Promise<ServiceResult<Entity>> {
    // Support both signatures:
    // 1. updateEntity(id, updates) - new signature
    // 2. updateEntity({ id, data, userId }) - legacy signature

    // Normalize to (id, updateData, options) regardless of call signature so that
    // we can fetch the pre-update snapshot once and share the emit logic.
    let id: string;
    let updateData: EntityUpdateData;
    let updateOptions:
      { userId?: string; source?: FieldUpdateSource } | undefined;

    if (typeof idOrOptions === 'string') {
      id = idOrOptions;
      updateData = updates!.properties
        ? updates!
        : { properties: updates as any };
      updateOptions = callOptions?.source
        ? { source: callOptions.source }
        : undefined;
    } else {
      id = idOrOptions.id;
      updateData = idOrOptions.data.properties
        ? idOrOptions.data
        : { properties: idOrOptions.data as any };
      updateOptions = {
        userId: idOrOptions.userId,
        source: idOrOptions.source,
      };
    }

    // Snapshot pre-update state for the 'updated' event payload (Story 45.1).
    // Fetched before delegating so subscribers can compare old vs new field values.
    const beforeResult = await this.getEntity(id);
    const oldEntity =
      beforeResult.success && beforeResult.data ? beforeResult.data : undefined;

    const result = await this.entityCRUD.update(id, updateData, updateOptions);
    if (result.success) this.announce('updated', result.data);

    // Emit after successful update, once committed (Story 45.1 / FR-SE1;
    // DW-365). Triple guard: ServiceResult.data is optional even on success
    // paths (memory rule: service-result-not-discriminated).
    if (result.success && result.data && oldEntity) {
      this.emitAfterCommit('updated', {
        entity: result.data,
        oldEntity,
        timestamp: new Date(),
      });
    }

    return result;
  }

  /**
   * Story 55.1: mark an entity verified — stamp `last_verified_at = at`
   * (defaults to now) via the dedicated write path, leaving `updated_at`
   * untouched. Used by explicit "mark verified" actions and by the LinkedIn
   * embedded-tab/capture apply paths. Does NOT emit an edit event or write an
   * audit observation of an edit — verification is not a field change. It is
   * announced as `updated` so open views refresh the freshness state.
   */
  async markVerified(
    id: string,
    at?: string
  ): Promise<ServiceResult<{ lastVerifiedAt: string }>> {
    const when = at ?? new Date().toISOString();
    const changed = this.entityCRUD.markVerified(id, when);
    if (!changed) {
      return {
        success: false,
        error: `Entity ${id} not found`,
        code: 'ENTITY_NOT_FOUND',
      };
    }
    const after = await this.getEntity(id);
    if (after.success) this.announce('updated', after.data);
    return { success: true, data: { lastVerifiedAt: when } };
  }

  async deleteEntity(
    id: string,
    userId?: string,
    options?: DeleteEntityOptions
  ): Promise<ServiceResult<DeleteEntityResult>> {
    // Snapshot the pre-delete entity so the 'deleted' event can carry the
    // last-known state (the EntityEventType contract has always declared
    // 'deleted'; it was simply never emitted — Story 53.7 completes it so the
    // Apple write-back tap's soft-delete → tombstone path is reachable, not
    // dead code). Fetched before delegating, mirroring updateEntity's snapshot.
    const beforeResult = await this.getEntity(id);
    const oldEntity =
      beforeResult.success && beforeResult.data ? beforeResult.data : undefined;

    const result = await this.entityCRUD.delete(id, { userId });
    // The type comes from the pre-delete snapshot: the row is gone from
    // current reads once the soft-delete lands.
    if (result.success) this.announce('deleted', oldEntity);

    // Emit after successful soft-delete, once committed (Story 45.1; DW-365).
    // `oldEntity` may be undefined if the row was already gone; subscribers
    // guard on it.
    if (result.success && oldEntity) {
      this.emitAfterCommit('deleted', {
        entity: oldEntity,
        oldEntity,
        userId,
        timestamp: new Date(),
        // DW-335: present only for a merge, so subscribers can skip it.
        ...(options?.cause ? { metadata: { cause: options.cause } } : {}),
      });
    }

    return result;
  }

  async getCascadeImpact(
    id: string
  ): Promise<
    ServiceResult<{ relationCount: number; observationCount: number }>
  > {
    return this.entityCRUD.getCascadeImpact(id);
  }

  async restoreEntity(
    id: string,
    deletedAt: string,
    userId?: string
  ): Promise<ServiceResult<boolean>> {
    const result = await this.entityCRUD.restore(id, deletedAt, { userId });
    if (result.success) {
      await this.emitRestore(id, userId);
    }
    return result;
  }

  /**
   * Restore the most-recently soft-deleted row for an entity by ID alone,
   * without requiring the caller to know the exact `deletedAt` timestamp.
   * Used by undo flows (e.g. MergeSnapshotService) where the caller knows
   * an entity was just soft-deleted but doesn't have its lifecycle metadata.
   */
  async restoreSoftDeletedEntityById(
    id: string,
    userId?: string
  ): Promise<ServiceResult<boolean>> {
    const result = await this.entityCRUD.restoreSoftDeletedById(id, { userId });
    if (result.success) {
      await this.emitRestore(id, userId);
    }
    return result;
  }

  /**
   * Announce a restore. Outward (AD-28) it is `created`: the row reappears
   * in list views, the contract `contact:bulkRestore` always broadcast.
   * In-domain, undo must reach write-back taps the same way delete does.
   * Soft-delete emits `deleted` (Story 53.7); restore has no dedicated event
   * kind, so reuse `updated` with the revived entity. AppleWriteBackTap
   * treats that as a revive of a tombstoned apple source record.
   *
   * Awaited (not `void`) so the port emission and the in-process event stay
   * inside a surrounding transaction scope; a lookup failure never fails the
   * committed restore.
   */
  private async emitRestore(id: string, userId?: string): Promise<void> {
    try {
      const after = await this.getEntity(id);
      if (!after.success || !after.data) return;
      this.announce('created', after.data);
      this.emitAfterCommit('updated', {
        entity: after.data,
        userId,
        timestamp: new Date(),
      });
    } catch {
      // Best-effort: the restore already committed.
    }
  }

  async entityExists(id: string): Promise<ServiceResult<boolean>> {
    return this.entityCRUD.exists(id);
  }

  // ==================== Query Operations ====================

  async queryEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<EntityQueryResult>> {
    return agent_scope
      ? this.entityQuery.buildEntityQuery(filters, options, agent_scope)
      : this.entityQuery.buildEntityQuery(filters, options);
  }

  /**
   * Search entities — convenience wrapper around queryEntities that returns
   * the entity array. Uses the default list projection (embedding BLOB
   * omitted). Callers that score on `entity.embedding` (review-time
   * DetectionPipeline) must pass `{ include_embedding: true }`.
   */
  async searchEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<Entity[]>> {
    const result = await this.entityQuery.buildEntityQuery(filters, options);
    if (!result.success) {
      return {
        success: false,
        error: result.error,
      };
    }

    return {
      success: true,
      data: result.data!.entities,
    };
  }

  async countEntities(
    filters: EntityQueryFilter
  ): Promise<ServiceResult<number>> {
    return this.entityQuery.countEntities(filters);
  }

  // ==================== Batch Operations ====================

  async batchCreate(
    entities: any[]
  ): Promise<ServiceResult<BatchCreateResult>> {
    return this.entityBatch.batchCreate(entities as any);
  }

  async batchUpdate(updates: any[]): Promise<ServiceResult<BatchUpdateResult>> {
    return this.entityBatch.batchUpdate(updates as any);
  }

  async batchDelete(ids: string[]): Promise<ServiceResult<BatchDeleteResult>> {
    return this.entityBatch.batchDelete(ids);
  }

  async batchGet(ids: string[]): Promise<ServiceResult<Entity[]>> {
    return this.entityBatch.batchGet(ids);
  }

  // Alias for batchGet - used by IPC handlers
  async getEntitiesByIds(ids: string[]): Promise<ServiceResult<Entity[]>> {
    return this.entityBatch.batchGet(ids);
  }

  // ==================== Contact List Operations ====================

  async getContactList(
    options?: ContactListOptions
  ): Promise<ServiceResult<ContactListResult>> {
    return this.contactList.getContactList(options);
  }

  async refreshContactCache(): Promise<ServiceResult<void>> {
    return this.contactList.refreshContactCache();
  }

  async getContactListStats(): Promise<ServiceResult<ContactListStats>> {
    return this.contactList.getContactListStats();
  }

  // ==================== Cache Operations ====================

  getCacheStats(): CacheStats {
    return this.entityCache.getCacheStats();
  }

  clearCache(): void {
    this.entityCache.clearCache();
  }

  // ==================== Validation Operations ====================

  extractEntityName(type: EntityType, data: Record<string, any>): string {
    return this.entityValidation.extractEntityName(type, data);
  }

  sanitizeEntityData(data: Record<string, any>): Record<string, any> {
    return this.entityValidation.sanitizeEntityData(data);
  }

  mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any> {
    return this.entityValidation.mergeEntityData(existing, updates);
  }

  // ==================== Navigation Operations ====================

  /**
   * Get navigation info for an entity (previous and next IDs)
   * Delegates to EntityQueryBuilder for efficient cursor-based navigation
   */
  async getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>> {
    return this.entityQuery.getEntityNavigation(currentId, entityType);
  }

  // ==================== Convenience Methods (Legacy Compatibility) ====================

  /**
   * Get entities by type - convenience wrapper around queryEntities
   * @deprecated Use queryEntities({ type }) instead
   */
  async getEntitiesByType(
    type: EntityType,
    limit?: number
  ): Promise<ServiceResult<Entity[]>> {
    // Full entities, embedding included: the merge/intelligence candidate
    // pool (EntityMergeService, DuplicationIntelligenceService) scores on
    // `entity.embedding`. Review-time DetectionPipeline uses searchEntities
    // with the same opt-in. List/paging callers use queryEntities, which
    // projects the BLOB away by default.
    const result = await this.queryEntities(
      { type },
      { limit, include_embedding: true }
    );
    if (!result.success) {
      return result as unknown as ServiceResult<Entity[]>;
    }
    return {
      success: true,
      data: result.data!.entities,
    };
  }

  /**
   * Get entity version history (all versions, not just current)
   * Returns entities ordered by created_at DESC
   */
  async getEntityHistory(id: string): Promise<ServiceResult<Entity[]>> {
    const entities = await this.entityRepository.getEntityHistory(id);
    return {
      success: true,
      data: entities,
    };
  }

  /**
   * Check if entity exists (alias for entityExists)
   * @deprecated Use entityExists instead
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return this.entityExists(id);
  }
}

/**
 * Export facade as EntityService for backward compatibility
 * This allows existing code to import { EntityService } from './EntityServiceFacade'
 */
export { EntityServiceFacade as EntityService };
