// SPDX-License-Identifier: EUPL-1.2
/**
 * Sync Conflict IPC Handlers (Story 53.2, Task 6).
 *
 * Thin handlers (MEMORY.md: thin IPC handlers) -- all logic lives in
 * `SyncConflictRepository` / `ConflictResolutionService`. Two channels:
 * list the open conflicts (Review Inbox feed) and apply a per-field
 * resolution to one of them.
 */
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SyncConflictHandlerServices } from './sync-conflict-services.types';

const ListOpenConflictsSchema = z.object({
  source: z.string().min(1).optional(),
});

const ApplyResolutionSchema = z.object({
  conflict_id: z.string().min(1),
  per_field_choices: z.record(z.string(), z.enum(['local', 'remote'])),
});

export function registerSyncConflictHandlers(
  factory: IPCHandlerFactory,
  services: SyncConflictHandlerServices
): void {
  factory.register({
    channel: 'kg:sync:conflict:listOpen',
    schema: ListOpenConflictsSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      if (!services.syncConflictRepository) {
        return {
          success: false,
          error: 'Sync conflict service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      try {
        const conflicts = services.syncConflictRepository.listOpen(
          params.source ? { source: params.source } : undefined
        );
        return { success: true, data: conflicts };
      } catch (error) {
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to list open sync conflicts',
        };
      }
    },
  });

  factory.register({
    channel: 'kg:sync:conflict:resolve',
    schema: ApplyResolutionSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      if (!services.conflictResolutionService) {
        return {
          success: false,
          error: 'Conflict resolution service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      try {
        const result = services.conflictResolutionService.applyResolution(
          params.conflict_id,
          { perFieldChoices: params.per_field_choices }
        );
        return { success: true, data: result };
      } catch (error) {
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to resolve sync conflict',
        };
      }
    },
  });
}
