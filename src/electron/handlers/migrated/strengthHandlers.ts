// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { StrengthHandlerServices } from './strength-services.types';

const ContactIdSchema = z.object({ contact_id: z.string().min(1) });
const ListSchema = z.object({
  contact_ids: z.array(z.string().min(1)).max(5000).optional(),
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
  const requiresRelationshipScoreService = {
    service: () => services.relationshipScoreService,
    error: 'Relationship score service not available',
  };

  factory.register({
    channel: 'kg:strength:get',
    schema: ContactIdSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    requires: requiresRelationshipScoreService,
    handler: (params, _event, _context, svc) =>
      Promise.resolve(svc.get(params.contact_id)),
  });

  factory.register({
    channel: 'kg:strength:recompute',
    schema: ContactIdSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresRelationshipScoreService,
    handler: (params, _event, _context, svc) =>
      Promise.resolve(svc.recompute(params.contact_id)),
  });

  factory.register({
    channel: 'kg:strength:list',
    schema: ListSchema,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    requires: requiresRelationshipScoreService,
    handler: (params, _event, _context, svc) =>
      Promise.resolve(svc.list(params.contact_ids)),
  });
}
