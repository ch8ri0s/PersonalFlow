// SPDX-License-Identifier: EUPL-1.2
/**
 * Record timeline IPC handler (Story 11-3, replica M4).
 *
 * `kg:timeline:get` — merged, time-ordered events for one record. Thin: Zod at
 * the boundary, all logic in `RecordTimelineService`.
 */
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { TimelineHandlerServices } from './timeline-services.types';
import {
  TIMELINE_DEFAULT_LIMIT,
  TIMELINE_KINDS,
  TIMELINE_MAX_LIMIT,
} from '../../../services/kg/records/RecordTimelineService';

const GetTimelineSchema = z.object({
  entity_id: z.string().min(1),
  kinds: z.array(z.enum(TIMELINE_KINDS)).optional(),
  before_cursor: z.string().min(1).optional(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(TIMELINE_MAX_LIMIT)
    .default(TIMELINE_DEFAULT_LIMIT),
});

export function registerTimelineHandlers(
  factory: IPCHandlerFactory,
  services: TimelineHandlerServices
): void {
  factory.register({
    channel: 'kg:timeline:get',
    schema: GetTimelineSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: (params) => {
      const service = services.recordTimelineService;
      return Promise.resolve(
        service
          ? service.getTimeline(params)
          : {
              success: false as const,
              error: 'Timeline service not available',
              code: 'SERVICE_UNAVAILABLE' as const,
            }
      );
    },
  });
}
