// SPDX-License-Identifier: EUPL-1.2
/**
 * Task IPC Operations (M9)
 *
 * Type definitions for `kg:task:*` channels handled by
 * `src/electron/handlers/migrated/taskHandlers.ts`.
 *
 * Channel pattern: kg:task:${methodName}
 */

import type { ServiceResult } from '../createIPCClient';

export interface ParsedDue {
  /** UTC ms. Date-only dues are local midnight in the supplied zone. */
  dueAt: number;
  dueHasTime: boolean;
}

export type TaskBucket = 'overdue' | 'today' | 'upcoming' | 'none';

export interface Task {
  id: string;
  content: string;
  /** UTC ms; null when the task has no due date. */
  dueAt: number | null;
  dueHasTime: boolean;
  /** UTC ms; null while the task is open. */
  completedAt: number | null;
  reminderAt: number | null;
  /** Contacts and companies this task is for. */
  recordIds: string[];
  /** Calendar-day bucket computed by the main process at read time. */
  bucket: TaskBucket;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateTaskParams {
  content: string;
  dueAt?: number | null;
  dueHasTime?: boolean;
  reminderAt?: number | null;
  recordIds?: string[];
}

export interface TaskPatch {
  content?: string;
  dueAt?: number | null;
  dueHasTime?: boolean;
  reminderAt?: number | null;
  /** true completes now, false reopens. */
  completed?: boolean;
  /** Replaces the linked records. */
  recordIds?: string[];
}

export interface ListTasksParams {
  bucket?: TaskBucket;
  recordId?: string;
  includeCompleted?: boolean;
  /** UTC ms; the main process uses its own clock when omitted. */
  now?: number;
  tz?: string;
}

export interface TaskOperations {
  /**
   * Channel: kg:task:create
   */
  create: (params: CreateTaskParams) => Promise<ServiceResult<Task>>;

  /**
   * Channel: kg:task:update
   */
  update: (params: {
    id: string;
    patch: TaskPatch;
  }) => Promise<ServiceResult<Task>>;

  /**
   * Channel: kg:task:delete
   */
  delete: (params: {
    id: string;
  }) => Promise<ServiceResult<{ deleted: boolean }>>;

  /**
   * Channel: kg:task:list
   */
  list: (params?: ListTasksParams) => Promise<ServiceResult<Task[]>>;

  /**
   * Channel: kg:task:parseDue
   * Pure local natural-language date parse. `data` is null when not understood.
   */
  parseDue: (params: {
    text: string;
    now: number;
    tz: string;
  }) => Promise<ServiceResult<ParsedDue | null>>;
}
