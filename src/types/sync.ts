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
 * Sync operation result
 */
export interface SyncResult {
  total_processed: number;
  created: number;
  updated: number;
  conflicts: number | ConflictData[];
  errors: number | string[];
  sync_states?: SyncState[];
  processing_time_ms?: number;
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
