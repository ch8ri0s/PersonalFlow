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
import type { ServiceResult } from '../../utils/ServiceResultBuilder';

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
 * Profile Gap Analysis (Epic 49) taxonomy. The string values are a stable
 * contract: downstream surfaces key off them (Story 49.3 maps each to an i18n
 * key; the MCP `gap-analysis` tool — Story 32.8 — returns them verbatim).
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
 * Honest-absence contract (Epic 49). Names what the graph does NOT know for an
 * entity. Computed deterministically — no LLM. Never carries an invented value;
 * only points to where a value should exist.
 *
 * snake_case per NFR-GA4 (backend/DB-facing contract; the renderer transforms
 * to camelCase at the IPC boundary in Story 49.3). `confidence` is `1.0` for
 * these deterministic signals.
 *
 * `description` / `recommended_action` are English fallback text; the renderer
 * localizes from `gap_type` + `days_since` instead of parsing them.
 */
export interface GapSignal {
  entity_id: string;
  gap_type: GapType;
  severity: 'low' | 'medium' | 'high';
  description: string;
  recommended_action: string;
  confidence: number;
  /**
   * `stale_interaction` only: days since the last interaction. `null` when the
   * contact has never had one, and on every other gap type.
   */
  days_since: number | null;
  /**
   * Story 49.4: present only when `include_dismissed` is set. The dismissal or
   * snooze that hides this gap, or null when the gap is open. A field gap
   * grouped under a hidden `orphan` carries the orphan's disposition.
   */
  disposition?: GapDispositionState | null;
}

/**
 * Story 49.4: what a user did with a gap. `clear` undoes the disposition in
 * force (it is stored with `reverts_id`); nothing is ever updated or deleted.
 */
export type GapDispositionAction = 'dismiss' | 'snooze' | 'clear';

/** A disposition currently hiding a gap; `until` (ISO) only for a snooze. */
export interface GapDispositionState {
  action: 'dismiss' | 'snooze';
  until?: string;
}

/** Input of `recordGapDisposition` (options object, snake_case). */
export interface RecordGapDispositionOptions {
  entity_id: string;
  gap_type: GapType;
  action: GapDispositionAction;
  /** Whole days, 1 to 365; required for `snooze` and rejected otherwise. */
  snooze_days?: number;
  reason?: string;
  created_by?: string;
}

/** The `gap_disposition` observation a call appended. */
export interface GapDispositionRecord {
  id: string;
  entity_id: string;
  gap_type: GapType;
  action: GapDispositionAction;
  observed_at: string;
  snooze_until: string | null;
  /** `clear` only: the disposition it undoes. */
  reverts_id: string | null;
}

/**
 * Options for `gapAnalysis`. `staleness_days` overrides the default 90-day
 * window for one call; it must be a positive, finite number, and anything else
 * fails the call with a validation error instead of silently skewing the gap.
 */
export interface GapAnalysisOptions {
  staleness_days?: number;
  /**
   * Story 49.4: return dismissed and snoozed gaps too, each annotated with its
   * `disposition`. Without it, hidden gaps are left out.
   */
  include_dismissed?: boolean;
  /**
   * Story 72.5 (D2 / D7 / D8): property keys the gap rules must not read —
   * an agent call passes the company-bearing keys of a contact whose company
   * is hidden, so the gap it gets never reveals that company text exists.
   */
  ignore_property_keys?: readonly string[];
}

/** One gap type's graph-wide count (Story 49.2). */
export interface GapRollupCount {
  total: number;
  /**
   * Contacts for which this gap is not hidden by a dismissal or snooze (Story
   * 49.4): the same suppression `gapAnalysis` applies, never `total` minus a
   * disposition count.
   */
  open: number;
}

/**
 * Graph-wide count of contacts per gap type (Story 49.2, FR-GA4). Every
 * `GapType` key is present, 0 when no contact has the gap. A contact counts
 * toward a type exactly when `gapAnalysis` on it returns that type. One
 * exception: a contact with a relation whose properties are not valid JSON,
 * for which `gapAnalysis` fails and the rollup reads those properties as `{}`.
 */
export interface GapRollup {
  counts: Record<GapType, GapRollupCount>;
  /**
   * Epic 48 structural-versus-inferred relation breakdown. Omitted (never
   * zero-filled) while Epic 48 relation tiers do not exist.
   */
  relation_provenance?: { inferred: number; structural: number };
}

/**
 * Options of `gapReview` (Story 49.5): a 1-based page and its size (default
 * 50, at most 100). There is deliberately no `staleness_days` and no
 * `include_dismissed`: the review list always uses the shared window and the
 * 49.4 suppression.
 */
export interface GapReviewOptions {
  page?: number;
  page_size?: number;
  /**
   * Contacts to recompute after inline actions or `kg:change` (at most 50):
   * the page then also carries `focus`, each one's entry wherever it now
   * sits, from the same pass.
   */
  focus_entity_ids?: string[];
  /**
   * Gap types left out of the list, its order and `total_contacts`. A
   * contact whose only listed gaps are excluded is not listed. Not on the
   * IPC path; `InsightsService.gapReview` always adds the gap types tied to a
   * hidden source (Stories 89.4, 89.6).
   */
  exclude_gap_types?: readonly GapType[];
}

/** One contact on the "What to Fix" list with its open gaps (Story 49.5). */
export interface GapReviewItem {
  entity_id: string;
  /** Null when the contact has no usable name; the renderer localizes a fallback. */
  display_name: string | null;
  /** `entities.last_interaction_at` as stored (the third sort key). */
  last_interaction_at: string | null;
  /**
   * Open gaps in `gapAnalysis` order, minus `missing_linkedin` when the
   * contact has neither a role nor a typed company (the surface's display
   * rule). Never empty.
   */
  gaps: GapSignal[];
}

/** One recomputed contact of a `gapReview` page (Story 49.5). */
export interface GapReviewFocus {
  entity_id: string;
  item: GapReviewItem | null;
}

/** One page of the prioritized "What to Fix" list (Story 49.5, FR-GA7). */
export interface GapReviewPage {
  items: GapReviewItem[];
  /** Contacts with at least one listed gap, across every page. */
  total_contacts: number;
  page: number;
  page_size: number;
  /**
   * Only with `focus_entity_ids`: one entry per requested id, in request
   * order. `item` is that contact's entry, on this page or not, or null when
   * it has no listed gap (or is not a current contact). An array, not a map:
   * the renderer's key transform would rewrite ids used as keys.
   */
  focus?: GapReviewFocus[];
}

// Re-export ServiceResult for convenience
export type { ServiceResult } from '../../utils/ServiceResultBuilder';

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
  gapAnalysis(
    entityId: string,
    options?: GapAnalysisOptions
  ): Promise<ServiceResult<GapSignal[]>>;
  gapRollup(): Promise<ServiceResult<GapRollup>>;
  gapReview(options?: GapReviewOptions): Promise<ServiceResult<GapReviewPage>>;
  recordGapDisposition(
    options: RecordGapDispositionOptions
  ): Promise<ServiceResult<GapDispositionRecord>>;
}
