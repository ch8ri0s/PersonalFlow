// SPDX-License-Identifier: EUPL-1.2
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

/**
 * Profile Gap Analysis (Epic 49) taxonomy.
 *
 * A `GapType` names a kind of missing/stale data the deterministic
 * `gapAnalysis` can surface for a contact. The string values are a stable
 * contract: downstream surfaces key off them (Story 49.3 maps each to an
 * i18n key; the MCP `gap-analysis` tool — Story 32.8 — returns them verbatim).
 */
export type GapType =
  | 'missing_email'
  | 'missing_phone'
  | 'missing_company_relation'
  | 'missing_linkedin'
  | 'stale_interaction'
  | 'orphan'
  | 'incomplete_role';

/**
 * A single deterministic missing-data signal for a contact (Epic 49, FR-GA1/2/3).
 *
 * snake_case per NFR-GA4 — the camelCase transform happens at the IPC boundary
 * (Story 49.3), not here. `description` / `recommended_action` are plain English
 * (the MCP tool serves them to AI agents and they double as a fallback);
 * `confidence` is `1.0` for these deterministic signals.
 */
export interface GapSignal {
  gap_type: GapType;
  severity: 'high' | 'medium' | 'low';
  description: string;
  recommended_action: string;
  confidence: number;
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
    options: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>>;
  storeEmbedding(
    entityId: string,
    embedding: Float32Array
  ): Promise<ServiceResult<void>>;

  // Entity extraction
  extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>>;
  extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>>;
  processLinkedInProfile(
    html: string
  ): Promise<ServiceResult<ExtractedEntity[]>>;
  processCompanyWebsite(
    html: string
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
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]>;

  // Insights generation
  generateInsights(
    entityId: string
  ): Promise<ServiceResult<InsightGeneration[]>>;
  storeInsight(
    insight: InsightGeneration,
    userId?: string
  ): Promise<ServiceResult<void>>;

  // Gap analysis (Epic 49) — deterministic per-contact missing-data signals
  gapAnalysis(entityId: string): Promise<ServiceResult<GapSignal[]>>;
}
