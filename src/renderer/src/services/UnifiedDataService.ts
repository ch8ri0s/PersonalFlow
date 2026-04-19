// SPDX-License-Identifier: EUPL-1.2
/**
 * Unified Data Service - Knowledge Graph First
 *
 * Single interface for all domain data access through the Knowledge Graph.
 * App settings remain separate and simple.
 */
/* eslint-disable complexity, sonarjs/cognitive-complexity, max-lines */
import { logger } from '../utils/logger';
import {
  contactStreamlinedClient,
  contactClient,
  entityDirectClient,
  kgRelationClient,
  kgEntityClient,
  searchClient,
} from '../ipc/clients';

export type EntityType =
  | 'contact'
  | 'company'
  | 'interaction'
  | 'entity'
  | 'observation'
  | 'relation';

export type QueryOperation =
  | 'get'
  | 'create'
  | 'update'
  | 'delete'
  | 'search'
  | 'companyConfirmation';

export interface UnifiedQuery {
  entityType: EntityType;
  operation: QueryOperation;
  id?: string;
  filters?: Record<string, any>;
  relations?: string[];
  data?: any;
  searchTerm?: string;
  sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  limit?: number;
  offset?: number;
}

export interface QueryResult<T = any> {
  success: boolean;
  data: T;
  error?: string;
  meta?: {
    total?: number;
    count?: number;
    page?: number;
  };
}

export interface Change {
  entityType: EntityType;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
  data?: any;
}

class UnifiedDataService {
  private entityCache = new Map<string, any>();
  private subscribers = new Map<string, ((changes: Change[]) => void)[]>();
  private backendSubscriptions = new Set<string>();
  private subscriberId: string;
  private initialized = false;

