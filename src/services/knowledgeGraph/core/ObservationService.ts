// @ts-nocheck
/**
 * Observation Service
 * 
 * Manages observations (facts, attributes, events) associated with entities.
 * Handles observation CRUD operations, categorization, and validation.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  Observation,
  CreateObservationRequest,
  ObservationQuery,
  ObservationSummary
} from '../../../types/knowledgeGraph';
import type {
  ObservationServiceConfig,
  ObservationQueryResult,
  ValidationResult,
  BatchOperationResult
} from '../types';

export class ObservationService {
  private db: DatabaseServiceType;
  private config: ObservationServiceConfig;

  constructor(db: DatabaseServiceType, config: ObservationServiceConfig) {
    this.db = db;
    this.config = config;
  }

  /**
   * Add a new observation to an entity
   */
  async addObservation(observationData: CreateObservationRequest): Promise<ServiceResult<Observation>> {
    try {
      // Validate observation data
      const validation = this.validateObservationData(observationData);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid observation data: ${validation.errors.join(', ')}`
        };
      }

      // Check if entity exists
      const entityExists = await this.entityExists(observationData.entityId);
      if (!entityExists) {
        return {
          success: false,
          error: `Entity not found: ${observationData.entityId}`
        };
      }

      const observation: Observation = {
        id: uuidv4(),
        entity_id: observationData.entityId,
        category: observationData.category,
        type: observationData.type,
        value: observationData.value,
        confidence: observationData.confidence || this.config.defaultConfidenceScore,
        source: observationData.source || 'manual',
        source_id: observationData.sourceId,
        metadata: {
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...observationData.metadata
        }
      };

      const query = `
        INSERT INTO observations (
          id, entity_id, category, type, value, confidence, source, source_id, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const result = await this.db.prepare(query).run(
        observation.id,
        observation.entity_id,
        observation.category,
        observation.type,
        JSON.stringify(observation.value),
        observation.confidence,
        observation.source,
        observation.source_id,
        JSON.stringify(observation.metadata)
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Failed to create observation'
        };
      }

      logger.info('Observation created successfully', {
        observationId: observation.id,
        entityId: observation.entity_id,
        category: observation.category,
        type: observation.type
      });

      return { success: true, data: observation };

    } catch (error) {
      logger.error('Failed to create observation', { error, observationData });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get observations with query parameters
   */
  async getObservations(query: ObservationQuery): Promise<ServiceResult<Observation[]>> {
    try {
      const { sql, params } = this.buildObservationQuery(query);

      const rows = await this.db.prepare(sql).all(...params);
      const observations = rows.map(row => this.mapRowToObservation(row));

      logger.info('Observations retrieved successfully', {
        entityId: query.entityId,
        category: query.category,
        resultCount: observations.length
      });

      return { success: true, data: observations };

    } catch (error) {
      logger.error('Failed to get observations', { error, query });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Update an observation
   */
  async updateObservation(id: string, updates: Partial<Observation>): Promise<ServiceResult<Observation>> {
    try {
      // Get current observation
      const currentResult = await this.getObservationById(id);
      if (!currentResult.success || !currentResult.data) {
        return currentResult;
      }

      const currentObservation = currentResult.data;

      // Merge updates
      const updatedObservation: Observation = {
        ...currentObservation,
        ...updates,
        id, // Ensure ID doesn't change
        metadata: {
          ...currentObservation.metadata,
          ...updates.metadata,
          updated_at: new Date().toISOString()
        }
      };

      // Validate updated observation
      const validation = this.validateObservation(updatedObservation);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid observation update: ${validation.errors.join(', ')}`
        };
      }

      const query = `
        UPDATE observations
        SET category = ?, type = ?, value = ?, confidence = ?, source = ?, source_id = ?, metadata = ?
        WHERE id = ?
      `;

      const result = await this.db.prepare(query).run(
        updatedObservation.category,
        updatedObservation.type,
        JSON.stringify(updatedObservation.value),
        updatedObservation.confidence,
        updatedObservation.source,
        updatedObservation.source_id,
        JSON.stringify(updatedObservation.metadata),
        id
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Observation not found or no changes made'
        };
      }

      logger.info('Observation updated successfully', {
        observationId: id,
        changes: Object.keys(updates)
      });

      return { success: true, data: updatedObservation };

    } catch (error) {
      logger.error('Failed to update observation', { error, observationId: id, updates });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Delete an observation
   */
  async deleteObservation(id: string): Promise<ServiceResult<boolean>> {
    try {
      const query = `DELETE FROM observations WHERE id = ?`;
      const result = await this.db.prepare(query).run(id);

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Observation not found'
        };
      }

      logger.info('Observation deleted successfully', { observationId: id });

      return { success: true, data: true };

    } catch (error) {
      logger.error('Failed to delete observation', { error, observationId: id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get observation summary for an entity
   */
  async getObservationSummary(entityId: string): Promise<ServiceResult<ObservationSummary>> {
    try {
      const query = `
        SELECT 
          category,
          COUNT(*) as count,
          AVG(confidence) as avg_confidence,
          MAX(metadata ->> '$.created_at') as latest_observation
        FROM observations
        WHERE entity_id = ?
        GROUP BY category
      `;

      const rows = await this.db.prepare(query).all(entityId);

      const totalQuery = `
        SELECT COUNT(*) as total_count
        FROM observations
        WHERE entity_id = ?
      `;

      const totalRow = await this.db.prepare(totalQuery).get(entityId);

      const summary: ObservationSummary = {
        entityId,
        totalObservations: totalRow.total_count,
        observationsByCategory: rows.reduce((acc, row) => {
          acc[row.category] = {
            count: row.count,
            avgConfidence: row.avg_confidence,
            latestObservation: row.latest_observation
          };
          return acc;
        }, {} as Record<string, any>),
        averageConfidence: 0 // Will be calculated below
      };

      // Calculate overall average confidence
      const avgConfidenceQuery = `
        SELECT AVG(confidence) as avg_confidence
        FROM observations
        WHERE entity_id = ?
      `;

      const avgRow = await this.db.prepare(avgConfidenceQuery).get(entityId);
      summary.averageConfidence = avgRow.avg_confidence || 0;

      return { success: true, data: summary };

    } catch (error) {
      logger.error('Failed to get observation summary', { error, entityId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Batch create observations
   */
  async batchCreateObservations(observations: CreateObservationRequest[]): Promise<ServiceResult<BatchOperationResult>> {
    try {
      const result: BatchOperationResult = {
        successCount: 0,
        failureCount: 0,
        errors: [],
        warnings: [],
        duration: 0
      };

      const startTime = Date.now();

      // Process in chunks
      const chunks = this.chunkArray(observations, this.config.batchSize);

      for (const chunk of chunks) {
        for (const observationData of chunk) {
          const createResult = await this.addObservation(observationData);
          
          if (createResult.success) {
            result.successCount++;
          } else {
            result.failureCount++;
            result.errors.push({
              item: observationData,
              error: createResult.error || 'Unknown error'
            });
          }
        }
      }

      result.duration = Date.now() - startTime;

      logger.info('Batch observation creation completed', {
        totalProcessed: observations.length,
        successCount: result.successCount,
        failureCount: result.failureCount,
        duration: result.duration
      });

      return { success: true, data: result };

    } catch (error) {
      logger.error('Failed to batch create observations', { error, count: observations.length });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Delete observations by entity ID
   */
  async deleteObservationsByEntity(entityId: string): Promise<ServiceResult<number>> {
    try {
      const query = `DELETE FROM observations WHERE entity_id = ?`;
      const result = await this.db.prepare(query).run(entityId);

      logger.info('Observations deleted by entity', {
        entityId,
        deletedCount: result.changes
      });

      return { success: true, data: result.changes };

    } catch (error) {
      logger.error('Failed to delete observations by entity', { error, entityId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get observations by category and type
   */
  async getObservationsByType(entityId: string, category: string, type: string): Promise<ServiceResult<Observation[]>> {
    try {
      const query = `
        SELECT id, entity_id, category, type, value, confidence, source, source_id, metadata
        FROM observations
        WHERE entity_id = ? AND category = ? AND type = ?
        ORDER BY metadata ->> '$.created_at' DESC
      `;

      const rows = await this.db.prepare(query).all(entityId, category, type);
      const observations = rows.map(row => this.mapRowToObservation(row));

      return { success: true, data: observations };

    } catch (error) {
      logger.error('Failed to get observations by type', { error, entityId, category, type });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async getObservationById(id: string): Promise<ServiceResult<Observation>> {
    try {
      const query = `
        SELECT id, entity_id, category, type, value, confidence, source, source_id, metadata
        FROM observations
        WHERE id = ?
      `;

      const row = await this.db.prepare(query).get(id);

      if (!row) {
        return {
          success: false,
          error: `Observation not found: ${id}`
        };
      }

      const observation = this.mapRowToObservation(row);
      return { success: true, data: observation };

    } catch (error) {
      logger.error('Failed to get observation by ID', { error, observationId: id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async entityExists(entityId: string): Promise<boolean> {
    try {
      const query = `SELECT 1 FROM entities WHERE id = ? LIMIT 1`;
      const row = await this.db.prepare(query).get(entityId);
      return !!row;
    } catch {
      return false;
    }
  }

  private validateObservationData(data: CreateObservationRequest): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data.entityId || typeof data.entityId !== 'string') {
      errors.push('Entity ID is required and must be a string');
    }

    if (!data.category || typeof data.category !== 'string') {
      errors.push('Category is required and must be a string');
    }

    if (!data.type || typeof data.type !== 'string') {
      errors.push('Type is required and must be a string');
    }

    if (data.value === undefined || data.value === null) {
      errors.push('Value is required');
    }

    if (data.confidence !== undefined && 
        (typeof data.confidence !== 'number' || 
         data.confidence < 0 || 
         data.confidence > 1)) {
      errors.push('Confidence must be a number between 0 and 1');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private validateObservation(observation: Observation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!observation.id || typeof observation.id !== 'string') {
      errors.push('Observation ID is required and must be a string');
    }

    if (!observation.entity_id || typeof observation.entity_id !== 'string') {
      errors.push('Entity ID is required and must be a string');
    }

    if (!observation.category || typeof observation.category !== 'string') {
      errors.push('Category is required and must be a string');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private buildObservationQuery(query: ObservationQuery): { sql: string; params: any[] } {
    let sql = `
      SELECT id, entity_id, category, type, value, confidence, source, source_id, metadata
      FROM observations
      WHERE 1=1
    `;
    const params: any[] = [];

    if (query.entityId) {
      sql += ` AND entity_id = ?`;
      params.push(query.entityId);
    }

    if (query.category) {
      sql += ` AND category = ?`;
      params.push(query.category);
    }

    if (query.type) {
      sql += ` AND type = ?`;
      params.push(query.type);
    }

    if (query.source) {
      sql += ` AND source = ?`;
      params.push(query.source);
    }

    if (query.minConfidence !== undefined) {
      sql += ` AND confidence >= ?`;
      params.push(query.minConfidence);
    }

    sql += ` ORDER BY metadata ->> '$.created_at' DESC`;

    if (query.limit) {
      sql += ` LIMIT ?`;
      params.push(query.limit);
    } else {
      sql += ` LIMIT ?`;
      params.push(this.config.maxObservationsPerEntity);
    }

    if (query.offset) {
      sql += ` OFFSET ?`;
      params.push(query.offset);
    }

    return { sql, params };
  }

  private mapRowToObservation(row: any): Observation {
    return {
      id: row.id,
      entity_id: row.entity_id,
      category: row.category,
      type: row.type,
      value: JSON.parse(row.value),
      confidence: row.confidence,
      source: row.source,
      source_id: row.source_id,
      metadata: JSON.parse(row.metadata || '{}')
    };
  }

  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }
}