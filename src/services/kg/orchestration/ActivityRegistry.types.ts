/**
 * Activity Registry Types — Story 15.1
 *
 * Type definitions for the workflow activity tracking system.
 * All types use snake_case (backend convention).
 */

/** Supported workflow types for activity tracking */
export type WorkflowType =
  | 'gmail_scan'
  | 'data_source_scan'
  | 'bulk_import'
  | 'csv_import'
  | 'deduplication'
  | 'embedding_generation'
  | 'suggestion_pipeline'
  | 'entity_merge'
  | 'mac_contact_sync'
  | 'linkedin_enhancement'
  | 'contact_workflow';

/** Activity lifecycle states */
export type ActivityStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

/** A single workflow activity record */
export interface WorkflowActivity {
  id: string;
  workflow_type: WorkflowType;
  status: ActivityStatus;
  title: string;
  current_stage: string | null;
  total_stages: number;
  completed_stages: number;
  progress_percent: number;
  items_total: number;
  items_processed: number;
  started_at: string | null;
  completed_at: string | null;
  estimated_remaining_seconds: number | null;
  error_message: string | null;
  retry_count: number;
  context: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

/** Progress event emitted to listeners */
export interface ActivityProgressEvent {
  activity_id: string;
  workflow_type: WorkflowType;
  status: ActivityStatus;
  title: string;
  current_stage: string | null;
  total_stages: number;
  completed_stages: number;
  progress_percent: number;
  items_total: number;
  items_processed: number;
  estimated_remaining_seconds: number | null;
  error_message: string | null;
}

/** Listener callback for activity progress events */
export type ActivityProgressListener = (event: ActivityProgressEvent) => void;