  constructor() {
    this.subscriberId = `frontend-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    this.initializeRealTimeListener();
  }

  /**
   * Initialize real-time change notifications from backend
   */
  private initializeRealTimeListener(): void {
    if (typeof window !== 'undefined' && window.kg && 'on' in window.kg) {
      // Listen for change notifications from backend
      (window.kg as any).on('kg:change', (change: Change) => {
        this.handleBackendChange(change);
      });
      this.initialized = true;
    }
  }

  /**
   * Handle change notifications from backend
   */
  private handleBackendChange(change: Change): void {
    // Clear cache for affected entity type
    this.clearCache(change.entityType);

    // Notify local subscribers
    this.notifySubscribers(change);
  }

  /**
   * Handle streamlined contact creation workflow
   */
  private async handleStreamlinedContactCreation<T>(
    query: UnifiedQuery
  ): Promise<QueryResult<T>> {
    // Validate format
    if (!query.data?.streamlinedData || !query.data?.workflowOptions) {
      logger.error('Invalid contact creation format', {
        hasStreamlinedData: !!query.data?.streamlinedData,
        hasWorkflowOptions: !!query.data?.workflowOptions,
        data: query.data,
      });
      return {
        success: false,
        data: null as T,
        error:
          'Invalid contact creation format. Required: { streamlinedData, workflowOptions }',
      };
    }

    logger.info('Routing to streamlined workflow with data:', {
      streamlinedData: query.data.streamlinedData,
      workflowOptions: query.data.workflowOptions,
    });

    const rawOptions = query.data.workflowOptions || {};
    const workflowOptions = {
      skip_duplicate_check:
        rawOptions.skip_duplicate_check ??
        rawOptions.skipDuplicateCheck ??
        false,
      skip_company_extraction:
        rawOptions.skip_company_extraction ??
        rawOptions.skipCompanyExtraction ??
        false,
      background_mode:
        rawOptions.background_mode ?? rawOptions.backgroundMode ?? false,
      show_confirmation:
        rawOptions.show_confirmation ?? rawOptions.showConfirmation ?? false,
      duplicate_threshold:
        rawOptions.duplicate_threshold ?? rawOptions.duplicateThreshold ?? 0.7,
      auto_merge_threshold:
        rawOptions.auto_merge_threshold ?? rawOptions.autoMergeThreshold ?? 0.9,
      create_missing_companies:
        rawOptions.create_missing_companies ??
        rawOptions.createMissingCompanies ??
        true,
    };

    const result = await contactStreamlinedClient.create({
      streamlinedData: query.data.streamlinedData,
      workflowOptions: workflowOptions,
    });

    const data = result.data as any;
    logger.info('Streamlined workflow result:', data);

    if (result.success && data) {
      this.clearCache('contact');
      this.notifySubscribers({
        entityType: 'contact',
        operation: 'created',
        entityId: data.contactId,
        data: data,
      });

      return { success: true, data: data as T };
    }

    return {
      success: false,
      data: null as T,
      error: result.error || 'Streamlined contact creation failed',
    };
  }

  /**
   * Handle company confirmation workflow
   */
  private async handleCompanyConfirmation<T>(
    query: UnifiedQuery
  ): Promise<QueryResult<T>> {
    const result = await contactStreamlinedClient.companyConfirmation({
      contactData: query.data.contactData,
      companyDecision: query.data.companyDecision,
      workflowOptions: query.data.workflowOptions || {},
    });

    const data = result.data as any;

    if (result.success && data) {
      this.clearCache('contact');
      if (data?.companyId) {
        this.clearCache('company');
      }
      this.notifySubscribers({
        entityType: 'contact',
        operation: 'created',
        entityId: data?.contactId,
        data: data,
      });

      return { success: true, data: data as T };
    }

    return {
      success: false,
      data: null as T,
      error: result.error || 'Company confirmation failed',
    };
  }

  /**
   * Execute standard entity operation (CRUD)
   */
  private async executeEntityOperation(query: UnifiedQuery): Promise<any> {
    const entityType = this.mapEntityType(query.entityType);

    switch (query.operation) {
      case 'get':
        return query.id
          ? await entityDirectClient.get({ id: query.id })
          : await entityDirectClient.getByType({
              type: entityType,
              filters: query.filters,
              sort: query.sort,
              limit: query.limit,
              offset: query.offset,
            });

      case 'create':
        return await entityDirectClient.create({
          type: entityType,
          data: query.data,
        });

      case 'update':
        return await entityDirectClient.update({
          id: query.id!,
          updates: query.data,
        });

      case 'delete':
        return await entityDirectClient.delete({ id: query.id! });

      case 'search':
        return await searchClient.fullText({
          query: query.searchTerm || '',
          entityTypes: [entityType],
        });

      default:
        return {
          success: false,
          data: null,
          error: `Unsupported operation: ${query.operation}`,
        };
    }
  }

  /**
   * Process query result: transform, cache, and notify
   */
  private async processQueryResult<T>(
    query: UnifiedQuery,
    result: any
  ): Promise<QueryResult<T>> {
    // Extract entities from EntityQueryResult structure: {entities, total, limit, offset}
    if (
      result.success &&
      result.data &&
      result.data.entities &&
      Array.isArray(result.data.entities)
    ) {
      const paginationMeta = {
        total: result.data.total,
        limit: result.data.limit,
        offset: result.data.offset,
      };
      result.data = result.data.entities;
      result.meta = paginationMeta;
    }

    // Transform KG entities to domain models if needed
    if (
      result.success &&
      result.data &&
      query.operation === 'get' &&
      query.entityType === 'contact'
    ) {
      result.data = Array.isArray(result.data)
        ? await this.transformContactsWithRelationships(result.data)
        : result.data.type === 'Contact'
          ? await this.transformContactWithRelationships(result.data)
          : result.data;
    }

    // Cache successful get operations
    if (query.operation === 'get' && result.success && result.data) {
      this.entityCache.set(this.getCacheKey(query), result.data);
    }

    // Clear cache and notify subscribers of changes
    if (
      ['create', 'update', 'delete'].includes(query.operation) &&
      result.success
    ) {
      this.clearCache(query.entityType);
      this.notifySubscribers({
        entityType: query.entityType,
        operation:
          query.operation === 'create'
            ? 'created'
            : query.operation === 'update'
              ? 'updated'
              : 'deleted',
        entityId: query.id || result.data?.id,
        data: result.data,
      });
    }

    return result;
  }

  /**
   * Execute a unified query against the Knowledge Graph
   */
  async query<T = any>(query: UnifiedQuery): Promise<QueryResult<T>> {
    try {
      // Basic validation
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

      // Route to streamlined contact creation
      if (
        query.operation === 'create' &&
        query.entityType === 'contact' &&
        query.data?.streamlinedData &&
        query.data?.workflowOptions
      ) {
        return this.handleStreamlinedContactCreation<T>(query);
      }

      // Route to company confirmation
      if (
        query.operation === 'companyConfirmation' &&
        query.entityType === 'contact' &&
        query.data?.contactData &&
        query.data?.companyDecision
      ) {
        return this.handleCompanyConfirmation<T>(query);
      }

      // Execute standard entity operation
      const result = await this.executeEntityOperation(query);

      // Transform and cache result
      return this.processQueryResult<T>(query, result);
    } catch (error) {
      return {
        success: false,
        data: null as T,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get entity by type and ID
   */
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

  /**
   * Search entities with filters
   */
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

  /**
   * Create new entity
   */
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

  /**
   * Update existing entity
   */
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

  /**
   * Delete entity
   */
  async deleteEntity(entityType: EntityType, id: string): Promise<boolean> {
    const result = await this.query<boolean>({
      entityType,
      operation: 'delete',
      id,
    });

    return result.success;
  }

  /**
   * Subscribe to entity changes
   */
  subscribe(
    entityType: EntityType,
    callback: (changes: Change[]) => void
  ): () => void {
    const key = `${entityType}:*`;

    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, []);
      // Register with backend for this entity type
      this.subscribeToBackend(entityType);
    }

    this.subscribers.get(key)!.push(callback);

    // Return unsubscribe function
    return () => {
      const callbacks = this.subscribers.get(key);
      if (callbacks) {
        const index = callbacks.indexOf(callback);
        if (index > -1) {
          callbacks.splice(index, 1);
        }

        // If no more local subscribers, unsubscribe from backend
        if (callbacks.length === 0) {
          this.unsubscribeFromBackend(entityType);
        }
      }
    };
  }

  /**
   * Subscribe to backend notifications for entity type
   */
  private async subscribeToBackend(entityType: EntityType): Promise<void> {
    if (!this.initialized || this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      // Subscription channels — kept as raw invoke (no IPC client for subscriptions)
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('kg:subscribe', {
        entityType,
        subscriberId: this.subscriberId,
      });
      this.backendSubscriptions.add(entityType);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // "No handler registered" is expected during startup — don't alarm
      if (message.includes('No handler registered')) {
        logger.debug('Backend subscription deferred (handler not ready):', {
          entityType,
        });
      } else {
        logger.error('Failed to subscribe to backend notifications:', {
          error: message,
          entityType,
          subscriberId: this.subscriberId,
        });
      }
    }
  }

  /**
   * Unsubscribe from backend notifications for entity type
   */
  private async unsubscribeFromBackend(entityType: EntityType): Promise<void> {
    if (!this.initialized || !this.backendSubscriptions.has(entityType)) {
      return;
    }

    try {
      // Subscription channels — kept as raw invoke (no IPC client for subscriptions)
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('kg:unsubscribe', {
        entityType,
        subscriberId: this.subscriberId,
      });
      this.backendSubscriptions.delete(entityType);
    } catch (error) {
      logger.error('Failed to unsubscribe from backend notifications:', {
        error: error instanceof Error ? error.message : String(error),
        entityType,
      });
    }
  }

  /**
   * Get cached data if available
   */
  getCached<T = any>(query: UnifiedQuery): T | null {
    const cacheKey = this.getCacheKey(query);
    return this.entityCache.get(cacheKey) || null;
  }

  /**
   * Notify subscribers of an external change (e.g., suggestion approval).
   * Clears cache and triggers refetch for subscribed hooks.
   */
  notifyExternalChange(change: Change): void {
    this.clearCache(change.entityType);
    this.notifySubscribers(change);
  }

  /**
   * Clear cache for entity type
   */
  clearCache(entityType?: EntityType): void {
    if (entityType) {
      // Clear specific entity type
      for (const [key] of this.entityCache) {
        if (key.startsWith(`${entityType}:`)) {
          this.entityCache.delete(key);
        }
      }
    } else {
      // Clear all cache
      this.entityCache.clear();
    }
  }

  private mapEntityType(entityType: EntityType): string {
    // Convert lowercase entity types to PascalCase for KG API
    // 'company' -> 'Company', 'contact' -> 'Contact'
    return entityType.charAt(0).toUpperCase() + entityType.slice(1);
  }

  private getCacheKey(query: UnifiedQuery): string {
    const parts = [query.entityType as string, query.operation as string];

    if (query.id) parts.push(query.id as string);
    if (query.filters) parts.push(JSON.stringify(query.filters));
    if (query.relations) parts.push(query.relations.join(','));
    if (query.sort) parts.push(JSON.stringify(query.sort));
    if (query.limit) parts.push(`limit:${query.limit}`);
    if (query.offset) parts.push(`offset:${query.offset}`);

    return parts.join(':');
  }

  private notifySubscribers(change: Change): void {
    const key = `${change.entityType}:*`;
    const callbacks = this.subscribers.get(key);

    if (callbacks) {
      callbacks.forEach((callback) => {
        try {
          callback([change]);
        } catch (error) {
          logger.error('Error in subscriber callback:', {
            error: error instanceof Error ? error.message : String(error),
            changeType: (change as any).type,
            changeEntity: (change as any).entityId,
          });
        }
      });
    }
  }

  /**
   * Transform contacts with relationships using BATCH LOADING
   * Eliminates N+1 query problem: 2 IPC calls instead of 200+ for 100 contacts
   *
   * Performance: 20-50x faster than N+1 approach
   * - Before: 100 contacts × 2 queries = 200 IPC calls (~3+ seconds)
   * - After: 2 IPC calls total (~95ms)
   */
  private async transformContactsWithRelationships(
    entities: any[]
  ): Promise<any[]> {
    if (!entities || entities.length === 0) {
      return [];
    }

    // If the backend already hydrated the contacts (they have emails/phones as arrays),
    // skip the redundant batch fetch — just return them directly.
    const firstEntity = entities[0];
    if (
      firstEntity &&
      Array.isArray(firstEntity.emails) &&
      Array.isArray(firstEntity.phones)
    ) {
      return entities;
    }

    const contactIds = entities.map((e) => e.id);

    try {
      // BATCH OPERATION: Single call to get all email & phone relationships
      const relationResult = await kgRelationClient.getBatch({
        entity_ids: contactIds,
        relation_types: ['has_email', 'has_phone', 'works_at'],
      });

      if (!relationResult?.success) {
        logger.warn('Batch relation fetch failed, falling back to empty data');
        return entities.map((entity) => {
          const contact = this.entityToContactBase(entity);
          contact.emails = [];
          contact.phones = [];
          return contact;
        });
      }

      const relationsByContact = relationResult.data || {};

      // Collect all entity IDs we need to fetch (emails, phones, companies)
      const entityIdsToFetch = new Set<string>();
      for (const relations of Object.values(relationsByContact)) {
        for (const relation of relations as any[]) {
          entityIdsToFetch.add(relation.toEntityId || relation.to_entity_id);
        }
      }

      // Create lookup map for fast entity access
      const entityMap = new Map<string, any>();

      // Only fetch entities if there are IDs to fetch (schema requires non-empty array)
      if (entityIdsToFetch.size > 0) {
        // BATCH OPERATION: Single call to get all related entities
        const entitiesResult = await kgEntityClient.getBatch({
          ids: Array.from(entityIdsToFetch),
        });

        if (!entitiesResult?.success) {
          logger.warn('Batch entity fetch failed, falling back to empty data');
          return entities.map((entity) => {
            const contact = this.entityToContactBase(entity);
            contact.emails = [];
            contact.phones = [];
            return contact;
          });
        }

        for (const entity of entitiesResult.data || []) {
          entityMap.set(entity.id, entity);
        }
      }

      // Transform contacts with their relationships
      const transformedContacts = entities.map((entity) => {
        const contact = this.entityToContactBase(entity);
        const relations = (relationsByContact[entity.id] || []) as any[];

        // Process emails (IPC transforms keys to camelCase)
        contact.emails = relations
          .filter((r: any) => r.relationType === 'has_email')
          .map((r: any) => {
            const emailEntity = entityMap.get(r.toEntityId);
            if (!emailEntity) return null;

            const emailProps = emailEntity.properties || {};
            const relationProps = r.properties || {};
            return {
              id: emailEntity.id,
              contact_id: entity.id,
              email: emailProps.address || emailEntity.name,
              type: emailProps.subtype || 'work',
              is_primary: relationProps.isPrimary ?? false,
              created_at: emailEntity.createdAt,
            };
          })
          .filter(Boolean);

        // Process phones
        contact.phones = relations
          .filter((r: any) => r.relationType === 'has_phone')
          .map((r: any) => {
            const phoneEntity = entityMap.get(r.toEntityId);
            if (!phoneEntity) return null;

            const phoneProps = phoneEntity.properties || {};
            const relationProps = r.properties || {};
            return {
              id: phoneEntity.id,
              contact_id: entity.id,
              phone: phoneProps.number || phoneEntity.name,
              type: phoneProps.subtype || 'work',
              is_whatsapp: phoneProps.is_whatsapp || false,
              is_primary: relationProps.isPrimary ?? false,
              created_at: phoneEntity.createdAt,
            };
          })
          .filter(Boolean);

        // Process company (works_at relation)
        const worksAtRelation = relations.find(
          (r: any) => r.relationType === 'works_at'
        );
        if (worksAtRelation) {
          const companyEntity = entityMap.get(worksAtRelation.toEntityId);
          if (companyEntity) {
            contact.company = companyEntity.name;
            contact.company_id = companyEntity.id;
          }
        }

        // Set primary email/phone as top-level fields
        if (contact.emails.length > 0 && !contact.email) {
          const primary =
            contact.emails.find((e: any) => e.is_primary) || contact.emails[0];
          contact.email = primary.email;
        }

        if (contact.phones.length > 0 && !contact.phone) {
          const primary =
            contact.phones.find((p: any) => p.is_primary) || contact.phones[0];
          contact.phone = primary.phone;
        }

        return contact;
      });

      // Story 3-4, Task 4: Batch fetch last interactions for contact list
      try {
        const lastInteractionsResult =
          await contactClient.batchLastInteractions({
            contactIds,
          });

        if (lastInteractionsResult?.success && lastInteractionsResult.data) {
          for (const contact of transformedContacts) {
            const interaction = lastInteractionsResult.data[contact.id];
            if (interaction) {
              contact.lastInteraction = interaction;
            }
          }
        }
      } catch (interactionError) {
        logger.warn(
          'Failed to fetch last interactions for contacts:',
          interactionError as Record<string, any>
        );
        // Non-fatal: contacts still display, just without last interaction
      }

      return transformedContacts;
    } catch (error) {
      logger.error(
        'Error loading contact relationships in batch:',
        error as Record<string, any>
      );
      return entities.map((entity) => {
        const contact = this.entityToContactBase(entity);
        contact.emails = [];
        contact.phones = [];
        return contact;
      });
    }
  }

  private async transformContactWithRelationships(entity: any): Promise<any> {
    const contacts = await this.transformContactsWithRelationships([entity]);
    return contacts[0];
  }

  private entityToContactBase(entity: any): any {
    // If entity is already transformed (has firstName/lastName as top-level fields),
    // return it as-is. This happens when backend already transformed it.
    if (entity && entity.firstName !== undefined && !entity.properties) {
      // Ensure displayName exists even for pre-transformed entities
      if (!entity.displayName) {
        entity.displayName =
          `${entity.firstName || ''} ${entity.lastName || ''}`.trim() ||
          'Unnamed Contact';
      }
      return entity;
    }

    if (!entity || !entity.properties) {
      logger.warn('Invalid entity passed to entityToContactBase:', entity);
      return entity;
    }

    const props = entity.properties;

    // Extract first/last name
    const firstName = props.first_name || '';
    const lastName = props.last_name || '';

    // Build display name with fallbacks: display_name -> entity.name -> first+last -> 'Unnamed Contact'
    const displayName =
      props.display_name ||
      entity.name ||
      `${firstName} ${lastName}`.trim() ||
      'Unnamed Contact';

    // Convert snake_case (backend) to camelCase (frontend)
    return {
      id: entity.id,
      firstName,
      lastName,
      displayName,
      email: props.email || null,
      phone: props.phone || null,
      company: props.company || null,
      jobTitle: props.job_title || null,
      bio: props.bio || null,
      notes: props.notes || null,
      linkedin: props.linkedin || null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      userId: props.user_id || null,
    };
  }
}

// Export singleton instance
export const dataService = new UnifiedDataService();
export default dataService;
