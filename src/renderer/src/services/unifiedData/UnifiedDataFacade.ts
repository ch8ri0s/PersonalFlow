// SPDX-License-Identifier: EUPL-1.2
/**
 * UnifiedDataService — single interface for all domain data access
 * through the Knowledge Graph.
 *
 * Composes seven concern-specific managers:
 *   - UnifiedDataCache                 — local result cache
 *   - UnifiedDataSubscriptionManager   — local + backend pub/sub
 *   - EntityOperationRouter            — standard CRUD routing
 *   - WorkflowOperationRouter          — streamlined contact + confirmation
 *   - ContactRelationshipsTransformer  — N+1-free hydration
 *   - QueryResultProcessor             — post-IPC transform/cache/notify
 *
 * Phase 2.3a split — replaces the monolithic 879-LOC UnifiedDataService
 * class. The legacy module path
 * (`src/renderer/src/services/UnifiedDataService.ts`) re-exports
 * `dataService` (named + default) so existing import paths and the
 * backend-change side effect on module load are preserved unchanged.
 */
import type {
  Change,
  EntityType,
  QueryResult,
  SubscribableEntityType,
  UnifiedQuery,
} from './UnifiedDataFacade.types';
import { UnifiedDataCache } from './UnifiedDataCache';
import { UnifiedDataSubscriptionManager } from './UnifiedDataSubscriptionManager';
import { EntityOperationRouter } from './EntityOperationRouter';
import { WorkflowOperationRouter } from './WorkflowOperationRouter';
import { ContactRelationshipsTransformer } from './ContactRelationshipsTransformer';
import { QueryResultProcessor } from './QueryResultProcessor';

export class UnifiedDataFacade {
  private readonly cache = new UnifiedDataCache();
  private readonly subscriptionManager = new UnifiedDataSubscriptionManager();
  private readonly entityRouter = new EntityOperationRouter();
  private readonly workflowRouter: WorkflowOperationRouter;
  private readonly contactTransformer = new ContactRelationshipsTransformer();
  private readonly resultProcessor: QueryResultProcessor;

  /**
   * In-flight GET dedup — two components mounting the same query before the
   * first IPC round-trip resolves share one `entityRouter` call instead of
   * both hitting IPC. Keyed by the same `cacheKey` the local result cache
   * uses, so identical queries (same type/op/id/filters/relations/sort/
   * pagination) collapse onto one pending promise. Mutations are never
   * deduped — gated on `operation === 'get'`, matching `UnifiedDataCache`'s
   * own gate for what gets cached.
   */
  private readonly pendingGets = new Map<string, Promise<QueryResult<any>>>();

  constructor() {
    this.workflowRouter = new WorkflowOperationRouter(
      this.cache,
      this.subscriptionManager
    );
    this.resultProcessor = new QueryResultProcessor(
      this.cache,
      this.subscriptionManager,
      this.contactTransformer
    );
    this.subscriptionManager.initializeRealTimeListener((change) => {
      // Backend mutated something — invalidate the local cache for the
      // affected type, then fan out to local subscribers.
      this.cache.clear(change.entityType);
      this.subscriptionManager.notify(change);
    });
  }

