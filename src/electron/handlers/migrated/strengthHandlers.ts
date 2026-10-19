// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { StrengthHandlerServices } from './strength-services.types';

const ContactIdSchema = z.object({ contact_id: z.string().min(1) });
const ListSchema = z.object({
  contact_ids: z.array(z.string().min(1)).max(5000).optional(),
});

const unavailable = () => ({
  success: false as const,
  error: 'Relationship score service not available',
  code: 'SERVICE_UNAVAILABLE' as const,
});

/**
 * Story 11.2: `kg:strength:*` (replica/architecture.md, Record page). Reads the
 * derived `relationship_scores` satellite; `recompute` refreshes one contact now.
 * `list` is the batch read behind the contacts-table Strength column.
 */
export function registerStrengthHandlers(
  factory: IPCHandlerFactory,
  services: StrengthHandlerServices
): void {
  factory.register({
    channel: 'kg:strength:get',
    schema: ContactIdSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: (params) => {
      const svc = services.relationshipScoreService;
      return Promise.resolve(svc ? svc.get(params.contact_id) : unavailable());
    },
  });

  factory.register({
    channel: 'kg:strength:recompute',
    schema: ContactIdSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: (params) => {
      const svc = services.relationshipScoreService;
      return Promise.resolve(
        svc ? svc.recompute(params.contact_id) : unavailable()
      );
    },
  });

  factory.register({
    channel: 'kg:strength:list',
    schema: ListSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: (params) => {
      const svc = services.relationshipScoreService;
      return Promise.resolve(
        svc ? svc.list(params.contact_ids) : unavailable()
      );
    },
  });
}
