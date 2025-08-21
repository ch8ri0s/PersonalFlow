/**
 * Knowledge Graph Service
 * 
 * Main orchestrator for the Knowledge Graph system. This service coordinates
 * all sub-services and provides a unified API for knowledge graph operations.
 * 
 * Refactored from the original 1,790-line KnowledgeGraphService.ts into focused modules.
 */

import { logger } from '../../utils/logger';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../types/services';
import type { Contact, Organization } from '../../types/database';
import type {
  Entity,
  Observation,
  EntityRelation,
  ContactEntity,
  CompanyEntity,
  CreateEntityRequest,
  CreateObservationRequest,
  CreateEntityRelationRequest,
  EntityQuery,
  ObservationQuery,
  RelationQuery,
  EntityNetwork,
  RelationshipPath,
  EntityStats,
  ObservationSummary,
  KnowledgeExtractionResult
} from '../../types/knowledgeGraph';

// Import sub-services
import { EntityService } from './core/EntityService';
import { ObservationService } from './core/ObservationService';
import { RelationshipService } from './core/RelationshipService';
import { NetworkAnalysisService } from './analysis/NetworkAnalysisService';
import { AnalyticsService } from './analysis/AnalyticsService';
import { ContactIntegrationService } from './integration/ContactIntegrationService';
import { KnowledgeGraphValidator } from './utils/KnowledgeGraphValidator';

// Import types and config
import type {
  KnowledgeGraphConfig,
  ServiceHealth,
  SchemaValidationResult
} from './types';
import { DEFAULT_CONFIG } from './types';

/**
 * Service interface for Knowledge Graph operations (maintained for backward compatibility)
 */
export interface KnowledgeGraphServiceInterface {
  // Core CRUD operations
  createEntity(entity: CreateEntityRequest): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity>>;
  updateEntity(id: string, updates: Partial<Entity>): Promise<ServiceResult<Entity>>;
  deleteEntity(id: string): Promise<ServiceResult<boolean>>;
  searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>>;

  // Observation operations  
  addObservation(observation: CreateObservationRequest): Promise<ServiceResult<Observation>>;
  getObservations(query: ObservationQuery): Promise<ServiceResult<Observation[]>>;
  updateObservation(id: string, updates: Partial<Observation>): Promise<ServiceResult<Observation>>;
  deleteObservation(id: string): Promise<ServiceResult<boolean>>;

