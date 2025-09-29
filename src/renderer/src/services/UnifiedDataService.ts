/**
 * Unified Data Service - Knowledge Graph First
 * 
 * Single interface for all domain data access through the Knowledge Graph.
 * App settings remain separate and simple.
 */

import { logger } from '../utils/logger';

export type EntityType = 'contact' | 'company' | 'interaction' | 'entity' | 'observation' | 'relation';

export type QueryOperation = 'get' | 'create' | 'update' | 'delete' | 'search' | 'companyConfirmation';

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
   * Execute a unified query against the Knowledge Graph
   */
  async query<T = any>(query: UnifiedQuery): Promise<QueryResult<T>> {
    try {
      // Basic client-side validation
      if (!query || typeof query !== 'object') {
        return {
          success: false,
          data: null as T,
          error: 'Query must be a valid object'
        };
      }

      if (!query.entityType || !query.operation) {
        return {
          success: false,
          data: null as T,
          error: 'EntityType and operation are required'
        };
      }
      // Check if this is a streamlined contact creation
      if (query.operation === 'create' && query.entityType === 'contact' &&
          query.data?.streamlinedData && query.data?.workflowOptions) {

        // Route to streamlined workflow
        const result = await window.kg.invoke('contact:streamlined:create', {
          streamlinedData: query.data.streamlinedData,
          workflowOptions: query.data.workflowOptions
        });
        
        // Convert to unified format
        if (result.success) {
          // Clear cache and notify subscribers of the contact creation
          this.clearCache('contact');
          this.notifySubscribers({
            entityType: 'contact',
            operation: 'created',
            entityId: result.data.contactId,
            data: result.data
          });
          
          return {
            success: true,
            data: result.data as T
          };
        } else {
          return {
            success: false,
            data: null as T,
            error: result.error || 'Streamlined contact creation failed'
          };
        }
      }

      // Check if this is a company confirmation operation
      if (query.operation === 'companyConfirmation' && query.entityType === 'contact' &&
          query.data?.contactData && query.data?.companyDecision) {
        // Route to company confirmation workflow
        const result = await window.kg.invoke('contact:streamlined:companyConfirmation', {
          contactData: query.data.contactData,
          companyDecision: query.data.companyDecision,
          workflowOptions: query.data.workflowOptions || {}
        });

        // Convert to unified format
        if (result.success) {
          // Clear cache and notify subscribers of the contact and company creation
          this.clearCache('contact');
          if (result.data.companyId) {
            this.clearCache('company');
          }
          this.notifySubscribers({
            entityType: 'contact',
            operation: 'created',
            entityId: result.data.contactId,
            data: result.data
          });

          return {
            success: true,
            data: result.data as T
          };
        } else {
          return {
            success: false,
            data: null as T,
            error: result.error || 'Company confirmation failed'
          };
        }
      }

      // Route to appropriate KG-first API based on operation
      const entityType = this.mapEntityType(query.entityType);
      let result: any;

      switch (query.operation) {
        case 'get':
          if (query.id) {
            result = await window.kg.entity.get({ id: query.id });
          } else {
            result = await window.kg.entity.getByType({
              type: entityType,
              filters: query.filters
            });
          }
          break;

        case 'create':
          result = await window.kg.entity.create({
            type: entityType,
            data: query.data
          });
          break;

        case 'update':
          result = await window.kg.entity.update({
            id: query.id!,
            updates: query.data
          });
          break;

        case 'delete':
          result = await window.kg.entity.delete({ id: query.id! });
          break;

        case 'search':
          result = await window.kg.search.fullText(
            query.searchTerm || '',
            [entityType]
          );
          break;

        default:
          return {
            success: false,
            data: null as T,
            error: `Unsupported operation: ${query.operation}`
          };
      }

      // Transform KG entities to domain models if needed
      if (result.success && result.data && query.operation === 'get') {
        if (query.entityType === 'contact') {
          if (Array.isArray(result.data)) {
            result.data = await this.transformContactsWithRelationships(result.data);
          } else if (result.data.type === 'Contact') {
            result.data = await this.transformContactWithRelationships(result.data);
          }
        }
      }

      // Cache successful get operations
      if (query.operation === 'get' && result.success && result.data) {
        const cacheKey = this.getCacheKey(query);
        this.entityCache.set(cacheKey, result.data);
      }

      // Clear cache and notify subscribers of changes
      if (['create', 'update', 'delete'].includes(query.operation) && result.success) {
        // Clear cache for this entity type to force fresh data on next query
        this.clearCache(query.entityType);

        this.notifySubscribers({
          entityType: query.entityType,
          operation: query.operation === 'create' ? 'created' :
                    query.operation === 'update' ? 'updated' : 'deleted',
          entityId: query.id || result.data?.id,
          data: result.data
        });
      }

      return result;
    } catch (error) {
      return {
        success: false,
        data: null as T,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get entity by type and ID
   */
  async getEntity<T = any>(entityType: EntityType, id: string, relations?: string[]): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'get',
      id,
      relations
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
      relations
    });
    
    return result.success ? result.data || [] : [];
  }

  /**
   * Create new entity
   */
  async createEntity<T = any>(entityType: EntityType, data: any): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'create',
      data
    });
    
    return result.success ? result.data : null;
  }

  /**
   * Update existing entity
   */
  async updateEntity<T = any>(entityType: EntityType, id: string, data: any): Promise<T | null> {
    const result = await this.query<T>({
      entityType,
      operation: 'update',
      id,
      data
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
      id
    });
    
    return result.success;
  }

  /**
   * Subscribe to entity changes
   */
  subscribe(entityType: EntityType, callback: (changes: Change[]) => void): () => void {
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
      await window.kg.invoke('kg:subscribe', {
        entityType,
        subscriberId: this.subscriberId
      });
      this.backendSubscriptions.add(entityType);
    } catch (error) {
      logger.error('Failed to subscribe to backend notifications:', { 
        error: error instanceof Error ? error.message : String(error),
        entityType,
        subscriberId: this.subscriberId
      });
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
      await window.kg.invoke('kg:unsubscribe', {
        entityType,
        subscriberId: this.subscriberId
      });
      this.backendSubscriptions.delete(entityType);
    } catch (error) {
      logger.error('Failed to unsubscribe from backend notifications:', { 
        error: error instanceof Error ? error.message : String(error),
        entityType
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

    return parts.join(':');
  }

  private notifySubscribers(change: Change): void {
    const key = `${change.entityType}:*`;
    const callbacks = this.subscribers.get(key);

    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback([change]);
        } catch (error) {
          logger.error('Error in subscriber callback:', {
            error: error instanceof Error ? error.message : String(error),
            changeType: (change as any).type,
            changeEntity: (change as any).entityId
          });
        }
      });
    }
  }

  private async transformContactsWithRelationships(entities: any[]): Promise<any[]> {
    if (!entities || entities.length === 0) {
      return [];
    }

    const contactIds = entities.map(e => e.id);

    try {
      const [emailsResult, phonesResult] = await Promise.all([
        this.loadEmailsForContacts(contactIds),
        this.loadPhonesForContacts(contactIds)
      ]);

      const emailsByContact = emailsResult;
      const phonesByContact = phonesResult;

      return entities.map(entity => {
        const contact = this.entityToContactBase(entity);
        contact.emails = emailsByContact[entity.id] || [];
        contact.phones = phonesByContact[entity.id] || [];

        if (contact.emails.length > 0 && !contact.email) {
          const primary = contact.emails.find((e: any) => e.is_primary) || contact.emails[0];
          contact.email = primary.email;
        }

        if (contact.phones.length > 0 && !contact.phone) {
          const primary = contact.phones.find((p: any) => p.is_primary) || contact.phones[0];
          contact.phone = primary.phone;
        }

        return contact;
      });
    } catch (error) {
      logger.error('Error loading contact relationships in batch:', error);
      return entities.map(entity => {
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

  private async loadEmailsForContacts(contactIds: string[]): Promise<Record<string, any[]>> {
    if (contactIds.length === 0) return {};

    try {
      const results: Record<string, any[]> = {};

      const batchQuery = `SELECT r.from_entity_id, e.* FROM relations r
                          JOIN entities e ON r.to_entity_id = e.id
                          WHERE r.from_entity_id IN (${contactIds.map(() => '?').join(',')})
                          AND r.relation_type = 'has_email'
                          AND r.is_current = 1
                          AND e.is_current = 1`;

      const rawResult = await window.kg.invoke('kg:entity:query', {
        sql: batchQuery,
        params: contactIds
      });

      if (rawResult?.success && rawResult.data) {
        rawResult.data.forEach((row: any) => {
          const contactId = row.from_entity_id;
          if (!results[contactId]) results[contactId] = [];

          const emailProps = typeof row.properties === 'string' ? JSON.parse(row.properties) : row.properties;
          results[contactId].push({
            id: row.id,
            contact_id: contactId,
            email: emailProps?.address || row.name,
            type: emailProps?.subtype || 'work',
            is_primary: emailProps?.is_primary || false,
            created_at: row.created_at
          });
        });
      }

      return results;
    } catch (error) {
      logger.error('Error loading emails for contacts:', error);
      return {};
    }
  }

  private async loadPhonesForContacts(contactIds: string[]): Promise<Record<string, any[]>> {
    if (contactIds.length === 0) return {};

    try {
      const results: Record<string, any[]> = {};

      const batchQuery = `SELECT r.from_entity_id, e.* FROM relations r
                          JOIN entities e ON r.to_entity_id = e.id
                          WHERE r.from_entity_id IN (${contactIds.map(() => '?').join(',')})
                          AND r.relation_type = 'has_phone'
                          AND r.is_current = 1
                          AND e.is_current = 1`;

      const rawResult = await window.kg.invoke('kg:entity:query', {
        sql: batchQuery,
        params: contactIds
      });

      if (rawResult?.success && rawResult.data) {
        rawResult.data.forEach((row: any) => {
          const contactId = row.from_entity_id;
          if (!results[contactId]) results[contactId] = [];

          const phoneProps = typeof row.properties === 'string' ? JSON.parse(row.properties) : row.properties;
          results[contactId].push({
            id: row.id,
            contact_id: contactId,
            phone: phoneProps?.number || row.name,
            type: phoneProps?.subtype || 'work',
            is_whatsapp: phoneProps?.is_whatsapp || false,
            is_primary: phoneProps?.is_primary || false,
            created_at: row.created_at
          });
        });
      }

      return results;
    } catch (error) {
      logger.error('Error loading phones for contacts:', error);
      return {};
    }
  }

  private entityToContactBase(entity: any): any {
    if (!entity || !entity.properties) {
      logger.warn('Invalid entity passed to entityToContactBase:', entity);
      return entity;
    }

    const props = entity.properties;

    return {
      id: entity.id,
      first_name: props.first_name || '',
      last_name: props.last_name || '',
      display_name: props.display_name || entity.name || `${props.first_name || ''} ${props.last_name || ''}`.trim(),
      email: props.email || null,
      phone: props.phone || null,
      company: props.company || null,
      job_title: props.job_title || null,
      bio: props.bio || null,
      notes: props.notes || null,
      linkedin: props.linkedin || null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
      user_id: props.user_id || null
    };
  }
}

// Export singleton instance
export const dataService = new UnifiedDataService();
export default dataService;