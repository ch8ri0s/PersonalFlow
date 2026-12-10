// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence IPC Operations
 *
 * Type definitions for all intelligence, relationship intelligence,
 * and AI hardware-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Architecture Correction Step 4.4
 *
 * Usage with IPC Client Factory:
 *   import { createDirectIPCClient } from '../createIPCClient';
 *   import type { IntelligenceDirectOperations } from './intelligenceOperations';
 *
 *   const intelligenceClient = createDirectIPCClient<IntelligenceDirectOperations>('intelligence');
 *   const result = await intelligenceClient.getAIStatus();
 */

import type { ServiceResult } from '../createIPCClient';
import type { LocalAIStatus } from '../events/aiEvents';
import type { EngagementSuggestion } from '../../components/intelligence/types/connectionRecommendationTypes';

// =============================================================================
// Intelligence Direct Operations (window.kg.intelligence.*)
// =============================================================================

/**
 * Intelligence operations available through direct API (window.kg.intelligence.*).
 * These provide AI text generation, entity extraction, embedding generation,
 * and queue management for asynchronous AI tasks.
 */
/** Story 56.3 — outcome counts of a career-history backfill. */
export interface CareerBackfillResult {
  created: number;
  skipped: number;
  conflicts: number;
  skippedCurrent: number;
  skippedNoCompany: number;
}

/** Story 49.3 — the closed gap taxonomy shipped by 49.1. */
export type GapType =
  | 'missing_email'
  | 'missing_phone'
  | 'missing_company_relation'
  | 'missing_linkedin'
  | 'stale_interaction'
  | 'orphan'
  | 'incomplete_role';

export type GapSeverity = 'high' | 'medium' | 'low';

/**
 * Story 49.3 — camelCase view of a 49.1 `GapSignal`, as delivered by
 * `intelligenceDirectClient`. `description` and `recommendedAction` are the
 * English MCP fallbacks: the renderer never displays them and localizes from
 * `gapType` + `daysSince` instead.
 */
export interface GapSignalView {
  entityId: string;
  gapType: GapType;
  severity: GapSeverity;
  description: string;
  recommendedAction: string;
  confidence: number;
  /** Whole days since the last interaction; non-null only for a stale contact with a known interaction. */
  daysSince: number | null;
  /**
   * Story 49.4, with `includeDismissed` only: what hides this gap, or null when
   * it is open. `until` (ISO) is set for a snooze.
   */
  disposition?: { action: 'dismiss' | 'snooze'; until?: string } | null;
}

/** Story 49.4 — what the user does with a gap; `clear` undoes the last one. */
export type GapDispositionAction = 'dismiss' | 'snooze' | 'clear';

/** Story 49.4 — camelCase view of the stored `gap_disposition` record. */
export interface GapDispositionView {
  id: string;
  entityId: string;
  gapType: GapType;
  action: GapDispositionAction;
  observedAt: string;
  snoozeUntil: string | null;
  revertsId: string | null;
}

/** Story 49.5 — one contact on the "What to Fix" list, camelCase. */
export interface GapReviewItemView {
  entityId: string;
  /** Null when the contact has no usable name; render a localized fallback. */
  displayName: string | null;
  lastInteractionAt: string | null;
  /** Open gaps in `gapAnalysis` order; never empty. */
  gaps: GapSignalView[];
}

/** Story 49.5 — one page of the prioritized "What to Fix" list. */
export interface GapReviewPageView {
  items: GapReviewItemView[];
  totalContacts: number;
  page: number;
  pageSize: number;
  /** Only with `focusEntityIds`: one entry per id; `item` null when it has no listed gap. */
  focus?: Array<{ entityId: string; item: GapReviewItemView | null }>;
}