  // Relationship operations
  createRelation(relation: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>>;
  getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>>;
  updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>>;
  deleteRelation(id: string): Promise<ServiceResult<boolean>>;

  // Network analysis
  getEntityNetwork(entityId: string, degrees?: number): Promise<ServiceResult<EntityNetwork>>;
  findRelationshipPath(fromId: string, toId: string, maxDegrees?: number): Promise<ServiceResult<RelationshipPath[]>>;
  
  // Integration with existing data
  linkContactToEntity(contactId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<ContactEntity>>;
  getEntityByContactId(contactId: string): Promise<ServiceResult<Entity | null>>;
  getEntityByCompanyId(companyId: string): Promise<ServiceResult<Entity | null>>;
  linkCompanyToEntity(companyId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<CompanyEntity>>;
  
  // Entity creation from existing data
  createPersonFromContact(contact: Contact): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>>;
  createCompanyFromData(companyData: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    location?: string;
    website?: string;
    description?: string;
    [key: string]: any;
  }): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>>;
  
  // Analytics and insights
  getEntityStats(): Promise<ServiceResult<EntityStats>>;
  getObservationSummary(entityId: string): Promise<ServiceResult<ObservationSummary>>;
}

/**
 * Knowledge Graph Service Implementation with DatabaseTransactionMixin
 */
export default class KnowledgeGraphService extends DatabaseTransactionMixin implements KnowledgeGraphServiceInterface {
  #initialized = false;
  #config: KnowledgeGraphConfig;

  // Sub-services
  private entityService: EntityService;
  private observationService: ObservationService;
  private relationshipService: RelationshipService;
  private networkAnalysisService: NetworkAnalysisService;
  private analyticsService: AnalyticsService;
  private contactIntegrationService: ContactIntegrationService;
  private validator: KnowledgeGraphValidator;

  constructor(db: DatabaseServiceType, config?: Partial<KnowledgeGraphConfig>) {
    super(db); // Call DatabaseTransactionMixin constructor
    
    if (!db) {
      throw new Error('Database service is required for KnowledgeGraphService');
    }

    // Merge provided config with defaults
    this.#config = {
      ...DEFAULT_CONFIG,
      ...config
    };

    // Initialize sub-services
    this.entityService = new EntityService(db, this.#config.entity);
    this.observationService = new ObservationService(db, this.#config.observation);
    this.relationshipService = new RelationshipService(db, this.#config.relationship);
    this.networkAnalysisService = new NetworkAnalysisService(db, this.#config.networkAnalysis);
    this.analyticsService = new AnalyticsService(db, this.#config.analytics);
    this.contactIntegrationService = new ContactIntegrationService(db);
    this.validator = new KnowledgeGraphValidator(db);
  }

  /**
   * Initialize the knowledge graph service
   */
  async initialize(): Promise<void> {
    if (this.#initialized) {
      logger.warn('KnowledgeGraphService already initialized');
      return;
    }

    try {
      logger.info('Initializing Knowledge Graph Service');

      // Verify database schema
      const schemaResult = await this.validator.verifySchema();
      if (!schemaResult.success) {
        throw new Error(`Schema validation failed: ${schemaResult.error}`);
      }

      if (schemaResult.data && !schemaResult.data.isValid) {
        logger.warn('Schema validation issues found', {
          errors: schemaResult.data.errors,
          warnings: schemaResult.data.warnings
        });
        
        // Don't fail initialization for warnings, only errors
        if (schemaResult.data.errors && schemaResult.data.errors.length > 0) {
          throw new Error(`Schema errors: ${schemaResult.data.errors.join(', ')}`);
        }
      }

      this.#initialized = true;
      logger.info('Knowledge Graph Service initialized successfully');

    } catch (error) {
      logger.error('Failed to initialize Knowledge Graph Service', { error });
      throw error;
    }
  }

  /**
   * Shutdown the service and cleanup resources
   */
  async shutdown(): Promise<void> {
    if (!this.#initialized) {
      return;
    }

    try {
      logger.info('Shutting down Knowledge Graph Service');

      // Clear caches
      this.entityService.clearCache();
      this.analyticsService.clearCache();

      this.#initialized = false;
      logger.info('Knowledge Graph Service shutdown completed');

    } catch (error) {
      logger.error('Error during Knowledge Graph Service shutdown', { error });
    }
  }

  /**
   * Core CRUD operations (delegated to EntityService)
   */

  async createEntity(entity: CreateEntityRequest): Promise<ServiceResult<Entity>> {
    this.ensureInitialized();
    return this.entityService.createEntity(entity);
  }

  async getEntity(id: string): Promise<ServiceResult<Entity>> {
    this.ensureInitialized();
    return this.entityService.getEntity(id);
  }

  async updateEntity(id: string, updates: Partial<Entity>): Promise<ServiceResult<Entity>> {
    this.ensureInitialized();
    return this.entityService.updateEntity(id, updates);
  }

  async deleteEntity(id: string): Promise<ServiceResult<boolean>> {
    this.ensureInitialized();
    return this.entityService.deleteEntity(id);
  }

  async searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>> {
    this.ensureInitialized();
    return this.entityService.searchEntities(query);
  }

  /**
   * Observation operations (delegated to ObservationService)
   */

  async addObservation(observation: CreateObservationRequest): Promise<ServiceResult<Observation>> {
    this.ensureInitialized();
    return this.observationService.addObservation(observation);
  }

  async getObservations(query: ObservationQuery): Promise<ServiceResult<Observation[]>> {
    this.ensureInitialized();
    return this.observationService.getObservations(query);
  }

  async updateObservation(id: string, updates: Partial<Observation>): Promise<ServiceResult<Observation>> {
    this.ensureInitialized();
    return this.observationService.updateObservation(id, updates);
  }

  async deleteObservation(id: string): Promise<ServiceResult<boolean>> {
    this.ensureInitialized();
    return this.observationService.deleteObservation(id);
  }

  /**
   * Relationship operations (delegated to RelationshipService)
   */

  async createRelation(relation: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>> {
    this.ensureInitialized();
    return this.relationshipService.createRelation(relation);
  }

  async getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>> {
    this.ensureInitialized();
    return this.relationshipService.getRelations(query);
  }

  async updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>> {
    this.ensureInitialized();
    return this.relationshipService.updateRelation(id, updates);
  }

  async deleteRelation(id: string): Promise<ServiceResult<boolean>> {
    this.ensureInitialized();
    return this.relationshipService.deleteRelation(id);
  }

  /**
   * Network analysis operations (delegated to NetworkAnalysisService)
   */

  async getEntityNetwork(entityId: string, degrees: number = 2): Promise<ServiceResult<EntityNetwork>> {
    this.ensureInitialized();
    return this.networkAnalysisService.getEntityNetwork(entityId, degrees);
  }

  async findRelationshipPath(fromId: string, toId: string, maxDegrees: number = 3): Promise<ServiceResult<RelationshipPath[]>> {
    this.ensureInitialized();
    return this.networkAnalysisService.findRelationshipPath(fromId, toId, maxDegrees);
  }

  /**
   * Integration operations (delegated to ContactIntegrationService)
   */

  async linkContactToEntity(contactId: string, entityId: string, isPrimary: boolean = true): Promise<ServiceResult<ContactEntity>> {
    this.ensureInitialized();
    return this.contactIntegrationService.linkContactToEntity(contactId, entityId, isPrimary);
  }

  async getEntityByContactId(contactId: string): Promise<ServiceResult<Entity | null>> {
    this.ensureInitialized();
    return this.contactIntegrationService.getEntityByContactId(contactId);
  }

  async getEntityByCompanyId(companyId: string): Promise<ServiceResult<Entity | null>> {
    this.ensureInitialized();
    return this.entityService.getEntityByCompanyId(companyId);
  }

  async linkCompanyToEntity(companyId: string, entityId: string, isPrimary: boolean = true): Promise<ServiceResult<CompanyEntity>> {
    this.ensureInitialized();
    // This would be implemented in CompanyIntegrationService (not created in this refactor)
    return {
      success: false,
      error: 'Company integration not yet implemented in modular structure'
    };
  }

  async createPersonFromContact(contact: Contact): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>> {
    this.ensureInitialized();
    return this.contactIntegrationService.createPersonFromContact(contact);
  }

  async createCompanyFromData(companyData: {
    id: string;
    name: string;
    domain?: string;
    industry?: string;
    location?: string;
    website?: string;
    description?: string;
    [key: string]: any;
  }): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>> {
    this.ensureInitialized();
    // This would be implemented in CompanyIntegrationService (not created in this refactor)
    return {
      success: false,
      error: 'Company entity creation not yet implemented in modular structure'
    };
  }

  /**
   * Analytics operations (delegated to AnalyticsService)
   */

  async getEntityStats(): Promise<ServiceResult<EntityStats>> {
    this.ensureInitialized();
    return this.analyticsService.getEntityStats();
  }

  async getObservationSummary(entityId: string): Promise<ServiceResult<ObservationSummary>> {
    this.ensureInitialized();
    return this.analyticsService.getObservationSummary(entityId);
  }

  /**
   * Extended functionality (not in original interface)
   */

  /**
   * Get service health metrics
   */
  async getServiceHealth(): Promise<ServiceResult<ServiceHealth>> {
    this.ensureInitialized();
    return this.analyticsService.getServiceHealth();
  }

  /**
   * Validate knowledge graph data consistency
   */
  async validateDataConsistency(): Promise<ServiceResult<SchemaValidationResult>> {
    this.ensureInitialized();
    return this.validator.verifySchema();
  }

  /**
   * Generate comprehensive analytics report
   */
  async generateAnalyticsReport(): Promise<ServiceResult<Record<string, any>>> {
    this.ensureInitialized();
    return this.analyticsService.generateAnalyticsReport();
  }

  /**
   * Calculate network centrality for entities
   */
  async calculateCentrality(entityIds?: string[]): Promise<ServiceResult<Record<string, number>>> {
    this.ensureInitialized();
    return this.networkAnalysisService.calculateCentrality(entityIds);
  }

  /**
   * Get entity clusters using community detection
   */
  async getEntityClusters(): Promise<ServiceResult<Record<string, string[]>>> {
    this.ensureInitialized();
    return this.networkAnalysisService.getEntityClusters();
  }

  /**
   * Get contact insights based on knowledge graph data
   */
  async getContactInsights(contactId: string): Promise<ServiceResult<Record<string, any>>> {
    this.ensureInitialized();
    return this.analyticsService.getContactInsights(contactId);
  }

  /**
   * Synchronize contact data with linked entity
   */
  async syncContactToEntity(contactId: string): Promise<ServiceResult<any>> {
    this.ensureInitialized();
    return this.contactIntegrationService.syncContactToEntity(contactId);
  }

  /**
   * Get network statistics and health metrics
   */
  async getNetworkStatistics(): Promise<ServiceResult<Record<string, any>>> {
    this.ensureInitialized();
    return this.networkAnalysisService.getNetworkStatistics();
  }

  /**
   * Batch create observations
   */
  async batchCreateObservations(observations: CreateObservationRequest[]): Promise<ServiceResult<any>> {
    this.ensureInitialized();
    return this.observationService.batchCreateObservations(observations);
  }

  /**
   * Get entity count by type
   */
  async getEntityCountByType(): Promise<ServiceResult<Record<string, number>>> {
    this.ensureInitialized();
    return this.entityService.getEntityCountByType();
  }

  /**
   * Create interaction-based relationship
   */
  async createInteractionRelation(
    sourceEntityId: string,
    targetEntityId: string,
    interactionType: string,
    strength?: number
  ): Promise<ServiceResult<EntityRelation>> {
    this.ensureInitialized();
    return this.relationshipService.createInteractionRelation(sourceEntityId, targetEntityId, interactionType, strength);
  }

  /**
   * Get relationship strength between two entities
   */
  async getRelationshipStrength(sourceEntityId: string, targetEntityId: string): Promise<ServiceResult<number>> {
    this.ensureInitialized();
    return this.relationshipService.getRelationshipStrength(sourceEntityId, targetEntityId);
  }

  /**
   * Check data consistency
   */
  async checkDataConsistency(): Promise<ServiceResult<any>> {
    this.ensureInitialized();
    return this.validator.checkDataConsistency();
  }

  /**
   * Update service configuration
   */
  updateConfig(newConfig: Partial<KnowledgeGraphConfig>): void {
    this.#config = {
      ...this.#config,
      ...newConfig
    };

    logger.info('Knowledge Graph Service configuration updated', {
      updatedFields: Object.keys(newConfig)
    });
  }

  /**
   * Get current service configuration
   */
  getConfig(): KnowledgeGraphConfig {
    return { ...this.#config };
  }

  /**
   * Get service status and statistics
   */
  async getServiceStatus(): Promise<ServiceResult<Record<string, any>>> {
    try {
      const [
        entityStats,
        health,
        cacheStats
      ] = await Promise.all([
        this.getEntityStats(),
        this.getServiceHealth(),
        Promise.resolve({
          entityCacheSize: this.entityService.getCacheStats().size,
          analyticsCacheCleared: false // Analytics cache doesn't expose size
        })
      ]);

      const status = {
        initialized: this.#initialized,
        config: this.#config,
        statistics: entityStats.success ? entityStats.data : null,
        health: health.success ? health.data : null,
        cache: cacheStats,
        lastCheck: new Date().toISOString()
      };

      return { success: true, data: status };

    } catch (error) {
      logger.error('Failed to get service status', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Clear all caches
   */
  clearAllCaches(): void {
    this.entityService.clearCache();
    this.analyticsService.clearCache();
    
    logger.info('All Knowledge Graph Service caches cleared');
  }

  /**
   * Private helper methods
   */

  private ensureInitialized(): void {
    if (!this.#initialized) {
      throw new Error('KnowledgeGraphService must be initialized before use');
    }
  }

  /**
   * Legacy compatibility methods (stub implementations)
   * These methods exist for backward compatibility but delegate to new modular structure
   */

  // These would be implemented if needed for backward compatibility
  // with any existing code that depends on the original mega-service
}

