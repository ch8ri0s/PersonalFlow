/**
 * KnowledgeGraphService
 * 
 * Backward-compatible wrapper for the modular Knowledge Graph Service.
 * This file maintains the original API while delegating to the new modular structure.
 * 
 * Original file (1,790 lines) has been refactored into focused modules:
 * - EntityService: Core entity operations
 * - ObservationService: Observation management  
 * - RelationshipService: Relationship handling
 * - NetworkAnalysisService: Graph analysis
 * - AnalyticsService: Statistics and reporting
 * - ContactIntegrationService: Contact integration
 * - KnowledgeGraphValidator: Data validation
 */

import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../types/services';
import type { Contact, Organization } from '../types/database';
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
} from '../types/knowledgeGraph';

// Import the new modular service
import ModularKnowledgeGraphService from './knowledgeGraph';

/**
 * Knowledge Graph Service - Backward Compatible Wrapper
 * 
 * This class maintains the original KnowledgeGraphService API while delegating
 * all operations to the new modular implementation. This ensures backward
 * compatibility during the migration period.
 */
export default class KnowledgeGraphService {
  private modularService: ModularKnowledgeGraphService;

  constructor(db: DatabaseServiceType) {
    if (!db) {
      throw new Error('Database service is required for KnowledgeGraphService');
    }

    // Initialize the modular service with default configuration
    this.modularService = new ModularKnowledgeGraphService(db);
  }

  /**
   * Initialize the knowledge graph service
   */
  async initialize(): Promise<void> {
    return this.modularService.initialize();
  }

  /**
   * Shutdown the service and cleanup resources
   */
  async shutdown(): Promise<void> {
    return this.modularService.shutdown();
  }

  // Core CRUD operations - delegate to EntityService via modular service

  async createEntity(entity: CreateEntityRequest): Promise<ServiceResult<Entity>> {
    return this.modularService.createEntity(entity);
  }

  async getEntity(id: string): Promise<ServiceResult<Entity>> {
    return this.modularService.getEntity(id);
  }

  async updateEntity(id: string, updates: Partial<Entity>): Promise<ServiceResult<Entity>> {
    return this.modularService.updateEntity(id, updates);
  }

  async deleteEntity(id: string): Promise<ServiceResult<boolean>> {
    return this.modularService.deleteEntity(id);
  }

  async searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>> {
    return this.modularService.searchEntities(query);
  }

  // Observation operations - delegate to ObservationService via modular service

  async addObservation(observation: CreateObservationRequest): Promise<ServiceResult<Observation>> {
    return this.modularService.addObservation(observation);
  }

  async getObservations(query: ObservationQuery): Promise<ServiceResult<Observation[]>> {
    return this.modularService.getObservations(query);
  }

  async updateObservation(id: string, updates: Partial<Observation>): Promise<ServiceResult<Observation>> {
    return this.modularService.updateObservation(id, updates);
  }

  async deleteObservation(id: string): Promise<ServiceResult<boolean>> {
    return this.modularService.deleteObservation(id);
  }

  // Relationship operations - delegate to RelationshipService via modular service

