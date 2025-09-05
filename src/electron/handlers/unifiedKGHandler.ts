/**
 * Unified Knowledge Graph Handler
 * 
 * Single IPC handler for all Knowledge Graph operations.
 * Routes queries through the appropriate services while maintaining
 * backward compatibility with existing service interfaces.
 */

import { IpcMain, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { UnifiedKGValidator } from './validation/UnifiedKGValidator';
import { KGRateLimiter } from './validation/RateLimiter';
import { UnifiedKGErrorHandler, KGErrorCode } from './validation/UnifiedKGErrorHandler';

export type EntityType = 'contact' | 'company' | 'interaction' | 'entity' | 'observation' | 'relation';
export type QueryOperation = 'get' | 'create' | 'update' | 'delete' | 'search';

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

export interface ChangeNotification {
  entityType: EntityType;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
  data?: any;
  timestamp: string;
}

interface Subscription {
  entityType: EntityType;
  subscriberId: string;
}

/**
 * Subscription Manager for real-time KG updates
 */
class KGSubscriptionManager {
  private subscriptions = new Map<string, Subscription[]>();

  subscribe(entityType: EntityType, subscriberId: string): void {
    const key = entityType;
    if (!this.subscriptions.has(key)) {
      this.subscriptions.set(key, []);
    }
    
    const existing = this.subscriptions.get(key)!.find(s => s.subscriberId === subscriberId);
    if (!existing) {
      this.subscriptions.get(key)!.push({ entityType, subscriberId });
      logger.debug('Added KG subscription', { entityType, subscriberId });
    }
  }

  unsubscribe(entityType: EntityType, subscriberId: string): void {
    const key = entityType;
    const subscriptions = this.subscriptions.get(key);
    if (subscriptions) {
      const index = subscriptions.findIndex(s => s.subscriberId === subscriberId);
      if (index !== -1) {
        subscriptions.splice(index, 1);
        logger.debug('Removed KG subscription', { entityType, subscriberId });
      }
    }
  }

  getSubscribers(entityType: EntityType): string[] {
    const subscriptions = this.subscriptions.get(entityType) || [];
    return subscriptions.map(s => s.subscriberId);
  }

  notifySubscribers(change: ChangeNotification): void {
    const subscribers = this.getSubscribers(change.entityType);
    if (subscribers.length === 0) return;

    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (mainWindow) {
      mainWindow.webContents.send('kg:change', change);
      logger.debug('Notified KG subscribers', { 
        entityType: change.entityType, 
        operation: change.operation,
        entityId: change.entityId,
        subscriberCount: subscribers.length 
      });
    }
  }
}

class UnifiedKGHandler {
  private subscriptionManager: KGSubscriptionManager;
  private queryRateLimiter: KGRateLimiter;
  private subscriptionRateLimiter: KGRateLimiter;
  
  constructor(private services: Services) {
    this.subscriptionManager = new KGSubscriptionManager();
    // Rate limiting: 200 queries per minute, 20 subscriptions per minute
    this.queryRateLimiter = new KGRateLimiter({ 
      windowMs: 60000, 
      maxRequests: 200 
    });
    this.subscriptionRateLimiter = new KGRateLimiter({ 
      windowMs: 60000, 
      maxRequests: 20 
    });
  }

  /**
   * Get subscription manager (for external access)
   */
  getSubscriptionManager(): KGSubscriptionManager {
    return this.subscriptionManager;
  }

  /**
   * Main query router - dispatches to appropriate service based on entity type
   */
  async handleQuery(query: UnifiedQuery): Promise<QueryResult<any>> {
    try {
      logger.debug('Processing unified KG query:', query);

      // Rate limiting check (using a generic identifier for now)
      const rateLimitCheck = this.queryRateLimiter.checkLimit('global');
      if (!rateLimitCheck.allowed) {
        logger.warn('Query rate limit exceeded:', { remaining: rateLimitCheck.remaining, resetTime: rateLimitCheck.resetTime });
        return UnifiedKGErrorHandler.createRateLimitError(
          rateLimitCheck.remaining || 0,
          rateLimitCheck.resetTime || Date.now(),
          { operation: 'query' }
        );
      }

      // Comprehensive input validation
      const validation = UnifiedKGValidator.validateQuery(query);
      if (!validation.isValid) {
        const fieldErrors = validation.errors.map(error => ({
          field: error.field || 'unknown',
          message: error.message
        }));
        logger.warn('Query validation failed:', { query, errors: validation.errors });
        return UnifiedKGErrorHandler.createValidationError(
          fieldErrors,
          { operation: 'validateQuery', queryId: query.id }
        );
      }

      // Sanitize data if present
      if (query.data) {
        query.data = UnifiedKGValidator.sanitizeQueryData(query.data);
      }

      let result: QueryResult<any>;
      
      switch (query.entityType) {
        case 'contact':
          result = await this.handleContactQuery(query);
          break;
        case 'company':
          result = await this.handleCompanyQuery(query);
          break;
        case 'interaction':
          result = await this.handleInteractionQuery(query);
          break;
        case 'entity':
        case 'observation':
        case 'relation':
          result = await this.handleKnowledgeGraphQuery(query);
          break;
        default:
          result = UnifiedKGErrorHandler.createUnsupportedOperationError(
            query.entityType,
            'query',
            { operation: 'handleQuery', queryId: query.id }
          );
      }

      // Notify subscribers of successful mutations
      if (result.success && ['create', 'update', 'delete'].includes(query.operation)) {
        const entityId = query.id || result.data?.id || 'unknown';
        const notification: ChangeNotification = {
          entityType: query.entityType,
          operation: query.operation === 'create' ? 'created' : 
                    query.operation === 'update' ? 'updated' : 'deleted',
          entityId,
          data: result.data,
          timestamp: new Date().toISOString()
        };
        
        this.subscriptionManager.notifySubscribers(notification);
      }

      return result;
    } catch (error) {
      logger.error('Error in unified KG query:', { query, error });
      return UnifiedKGErrorHandler.createError(
        error as Error,
        KGErrorCode.INTERNAL_ERROR,
        { operation: 'handleQuery', queryId: query.id }
      );
    }
  }

  /**
   * Handle contact queries - route through Enhanced Contact Service
   */
  private async handleContactQuery(query: UnifiedQuery): Promise<QueryResult<any>> {
    const contactService = this.services.contactService;
    if (!contactService) {
      return UnifiedKGErrorHandler.createServiceUnavailableError(
        'ContactService',
        { entityType: 'contact', operation: query.operation }
      );
    }

    switch (query.operation) {
      case 'get':
        if (query.id) {
          // Get single contact
          const result = await contactService.getById(query.id);
          return this.toQueryResult(result);
        } else {
          // Get multiple contacts with filters, sort, and limit
          const filters = { ...query.filters };
          
          // Map sort parameters to ContactService format
          if (query.sort && query.sort.length > 0) {
            const sortField = query.sort[0].field;
            const sortDirection = query.sort[0].direction.toUpperCase();
            filters.sort = sortField;
            filters.order = sortDirection;
          }
          
          // Map limit parameter
          if (query.limit) {
            filters.limit = query.limit;
          }
          
          // Map offset parameter
          if (query.offset) {
            filters.offset = query.offset;
          }
          
          const result = await contactService.getAll(filters);
          return this.toQueryResult(result);
        }

      case 'create':
        const createResult = await contactService.create(query.data);
        return this.toQueryResult(createResult);

      case 'update':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for update operation' }],
            { entityType: 'contact', operation: 'update' }
          );
        }
        const updateResult = await contactService.update(query.id, query.data);
        return this.toQueryResult(updateResult);

      case 'delete':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for delete operation' }],
            { entityType: 'contact', operation: 'delete' }
          );
        }
        const deleteResult = await contactService.delete(query.id);
        return this.toQueryResult(deleteResult);

      case 'search':
        if (!query.searchTerm) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'searchTerm', message: 'Search term is required for search operation' }],
            { entityType: 'contact', operation: 'search' }
          );
        }
        const searchResult = await contactService.search(query.searchTerm);
        return this.toQueryResult(searchResult);

      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          'contact',
          query.operation,
          { operation: 'handleContactQuery' }
        );
    }
  }

  /**
   * Handle company queries - route through Company Service
   */
  private async handleCompanyQuery(query: UnifiedQuery): Promise<QueryResult<any>> {
    const companyService = this.services.companyService;
    if (!companyService) {
      return UnifiedKGErrorHandler.createServiceUnavailableError(
        'CompanyService',
        { entityType: 'company', operation: query.operation }
      );
    }

    switch (query.operation) {
      case 'get':
        if (query.id) {
          const result = await companyService.getById(query.id);
          return this.toQueryResult(result);
        } else {
          // Get multiple companies with filters, sort, and limit
          const filters = { ...query.filters };
          
          // Map sort parameters to CompanyService format
          if (query.sort && query.sort.length > 0) {
            const sortField = query.sort[0].field;
            const sortDirection = query.sort[0].direction.toUpperCase();
            filters.sort = sortField;
            filters.order = sortDirection;
          }
          
          // Map limit parameter
          if (query.limit) {
            filters.limit = query.limit;
          }
          
          // Map offset parameter
          if (query.offset) {
            filters.offset = query.offset;
          }
          
          const result = await companyService.getAll(filters);
          return this.toQueryResult(result);
        }

      case 'create':
        const createResult = await companyService.create(query.data);
        return this.toQueryResult(createResult);

      case 'update':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for update operation' }],
            { entityType: 'company', operation: 'update' }
          );
        }
        const updateResult = await companyService.update(query.id, query.data);
        return this.toQueryResult(updateResult);

      case 'delete':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for delete operation' }],
            { entityType: 'company', operation: 'delete' }
          );
        }
        const deleteResult = await companyService.delete(query.id);
        return this.toQueryResult(deleteResult);

      case 'search':
        if (!query.searchTerm) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'searchTerm', message: 'Search term is required for search operation' }],
            { entityType: 'company', operation: 'search' }
          );
        }
        const searchResult = await companyService.search(query.searchTerm, query.filters);
        return this.toQueryResult(searchResult);

      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          'company',
          query.operation,
          { operation: 'handleCompanyQuery' }
        );
    }
  }

  /**
   * Handle interaction queries - future implementation
   */
  private async handleInteractionQuery(query: UnifiedQuery): Promise<QueryResult<any>> {
    // TODO: Implement when interaction service is available
    return UnifiedKGErrorHandler.createUnsupportedOperationError(
      'interaction',
      query.operation,
      { operation: 'handleInteractionQuery' }
    );
  }

  /**
   * Handle direct Knowledge Graph queries
   */
  private async handleKnowledgeGraphQuery(query: UnifiedQuery): Promise<QueryResult<any>> {
    const kgService = this.services.knowledgeGraphService;
    if (!kgService) {
      return UnifiedKGErrorHandler.createServiceUnavailableError(
        'KnowledgeGraphService',
        { entityType: query.entityType, operation: query.operation }
      );
    }

    switch (query.entityType) {
      case 'entity':
        return this.handleEntityQuery(kgService, query);
      case 'observation':
        return this.handleObservationQuery(kgService, query);
      case 'relation':
        return this.handleRelationQuery(kgService, query);
      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          query.entityType,
          'knowledgeGraph',
          { operation: 'handleKnowledgeGraphQuery' }
        );
    }
  }

  /**
   * Handle entity queries through KG service
   */
  private async handleEntityQuery(kgService: any, query: UnifiedQuery): Promise<QueryResult<any>> {
    switch (query.operation) {
      case 'get':
        if (query.id) {
          const result = await kgService.getEntity(query.id);
          return this.toQueryResult(result);
        } else {
          const result = await kgService.searchEntities(query.filters || {});
          return this.toQueryResult(result);
        }

      case 'create':
        const createResult = await kgService.createEntity(query.data);
        return this.toQueryResult(createResult);

      case 'update':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for update operation' }],
            { entityType: 'entity', operation: 'update' }
          );
        }
        const updateResult = await kgService.updateEntity(query.id, query.data);
        return this.toQueryResult(updateResult);

      case 'delete':
        if (!query.id) {
          return UnifiedKGErrorHandler.createValidationError(
            [{ field: 'id', message: 'ID is required for delete operation' }],
            { entityType: 'entity', operation: 'delete' }
          );
        }
        const deleteResult = await kgService.deleteEntity(query.id);
        return this.toQueryResult(deleteResult);

      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          'entity',
          query.operation,
          { operation: 'handleEntityQuery' }
        );
    }
  }

  /**
   * Handle observation queries through KG service
   */
  private async handleObservationQuery(kgService: any, query: UnifiedQuery): Promise<QueryResult<any>> {
    switch (query.operation) {
      case 'get':
        const result = await kgService.getObservations(query.filters || {});
        return this.toQueryResult(result);

      case 'create':
        const createResult = await kgService.addObservation(query.data);
        return this.toQueryResult(createResult);

      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          'observation',
          query.operation,
          { operation: 'handleObservationQuery' }
        );
    }
  }

  /**
   * Handle relation queries through KG service
   */
  private async handleRelationQuery(kgService: any, query: UnifiedQuery): Promise<QueryResult<any>> {
    switch (query.operation) {
      case 'get':
        const result = await kgService.getRelations(query.filters || {});
        return this.toQueryResult(result);

      case 'create':
        const createResult = await kgService.createRelation(query.data);
        return this.toQueryResult(createResult);

      default:
        return UnifiedKGErrorHandler.createUnsupportedOperationError(
          'relation',
          query.operation,
          { operation: 'handleRelationQuery' }
        );
    }
  }

  /**
   * Convert ServiceResult to QueryResult format
   */
  private toQueryResult<T>(serviceResult: ServiceResult<T>): QueryResult<T> {
    // Use the standardized conversion from UnifiedKGErrorHandler
    const result = UnifiedKGErrorHandler.fromServiceResult(
      serviceResult,
      { operation: 'toQueryResult' }
    );
    
    // Ensure data is properly typed for QueryResult interface
    if (result.success) {
      return result as QueryResult<T>;
    } else {
      // For error cases, cast data to T (will be null/undefined)
      return {
        success: false,
        data: result.data as T,
        error: result.error
      };
    }
  }
}

