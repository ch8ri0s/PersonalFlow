// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityRegistryService — Story 15.1
 *
 * Central registry for tracking workflow activity progress.
 * In-memory Map for active activities, SQLite for persistence.
 * Lightweight singleton — does NOT extend BaseService.
 */

import { logger } from '../../../utils/logger';
import type Database from 'better-sqlite3';
import { WORKFLOW_NOTIFICATION_TIERS } from './ActivityRegistry.types';
import type {
  WorkflowType,
  ActivityStatus,
  NotificationTier,
  WorkflowActivity,
  ActivityProgressEvent,
  ActivityProgressListener,
} from './ActivityRegistry.types';

/** Options for registering a new activity */
export interface RegisterActivityOptions {
  workflow_type: WorkflowType;
  title: string;
  status?: ActivityStatus;
  notification_tier?: NotificationTier;
  total_stages?: number;
  items_total?: number;
  items_processed?: number;
  progress_percent?: number;
  context?: Record<string, unknown>;
}

/** Partial update to an existing activity */
export interface UpdateActivityData {
  status?: ActivityStatus;
  current_stage?: string | null;
  total_stages?: number;
  completed_stages?: number;
  progress_percent?: number;
  items_total?: number;
  items_processed?: number;
  estimated_remaining_seconds?: number | null;
  error_message?: string | null;
  context?: Record<string, unknown> | null;
}

/** Row shape returned by SQLite for workflow_activities table */
interface WorkflowActivityRow {
  id: string;
  workflow_type: string;
  status: string;
  title: string;
  notification_tier: string;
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
  context: string | null;
  created_at: string;
  updated_at: string;
}

/** Crash recovery threshold in milliseconds (5 minutes) */
const STALE_THRESHOLD_MS = 5 * 60 * 1000;

/** Minimum interval between throttled IPC emissions per activity (1 second) */
const THROTTLE_INTERVAL_MS = 1000;

/** The failure code stored by `failActivity` in `context.error_code` (DW-280). */
function readErrorCode(context: Record<string, unknown> | null): string | null {
  const code = context?.error_code;
  return typeof code === 'string' ? code : null;
}

/**
 * A retry starts clean: the failed attempt's `error_code` is not copied. A
 * context left empty is dropped, so it persists as NULL, not "{}".
 */
