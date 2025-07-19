/**
 * Internal Knowledge Graph Service Types
 * Shared types and configurations for all knowledge graph modules
 */

/**
 * Configuration for Entity Service
 */
export interface EntityServiceConfig {
  defaultConfidenceScore: number;
  maxBatchSize: number;
  maxSearchResults: number;
  cacheTimeout: number;
}

/**
 * Configuration for Observation Service
 */
export interface ObservationServiceConfig {
  defaultConfidenceScore: number;
  maxObservationsPerEntity: number;
  retentionDays: number;
  batchSize: number;
}

/**
 * Configuration for Relationship Service
 */
export interface RelationshipServiceConfig {
  defaultRelationStrength: number;
  maxRelationsPerEntity: number;
  bidirectionalByDefault: boolean;
  strengthDecayRate: number;
}

/**
 * Configuration for Network Analysis Service
 */
export interface NetworkAnalysisConfig {
  maxDegrees: number;
  defaultDepth: number;
  maxPathLength: number;
  centralityAlgorithm: 'betweenness' | 'closeness' | 'degree';
  clusteringThreshold: number;
}

/**
 * Configuration for Analytics Service
 */
export interface AnalyticsConfig {
  cacheTimeout: number;
  maxTopEntities: number;
  statisticsUpdateInterval: number;
  reportGenerationTimeout: number;
}

/**
 * Configuration for Pattern Detection Service
 */
export interface PatternDetectionConfig {
  similarityThreshold: number;
  minPatternLength: number;
  maxAnomalyScore: number;
  duplicateConfidenceThreshold: number;
}

/**
 * Overall Knowledge Graph Service Configuration
 */
export interface KnowledgeGraphConfig {
  entity: EntityServiceConfig;
  observation: ObservationServiceConfig;
  relationship: RelationshipServiceConfig;
  networkAnalysis: NetworkAnalysisConfig;
  analytics: AnalyticsConfig;
  patternDetection: PatternDetectionConfig;
}

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG: KnowledgeGraphConfig = {
  entity: {
    defaultConfidenceScore: 0.8,
    maxBatchSize: 100,
    maxSearchResults: 1000,
    cacheTimeout: 300000 // 5 minutes
  },
  observation: {
    defaultConfidenceScore: 0.7,
    maxObservationsPerEntity: 10000,
    retentionDays: 365,
    batchSize: 50
  },
  relationship: {
    defaultRelationStrength: 1.0,
    maxRelationsPerEntity: 1000,
    bidirectionalByDefault: true,
    strengthDecayRate: 0.1
  },
  networkAnalysis: {
    maxDegrees: 6,
    defaultDepth: 3,
    maxPathLength: 10,
    centralityAlgorithm: 'betweenness',
    clusteringThreshold: 0.5
  },
  analytics: {
    cacheTimeout: 600000, // 10 minutes
    maxTopEntities: 100,
    statisticsUpdateInterval: 3600000, // 1 hour
    reportGenerationTimeout: 30000 // 30 seconds
  },
  patternDetection: {
    similarityThreshold: 0.8,
    minPatternLength: 3,
    maxAnomalyScore: 2.0,
    duplicateConfidenceThreshold: 0.9
  }
};

/**
 * Internal query result types
 */
export interface EntityQueryResult {
  entities: any[];
  totalCount: number;
  hasMore: boolean;
  nextPage?: number;
}

export interface ObservationQueryResult {
  observations: any[];
  totalCount: number;
  hasMore: boolean;
  nextPage?: number;
}

export interface RelationshipQueryResult {
  relations: any[];
  totalCount: number;
  hasMore: boolean;
  nextPage?: number;
}

/**
 * Network analysis result types
 */
export interface NetworkNode {
  id: string;
  type: string;
  label: string;
  properties: Record<string, any>;
  centrality?: number;
  cluster?: number;
}

