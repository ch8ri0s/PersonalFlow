/**
 * Relationship Service
 * 
 * Manages entity relationships in the Knowledge Graph.
 * Handles relationship creation, querying, updates, and bidirectional management.
 */

// @ts-nocheck

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  EntityRelation,
  CreateEntityRelationRequest,
  RelationQuery
} from '../../../types/knowledgeGraph';
import type {
  RelationshipServiceConfig,
  RelationshipQueryResult,
  ValidationResult,
  CircularRelationshipError
} from '../types';

export class RelationshipService {
  private db: DatabaseServiceType;
  private config: RelationshipServiceConfig;

  constructor(db: DatabaseServiceType, config: RelationshipServiceConfig) {
    this.db = db;
    this.config = config;
  }

  /**
   * Create a new relationship between entities
   */
  async createRelation(relationData: CreateEntityRelationRequest): Promise<ServiceResult<EntityRelation>> {
    try {
      // Validate relation data
      const validation = this.validateRelationData(relationData);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid relation data: ${validation.errors.join(', ')}`
        };
      }

      // Check for circular relationships
      const circularCheck = await this.checkCircularRelationship(
        relationData.sourceEntityId,
        relationData.targetEntityId,
        relationData.type
      );
      if (!circularCheck.success) {
        return circularCheck;
      }

      // Check if entities exist
      const entitiesExist = await this.validateEntitiesExist(
        relationData.sourceEntityId,
        relationData.targetEntityId
      );
      if (!entitiesExist.success) {
        return entitiesExist;
      }

      const relation: EntityRelation = {
        id: uuidv4(),
        source_entity_id: relationData.sourceEntityId,
        target_entity_id: relationData.targetEntityId,
        type: relationData.type,
        strength: relationData.strength || this.config.defaultRelationStrength,
        properties: relationData.properties || {},
        metadata: {
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...relationData.metadata
        }
      };

      const query = `
        INSERT INTO entity_relations (
          id, source_entity_id, target_entity_id, type, strength, properties, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `;

      const result = await this.db.prepare(query).run(
        relation.id,
        relation.source_entity_id,
        relation.target_entity_id,
        relation.type,
        relation.strength,
        JSON.stringify(relation.properties),
        JSON.stringify(relation.metadata)
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Failed to create relation'
        };
      }

      // Create bidirectional relation if configured
      if (this.config.bidirectionalByDefault && relationData.bidirectional !== false) {
        await this.createBidirectionalRelation(relation, relationData);
      }

      logger.info('Relation created successfully', {
        relationId: relation.id,
        sourceId: relation.source_entity_id,
        targetId: relation.target_entity_id,
        type: relation.type
      });

      return { success: true, data: relation };

    } catch (error) {
      logger.error('Failed to create relation', { error, relationData });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get relationships with query parameters
   */
  async getRelations(query: RelationQuery): Promise<ServiceResult<EntityRelation[]>> {
    try {
      const { sql, params } = this.buildRelationQuery(query);

      const rows = await this.db.prepare(sql).all(...params);
      const relations = rows.map(row => this.mapRowToRelation(row));

      logger.info('Relations retrieved successfully', {
        sourceEntityId: query.sourceEntityId,
        targetEntityId: query.targetEntityId,
        type: query.type,
        resultCount: relations.length
      });

      return { success: true, data: relations };

    } catch (error) {
      logger.error('Failed to get relations', { error, query });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Update a relationship
   */
  async updateRelation(id: string, updates: Partial<EntityRelation>): Promise<ServiceResult<EntityRelation>> {
    try {
      // Get current relation
      const currentResult = await this.getRelationById(id);
      if (!currentResult.success || !currentResult.data) {
        return currentResult;
      }

      const currentRelation = currentResult.data;

      // Merge updates
      const updatedRelation: EntityRelation = {
        ...currentRelation,
        ...updates,
        id, // Ensure ID doesn't change
        metadata: {
          ...currentRelation.metadata,
          ...updates.metadata,
          updated_at: new Date().toISOString()
        }
      };

      // Validate updated relation
      const validation = this.validateRelation(updatedRelation);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid relation update: ${validation.errors.join(', ')}`
        };
      }

      const query = `
        UPDATE entity_relations
        SET type = ?, strength = ?, properties = ?, metadata = ?
        WHERE id = ?
      `;

      const result = await this.db.prepare(query).run(
        updatedRelation.type,
        updatedRelation.strength,
        JSON.stringify(updatedRelation.properties),
        JSON.stringify(updatedRelation.metadata),
        id
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Relation not found or no changes made'
        };
      }

