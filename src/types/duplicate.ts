// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Detection Types
 *
 * Type definitions for duplicate contact detection and management
 * Epic 4: Duplicate Detection & Merge
 * Story 4.1: AI-Powered Duplicate Detection
 */

// ============================================================================
// Match Reason Types
// ============================================================================

export type MatchReasonType =
  | 'email_exact'
  | 'name_fuzzy'
  | 'embedding_similar'
  | 'phone_match'
  // Story 52.4 review: linkedin_url and company agreements are real,
  // score-contributing signals; surfacing them as reasons stops the scan from
  // dropping a duplicate whose only agreement was one of these.
  | 'linkedin_url_match'
  | 'company_match';

export interface MatchReason {
  type: MatchReasonType;
  field?: string;
  similarity?: number; // 0.0 - 1.0
  details?: string;
}

// ============================================================================
// Duplicate Suggestion Types
// ============================================================================

export type DuplicateSuggestionStatus = 'pending' | 'confirmed' | 'dismissed';

export interface DuplicateSuggestion {
  id: string;
  contact1_id: string;
  contact2_id: string;
  confidence: number; // 0.0 - 1.0
  match_reasons: MatchReason[];
  status: DuplicateSuggestionStatus;
  created_at: string;
  updated_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
}

// ============================================================================
// Scan Options & Results
// ============================================================================

export interface DuplicateScanOptions {
  entity_types?: string[]; // Default: ['Contact']
  batch_size?: number; // Default: 100
  timeout_ms?: number; // Default: 30000 (30 seconds)
  similarity_threshold?: number; // Default: 0.7
  strategies?: MatchReasonType[]; // Default: all strategies
  /** PERF-02 — abort a long full scan without waiting for timeout_ms */
  signal?: AbortSignal;
  /**
   * Store the suggestions in `duplicate_suggestions` (default: true). Read-only
   * callers — the MCP `find-duplicates` tool — pass false: they may run on a
   * read-only connection (AD-2) and must not write to the review queue.
   */
  persist?: boolean;
}

export interface DuplicateScanProgress {
  total_entities: number;
  processed_entities: number;
  duplicates_found: number;
  current_batch: number;
  total_batches: number;
  elapsed_ms: number;
}

export interface DuplicateScanResult {
  scan_id: string;
  started_at: string;
  completed_at: string;
  total_entities: number;
  duplicates_found: number;
  suggestions: DuplicateSuggestion[];
  elapsed_ms: number;
}

// ============================================================================
// Single Contact Check (Task 4: Background Detection)
// ============================================================================

export interface SingleContactCheckOptions {
  contact_id: string;
  similarity_threshold?: number;
  strategies?: MatchReasonType[];
  skip_recent_check?: boolean; // Subtask 4.2: Skip if checked within last hour
  time_window_days?: number; // Subtask 4.2: Only check contacts within this window (default: 90)
}

export interface SingleContactCheckResult {
  contact_id: string;
  duplicates_found: number;
  suggestions: DuplicateSuggestion[];
}