// Global handler instance for external access
let globalHandler: UnifiedKGHandler | null = null;

/**
 * Get the global KG handler instance
 */
export function getKGHandler(): UnifiedKGHandler | null {
  return globalHandler;
}

/**
 * Notify subscribers of entity changes (for use by other handlers)
 */
export function notifyKGChange(change: ChangeNotification): void {
  if (globalHandler) {
    globalHandler.getSubscriptionManager().notifySubscribers(change);
  }
}

/**
 * Register the unified KG handler
 */
export function registerUnifiedKGHandler(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const handler = new UnifiedKGHandler(services);
  globalHandler = handler; // Store global reference
  const registeredEvents: string[] = [];

  // Main query handler
  const queryEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'kg:query',
    (params: { query: UnifiedQuery }) => handler.handleQuery(params.query),
    {
      context: 'Unified KG Handler',
      operation: 'Query',
      requiredParams: ['query'],
      validateParams: (args) => {
        const [params] = args;
        const query = params?.query;
        return !!(
          query &&
          typeof query === 'object' &&
          query.entityType &&
          query.operation
        );
      },
    }
  );
  registeredEvents.push(queryEvent);

  // Subscribe handler
  const subscribeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'kg:subscribe',
    async (params: { entityType: EntityType; subscriberId: string }) => {
      // Rate limiting check
      const rateLimitCheck = (handler as any).subscriptionRateLimiter.checkLimit(params.subscriberId || 'anonymous');
      if (!rateLimitCheck.allowed) {
        logger.warn('Subscription rate limit exceeded:', { subscriberId: params.subscriberId, remaining: rateLimitCheck.remaining });
        return UnifiedKGErrorHandler.createRateLimitError(
          rateLimitCheck.remaining || 0,
          rateLimitCheck.resetTime || Date.now(),
          { operation: 'subscribe', subscriberId: params.subscriberId }
        );
      }

      // Comprehensive validation
      const validation = UnifiedKGValidator.validateSubscription(params);
      if (!validation.isValid) {
        const fieldErrors = validation.errors.map(error => ({
          field: error.field || 'unknown',
          message: error.message
        }));
        logger.warn('Subscription validation failed:', { params, errors: validation.errors });
        return UnifiedKGErrorHandler.createValidationError(
          fieldErrors,
          { operation: 'subscribe', subscriberId: params.subscriberId }
        );
      }

      (handler as any).subscriptionManager.subscribe(params.entityType, params.subscriberId);
      return { success: true };
    },
    {
      context: 'Unified KG Handler',
      operation: 'Subscribe',
      requiredParams: ['entityType', 'subscriberId'],
      validateParams: (args) => {
        const [params] = args;
        return !!(
          params &&
          typeof params === 'object' &&
          params.entityType &&
          params.subscriberId
        );
      },
    }
  );
  registeredEvents.push(subscribeEvent);

  // Unsubscribe handler
  const unsubscribeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'kg:unsubscribe',
    async (params: { entityType: EntityType; subscriberId: string }) => {
      // Rate limiting check (unsubscribe also counts toward subscription rate limit)
      const rateLimitCheck = (handler as any).subscriptionRateLimiter.checkLimit(params.subscriberId || 'anonymous');
      if (!rateLimitCheck.allowed) {
        logger.warn('Unsubscription rate limit exceeded:', { subscriberId: params.subscriberId, remaining: rateLimitCheck.remaining });
        return UnifiedKGErrorHandler.createRateLimitError(
          rateLimitCheck.remaining || 0,
          rateLimitCheck.resetTime || Date.now(),
          { operation: 'unsubscribe', subscriberId: params.subscriberId }
        );
      }

      // Comprehensive validation
      const validation = UnifiedKGValidator.validateSubscription(params);
      if (!validation.isValid) {
        const fieldErrors = validation.errors.map(error => ({
          field: error.field || 'unknown',
          message: error.message
        }));
        logger.warn('Unsubscription validation failed:', { params, errors: validation.errors });
        return UnifiedKGErrorHandler.createValidationError(
          fieldErrors,
          { operation: 'unsubscribe', subscriberId: params.subscriberId }
        );
      }

      (handler as any).subscriptionManager.unsubscribe(params.entityType, params.subscriberId);
      return { success: true };
    },
    {
      context: 'Unified KG Handler',
      operation: 'Unsubscribe',
      requiredParams: ['entityType', 'subscriberId'],
      validateParams: (args) => {
        const [params] = args;
        return !!(
          params &&
          typeof params === 'object' &&
          params.entityType &&
          params.subscriberId
        );
      },
    }
  );
  registeredEvents.push(unsubscribeEvent);

  logger.info('Unified KG handler registered successfully', {
    events: registeredEvents
  });

  return registeredEvents;
}