      logger.info('Relation updated successfully', {
        relationId: id,
        changes: Object.keys(updates)
      });

      return { success: true, data: updatedRelation };

    } catch (error) {
      logger.error('Failed to update relation', { error, relationId: id, updates });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Delete a relationship
   */
  async deleteRelation(id: string): Promise<ServiceResult<boolean>> {
    try {
      const query = `DELETE FROM entity_relations WHERE id = ?`;
      const result = await this.db.prepare(query).run(id);

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Relation not found'
        };
      }

      logger.info('Relation deleted successfully', { relationId: id });

      return { success: true, data: true };

    } catch (error) {
      logger.error('Failed to delete relation', { error, relationId: id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get all relationships for a specific entity
   */
  async getEntityRelations(entityId: string, direction?: 'incoming' | 'outgoing' | 'both'): Promise<ServiceResult<EntityRelation[]>> {
    try {
      let query = `
        SELECT id, source_entity_id, target_entity_id, type, strength, properties, metadata
        FROM entity_relations
        WHERE 
      `;

      const params: any[] = [];

      switch (direction) {
        case 'incoming':
          query += `target_entity_id = ?`;
          params.push(entityId);
          break;
        case 'outgoing':
          query += `source_entity_id = ?`;
          params.push(entityId);
          break;
        case 'both':
        default:
          query += `source_entity_id = ? OR target_entity_id = ?`;
          params.push(entityId, entityId);
          break;
      }

      query += ` ORDER BY strength DESC, metadata ->> '$.created_at' DESC`;

      const rows = await this.db.prepare(query).all(...params);
      const relations = rows.map(row => this.mapRowToRelation(row));

      return { success: true, data: relations };

    } catch (error) {
      logger.error('Failed to get entity relations', { error, entityId, direction });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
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
    try {
      // Check if a similar relation already exists
      const existingResult = await this.getRelations({
        sourceEntityId,
        targetEntityId,
        type: interactionType
      });

      if (existingResult.success && existingResult.data.length > 0) {
        // Update existing relation strength
        const existing = existingResult.data[0];
        const newStrength = Math.min(
          1.0,
          existing.strength + (strength || 0.1)
        );

        return this.updateRelation(existing.id, {
          strength: newStrength,
          metadata: {
            ...existing.metadata,
            last_interaction: new Date().toISOString(),
            interaction_count: (existing.metadata.interaction_count || 0) + 1
          }
        });
      } else {
        // Create new relation
        return this.createRelation({
          sourceEntityId,
          targetEntityId,
          type: interactionType,
          strength: strength || 0.1,
          metadata: {
            interaction_count: 1,
            last_interaction: new Date().toISOString()
          }
        });
      }

    } catch (error) {
      logger.error('Failed to create interaction relation', {
        error,
        sourceEntityId,
        targetEntityId,
        interactionType
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get relationship strength between two entities
   */
  async getRelationshipStrength(sourceEntityId: string, targetEntityId: string): Promise<ServiceResult<number>> {
    try {
      const query = `
        SELECT MAX(strength) as max_strength
        FROM entity_relations
        WHERE (source_entity_id = ? AND target_entity_id = ?)
           OR (source_entity_id = ? AND target_entity_id = ?)
      `;

      const row = await this.db.prepare(query).get(
        sourceEntityId, targetEntityId,
        targetEntityId, sourceEntityId
      );

      const strength = row?.max_strength || 0;

      return { success: true, data: strength };

    } catch (error) {
      logger.error('Failed to get relationship strength', {
        error,
        sourceEntityId,
        targetEntityId
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Delete all relationships for an entity
   */
  async deleteEntityRelations(entityId: string): Promise<ServiceResult<number>> {
    try {
      const query = `
        DELETE FROM entity_relations
        WHERE source_entity_id = ? OR target_entity_id = ?
      `;

      const result = await this.db.prepare(query).run(entityId, entityId);

      logger.info('Entity relations deleted', {
        entityId,
        deletedCount: result.changes
      });

      return { success: true, data: result.changes };

    } catch (error) {
      logger.error('Failed to delete entity relations', { error, entityId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get relationship statistics
   */
  async getRelationshipStats(): Promise<ServiceResult<Record<string, any>>> {
    try {
      const typeStatsQuery = `
        SELECT type, COUNT(*) as count, AVG(strength) as avg_strength
        FROM entity_relations
        GROUP BY type
        ORDER BY count DESC
      `;

      const totalQuery = `
        SELECT COUNT(*) as total_relations
        FROM entity_relations
      `;

      const typeRows = await this.db.prepare(typeStatsQuery).all();
      const totalRow = await this.db.prepare(totalQuery).get();

      const stats = {
        totalRelations: totalRow.total_relations,
        relationsByType: typeRows.reduce((acc, row) => {
          acc[row.type] = {
            count: row.count,
            averageStrength: row.avg_strength
          };
          return acc;
        }, {} as Record<string, any>)
      };

      return { success: true, data: stats };

    } catch (error) {
      logger.error('Failed to get relationship stats', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async getRelationById(id: string): Promise<ServiceResult<EntityRelation>> {
    try {
      const query = `
        SELECT id, source_entity_id, target_entity_id, type, strength, properties, metadata
        FROM entity_relations
        WHERE id = ?
      `;

      const row = await this.db.prepare(query).get(id);

      if (!row) {
        return {
          success: false,
          error: `Relation not found: ${id}`
        };
      }

      const relation = this.mapRowToRelation(row);
      return { success: true, data: relation };

    } catch (error) {
      logger.error('Failed to get relation by ID', { error, relationId: id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async validateEntitiesExist(sourceId: string, targetId: string): Promise<ServiceResult<boolean>> {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM entities
        WHERE id IN (?, ?)
      `;

      const row = await this.db.prepare(query).get(sourceId, targetId);

      if (row.count !== 2) {
        return {
          success: false,
          error: 'One or both entities do not exist'
        };
      }

      return { success: true, data: true };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async checkCircularRelationship(
    sourceId: string,
    targetId: string,
    relationType: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Simple check: prevent direct circular relationships
      if (sourceId === targetId) {
        return {
          success: false,
          error: 'Cannot create self-referencing relationship'
        };
      }

      // Check if reverse relationship already exists (for certain types)
      const reverseQuery = `
        SELECT id FROM entity_relations
        WHERE source_entity_id = ? AND target_entity_id = ? AND type = ?
      `;

      const reverseRow = await this.db.prepare(reverseQuery).get(targetId, sourceId, relationType);

      if (reverseRow && this.isCircularRelationType(relationType)) {
        return {
          success: false,
          error: `Circular relationship detected for type: ${relationType}`
        };
      }

      return { success: true, data: true };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private isCircularRelationType(type: string): boolean {
    const circularTypes = ['parent_of', 'child_of', 'reports_to', 'manages'];
    return circularTypes.includes(type.toLowerCase());
  }

  private async createBidirectionalRelation(
    originalRelation: EntityRelation,
    relationData: CreateEntityRelationRequest
  ): Promise<void> {
    try {
      const reverseType = this.getReverseRelationType(originalRelation.type);
      if (!reverseType) return;

      const reverseRelation: CreateEntityRelationRequest = {
        sourceEntityId: originalRelation.target_entity_id,
        targetEntityId: originalRelation.source_entity_id,
        type: reverseType,
        strength: originalRelation.strength,
        properties: relationData.properties,
        metadata: {
          ...relationData.metadata,
          reverse_relation_id: originalRelation.id
        },
        bidirectional: false // Prevent infinite recursion
      };

      await this.createRelation(reverseRelation);

    } catch (error) {
      logger.warn('Failed to create bidirectional relation', {
        error,
        originalRelationId: originalRelation.id
      });
    }
  }

  private getReverseRelationType(type: string): string | null {
    const reverseMap: Record<string, string> = {
      'parent_of': 'child_of',
      'child_of': 'parent_of',
      'manages': 'reports_to',
      'reports_to': 'manages',
      'knows': 'knows',
      'works_with': 'works_with',
      'collaborates_with': 'collaborates_with'
    };

    return reverseMap[type] || null;
  }

  private validateRelationData(data: CreateEntityRelationRequest): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data.sourceEntityId || typeof data.sourceEntityId !== 'string') {
      errors.push('Source entity ID is required and must be a string');
    }

    if (!data.targetEntityId || typeof data.targetEntityId !== 'string') {
      errors.push('Target entity ID is required and must be a string');
    }

    if (!data.type || typeof data.type !== 'string') {
      errors.push('Relation type is required and must be a string');
    }

    if (data.strength !== undefined && 
        (typeof data.strength !== 'number' || 
         data.strength < 0 || 
         data.strength > 1)) {
      errors.push('Strength must be a number between 0 and 1');
    }

    if (data.sourceEntityId === data.targetEntityId) {
      errors.push('Source and target entities cannot be the same');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private validateRelation(relation: EntityRelation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!relation.id || typeof relation.id !== 'string') {
      errors.push('Relation ID is required and must be a string');
    }

    if (!relation.source_entity_id || typeof relation.source_entity_id !== 'string') {
      errors.push('Source entity ID is required and must be a string');
    }

    if (!relation.target_entity_id || typeof relation.target_entity_id !== 'string') {
      errors.push('Target entity ID is required and must be a string');
    }

    if (!relation.type || typeof relation.type !== 'string') {
      errors.push('Relation type is required and must be a string');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private buildRelationQuery(query: RelationQuery): { sql: string; params: any[] } {
    let sql = `
      SELECT id, source_entity_id, target_entity_id, type, strength, properties, metadata
      FROM entity_relations
      WHERE 1=1
    `;
    const params: any[] = [];

    if (query.sourceEntityId) {
      sql += ` AND source_entity_id = ?`;
      params.push(query.sourceEntityId);
    }

    if (query.targetEntityId) {
      sql += ` AND target_entity_id = ?`;
      params.push(query.targetEntityId);
    }

    if (query.type) {
      sql += ` AND type = ?`;
      params.push(query.type);
    }

    if (query.minStrength !== undefined) {
      sql += ` AND strength >= ?`;
      params.push(query.minStrength);
    }

    sql += ` ORDER BY strength DESC, metadata ->> '$.created_at' DESC`;

    if (query.limit) {
      sql += ` LIMIT ?`;
      params.push(query.limit);
    } else {
      sql += ` LIMIT ?`;
      params.push(this.config.maxRelationsPerEntity);
    }

    if (query.offset) {
      sql += ` OFFSET ?`;
      params.push(query.offset);
    }

    return { sql, params };
  }

  private mapRowToRelation(row: any): EntityRelation {
    return {
      id: row.id,
      source_entity_id: row.source_entity_id,
      target_entity_id: row.target_entity_id,
      type: row.type,
      strength: row.strength,
      properties: JSON.parse(row.properties || '{}'),
      metadata: JSON.parse(row.metadata || '{}')
    };
  }
}