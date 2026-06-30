// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for {@link RelationshipInferenceService} — slice 1 (co-attendance only).
 *
 * Contract: docs/05-implementation/2026-06-02-inferred-co-attendance/contract-sketch.md
 * Scoring model: docs/superpowers/specs/2026-06-02-inferred-contact-connections-design.md §3.2
 *
 * Wire format at the IPC seam is snake_case (these types ARE the wire shape);
 * the renderer transformer converts to/from camelCase.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../types/kg/entity.types';
import type {
  CreateRelationOptions,
  QueryRelationOptions,
  Relation,
} from '../RelationshipService.types';
import type {
  AISuggestion,
  CreateSuggestionInput,
  SuggestionQueryOptions,
} from '../../../repositories/aiSuggestion/AISuggestion.types';

/** Single signal in slice 1. Employment + combined signals are later slices. */
export type InferenceSignalType = 'co_attendance';

/**
 * `sourceContext` written on every dismissal `AISuggestion` row so the
 * suppression filter can find dismissed pairs without scanning all suggestions.
 */
export const INFERRED_CONNECTION_SOURCE_CONTEXT =
  'relationship_inference:co_attendance';

/** Relation type a confirmed (promoted) connection becomes. Registry-valid. */
export const PROMOTED_RELATION_TYPE = 'met_at';
/** `source` written on a promoted relation, distinguishing it from synced data. */
export const PROMOTED_RELATION_SOURCE = 'inferred';

/** Scoring defaults (design §3.2 / §3.4). All caller-overridable per request. */
export const DEFAULT_SIZE_CAP = 10;
export const DEFAULT_FLOOR = 0.35;
export const DEFAULT_HALF_LIFE_MONTHS = 12;
export const ORGANIZER_ROLE_FACTOR = 1.5;
export const RECURRING_SERIES_FACTOR = 1.2;

// ── Read: infer connections ────────────────────────────────────────────────

export interface InferConnectionsRequest {
  contact_id: string;
  /** Meetings with more than this many invited attendees contribute 0. */
  size_cap?: number;
  /** Drop connections whose aggregate confidence is below this. */
  floor?: number;
  /** Recency half-life in months for the exponential decay. */
  half_life_months?: number;
}

export interface CoAttendanceBreakdown {
  shared_meeting_count: number;
  /** Most recent shared meeting by start time. */
  most_recent_meeting: { title: string; at: string };
  /** True if either side organized at least one shared meeting. */
  organizer_link: boolean;
  /** True if at least one shared meeting is part of a recurring series. */
  recurring_link: boolean;
}

export interface InferredConnection {
  /** Canonical pair: `from_entity_id = min(a,b)` lexicographically. */
  from_entity_id: string;
  to_entity_id: string;
  signal_type: InferenceSignalType;
  /** Aggregate confidence in [0,1]. */
  confidence: number;
  /** Human-readable, UI-facing. May contain meeting titles (never logged). */
  evidence: string;
  breakdown: { co_attendance: CoAttendanceBreakdown };
}

// ── Write: promote / dismiss ────────────────────────────────────────────────

export interface PromoteInferredRequest {
  from_entity_id: string;
  to_entity_id: string;
  signal_type: InferenceSignalType;
  confidence: number;
  evidence: string;
}
export interface PromoteInferredResult {
  relation_id: string;
  /** True when an identical relation already existed (idempotent re-confirm). */
  already_existed: boolean;
}

export interface DismissInferredRequest {
  from_entity_id: string;
  to_entity_id: string;
  signal_type: InferenceSignalType;
}
export interface DismissInferredResult {
  suppressed: true;
}

/**
 * Public surface — three operations matching the three IPC channels
 * (`kg:relation:inferConnections` / `promoteInferred` / `dismissInferred`).
 */
export interface IRelationshipInferenceService {
  inferConnections(
    request: InferConnectionsRequest
  ): Promise<ServiceResult<InferredConnection[]>>;
  promoteInferred(
    request: PromoteInferredRequest,
    userId?: string
  ): Promise<ServiceResult<PromoteInferredResult>>;
  dismissInferred(
    request: DismissInferredRequest,
    userId?: string
  ): Promise<ServiceResult<DismissInferredResult>>;
}

/**
 * Order a pair lexicographically so an undirected co-attendance link yields one
 * stable key for suppression rows and `met_at` relations. (Contract §5 fact.)
 */
export function canonicalPair(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

// ── Narrow dependency interfaces (per-call deps, not the 30-field Services bag) ─

export interface InferenceRelationshipServiceLike {
  queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>>;
  getEntityRelations(
    entityId: string,
    direction?: 'incoming' | 'outgoing' | 'both'
  ): Promise<ServiceResult<Relation[]>>;
  createRelation(
    options: CreateRelationOptions
  ): Promise<ServiceResult<Relation>>;
}

export interface InferenceEntityServiceLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  getEntitiesByIds(ids: string[]): Promise<ServiceResult<Entity[]>>;
}

export interface InferenceSuggestionRepoLike {
  create(input: CreateSuggestionInput): Promise<{ id: string }>;
  dismiss(id: string, userId: string): Promise<AISuggestion | null>;
  findWithOptions(options: SuggestionQueryOptions): Promise<AISuggestion[]>;
}

export interface InferenceAuditServiceLike {
  logEvent(
    eventType: 'ai_processing',
    description: string,
    metadata?: { processed_locally?: boolean; metadata_json?: string }
  ): Promise<ServiceResult<unknown>>;
}

export interface RelationshipInferenceServiceDeps {
  relationshipService: InferenceRelationshipServiceLike;
  entityService: InferenceEntityServiceLike;
  suggestionRepo: InferenceSuggestionRepoLike;
  /** Audit is required for the write paths; absence → SERVICE_UNAVAILABLE. */
  auditService: InferenceAuditServiceLike | null;
  /** Injectable clock for deterministic recency in tests. */
  now?: () => Date;
}
