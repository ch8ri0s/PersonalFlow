// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity Registry Types — Stories 15.1, 15.3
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
  | 'contact_workflow'
  | 'task_reminder';

/** Notification tier controlling how the user is notified */
export type NotificationTier = 'silent' | 'toast' | 'persistent';

/** Default notification tier per workflow type */
export const WORKFLOW_NOTIFICATION_TIERS: Record<
  WorkflowType,
  NotificationTier
> = {
  gmail_scan: 'toast',
  data_source_scan: 'toast',
  bulk_import: 'toast',
  csv_import: 'toast',
  deduplication: 'toast',
  embedding_generation: 'silent',
  suggestion_pipeline: 'silent',
  entity_merge: 'toast',
  mac_contact_sync: 'toast',
  linkedin_enhancement: 'toast',
  contact_workflow: 'silent',
  // A fired task reminder is also shown as a desktop notification.
  task_reminder: 'toast',
};

/** Activity lifecycle states */
export type ActivityStatus =
  'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

/** A single workflow activity record */
export interface WorkflowActivity {
  id: string;
  workflow_type: WorkflowType;
  status: ActivityStatus;
  title: string;
  notification_tier: NotificationTier;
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
  notification_tier: NotificationTier;
  current_stage: string | null;
  total_stages: number;
  completed_stages: number;
  progress_percent: number;
  items_total: number;
  items_processed: number;
  estimated_remaining_seconds: number | null;
  error_message: string | null;
  /** DW-280 — machine failure code (e.g. `CONSENT_REQUIRED`), from `context.error_code`. */
  error_code?: string | null;
}

/** Listener callback for activity progress events */
export type ActivityProgressListener = (event: ActivityProgressEvent) => void;