export interface NetworkEdge {
  source: string;
  target: string;
  type: string;
  strength: number;
  properties: Record<string, any>;
}

export interface NetworkGraph {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  metadata: {
    nodeCount: number;
    edgeCount: number;
    density: number;
    components: number;
  };
}

/**
 * Pattern detection types
 */
export interface DetectedPattern {
  id: string;
  type: string;
  entities: string[];
  confidence: number;
  description: string;
  metadata: Record<string, any>;
}

export interface SimilarityScore {
  entityId1: string;
  entityId2: string;
  similarity: number;
  commonFeatures: string[];
  differences: string[];
}

export interface AnomalyDetection {
  entityId: string;
  anomalyType: string;
  score: number;
  description: string;
  recommendations: string[];
}

/**
 * Integration result types
 */
export interface ContactIntegrationResult {
  entityId: string;
  contactId: string;
  observationsCreated: number;
  relationsCreated: number;
  warnings: string[];
}

export interface CompanyIntegrationResult {
  entityId: string;
  companyId: string;
  observationsCreated: number;
  relationsCreated: number;
  warnings: string[];
}

/**
 * Migration and batch operation types
 */
export interface MigrationResult {
  entitiesProcessed: number;
  entitiesCreated: number;
  entitiesUpdated: number;
  entitiesSkipped: number;
  observationsCreated: number;
  relationsCreated: number;
  errors: string[];
  warnings: string[];
  duration: number;
}

export interface BatchOperationResult {
  successCount: number;
  failureCount: number;
  errors: Array<{
    item: any;
    error: string;
  }>;
  warnings: string[];
  duration: number;
}

/**
 * Service state and health types
 */
export interface ServiceHealth {
  isHealthy: boolean;
  lastCheck: Date;
  errors: string[];
  warnings: string[];
  metrics: {
    entityCount: number;
    observationCount: number;
    relationCount: number;
    avgResponseTime: number;
    errorRate: number;
  };
}

/**
 * Query optimization types
 */
export interface QueryPlan {
  sql: string;
  parameters: any[];
  estimatedCost: number;
  indexesUsed: string[];
  optimizations: string[];
}

export interface QueryPerformanceMetrics {
  executionTime: number;
  rowsExamined: number;
  rowsReturned: number;
  indexHits: number;
  indexMisses: number;
  cacheHits: number;
}

/**
 * Error types specific to knowledge graph operations
 */
export class KnowledgeGraphError extends Error {
  constructor(
    message: string,
    public code: string,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'KnowledgeGraphError';
  }
}

export class EntityNotFoundError extends KnowledgeGraphError {
  constructor(entityId: string) {
    super(`Entity not found: ${entityId}`, 'ENTITY_NOT_FOUND', { entityId });
  }
}

export class RelationshipNotFoundError extends KnowledgeGraphError {
  constructor(relationId: string) {
    super(`Relationship not found: ${relationId}`, 'RELATIONSHIP_NOT_FOUND', { relationId });
  }
}

export class ObservationNotFoundError extends KnowledgeGraphError {
  constructor(observationId: string) {
    super(`Observation not found: ${observationId}`, 'OBSERVATION_NOT_FOUND', { observationId });
  }
}

export class InvalidEntityError extends KnowledgeGraphError {
  constructor(reason: string, entityData?: any) {
    super(`Invalid entity: ${reason}`, 'INVALID_ENTITY', { entityData });
  }
}

export class CircularRelationshipError extends KnowledgeGraphError {
  constructor(path: string[]) {
    super(`Circular relationship detected: ${path.join(' -> ')}`, 'CIRCULAR_RELATIONSHIP', { path });
  }
}

/**
 * Validation result types
 */
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  suggestions: string[];
}

export interface SchemaValidationResult extends ValidationResult {
  missingTables: string[];
  missingColumns: string[];
  incompatibleTypes: string[];
  indexIssues: string[];
}

/**
 * Utility type helpers
 */
export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>;

export type OptionalFields<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;