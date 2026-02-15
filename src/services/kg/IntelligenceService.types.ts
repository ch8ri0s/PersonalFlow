/**
 * Type definitions for IntelligenceService
 *
 * This file contains all type definitions used by IntelligenceService and its specialized services.
 * Import these types for type-only imports to avoid circular dependencies.
 *
 * @module IntelligenceService.types
 */

import type { Entity, EntityType } from './EntityService.types';
import type { RelationType } from './RelationshipService.types';
import type { ServiceResult } from '../../types/services';

export interface EmbeddingOptions {
  text: string;
  model?: string;
  dimensions?: number;
}

export interface EntityExtractionOptions {
  text: string;
  html?: string;
  url?: string;
  context?: string;
  entity_types?: EntityType[];
  confidence_threshold?: number;
  use_llm?: boolean;
  parse_html?: boolean;
}

export interface RelationshipInferenceOptions {
  entity_id: string;
  context?: string;
  max_suggestions?: number;
  confidence_threshold?: number;
}

export interface DeduplicationOptions {
  entity_type: EntityType;
  entities?: Entity[];
  similarity_threshold?: number;
  auto_merge?: boolean;
}

export interface ExtractedEntity {
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text: string;
  position?: { start: number; end: number };
}

export interface InferredRelation {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string;
  properties?: Record<string, any>;
  confidence: number;
  evidence: string;
}

export interface DuplicationGroup {
  primary_entity: Entity;
  duplicates: Entity[];
  confidence: number;
  merge_strategy: 'properties' | 'latest' | 'manual';
  suggested_merge?: Entity;
}

export interface InsightGeneration {
  entity_id: string;
  insight_type: 'pattern' | 'behavior' | 'preference' | 'trend' | 'anomaly';
  description: string;
  confidence: number;
  evidence: any[];
  actionable?: boolean;
  recommendations?: string[];
}

// Re-export ServiceResult for convenience
export type { ServiceResult } from '../../types/services';

/**
 * IntelligenceService Interface
 *
 * This interface defines all public methods of IntelligenceService/IntelligenceServiceFacade.
 * Import this for type annotations.
 */
export interface IntelligenceService {
  // Initialization
  initialize(): Promise<void>;
  isInitialized(): boolean;

  // Embedding operations
  generateEmbedding(
    text: string,
    options?: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>>;
  storeEmbedding(
    entityId: string,
    embedding: Float32Array
  ): Promise<ServiceResult<boolean>>;

  // Entity extraction
  extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>>;
  extractEntitiesFromHTML(
    html: string,
    url?: string
  ): Promise<ServiceResult<ExtractedEntity[]>>;
  processLinkedInProfile(
    html: string,
    url: string
  ): Promise<ServiceResult<ExtractedEntity[]>>;
  processCompanyWebsite(
    html: string,
    url: string
  ): Promise<ServiceResult<ExtractedEntity[]>>;

  // Relationship inference
  inferRelationships(
    options: RelationshipInferenceOptions
  ): Promise<ServiceResult<InferredRelation[]>>;

  // Deduplication
  findDuplicateGroups(
    options: DeduplicationOptions
  ): Promise<ServiceResult<DuplicationGroup[]>>;
  findDuplicatesWithTransformers(
    entityId: string,
    threshold?: number
  ): Promise<ServiceResult<any[]>>;

  // Insights generation
  generateInsights(
    entityId: string,
    options?: any
  ): Promise<ServiceResult<InsightGeneration[]>>;
  storeInsight(insight: InsightGeneration): Promise<ServiceResult<boolean>>;
}