export interface IntelligenceDirectOperations {
  /**
   * Generate text using the local AI model
   * Uses: window.kg.intelligence.generateText
   */
  generateText: (
    prompt: string,
    options?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;

  /**
   * Story 56.3 — persist extracted experiences[] as dated works_at history.
   * Uses: window.kg.intelligence.backfillCareerHistory
   */
  backfillCareerHistory: (params: {
    contact_id: string;
    experiences: Array<{
      company: string;
      title?: string;
      start_date?: string;
      end_date?: string;
      is_current?: boolean;
      location?: string;
    }>;
    source?: string;
    confidence?: number;
  }) => Promise<ServiceResult<CareerBackfillResult>>;

  /**
   * Enrich an entity with AI-generated data
   * Uses: window.kg.intelligence.enrichEntity
   */
  enrichEntity: (
    entityId: string,
    options?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;

  /**
   * Story 49.3 — deterministic per-contact gap analysis, already sorted by
   * severity then type. A failed result means "unknown", never "no gaps".
   * Uses: window.kg.intelligence.gapAnalysis
   */
  gapAnalysis: (params: {
    entityId: string;
    /** Story 49.4: also return dismissed / snoozed gaps, annotated. */
    includeDismissed?: boolean;
  }) => Promise<ServiceResult<GapSignalView[]>>;

  /**
   * Story 49.5 — one page (1-based, 50 contacts by default) of the
   * prioritized "What to Fix" list. Dismissed and snoozed gaps are already
   * excluded; never re-filter.
   * Uses: window.kg.intelligence.gapReview
   */
  gapReview: (params: {
    page?: number;
    pageSize?: number;
    /** Recompute these contacts too (at most 50; after inline actions or `kg:change`). */
    focusEntityIds?: string[];
  }) => Promise<ServiceResult<GapReviewPageView>>;

  /**
   * Story 49.4 — dismiss, snooze (1–365 whole days) or clear one gap. The
   * main process broadcasts `kg:change` for the contact on success.
   * Uses: window.kg.intelligence.gapDisposition
   */
  gapDisposition: (params: {
    entityId: string;
    gapType: GapType;
    action: GapDispositionAction;
    snoozeDays?: number;
    reason?: string;
  }) => Promise<ServiceResult<GapDispositionView>>;

  /**
   * Extract entities from text using AI
   * Uses: window.kg.intelligence.extractEntities
   */
  extractEntities: (
    text: string,
    options?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;

  /**
   * Generate an embedding vector for text
   * Uses: window.kg.intelligence.generateEmbedding
   */
  generateEmbedding: (text: string) => Promise<ServiceResult<unknown>>;

  /**
   * Get the status of the entity extraction queue
   * Uses: window.kg.intelligence.extractionQueueStatus
   */
  extractionQueueStatus: () => Promise<ServiceResult<unknown>>;

  /**
   * Enqueue a text for entity extraction
   * Uses: window.kg.intelligence.extractionEnqueue
   */
  extractionEnqueue: (params: {
    text: string;
    entity_types?: string[];
    context?: string;
    priority?: number;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Cancel a pending entity extraction request
   * Uses: window.kg.intelligence.extractionCancel
   */
  extractionCancel: (params: {
    request_id: string;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get the result of a completed entity extraction request
   * Uses: window.kg.intelligence.extractionResult
   */
  extractionResult: (params: {
    request_id: string;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get the status of the embedding generation queue
   * Uses: window.kg.intelligence.embeddingQueueStatus
   */
  embeddingQueueStatus: () => Promise<ServiceResult<unknown>>;

  /**
   * Enqueue an entity for embedding generation
   * Uses: window.kg.intelligence.embeddingEnqueue
   */
  embeddingEnqueue: (params: {
    entity_id: string;
    priority?: number;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Cancel a pending embedding generation request
   * Uses: window.kg.intelligence.embeddingCancel
   */
  embeddingCancel: (params: {
    request_id: string;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get the result of a completed embedding generation request
   * Uses: window.kg.intelligence.embeddingResult
   */
  embeddingResult: (params: {
    request_id: string;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get embedding coverage statistics by entity type
   * Uses: window.kg.intelligence.embeddingCoverage
   */
  embeddingCoverage: (params?: {
    entity_types?: string[];
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Trigger an on-demand embedding backfill for entities lacking embeddings
   * Uses: window.kg.intelligence.embeddingBackfill
   */
  embeddingBackfill: (params?: {
    entity_types?: string[];
    batch_size?: number;
    max_total?: number;
    priority?: number;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get the current AI model status and availability
   * Uses: window.kg.intelligence.getAIStatus
   */
  getAIStatus: () => Promise<ServiceResult<unknown>>;

  /**
   * Natural language Knowledge Graph query (Story 29.3)
   * Uses: window.kg.intelligence.nlQuery
   */
  nlQuery: (query: string) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Relationship Intelligence Operations (relationship:* via invoke)
// =============================================================================

/**
 * Relationship intelligence operations available through IPC.
 * Each method corresponds to an IPC channel: relationship:${methodName}
 *
 * These provide network health analysis, influence metrics, connection
 * recommendations, and interaction timeline tracking.
 */
export interface RelationshipIntelligenceOperations {
  /**
   * Get engagement suggestions for maintaining relationships
   * Channel: relationship:getEngagementSuggestions
   */
  getEngagementSuggestions: (params: {
    limit?: number;
    urgency?: string;
  }) => Promise<ServiceResult<EngagementSuggestion[]>>;
}

// =============================================================================
// AI Hardware Operations (ai:* via invoke)
// =============================================================================

/** Why a model is offered in the Settings picker (Story 91.10). */
export type LocalModelChoiceKind = 'default' | 'alternative' | 'installed';

export interface LocalModelChoice {
  model: string;
  kind: LocalModelChoiceKind;
}

/** `ai:getLocalModelChoices` result. */
export interface LocalModelChoices {
  /** The model in use (`ai.model`, resolved). */
  current: string;
  choices: LocalModelChoice[];
}

/**
 * AI hardware operations available through IPC.
 * Each method corresponds to an IPC channel: ai:${methodName}
 *
 * These provide hardware profiling, the local AI status, the local model
 * choice and local model information for AI capability detection.
 */
export interface AIHardwareOperations {
  /**
   * Get the current hardware profile for AI capabilities
   * Channel: ai:getHardwareProfile
   */
  getHardwareProfile: () => Promise<ServiceResult<unknown>>;

  /**
   * The local AI status (eight states, Story 91.2). `recheck` forces a
   * fresh read; otherwise the main process serves its cache.
   * Channel: ai:getLocalAIStatus
   */
  getLocalAIStatus: (params?: {
    recheck?: boolean;
  }) => Promise<ServiceResult<LocalAIStatus>>;

  /**
   * "Use this model" (Story 91.9): saves the found model as `ai.model` only
   * when a fresh status read still finds it; returns the status after it.
   * Channel: ai:adoptFoundLocalModel
   */
  adoptFoundLocalModel: (params: {
    model: string;
  }) => Promise<ServiceResult<LocalAIStatus>>;

  /**
   * The Settings model picker (Story 91.10): the model in use and the
   * models offered (default, alternative at 16 GB+, eligible installed).
   * Channel: ai:getLocalModelChoices
   */
  getLocalModelChoices: () => Promise<ServiceResult<LocalModelChoices>>;

  /**
   * Save a picked model as `ai.model`; main writes nothing for the current
   * model or one it no longer offers. Returns the status after it.
   * Channel: ai:setLocalModel
   */
  setLocalModel: (params: {
    model: string;
  }) => Promise<ServiceResult<LocalAIStatus>>;

  /**
   * Reset the cached hardware profile
   * Channel: ai:resetHardwareProfile
   */
  resetHardwareProfile: () => Promise<ServiceResult<unknown>>;

  /**
   * Run a hardware capability check
   * Channel: ai:checkHardware
   */
  checkHardware: () => Promise<ServiceResult<unknown>>;

  /**
   * Get information about locally available AI models
   * Channel: ai:getLocalModelInfo
   */
  getLocalModelInfo: () => Promise<ServiceResult<unknown>>;

  /**
   * Get any pending hardware recommendation for the user
   * Channel: ai:getPendingHardwareRecommendation
   */
  getPendingHardwareRecommendation: () => Promise<ServiceResult<unknown>>;

  // ── AI Provider Operations (Story 29.4) ──

  /**
   * Save an API key for a cloud AI provider
   * Channel: ai:saveApiKey
   */
  saveApiKey: (params: {
    provider: 'anthropic' | 'openai' | 'mistral';
    apiKey: string;
  }) => Promise<ServiceResult<null>>;

  /**
   * Check which providers have API keys configured
   * Channel: ai:hasApiKey
   */
  hasApiKey: () => Promise<
    ServiceResult<{ anthropic: boolean; openai: boolean; mistral: boolean }>
  >;

  /**
   * Delete an API key for a cloud AI provider
   * Channel: ai:deleteApiKey
   */
  deleteApiKey: (params: {
    provider: 'anthropic' | 'openai' | 'mistral';
  }) => Promise<ServiceResult<null>>;

  /**
   * Get a masked version of an API key for display
   * Channel: ai:getMaskedApiKey
   */
  getMaskedApiKey: (params: {
    provider: 'anthropic' | 'openai' | 'mistral';
  }) => Promise<ServiceResult<{ maskedKey: string | null }>>;

  /**
   * Test connection to a cloud AI provider
   * Channel: ai:testConnection
   */
  testConnection: (params: {
    provider: 'anthropic' | 'openai' | 'mistral';
    apiKey: string;
  }) => Promise<
    ServiceResult<{
      connected: boolean;
      modelName?: string;
      error?: string;
    }>
  >;

  /**
   * Get local model info (enhanced v2 with size and deletion status)
   * Channel: ai:getLocalModelInfoV2
   */
  getLocalModelInfoV2: () => Promise<
    ServiceResult<{
      installed: boolean;
      sizeBytes: number;
      cachePath: string;
      modelId: string;
    }>
  >;

  /**
   * Delete the local text generation model
   * Channel: ai:deleteLocalModel
   */
  deleteLocalModel: () => Promise<
    ServiceResult<{
      sizeBytesFreed: number;
      fallbackProvider: string;
    }>
  >;

  /**
   * Re-download the local text generation model
   * Channel: ai:redownloadLocalModel
   */
  redownloadLocalModel: () => Promise<ServiceResult<{ message: string }>>;

  /**
   * Reset token usage counters
   * Channel: ai:resetUsage
   */
  resetUsage: () => Promise<ServiceResult<null>>;
}