  async createRelation(relation: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>> {
    return this.modularService.createRelation(relation);
  }

  async getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>> {
    return this.modularService.getRelations(query);
  }

  async updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>> {
    return this.modularService.updateRelation(id, updates);
  }

  async deleteRelation(id: string): Promise<ServiceResult<boolean>> {
    return this.modularService.deleteRelation(id);
  }

  // Network analysis - delegate to NetworkAnalysisService via modular service

  async getEntityNetwork(entityId: string, degrees?: number): Promise<ServiceResult<EntityNetwork>> {
    return this.modularService.getEntityNetwork(entityId, degrees);
  }

  async findRelationshipPath(fromId: string, toId: string, maxDegrees?: number): Promise<ServiceResult<RelationshipPath[]>> {
    return this.modularService.findRelationshipPath(fromId, toId, maxDegrees);
  }

  // Integration with existing data - delegate to ContactIntegrationService via modular service

  async linkContactToEntity(contactId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<ContactEntity>> {
    return this.modularService.linkContactToEntity(contactId, entityId, isPrimary);
  }

  async linkCompanyToEntity(companyId: string, entityId: string, isPrimary?: boolean): Promise<ServiceResult<CompanyEntity>> {
    return this.modularService.linkCompanyToEntity(companyId, entityId, isPrimary);
  }

  async getEntityByContactId(contactId: string): Promise<ServiceResult<Entity | null>> {
    return this.modularService.getEntityByContactId(contactId);
  }

  async getEntityByCompanyId(companyId: string): Promise<ServiceResult<Entity | null>> {
    return this.modularService.getEntityByCompanyId(companyId);
  }

  // Entity creation from existing data - delegate to integration services

  async createPersonFromContact(contact: Contact): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>> {
    return this.modularService.createPersonFromContact(contact);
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
    return this.modularService.createCompanyFromData(companyData);
  }

  // Analytics and insights - delegate to AnalyticsService via modular service

  async getEntityStats(): Promise<ServiceResult<EntityStats>> {
    return this.modularService.getEntityStats();
  }

  async getObservationSummary(entityId: string): Promise<ServiceResult<ObservationSummary>> {
    return this.modularService.getObservationSummary(entityId);
  }

  // Extended functionality available through modular service

  /**
   * Get service health metrics
   */
  async getServiceHealth(): Promise<ServiceResult<any>> {
    return this.modularService.getServiceHealth();
  }

  /**
   * Validate knowledge graph data consistency
   */
  async validateDataConsistency(): Promise<ServiceResult<any>> {
    return this.modularService.validateDataConsistency();
  }

  /**
   * Generate comprehensive analytics report
   */
  async generateAnalyticsReport(): Promise<ServiceResult<Record<string, any>>> {
    return this.modularService.generateAnalyticsReport();
  }

  /**
   * Calculate network centrality for entities
   */
  async calculateCentrality(entityIds?: string[]): Promise<ServiceResult<Record<string, number>>> {
    return this.modularService.calculateCentrality(entityIds);
  }

  /**
   * Get entity clusters using community detection
   */
  async getEntityClusters(): Promise<ServiceResult<Record<string, string[]>>> {
    return this.modularService.getEntityClusters();
  }

  /**
   * Get contact insights based on knowledge graph data
   */
  async getContactInsights(contactId: string): Promise<ServiceResult<Record<string, any>>> {
    return this.modularService.getContactInsights(contactId);
  }

  /**
   * Synchronize contact data with linked entity
   */
  async syncContactToEntity(contactId: string): Promise<ServiceResult<any>> {
    return this.modularService.syncContactToEntity(contactId);
  }

  /**
   * Get network statistics and health metrics
   */
  async getNetworkStatistics(): Promise<ServiceResult<Record<string, any>>> {
    return this.modularService.getNetworkStatistics();
  }

  /**
   * Access to the underlying modular service for advanced operations
   * This allows gradual migration to the new API while maintaining compatibility
   */
  getModularService(): ModularKnowledgeGraphService {
    return this.modularService;
  }

  /**
   * Update service configuration
   */
  updateConfig(newConfig: any): void {
    return this.modularService.updateConfig(newConfig);
  }

  /**
   * Get current service configuration
   */
  getConfig(): any {
    return this.modularService.getConfig();
  }

  /**
   * Get service status and statistics
   */
  async getServiceStatus(): Promise<ServiceResult<Record<string, any>>> {
    return this.modularService.getServiceStatus();
  }

  /**
   * Clear all caches
   */
  clearAllCaches(): void {
    return this.modularService.clearAllCaches();
  }

  // Legacy methods that may have been used in the original implementation
  // These are implemented as stubs or simple delegations

  /**
   * Batch create observations
   */
  async batchCreateObservations(observations: CreateObservationRequest[]): Promise<ServiceResult<any>> {
    return this.modularService.batchCreateObservations(observations);
  }

  /**
   * Get entity count by type
   */
  async getEntityCountByType(): Promise<ServiceResult<Record<string, number>>> {
    return this.modularService.getEntityCountByType();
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
    return this.modularService.createInteractionRelation(sourceEntityId, targetEntityId, interactionType, strength);
  }

  /**
   * Get relationship strength between two entities
   */
  async getRelationshipStrength(sourceEntityId: string, targetEntityId: string): Promise<ServiceResult<number>> {
    return this.modularService.getRelationshipStrength(sourceEntityId, targetEntityId);
  }

  /**
   * Check data consistency
   */
  async checkDataConsistency(): Promise<ServiceResult<any>> {
    return this.modularService.checkDataConsistency();
  }

  // Additional methods that might be called by existing code
  // These are implemented as no-ops or simple delegations to maintain compatibility

  /**
   * Verify schema (legacy method)
   */
  async verifySchema(): Promise<ServiceResult<any>> {
    return this.modularService.validateDataConsistency();
  }

  /**
   * Get metadata (legacy method)
   */
  async getMetadata(key: string): Promise<ServiceResult<any>> {
    // This would be implemented if needed for specific legacy code
    return {
      success: false,
      error: 'Metadata operations moved to modular structure - use getServiceStatus() instead'
    };
  }

  /**
   * Set metadata (legacy method)
   */
  async setMetadata(key: string, value: any): Promise<ServiceResult<boolean>> {
    // This would be implemented if needed for specific legacy code
    return {
      success: false,
      error: 'Metadata operations moved to modular structure - use updateConfig() instead'
    };
  }
}

// Interface removed - using direct implementation instead for build compatibility

// Export types that may be imported along with the service
export type {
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
};