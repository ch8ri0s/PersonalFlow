// SPDX-License-Identifier: EUPL-1.2
/**
 * Task IPC handlers (M9). Thin: parse, delegate to TaskService, wrap in
 * ServiceResult, broadcast `kg:change` on mutations (AD-16).
 *
 * `kg:task:parseDue` is pure and local: it turns "tomorrow 14:30" into a due
 * instant using the caller's `now` and time zone. No service is involved.
 */
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { TaskHandlerServices } from './task-services.types';
import { parseDue } from '../../../services/kg/tasks/parseDue';
import { MAX_TASK_CONTENT_LENGTH } from '../../../services/kg/tasks/TaskService';
import { ServiceError, ValidationError } from '../../../utils/errors';
import { NOOP_GRAPH_CHANGE_PORT } from '../../../services/kg/graphChange';

const timestamp = z.number().int().nonnegative();
const recordIds = z.array(z.string().min(1)).max(50);

const CreateSchema = z.object({
  content: z.string().min(1).max(MAX_TASK_CONTENT_LENGTH),
  due_at: timestamp.nullable().optional(),
  due_has_time: z.boolean().optional(),
  reminder_at: timestamp.nullable().optional(),
  record_ids: recordIds.default([]),
});

const UpdateSchema = z.object({
  id: z.string().min(1),
  patch: z.object({
    content: z.string().min(1).max(MAX_TASK_CONTENT_LENGTH).optional(),
    due_at: timestamp.nullable().optional(),
    due_has_time: z.boolean().optional(),
    reminder_at: timestamp.nullable().optional(),
    completed: z.boolean().optional(),
    record_ids: recordIds.optional(),
  }),
});

const DeleteSchema = z.object({ id: z.string().min(1) });

const ListSchema = z.object({
  bucket: z.enum(['overdue', 'today', 'upcoming', 'none']).optional(),
  record_id: z.string().min(1).optional(),
  include_completed: z.boolean().optional(),
  now: timestamp.optional(),
  tz: z.string().min(1).max(100).optional(),
});

const ParseDueSchema = z.object({
  text: z.string().max(200),
  now: z.number().int(),
  tz: z.string().min(1).max(100),
});

const UNAVAILABLE = {
  success: false as const,
  error: 'Task service not available',
  code: 'SERVICE_UNAVAILABLE' as const,
};

function failure(error: unknown) {
  const message =
    error instanceof Error ? error.message : 'Task operation failed';
  if (error instanceof ValidationError) {
    return {
      success: false as const,
      error: message,
      code: 'VALIDATION_ERROR',
    };
  }
  if (error instanceof ServiceError && error.code) {
    return { success: false as const, error: message, code: error.code };
  }
  return { success: false as const, error: message };
}

export function registerTaskHandlers(
  factory: IPCHandlerFactory,
  services: TaskHandlerServices
): void {
  const service = services.taskService;
  const changes = services.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
  const tasksChanged = () => {
    try {
      services.onTasksChanged?.();
    } catch {
      // A reminder-scheduler problem must never fail the user's mutation.
    }
  };

  factory.register({
    channel: 'kg:task:create',
    schema: CreateSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: async (params) => {
      if (!service) return UNAVAILABLE;
      try {
        const task = await service.create(params);
        changes.emit({
          entity_type: 'task',
          operation: 'created',
          entity_ids: [task.id],
        });
        tasksChanged();
        return { success: true, data: task };
      } catch (error) {
        return failure(error);
      }
    },
  });

  factory.register({
    channel: 'kg:task:update',
    schema: UpdateSchema,
    rateLimit: { maxRequests: 240, windowMs: 60000 },
    handler: async (params) => {
      if (!service) return UNAVAILABLE;
      try {
        const task = await service.update(params);
        changes.emit({
          entity_type: 'task',
          operation: 'updated',
          entity_ids: [task.id],
        });
        tasksChanged();
        return { success: true, data: task };
      } catch (error) {
        return failure(error);
      }
    },
  });

  factory.register({
    channel: 'kg:task:delete',
    schema: DeleteSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: async (params) => {
      if (!service) return UNAVAILABLE;
      try {
        await service.delete(params.id);
        changes.emit({
          entity_type: 'task',
          operation: 'deleted',
          entity_ids: [params.id],
        });
        tasksChanged();
        return { success: true, data: { deleted: true } };
      } catch (error) {
        return failure(error);
      }
    },
  });

  factory.register({
    channel: 'kg:task:list',
    schema: ListSchema,
    rateLimit: { maxRequests: 600, windowMs: 60000 },
    handler: async (params) => {
      if (!service) return UNAVAILABLE;
      try {
        return { success: true, data: await service.list(params) };
      } catch (error) {
        return failure(error);
      }
    },
  });

  factory.register({
    channel: 'kg:task:parseDue',
    schema: ParseDueSchema,
    rateLimit: { maxRequests: 600, windowMs: 60000 },
    handler: (params) =>
      Promise.resolve({
        success: true as const,
        data: parseDue({ text: params.text, now: params.now, tz: params.tz }),
      }),
  });
}
