// @ts-nocheck
/**
 * Analytics Service
 * 
 * Provides statistical analysis and reporting for the Knowledge Graph.
 * Handles data consistency checks, performance metrics, and insight generation.
 */

import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  EntityStats,
  ObservationSummary
} from '../../../types/knowledgeGraph';
import type {
  AnalyticsConfig,
  ServiceHealth,
  SchemaValidationResult
} from '../types';

export class AnalyticsService {
  private db: DatabaseServiceType;
  private config: AnalyticsConfig;
  private statsCache = new Map<string, { data: any; timestamp: number }>();

  constructor(db: DatabaseServiceType, config: AnalyticsConfig) {
    this.db = db;
    this.config = config;
  }

  /**
   * Get comprehensive entity statistics
   */
  async getEntityStats(): Promise<ServiceResult<EntityStats>> {
    try {
      const cacheKey = 'entity_stats';
      const cached = this.getCachedStats(cacheKey);
      if (cached) {
        return { success: true, data: cached };
      }

      const stats = await this.calculateEntityStats();
      this.cacheStats(cacheKey, stats);

      logger.info('Entity statistics calculated', {
        totalEntities: stats.totalEntities,
        totalObservations: stats.totalObservations,
        totalRelations: stats.totalRelations
      });

      return { success: true, data: stats };

    } catch (error) {
      logger.error('Failed to get entity stats', { error });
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
      const cacheKey = `observation_summary_${entityId}`;
      const cached = this.getCachedStats(cacheKey);
      if (cached) {
        return { success: true, data: cached };
      }

      const summary = await this.calculateObservationSummary(entityId);
      this.cacheStats(cacheKey, summary);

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
   * Get contact insights based on knowledge graph data
   */
  async getContactInsights(contactId: string): Promise<ServiceResult<Record<string, any>>> {
    try {
      // Get entity associated with contact
      const entityQuery = `
        SELECT entity_id FROM contact_entities
        WHERE contact_id = ? AND is_primary = 1
        LIMIT 1
      `;

      const entityRow = await this.db.prepare(entityQuery).get(contactId);
      if (!entityRow) {
        return {
          success: false,
          error: 'No entity found for contact'
        };
      }

      const entityId = entityRow.entity_id;

      // Calculate insights
      const insights = await this.calculateContactInsights(entityId, contactId);

      logger.info('Contact insights calculated', {
        contactId,
        entityId,
        insightCount: Object.keys(insights).length
      });

      return { success: true, data: insights };

    } catch (error) {
      logger.error('Failed to get contact insights', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Validate graph data consistency
   */
  async validateGraphConsistency(): Promise<ServiceResult<SchemaValidationResult>> {
    try {
      const validation = await this.performConsistencyChecks();

      logger.info('Graph consistency validation completed', {
        isValid: validation.isValid,
        errorCount: validation.errors.length,
        warningCount: validation.warnings.length
      });

      return { success: true, data: validation };

    } catch (error) {
      logger.error('Failed to validate graph consistency', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get service health metrics
   */
  async getServiceHealth(): Promise<ServiceResult<ServiceHealth>> {
    try {
      const health = await this.calculateServiceHealth();

      logger.info('Service health calculated', {
        isHealthy: health.isHealthy,
        errorCount: health.errors.length,
        warningCount: health.warnings.length
      });

      return { success: true, data: health };

    } catch (error) {
      logger.error('Failed to get service health', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get top entities by various criteria
   */
  async getTopEntities(criteria: 'observations' | 'relations' | 'centrality' = 'observations'): Promise<ServiceResult<any[]>> {
    try {
      const cacheKey = `top_entities_${criteria}`;
      const cached = this.getCachedStats(cacheKey);
      if (cached) {
        return { success: true, data: cached };
      }

      let topEntities: any[] = [];

      switch (criteria) {
        case 'observations':
          topEntities = await this.getTopEntitiesByObservations();
          break;
        case 'relations':
          topEntities = await this.getTopEntitiesByRelations();
          break;
        case 'centrality':
          topEntities = await this.getTopEntitiesByCentrality();
          break;
      }

      this.cacheStats(cacheKey, topEntities);

      return { success: true, data: topEntities };

    } catch (error) {
      logger.error('Failed to get top entities', { error, criteria });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get knowledge graph growth metrics
   */
  async getGrowthMetrics(days: number = 30): Promise<ServiceResult<Record<string, any>>> {
    try {
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - (days * 24 * 60 * 60 * 1000));

      const metrics = await this.calculateGrowthMetrics(startDate, endDate);

      logger.info('Growth metrics calculated', {
        days,
        entitiesAdded: metrics.entitiesAdded,
        observationsAdded: metrics.observationsAdded
      });

      return { success: true, data: metrics };

    } catch (error) {
      logger.error('Failed to get growth metrics', { error, days });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get data quality metrics
   */
  async getDataQualityMetrics(): Promise<ServiceResult<Record<string, any>>> {
    try {
      const cacheKey = 'data_quality_metrics';
      const cached = this.getCachedStats(cacheKey);
      if (cached) {
        return { success: true, data: cached };
      }

      const metrics = await this.calculateDataQualityMetrics();
      this.cacheStats(cacheKey, metrics);

      return { success: true, data: metrics };

    } catch (error) {
      logger.error('Failed to get data quality metrics', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Generate analytics report
   */
  async generateAnalyticsReport(): Promise<ServiceResult<Record<string, any>>> {
    try {
      const startTime = Date.now();

      const [
        entityStats,
        topEntities,
        growthMetrics,
        qualityMetrics,
        health
      ] = await Promise.all([
        this.getEntityStats(),
        this.getTopEntities('observations'),
        this.getGrowthMetrics(30),
        this.getDataQualityMetrics(),
        this.getServiceHealth()
      ]);

      const report = {
        generatedAt: new Date().toISOString(),
        generationTime: Date.now() - startTime,
        summary: {
          entityStats: entityStats.success ? entityStats.data : null,
          topEntities: topEntities.success ? topEntities.data?.slice(0, 10) : null,
          growthMetrics: growthMetrics.success ? growthMetrics.data : null,
          qualityMetrics: qualityMetrics.success ? qualityMetrics.data : null,
          serviceHealth: health.success ? health.data : null
        },
        errors: [
          ...(entityStats.success ? [] : [entityStats.error]),
          ...(topEntities.success ? [] : [topEntities.error]),
          ...(growthMetrics.success ? [] : [growthMetrics.error]),
          ...(qualityMetrics.success ? [] : [qualityMetrics.error]),
          ...(health.success ? [] : [health.error])
        ].filter(Boolean)
      };

      logger.info('Analytics report generated', {
        generationTime: report.generationTime,
        errorCount: report.errors.length
      });

      return { success: true, data: report };

    } catch (error) {
      logger.error('Failed to generate analytics report', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async calculateEntityStats(): Promise<EntityStats> {
    const queries = {
      totalEntities: `SELECT COUNT(*) as count FROM entities`,
      totalObservations: `SELECT COUNT(*) as count FROM observations`,
      totalRelations: `SELECT COUNT(*) as count FROM entity_relations`,
      entitiesByType: `
        SELECT type, COUNT(*) as count
        FROM entities
        GROUP BY type
        ORDER BY count DESC
      `,
      observationsByCategory: `
        SELECT category, COUNT(*) as count
        FROM observations
        GROUP BY category
        ORDER BY count DESC
      `,
      relationsByType: `
        SELECT type, COUNT(*) as count
        FROM entity_relations
        GROUP BY type
        ORDER BY count DESC
      `,
      averageConfidence: `
        SELECT AVG(confidence) as avg_confidence
        FROM observations
      `
    };

    const [
      totalEntitiesRow,
      totalObservationsRow,
      totalRelationsRow,
      entitiesByTypeRows,
      observationsByCategoryRows,
      relationsByTypeRows,
      avgConfidenceRow
    ] = await Promise.all([
      this.db.prepare(queries.totalEntities).get(),
      this.db.prepare(queries.totalObservations).get(),
      this.db.prepare(queries.totalRelations).get(),
      this.db.prepare(queries.entitiesByType).all(),
      this.db.prepare(queries.observationsByCategory).all(),
      this.db.prepare(queries.relationsByType).all(),
      this.db.prepare(queries.averageConfidence).get()
    ]);

    return {
      totalEntities: totalEntitiesRow.count,
      totalObservations: totalObservationsRow.count,
      totalRelations: totalRelationsRow.count,
      entitiesByType: entitiesByTypeRows.reduce((acc, row) => {
        acc[row.type] = row.count;
        return acc;
      }, {} as Record<string, number>),
      observationsByCategory: observationsByCategoryRows.reduce((acc, row) => {
        acc[row.category] = row.count;
        return acc;
      }, {} as Record<string, number>),
      relationsByType: relationsByTypeRows.reduce((acc, row) => {
        acc[row.type] = row.count;
        return acc;
      }, {} as Record<string, number>),
      averageConfidence: avgConfidenceRow.avg_confidence || 0
    };
  }

  private async calculateObservationSummary(entityId: string): Promise<ObservationSummary> {
    const queries = {
      totalObservations: `
        SELECT COUNT(*) as total_count
        FROM observations
        WHERE entity_id = ?
      `,
      observationsByCategory: `
        SELECT 
          category,
          COUNT(*) as count,
          AVG(confidence) as avg_confidence,
          MAX(metadata ->> '$.created_at') as latest_observation
        FROM observations
        WHERE entity_id = ?
        GROUP BY category
      `,
      averageConfidence: `
        SELECT AVG(confidence) as avg_confidence
        FROM observations
        WHERE entity_id = ?
      `
    };

    const [
      totalRow,
      categoryRows,
      avgConfidenceRow
    ] = await Promise.all([
      this.db.prepare(queries.totalObservations).get(entityId),
      this.db.prepare(queries.observationsByCategory).all(entityId),
      this.db.prepare(queries.averageConfidence).get(entityId)
    ]);

    return {
      entityId,
      totalObservations: totalRow.total_count,
      observationsByCategory: categoryRows.reduce((acc, row) => {
        acc[row.category] = {
          count: row.count,
          avgConfidence: row.avg_confidence,
          latestObservation: row.latest_observation
        };
        return acc;
      }, {} as Record<string, any>),
      averageConfidence: avgConfidenceRow.avg_confidence || 0
    };
  }

  private async calculateContactInsights(entityId: string, contactId: string): Promise<Record<string, any>> {
    const insights: Record<string, any> = {};

    // Get observation insights
    const observationSummary = await this.calculateObservationSummary(entityId);
    insights.observationSummary = observationSummary;

    // Get relationship insights
    const relationQuery = `
      SELECT 
        type,
        COUNT(*) as count,
        AVG(strength) as avg_strength
      FROM entity_relations
      WHERE source_entity_id = ? OR target_entity_id = ?
      GROUP BY type
    `;

    const relationRows = await this.db.prepare(relationQuery).all(entityId, entityId);
    insights.relationshipSummary = relationRows.reduce((acc, row) => {
      acc[row.type] = {
        count: row.count,
        averageStrength: row.avg_strength
      };
      return acc;
    }, {} as Record<string, any>);

    // Get network position insights
    const networkPositionQuery = `
      SELECT COUNT(*) as connection_count
      FROM entity_relations
      WHERE source_entity_id = ? OR target_entity_id = ?
    `;

    const networkRow = await this.db.prepare(networkPositionQuery).get(entityId, entityId);
    insights.networkPosition = {
      totalConnections: networkRow.connection_count,
      isHub: networkRow.connection_count > 10,
      isIsolated: networkRow.connection_count === 0
    };

    // Get activity insights
    const activityQuery = `
      SELECT 
        COUNT(*) as recent_observations,
        MAX(metadata ->> '$.created_at') as last_activity
      FROM observations
      WHERE entity_id = ? 
        AND datetime(metadata ->> '$.created_at') > datetime('now', '-30 days')
    `;

    const activityRow = await this.db.prepare(activityQuery).get(entityId);
    insights.activity = {
      recentObservations: activityRow.recent_observations,
      lastActivity: activityRow.last_activity,
      isActive: activityRow.recent_observations > 0
    };

    return insights;
  }

  private async performConsistencyChecks(): Promise<SchemaValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Check for orphaned observations
    const orphanedObservationsQuery = `
      SELECT COUNT(*) as count
      FROM observations o
      WHERE NOT EXISTS (
        SELECT 1 FROM entities e WHERE e.id = o.entity_id
      )
    `;

    const orphanedObsRow = await this.db.prepare(orphanedObservationsQuery).get();
    if (orphanedObsRow.count > 0) {
      errors.push(`Found ${orphanedObsRow.count} orphaned observations`);
    }

    // Check for orphaned relations
    const orphanedRelationsQuery = `
      SELECT COUNT(*) as count
      FROM entity_relations r
      WHERE NOT EXISTS (
        SELECT 1 FROM entities e WHERE e.id = r.source_entity_id
      ) OR NOT EXISTS (
        SELECT 1 FROM entities e WHERE e.id = r.target_entity_id
      )
    `;

    const orphanedRelRow = await this.db.prepare(orphanedRelationsQuery).get();
    if (orphanedRelRow.count > 0) {
      errors.push(`Found ${orphanedRelRow.count} orphaned relations`);
    }

    // Check for entities without observations
    const entitiesWithoutObsQuery = `
      SELECT COUNT(*) as count
      FROM entities e
      WHERE NOT EXISTS (
        SELECT 1 FROM observations o WHERE o.entity_id = e.id
      )
    `;

    const noObsRow = await this.db.prepare(entitiesWithoutObsQuery).get();
    if (noObsRow.count > 0) {
      warnings.push(`Found ${noObsRow.count} entities without observations`);
    }

    // Check for low confidence observations
    const lowConfidenceQuery = `
      SELECT COUNT(*) as count
      FROM observations
      WHERE confidence < 0.3
    `;

    const lowConfRow = await this.db.prepare(lowConfidenceQuery).get();
    if (lowConfRow.count > 0) {
      warnings.push(`Found ${lowConfRow.count} low confidence observations`);
      suggestions.push('Consider reviewing or removing low confidence observations');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions,
      missingTables: [], // Would be populated by actual schema checks
      missingColumns: [],
      incompatibleTypes: [],
      indexIssues: []
    };
  }

  private async calculateServiceHealth(): Promise<ServiceHealth> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check database connectivity
    try {
      await this.db.prepare('SELECT 1').get();
    } catch (error) {
      errors.push('Database connectivity issue');
    }

    // Check for performance issues
    const largeTableQuery = `
      SELECT 
        name,
        (SELECT COUNT(*) FROM entities) as entity_count,
        (SELECT COUNT(*) FROM observations) as observation_count,
        (SELECT COUNT(*) FROM entity_relations) as relation_count
    `;

    try {
      const row = await this.db.prepare(largeTableQuery).get();
      
      if (row.observation_count > 1000000) {
        warnings.push('Large number of observations may impact performance');
      }
      
      if (row.relation_count > 500000) {
        warnings.push('Large number of relations may impact performance');
      }
    } catch (error) {
      errors.push('Failed to check table sizes');
    }

    // Calculate metrics
    const metrics = {
      entityCount: 0,
      observationCount: 0,
      relationCount: 0,
      avgResponseTime: 0,
      errorRate: 0
    };

    try {
      const statsResult = await this.calculateEntityStats();
      metrics.entityCount = statsResult.totalEntities;
      metrics.observationCount = statsResult.totalObservations;
      metrics.relationCount = statsResult.totalRelations;
    } catch (error) {
      errors.push('Failed to calculate basic metrics');
    }

    return {
      isHealthy: errors.length === 0,
      lastCheck: new Date(),
      errors,
      warnings,
      metrics
    };
  }

  private async getTopEntitiesByObservations(): Promise<any[]> {
    const query = `
      SELECT 
        e.id,
        e.type,
        e.name,
        COUNT(o.id) as observation_count,
        AVG(o.confidence) as avg_confidence
      FROM entities e
      LEFT JOIN observations o ON e.id = o.entity_id
      GROUP BY e.id, e.type, e.name
      ORDER BY observation_count DESC
      LIMIT ?
    `;

    const rows = await this.db.prepare(query).all(this.config.maxTopEntities);
    
    return rows.map(row => ({
      id: row.id,
      type: row.type,
      name: row.name,
      observationCount: row.observation_count,
      averageConfidence: row.avg_confidence || 0
    }));
  }

  private async getTopEntitiesByRelations(): Promise<any[]> {
    const query = `
      SELECT 
        e.id,
        e.type,
        e.name,
        COUNT(r.id) as relation_count,
        AVG(r.strength) as avg_strength
      FROM entities e
      LEFT JOIN entity_relations r ON (e.id = r.source_entity_id OR e.id = r.target_entity_id)
      GROUP BY e.id, e.type, e.name
      ORDER BY relation_count DESC
      LIMIT ?
    `;

    const rows = await this.db.prepare(query).all(this.config.maxTopEntities);
    
    return rows.map(row => ({
      id: row.id,
      type: row.type,
      name: row.name,
      relationCount: row.relation_count,
      averageStrength: row.avg_strength || 0
    }));
  }

  private async getTopEntitiesByCentrality(): Promise<any[]> {
    // Simplified centrality calculation - in reality this would use NetworkAnalysisService
    return this.getTopEntitiesByRelations();
  }

  private async calculateGrowthMetrics(startDate: Date, endDate: Date): Promise<Record<string, any>> {
    const startDateStr = startDate.toISOString();
    const endDateStr = endDate.toISOString();

    const queries = {
      entitiesAdded: `
        SELECT COUNT(*) as count
        FROM entities
        WHERE datetime(metadata ->> '$.created_at') BETWEEN ? AND ?
      `,
      observationsAdded: `
        SELECT COUNT(*) as count
        FROM observations
        WHERE datetime(metadata ->> '$.created_at') BETWEEN ? AND ?
      `,
      relationsAdded: `
        SELECT COUNT(*) as count
        FROM entity_relations
        WHERE datetime(metadata ->> '$.created_at') BETWEEN ? AND ?
      `
    };

    const [entitiesRow, observationsRow, relationsRow] = await Promise.all([
      this.db.prepare(queries.entitiesAdded).get(startDateStr, endDateStr),
      this.db.prepare(queries.observationsAdded).get(startDateStr, endDateStr),
      this.db.prepare(queries.relationsAdded).get(startDateStr, endDateStr)
    ]);

    return {
      period: {
        start: startDate.toISOString(),
        end: endDate.toISOString(),
        days: Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
      },
      entitiesAdded: entitiesRow.count,
      observationsAdded: observationsRow.count,
      relationsAdded: relationsRow.count,
      totalGrowth: entitiesRow.count + observationsRow.count + relationsRow.count
    };
  }

  private async calculateDataQualityMetrics(): Promise<Record<string, any>> {
    const queries = {
      lowConfidenceObservations: `
        SELECT COUNT(*) as count
        FROM observations
        WHERE confidence < 0.5
      `,
      missingProperties: `
        SELECT COUNT(*) as count
        FROM entities
        WHERE JSON_TYPE(properties) = 'object' AND JSON_ARRAY_LENGTH(JSON_KEYS(properties)) = 0
      `,
      duplicateNames: `
        SELECT name, COUNT(*) as count
        FROM entities
        GROUP BY LOWER(name)
        HAVING COUNT(*) > 1
      `
    };

    const [lowConfRow, missingPropsRow, duplicateRows] = await Promise.all([
      this.db.prepare(queries.lowConfidenceObservations).get(),
      this.db.prepare(queries.missingProperties).get(),
      this.db.prepare(queries.duplicateNames).all()
    ]);

    return {
      lowConfidenceObservations: lowConfRow.count,
      entitiesWithoutProperties: missingPropsRow.count,
      potentialDuplicates: duplicateRows.length,
      qualityScore: this.calculateOverallQualityScore(lowConfRow.count, missingPropsRow.count, duplicateRows.length)
    };
  }

  private calculateOverallQualityScore(lowConf: number, missingProps: number, duplicates: number): number {
    // Simple quality score calculation (0-100)
    const totalIssues = lowConf + missingProps + duplicates;
    if (totalIssues === 0) return 100;
    
    // Arbitrary scoring - in practice this would be more sophisticated
    const maxIssues = 1000; // Threshold for score of 0
    return Math.max(0, Math.min(100, 100 - (totalIssues / maxIssues) * 100));
  }

  private getCachedStats(key: string): any | null {
    const cached = this.statsCache.get(key);
    if (!cached) return null;
    
    if (Date.now() - cached.timestamp > this.config.cacheTimeout) {
      this.statsCache.delete(key);
      return null;
    }
    
    return cached.data;
  }

  private cacheStats(key: string, data: any): void {
    this.statsCache.set(key, {
      data,
      timestamp: Date.now()
    });
  }

  /**
   * Clear analytics cache
   */
  clearCache(): void {
    this.statsCache.clear();
  }
}