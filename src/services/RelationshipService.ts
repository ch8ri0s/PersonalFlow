import { BaseService } from './BaseService';
import { DatabaseService } from './database';
import { ServiceResult, ServiceResultBuilder } from '../types/services';
import { RelationshipService as KGRelationshipService } from './knowledgeGraph/core/RelationshipService';
import { logger } from '../utils/logger';
import type {
  EntityRelation,
  CreateEntityRelationRequest,
  RelationQuery
} from '../types/knowledgeGraph';

interface RelationshipServiceConfig {
  defaultRelationStrength: number;
  bidirectionalByDefault: boolean;
  maxRelationsPerEntity: number;
  strengthDecayRate: number;
}

const DEFAULT_CONFIG: RelationshipServiceConfig = {
  defaultRelationStrength: 0.5,
  bidirectionalByDefault: true,
  maxRelationsPerEntity: 100,
  strengthDecayRate: 0.1
};

/**
 * Relationship Service - Wrapper around Knowledge Graph RelationshipService
 * 
 * Provides a service-oriented interface for managing entity relationships
 * with proper error handling and service lifecycle management.
 */
export class RelationshipService extends BaseService {
  private kgRelationshipService?: KGRelationshipService;
  private config: RelationshipServiceConfig;

  constructor(db: DatabaseService, config?: Partial<RelationshipServiceConfig>) {
    super('RelationshipService', db);
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  protected async initializeService(): Promise<void> {
    this.kgRelationshipService = new KGRelationshipService(this.db!, this.config);
    logger.info('RelationshipService initialized with knowledge graph backend');
  }

  /**
   * Create a new relationship between entities
   */
  async createRelation(relationData: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.createRelation(relationData);
      if (!result.success) {
        throw new Error(result.error || 'Failed to create relation');
      }
      
      return result.data!;
    }, 'createRelation');
  }

  /**
   * Get relationships with query parameters
   */
  async getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.getRelations(query);
      if (!result.success) {
        throw new Error(result.error || 'Failed to get relations');
      }
      
      return result.data!;
    }, 'getRelations');
  }

  /**
   * Update a relationship
   */
  async updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.updateRelation(id, updates);
      if (!result.success) {
        throw new Error(result.error || 'Failed to update relation');
      }
      
      return result.data!;
    }, 'updateRelation');
  }

  /**
   * Delete a relationship
   */
  async deleteRelation(id: string): Promise<ServiceResult<boolean>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.deleteRelation(id);
      if (!result.success) {
        throw new Error(result.error || 'Failed to delete relation');
      }
      
      return result.data!;
    }, 'deleteRelation');
  }

  /**
   * Get all relationships for a specific entity
   */
  async getEntityRelations(
    entityId: string, 
    direction?: 'incoming' | 'outgoing' | 'both'
  ): Promise<ServiceResult<EntityRelation[]>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.getEntityRelations(entityId, direction);
      if (!result.success) {
        throw new Error(result.error || 'Failed to get entity relations');
      }
      
      return result.data!;
    }, 'getEntityRelations');
  }

  /**
   * Create an interaction-based relationship
   */
  async createInteractionRelation(
    sourceEntityId: string,
    targetEntityId: string,
    interactionType: string,
    strength?: number
  ): Promise<ServiceResult<EntityRelation>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.createInteractionRelation(
        sourceEntityId,
        targetEntityId,
        interactionType,
        strength
      );
      if (!result.success) {
        throw new Error(result.error || 'Failed to create interaction relation');
      }
      
      return result.data!;
    }, 'createInteractionRelation');
  }

  /**
   * Get relationship strength between two entities
   */
  async getRelationshipStrength(sourceEntityId: string, targetEntityId: string): Promise<ServiceResult<number>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.getRelationshipStrength(sourceEntityId, targetEntityId);
      if (!result.success) {
        throw new Error(result.error || 'Failed to get relationship strength');
      }
      
      return result.data!;
    }, 'getRelationshipStrength');
  }

  /**
   * Delete all relationships for an entity
   */
  async deleteEntityRelations(entityId: string): Promise<ServiceResult<number>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.deleteEntityRelations(entityId);
      if (!result.success) {
        throw new Error(result.error || 'Failed to delete entity relations');
      }
      
      return result.data!;
    }, 'deleteEntityRelations');
  }

  /**
   * Get relationship statistics
   */
  async getRelationshipStats(): Promise<ServiceResult<Record<string, any>>> {
    return this.withErrorHandling(async () => {
      if (!this.kgRelationshipService) {
        throw new Error('Knowledge graph relationship service not initialized');
      }
      
      const result = await this.kgRelationshipService.getRelationshipStats();
      if (!result.success) {
        throw new Error(result.error || 'Failed to get relationship stats');
      }
      
      return result.data!;
    }, 'getRelationshipStats');
  }

  /**
   * Record a professional interaction between contacts
   */
  async recordProfessionalInteraction(
    contactId1: string,
    contactId2: string,
    interactionType: 'email' | 'meeting' | 'call' | 'collaboration',
    metadata?: {
      subject?: string;
      duration?: number;
      outcome?: string;
      quality?: 'high' | 'medium' | 'low';
    }
  ): Promise<ServiceResult<EntityRelation>> {
    return this.withErrorHandling(async () => {
      // Calculate interaction strength based on type
      const strengthMap = {
        email: 0.1,
        call: 0.2,
        meeting: 0.3,
        collaboration: 0.4
      };
      
      const baseStrength = strengthMap[interactionType];
      let strength = baseStrength;
      
      // Adjust based on quality
      if (metadata?.quality) {
        const qualityMultipliers = { high: 1.5, medium: 1.0, low: 0.7 };
        strength *= qualityMultipliers[metadata.quality];
      }
      
      // Adjust based on duration for calls/meetings
      if (metadata?.duration && (interactionType === 'call' || interactionType === 'meeting')) {
        if (metadata.duration > 30) strength *= 1.2; // Long interaction = stronger
        if (metadata.duration < 5) strength *= 0.8; // Very short = weaker
      }
      
      const result = await this.createInteractionRelation(
        contactId1,
        contactId2,
        `professional_${interactionType}`,
        Math.min(1.0, strength)
      );
      
      if (!result.success) {
        throw new Error(result.error);
      }
      
      return result.data!;
    }, 'recordProfessionalInteraction');
  }

  /**
   * Get mutual connections between two contacts
   */
  async getMutualConnections(contactId1: string, contactId2: string): Promise<ServiceResult<{
    mutualContacts: Array<{ id: string; name: string; relationshipStrength: number }>;
    mutualCompanies: Array<{ id: string; name: string }>;
    connectionStrength: number;
  }>> {
    return this.withErrorHandling(async () => {
      // Get relationships for both contacts
      const [relations1, relations2] = await Promise.all([
        this.getEntityRelations(contactId1),
        this.getEntityRelations(contactId2)
      ]);
      
      if (!relations1.success || !relations2.success) {
        throw new Error('Failed to get contact relationships');
      }
      
      const contact1Relations = new Map(
        relations1.data!.map(r => [
          r.from_entity_id === contactId1 ? r.to_entity_id : r.from_entity_id,
          r.strength
        ])
      );
      
      const contact2Relations = relations2.data!;
      const mutualContacts: Array<{ id: string; name: string; relationshipStrength: number }> = [];
      const mutualCompanies: Array<{ id: string; name: string }> = [];
      
      for (const rel of contact2Relations) {
        const entityId = rel.from_entity_id === contactId2 ? rel.to_entity_id : rel.from_entity_id;
        
        if (contact1Relations.has(entityId)) {
          // Get entity details to determine type
          const entity = await this.db!.dbGet('SELECT * FROM entities WHERE id = ?', [entityId]);
          
          if (entity?.type === 'Contact') {
            mutualContacts.push({
              id: entityId,
              name: entity.name || 'Unknown',
              relationshipStrength: (contact1Relations.get(entityId)! + rel.strength) / 2
            });
          } else if (entity?.type === 'Company') {
            mutualCompanies.push({
              id: entityId,
              name: entity.name || 'Unknown'
            });
          }
        }
      }
      
      // Calculate overall connection strength
      const connectionStrength = mutualContacts.length > 0 
        ? mutualContacts.reduce((sum, c) => sum + c.relationshipStrength, 0) / mutualContacts.length
        : 0;
      
      return {
        mutualContacts,
        mutualCompanies,
        connectionStrength
      };
    }, 'getMutualConnections');
  }

  /**
   * Get relationship insights for a contact
   */
  async getContactRelationshipInsights(contactId: string): Promise<ServiceResult<{
    totalRelationships: number;
    strongRelationships: number;
    averageStrength: number;
    topConnections: Array<{ id: string; name: string; strength: number; type: string }>;
    relationshipTrends: {
      growing: number;
      stable: number;
      declining: number;
    };
    recommendations: Array<{ type: string; description: string; priority: 'high' | 'medium' | 'low' }>;
  }>> {
    return this.withErrorHandling(async () => {
      const relations = await this.getEntityRelations(contactId);
      if (!relations.success) {
        throw new Error('Failed to get contact relations');
      }
      
      const relationshipData = relations.data!;
      const totalRelationships = relationshipData.length;
      const strongRelationships = relationshipData.filter(r => r.strength >= 0.7).length;
      const averageStrength = totalRelationships > 0 
        ? relationshipData.reduce((sum, r) => sum + r.strength, 0) / totalRelationships 
        : 0;
      
      // Get top connections with entity names
      const topConnectionPromises = relationshipData
        .sort((a, b) => b.strength - a.strength)
        .slice(0, 5)
        .map(async (rel) => {
          const entityId = rel.from_entity_id === contactId ? rel.to_entity_id : rel.from_entity_id;
          const entity = await this.db!.dbGet('SELECT * FROM entities WHERE id = ?', [entityId]);
          return {
            id: entityId,
            name: entity?.name || 'Unknown',
            strength: rel.strength,
            type: rel.relation_type
          };
        });
      
      const topConnections = await Promise.all(topConnectionPromises);
      
      // Generate recommendations
      const recommendations: Array<{ type: string; description: string; priority: 'high' | 'medium' | 'low' }> = [];
      
      if (strongRelationships < 3) {
        recommendations.push({
          type: 'strengthen_relationships',
          description: 'Focus on deepening existing relationships to build a stronger network',
          priority: 'high' as const
        });
      }
      
      if (totalRelationships < 10) {
        recommendations.push({
          type: 'expand_network',
          description: 'Consider connecting with more professionals in your field',
          priority: 'medium' as const
        });
      }
      
      if (averageStrength < 0.4) {
        recommendations.push({
          type: 'improve_engagement',
          description: 'Increase interaction frequency with your connections',
          priority: 'high' as const
        });
      }
      
      return {
        totalRelationships,
        strongRelationships,
        averageStrength,
        topConnections,
        relationshipTrends: {
          growing: 0, // Would need historical data
          stable: totalRelationships,
          declining: 0
        },
        recommendations
      };
    }, 'getContactRelationshipInsights');
  }

  /**
   * Update service configuration
   */
  updateConfig(newConfig: Partial<RelationshipServiceConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('RelationshipService configuration updated', { config: this.config });
  }

  /**
   * Get current service configuration
   */
  getConfig(): RelationshipServiceConfig {
    return { ...this.config };
  }

  /**
   * Get service health status
   */
  async getHealthStatus(): Promise<ServiceResult<{
    isHealthy: boolean;
    totalRelationships: number;
    avgRelationshipStrength: number;
    lastActivity: string | null;
  }>> {
    return this.withErrorHandling(async () => {
      const stats = await this.getRelationshipStats();
      if (!stats.success) {
        throw new Error('Failed to get relationship stats for health check');
      }
      
      const totalRelationships = stats.data?.totalRelations || 0;
      
      // Get average strength from stats
      let avgRelationshipStrength = 0;
      if (stats.data?.relationsByType) {
        const types = Object.values(stats.data.relationsByType) as Array<{ averageStrength: number; count: number }>;
        if (types.length > 0) {
          const totalWeight = types.reduce((sum, t) => sum + t.count, 0);
          avgRelationshipStrength = types.reduce((sum, t) => sum + (t.averageStrength * t.count), 0) / totalWeight;
        }
      }
      
      // Get last activity
      const lastActivity = await this.db!.dbGet(
        'SELECT MAX(metadata ->> "$.created_at") as last_created FROM entity_relations'
      );
      
      const isHealthy = totalRelationships > 0 && avgRelationshipStrength > 0.1;
      
      return {
        isHealthy,
        totalRelationships,
        avgRelationshipStrength,
        lastActivity: lastActivity?.last_created || null
      };
    }, 'getHealthStatus');
  }
}

export default RelationshipService;