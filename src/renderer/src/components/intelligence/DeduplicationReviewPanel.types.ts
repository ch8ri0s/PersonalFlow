// SPDX-License-Identifier: EUPL-1.2

/**
 * Shared types for the DeduplicationReviewPanel and its sub-components.
 */

/**
 * Duplicate contact from backend deduplication service
 */
export interface DuplicateContact {
  id: string;
  similarity_score: number; // 0-1 scale
  confidence_level: 'low' | 'medium' | 'high' | 'exact';
  match_type: 'exact' | 'fuzzy' | 'vector' | 'combined';
  existing_contact: {
    id: string;
    first_name: string;
    last_name: string;
    email?: string;
    phone?: string;
    company?: string;
    title?: string;
    created_at: string;
    last_updated: string;
    notes_count?: number;
    interaction_count?: number;
  };
  matching_fields: Array<{
    field: string;
    existing_value: string;
    new_value: string;
    similarity: number;
    match_method: 'exact' | 'normalized' | 'phonetic' | 'semantic';
  }>;
  suggested_merge_strategy:
    | 'keep_existing'
    | 'keep_new'
    | 'merge_both'
    | 'manual_review';
  merge_conflicts?: Array<{
    field: string;
    existing_value: string;
    new_value: string;
    recommendation: 'keep_existing' | 'keep_new' | 'combine';
  }>;
  vector_analysis?: {
    embedding_similarity: number;
    semantic_closeness: number;
    contextual_match: number;
  };
}

/**
 * New contact data being added
 */
export interface NewContactData {
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  notes?: string;
  linkedin_url?: string;
}

/**
 * Merge decision from user
 */
export interface MergeDecision {
  action: 'merge' | 'skip' | 'manual_review';
  keep_existing?: boolean;
  keep_new?: boolean;
  merge_fields?: Record<string, 'existing' | 'new' | 'combine'>;
  notes?: string;
}