function contextWithoutErrorCode(
  context: Record<string, unknown> | null
): Record<string, unknown> | undefined {
  if (!context) return undefined;
  const { error_code: _dropped, ...rest } = context;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

export class ActivityRegistryService {
  private readonly activities = new Map<string, WorkflowActivity>();
  private readonly listeners: ActivityProgressListener[] = [];
  private readonly lastEmitTime = new Map<string, number>();
  private readonly db: Database.Database | null = null;

  constructor(dbService: { db: Database.Database } | null) {
    if (dbService?.db) {
      this.db = dbService.db;
    }
    this.recoverStaleActivities();
  }

  /** Register a new workflow activity */
  registerActivity(options: RegisterActivityOptions): WorkflowActivity {
    const id = globalThis.crypto.randomUUID();
    const now = new Date().toISOString();
    const status = options.status ?? 'running';
    const notification_tier =
      options.notification_tier ??
      WORKFLOW_NOTIFICATION_TIERS[options.workflow_type] ??
      'toast';

    const activity: WorkflowActivity = {
      id,
      workflow_type: options.workflow_type,
      status,
      title: options.title,
      notification_tier,
      current_stage: null,
      total_stages: options.total_stages ?? 0,
      completed_stages: 0,
      progress_percent: options.progress_percent ?? 0,
      items_total: options.items_total ?? 0,
      items_processed: options.items_processed ?? 0,
      started_at: status === 'running' ? now : null,
      completed_at: null,
      estimated_remaining_seconds: null,
      error_message: null,
      retry_count: 0,
      context: options.context ?? null,
      created_at: now,
      updated_at: now,
    };

    this.activities.set(id, activity);
    this.persistActivity(activity);
    this.emitProgress(this.toEvent(activity), true);

    logger.info('ActivityRegistryService: registered activity', {
      id,
      workflow_type: options.workflow_type,
      title: options.title,
    });

    return activity;
  }

  /** Update an existing activity. Persists to SQLite only on state/stage transitions. */
  updateActivity(activityId: string, data: UpdateActivityData): void {
    const activity = this.activities.get(activityId);
    if (!activity) return;

    const hadStatusChange =
      data.status !== undefined && data.status !== activity.status;
    const hadStageChange =
      data.current_stage !== undefined &&
      data.current_stage !== activity.current_stage;
    const isStateTransition = hadStatusChange || hadStageChange;

    this.applyUpdateFields(activity, data);

    // Persist to SQLite ONLY on state transitions
    if (isStateTransition) {
      this.persistUpdate(activity);
    }

    // Emit with throttling (state transitions bypass throttle)
    this.emitProgress(this.toEvent(activity), isStateTransition);
  }

  /** Mark activity as completed */
  completeActivity(activityId: string): void {
    const activity = this.activities.get(activityId);
    if (!activity) return;

    activity.status = 'completed';
    activity.completed_at = new Date().toISOString();
    activity.updated_at = activity.completed_at;
    activity.progress_percent = 100;

    this.persistUpdate(activity);
    this.emitProgress(this.toEvent(activity), true);
    this.activities.delete(activityId);
    this.lastEmitTime.delete(activityId);

    logger.info('ActivityRegistryService: activity completed', {
      id: activityId,
    });
  }

  /**
   * Mark activity as failed. Overrides notification_tier to 'persistent'.
   * `errorCode` (DW-280) — a machine code such as `CONSENT_REQUIRED` — is
   * stored in `context.error_code` (no schema change) and emitted on the event,
   * so the renderer can show translated copy instead of the backend message.
   */
  failActivity(
    activityId: string,
    errorMessage?: string,
    errorCode?: string
  ): void {
    const activity = this.activities.get(activityId);
    if (!activity) return;

    activity.status = 'failed';
    activity.notification_tier = 'persistent';
    activity.error_message = errorMessage ?? 'Unknown error';
    if (errorCode) {
      activity.context = { ...(activity.context ?? {}), error_code: errorCode };
    }
    activity.completed_at = new Date().toISOString();
    activity.updated_at = activity.completed_at;

    this.persistUpdate(activity);
    this.emitProgress(this.toEvent(activity), true);
    this.activities.delete(activityId);
    this.lastEmitTime.delete(activityId);

    logger.info('ActivityRegistryService: activity failed', {
      id: activityId,
      error: errorMessage,
      error_code: errorCode,
    });
  }

  /** Mark activity as cancelled. Returns true if the activity was found and cancelled. */
  cancelActivity(activityId: string): boolean {
    const activity = this.activities.get(activityId);
    if (!activity) return false;

    activity.status = 'cancelled';
    activity.completed_at = new Date().toISOString();
    activity.updated_at = activity.completed_at;

    this.persistUpdate(activity);
    this.emitProgress(this.toEvent(activity), true);
    this.activities.delete(activityId);
    this.lastEmitTime.delete(activityId);

    logger.info('ActivityRegistryService: activity cancelled', {
      id: activityId,
    });
    return true;
  }

  /** Retry a failed activity by creating a new pending activity with the same parameters. */
  retryActivity(activityId: string): WorkflowActivity | null {
    // Look up the failed activity in SQLite (it's already been removed from the in-memory Map)
    if (!this.db) return null;

    let activity: WorkflowActivity | null = null;
    try {
      const row = this.db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activityId) as WorkflowActivityRow | undefined;

      if (!row) return null;
      activity = this.rowToActivity(row);
    } catch (error) {
      logger.error(
        'ActivityRegistryService: failed to look up activity for retry',
        {
          id: activityId,
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return null;
    }

    if (activity.status !== 'failed') return null;

    const newActivity = this.registerActivity({
      workflow_type: activity.workflow_type,
      title: activity.title,
      status: 'pending',
      notification_tier:
        WORKFLOW_NOTIFICATION_TIERS[activity.workflow_type] ?? 'toast',
      total_stages: activity.total_stages,
      context: contextWithoutErrorCode(activity.context),
    });

    // Increment retry count on the new activity
    newActivity.retry_count = (activity.retry_count ?? 0) + 1;
    this.persistUpdate(newActivity);

    logger.info('ActivityRegistryService: retrying activity', {
      original_id: activityId,
      new_id: newActivity.id,
      retry_count: newActivity.retry_count,
    });

    return newActivity;
  }

  /** Get a single activity by ID (from memory or SQLite) */
  getActivity(activityId: string): WorkflowActivity | null {
    const inMemory = this.activities.get(activityId);
    if (inMemory) return inMemory;

    if (!this.db) return null;
    try {
      const row = this.db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activityId) as WorkflowActivityRow | undefined;
      return row ? this.rowToActivity(row) : null;
    } catch {
      return null;
    }
  }

  /** Get all active (running/pending) activities from in-memory Map */
  getActiveActivities(): WorkflowActivity[] {
    return Array.from(this.activities.values()).filter(
      (a) => a.status === 'running' || a.status === 'pending'
    );
  }

  /** Get recent completed/failed/cancelled activities from SQLite */
  getRecentActivities(limit: number = 10): WorkflowActivity[] {
    if (!this.db) return [];

    try {
      const rows = this.db
        .prepare(
          `SELECT * FROM workflow_activities
           WHERE status IN ('completed', 'failed', 'cancelled')
           ORDER BY completed_at DESC
           LIMIT ?`
        )
        .all(limit) as WorkflowActivityRow[];

      return rows.map((row) => this.rowToActivity(row));
    } catch (error) {
      logger.error('ActivityRegistryService: failed to get recent activities', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  /** Add a progress listener (matches EmbeddingQueue pattern) */
  addListener(listener: ActivityProgressListener): void {
    this.listeners.push(listener);
  }

  /** Remove a progress listener */
  removeListener(listener: ActivityProgressListener): void {
    const index = this.listeners.indexOf(listener);
    if (index !== -1) {
      this.listeners.splice(index, 1);
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────

  /** Apply partial update fields to an in-memory activity */
  private applyUpdateFields(
    activity: WorkflowActivity,
    data: UpdateActivityData
  ): void {
    if (data.status !== undefined) activity.status = data.status;
    if (data.current_stage !== undefined)
      activity.current_stage = data.current_stage;
    if (data.total_stages !== undefined)
      activity.total_stages = data.total_stages;
    if (data.completed_stages !== undefined)
      activity.completed_stages = data.completed_stages;
    if (data.progress_percent !== undefined)
      activity.progress_percent = data.progress_percent;
    if (data.items_total !== undefined) activity.items_total = data.items_total;
    if (data.items_processed !== undefined)
      activity.items_processed = data.items_processed;
    if (data.estimated_remaining_seconds !== undefined)
      activity.estimated_remaining_seconds = data.estimated_remaining_seconds;
    if (data.error_message !== undefined)
      activity.error_message = data.error_message;
    if (data.context !== undefined) activity.context = data.context;
    activity.updated_at = new Date().toISOString();
  }

  /** Convert a WorkflowActivity to an ActivityProgressEvent */
  private toEvent(activity: WorkflowActivity): ActivityProgressEvent {
    return {
      activity_id: activity.id,
      workflow_type: activity.workflow_type,
      status: activity.status,
      title: activity.title,
      notification_tier: activity.notification_tier,
      current_stage: activity.current_stage,
      total_stages: activity.total_stages,
      completed_stages: activity.completed_stages,
      progress_percent: activity.progress_percent,
      items_total: activity.items_total,
      items_processed: activity.items_processed,
      estimated_remaining_seconds: activity.estimated_remaining_seconds,
      error_message: activity.error_message,
      error_code: readErrorCode(activity.context),
    };
  }

  /** Emit a progress event to listeners with throttling. State transitions bypass throttle. */
  private emitProgress(event: ActivityProgressEvent, forceEmit: boolean): void {
    if (!forceEmit) {
      const now = Date.now();
      const lastTime = this.lastEmitTime.get(event.activity_id) ?? 0;
      if (now - lastTime < THROTTLE_INTERVAL_MS) return;
      this.lastEmitTime.set(event.activity_id, now);
    } else {
      this.lastEmitTime.set(event.activity_id, Date.now());
    }

    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch {
        // Error-isolated: ignore listener errors
      }
    }
  }

  /** Persist a new activity to SQLite */
  private persistActivity(activity: WorkflowActivity): void {
    if (!this.db) return;

    try {
      this.db
        .prepare(
          `INSERT INTO workflow_activities
           (id, workflow_type, status, title, notification_tier, current_stage, total_stages, completed_stages,
            progress_percent, items_total, items_processed, started_at, completed_at,
            estimated_remaining_seconds, error_message, retry_count, context, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          activity.id,
          activity.workflow_type,
          activity.status,
          activity.title,
          activity.notification_tier,
          activity.current_stage,
          activity.total_stages,
          activity.completed_stages,
          activity.progress_percent,
          activity.items_total,
          activity.items_processed,
          activity.started_at,
          activity.completed_at,
          activity.estimated_remaining_seconds,
          activity.error_message,
          activity.retry_count,
          activity.context ? JSON.stringify(activity.context) : null,
          activity.created_at,
          activity.updated_at
        );
    } catch (error) {
      logger.error('ActivityRegistryService: failed to persist activity', {
        id: activity.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Update an existing activity in SQLite */
  private persistUpdate(activity: WorkflowActivity): void {
    if (!this.db) return;

    try {
      this.db
        .prepare(
          `UPDATE workflow_activities SET
            status = ?, notification_tier = ?, current_stage = ?, total_stages = ?, completed_stages = ?,
            progress_percent = ?, items_total = ?, items_processed = ?, started_at = ?,
            completed_at = ?, estimated_remaining_seconds = ?, error_message = ?,
            retry_count = ?, context = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          activity.status,
          activity.notification_tier,
          activity.current_stage,
          activity.total_stages,
          activity.completed_stages,
          activity.progress_percent,
          activity.items_total,
          activity.items_processed,
          activity.started_at,
          activity.completed_at,
          activity.estimated_remaining_seconds,
          activity.error_message,
          activity.retry_count,
          activity.context ? JSON.stringify(activity.context) : null,
          activity.updated_at,
          activity.id
        );
    } catch (error) {
      logger.error('ActivityRegistryService: failed to update activity', {
        id: activity.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Safely parse JSON, returning null on malformed data */
  private safeParseJson(json: string): Record<string, unknown> | null {
    try {
      return JSON.parse(json);
    } catch {
      logger.warn('ActivityRegistryService: malformed JSON in context column', {
        json,
      });
      return null;
    }
  }

  /** Convert a SQLite row to a WorkflowActivity */
  private rowToActivity(row: WorkflowActivityRow): WorkflowActivity {
    return {
      id: row.id,
      workflow_type: row.workflow_type as WorkflowType,
      status: row.status as ActivityStatus,
      title: row.title,
      notification_tier: (row.notification_tier as NotificationTier) || 'toast',
      current_stage: row.current_stage,
      total_stages: row.total_stages,
      completed_stages: row.completed_stages,
      progress_percent: row.progress_percent,
      items_total: row.items_total,
      items_processed: row.items_processed,
      started_at: row.started_at,
      completed_at: row.completed_at,
      estimated_remaining_seconds: row.estimated_remaining_seconds,
      error_message: row.error_message,
      retry_count: row.retry_count,
      context: row.context ? this.safeParseJson(row.context) : null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  /** Crash recovery: mark stale running/pending activities as failed */
  private recoverStaleActivities(): void {
    if (!this.db) return;

    try {
      const fiveMinAgo = new Date(
        Date.now() - STALE_THRESHOLD_MS
      ).toISOString();
      const result = this.db
        .prepare(
          `UPDATE workflow_activities
           SET status = 'failed',
               error_message = 'Interrupted by application restart',
               completed_at = datetime('now'),
               updated_at = datetime('now')
           WHERE status IN ('running', 'pending')
             AND (started_at < ? OR (started_at IS NULL AND created_at < ?))`
        )
        .run(fiveMinAgo, fiveMinAgo);

      if (result.changes > 0) {
        logger.info('ActivityRegistryService: recovered stale activities', {
          count: result.changes,
        });
      }
    } catch (error) {
      logger.error('ActivityRegistryService: crash recovery failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
