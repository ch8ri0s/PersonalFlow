// SPDX-License-Identifier: EUPL-1.2
/**
 * Unified Type Definitions for Sync Operations
 * Single source of truth for all sync-related types
 */

/**
 * Apple Contact sync state tracking
 */
export interface SyncState {
  id: string;
  contact_id?: string | null;
  apple_identifier: string;
  change_token?: string | null;
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  sync_direction: 'to_apple' | 'from_apple' | 'bidirectional';
  conflict_data?: ConflictData | null;
  metadata: SyncMetadata;
  created_at?: Date;
  updated_at?: Date;
  /** Resolved contact name from the entities table (populated by findAll JOIN) */
  contact_name?: string | null;
}

/**
 * Conflict resolution data structure
 */
export interface ConflictData {
  local_value: any;
  apple_value: any;
  field_name: string;
  resolution_strategy?: 'prefer_local' | 'prefer_apple' | 'newest' | 'manual';
}

/**
 * Sync operation metadata
 */
export interface SyncMetadata {
  sync_started_at?: string;
  sync_completed_at?: string;
  error_count?: number;
  last_error?: string;
  retry_count?: number;
  last_retry?: string;
  source?: string;
  field_snapshot?: ContactSnapshot;
}

/**
 * Integration sync configuration
 */
export interface SyncConfig {
  id: string;
  integration_type: 'apple_contacts' | 'gmail' | 'linkedin';
  user_id: string;
  auto_sync_enabled: boolean;
  sync_interval_minutes?: number;
  sync_direction: 'to_integration' | 'from_integration' | 'bidirectional';
  field_mappings?: Record<string, string>;
  conflict_resolution_strategy:
    | 'prefer_local'
    | 'prefer_integration'
    | 'newest'
    | 'manual';
  last_sync_at?: Date;
  created_at?: Date;
  updated_at?: Date;
}

/**
 * Conflict record from import deduplication (Story 9-4)
 */
export interface ImportConflict {
  apple_identifier: string;
  existing_contact_id: string;
  similarity_score: number;
  match_reason: string;
}

/**
 * Sync operation result
 */
export interface SyncResult {
  total_processed: number;
  created: number;
  updated: number;
  conflicts: ConflictData[] | ImportConflict[];
  errors: number | string[];
  sync_states?: SyncState[];
  processing_time_ms?: number;
  /**
   * Counts of raw contact-method values that were skipped because they failed
   * format validation (e.g. Exchange Legacy DNs in the email field of macOS
   * Contacts). Skipped values are not errors — the parent contact still imports.
   */
  skipped_contact_methods?: {
    invalid_emails: number;
    invalid_phones: number;
  };
}

/**
 * Sync operation statistics
 */
export interface SyncStats {
  total_processed: number;
  created: number;
  updated: number;
  deleted: number;
  conflicts: number;
  errors: number;
}

/**
 * Snapshot of contact fields for diff comparison
 */
export interface ContactSnapshot {
  given_name: string;
  family_name: string;
  organization_name: string;
  job_title: string;
  emails: string[];
  phones: string[];
}

/**
 * Single field difference between local and Apple contact
 */
export interface FieldDiff {
  field_name: string;
  old_value: string | string[] | null;
  new_value: string | string[] | null;
  is_company_change: boolean;
}

/**
 * Detected change for a contact from Apple Contacts
 */
export interface DetectedChange {
  id: string;
  sync_state_id: string;
  contact_id: string;
  contact_name: string;
  change_type: 'field_update' | 'company_change' | 'new_fields' | 'deleted';
  field_diffs: FieldDiff[];
  status: 'pending' | 'accepted' | 'ignored' | 'applied';
  detected_at: string;
  resolved_at?: string;
}

/**
 * Sync operation options
 */
export interface SyncOptions {
  direction?: 'to_apple' | 'from_apple' | 'bidirectional';
  force?: boolean;
  dry_run?: boolean;
  conflict_resolution?: 'prefer_local' | 'prefer_apple' | 'newest' | 'manual';
  contact_ids?: string[];
  batch_size?: number;
  auto_deduplicate?: boolean;
  create_missing?: boolean;
}
