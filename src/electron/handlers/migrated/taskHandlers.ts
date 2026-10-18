// SPDX-License-Identifier: EUPL-1.2
/**
 * Task IPC handlers (M9). Thin: parse, delegate, wrap in ServiceResult.
 *
 * `kg:task:parseDue` is pure and local: it turns "tomorrow 14:30" into a due
 * instant using the caller's `now` and time zone. No service is involved.
 */
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { TaskHandlerServices } from './task-services.types';
import { parseDue } from '../../../services/kg/tasks/parseDue';

const ParseDueSchema = z.object({
  text: z.string().max(200),
  now: z.number().int(),
  tz: z.string().min(1).max(100),
});

export function registerTaskHandlers(
  factory: IPCHandlerFactory,
  _services: TaskHandlerServices
): void {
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