  async query<T = any>(query: UnifiedQuery): Promise<QueryResult<T>> {
    try {
      const validationFailure = UnifiedDataFacade.validateQuery<T>(query);
      if (validationFailure) return validationFailure;

      const workflowResult = this.tryWorkflowRoute<T>(query);
      if (workflowResult) return workflowResult;

      if (query.operation === 'get') {
        return await this.queryGetWithDedup<T>(query);
      }

      const result = await this.entityRouter.execute(query);
      return this.resultProcessor.process<T>(query, result);
    } catch (error) {
      return {
        success: false,
        data: null as T,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Route a GET query through the pending-request map: a second identical
   * GET that arrives while the first is still in flight reuses the same
   * promise instead of issuing a second IPC round-trip. The pending entry
   * is cleared as soon as the shared promise settles (success or failure).
   */
  private queryGetWithDedup<T>(query: UnifiedQuery): Promise<QueryResult<T>> {
    const key = this.cache.cacheKey(query);
    const existing = this.pendingGets.get(key);
    if (existing) {
      return existing as Promise<QueryResult<T>>;
    }

    const pending = this.executeGet<T>(query).finally(() => {
      this.pendingGets.delete(key);
    });

    this.pendingGets.set(key, pending);
    return pending;
  }

  private async executeGet<T>(query: UnifiedQuery): Promise<QueryResult<T>> {
    const result = await this.entityRouter.execute(query);
    return this.resultProcessor.process<T>(query, result);
  }

  /**
   * Stage 1 — shape validation. Returns the failure envelope to short
   * -circuit the orchestrator, or `null` when the query is well-formed.
   * Static because it depends only on the input shape.
   */
  private static validateQuery<T>(query: UnifiedQuery): QueryResult<T> | null {
    if (!query || typeof query !== 'object') {
      return {
        success: false,
        data: null as T,
        error: 'Query must be a valid object',
      };
    }
    if (!query.entityType || !query.operation) {
      return {
        success: false,
        data: null as T,
        error: 'EntityType and operation are required',
      };
    }
    return null;
  }

  /**
   * Stage 2 — workflow routing for the two non-CRUD special cases
   * (streamlined contact creation + post-creation company
   * confirmation). Returns the routed promise or `null` when neither
   * pattern matches and the orchestrator should fall through to the
   * standard entity router.
   */
  private tryWorkflowRoute<T>(
    query: UnifiedQuery
  ): Promise<QueryResult<T>> | null {
    if (
      query.operation === 'create' &&
      query.entityType === 'contact' &&
      query.data?.streamlinedData &&
      query.data?.workflowOptions
    ) {
      return this.workflowRouter.handleStreamlinedContactCreation<T>(query);
    }
    if (
      query.operation === 'companyConfirmation' &&
      query.entityType === 'contact' &&
      query.data?.contactData &&
      query.data?.companyDecision
    ) {
      return this.workflowRouter.handleCompanyConfirmation<T>(query);
    }
    return null;
  }

  async getEntity<T = any>(
    entityType: EntityType,
    id: string,
    relations?: string[]
  ): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'get',
      id,
      relations,
    });

    return result.success ? result.data : null;
  }

  async searchEntities<T = any>(
    entityType: EntityType,
    filters?: Record<string, any>,
    relations?: string[]
  ): Promise<T[]> {
    const result = await this.query<T[]>({
      entityType,
      operation: 'get',
      filters,
      relations,
    });

    return result.success ? result.data || [] : [];
  }

  async createEntity<T = any>(
    entityType: EntityType,
    data: any
  ): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'create',
      data,
    });

    return result.success ? result.data : null;
  }

  async updateEntity<T = any>(
    entityType: EntityType,
    id: string,
    data: any
  ): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'update',
      id,
      data,
    });

    return result.success ? result.data : null;
  }

  async deleteEntity(entityType: EntityType, id: string): Promise<boolean> {
    const result = await this.query<boolean>({
      entityType,
      operation: 'delete',
      id,
    });

    return result.success;
  }

  subscribe(
    entityType: SubscribableEntityType,
    callback: (changes: Change[]) => void
  ): () => void {
    return this.subscriptionManager.subscribe(entityType, callback);
  }

  getCached<T = any>(query: UnifiedQuery): T | null {
    return this.cache.get<T>(query);
  }

  /**
   * Notify subscribers of an external change (e.g., suggestion approval).
   * Clears cache and triggers refetch for subscribed hooks.
   */
  notifyExternalChange(change: Change): void {
    this.cache.clear(change.entityType);
    this.subscriptionManager.notify(change);
  }

  clearCache(entityType?: EntityType): void {
    this.cache.clear(entityType);
  }
}

// Singleton instance — preserved at the legacy module path via re-export.
export const dataService = new UnifiedDataFacade();
export default dataService;
