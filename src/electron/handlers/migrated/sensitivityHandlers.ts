// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SensitivityHandlerServices } from './sensitivity-services.types';

/** Upper bound for one `kg:sensitivity:getMany` batch (visible list rows). */
export const MAX_SENSITIVITY_BATCH = 500;

const EntityIdSchema = z.object({ entity_id: z.string().min(1) }).strict();
const SetSchema = z
  .object({ entity_id: z.string().min(1), sensitive: z.boolean() })
  .strict();
const GetManySchema = z
  .object({
    entity_ids: z.array(z.string().min(1)).max(MAX_SENSITIVITY_BATCH),
  })
  .strict();

/**
 * Story 72.1 (AD-22): `kg:sensitivity:*` — the "Keep private from AI
 * assistants" flag on a Contact or Company. These renderer channels are the
 * ONLY write path for the flag; no Agent Surface tool or ledger may reach it
 * (pinned by `tests/unit/architecture/sensitivity-single-writer.test.ts`).
 * The service emits through the GraphChangePort, so the views refresh via
 * `kg:change` without any broadcast here.
 */
export function registerSensitivityHandlers(
  factory: IPCHandlerFactory,
  services: SensitivityHandlerServices
): void {
  const requiresSensitivityService = {
    service: () => services.entitySensitivityService,
    error: 'Entity sensitivity service not available',
  };

  factory.register({
    channel: 'kg:sensitivity:get',
    schema: EntityIdSchema,
    rateLimit: { maxRequests: 240, windowMs: 60000 },
    requires: requiresSensitivityService,
    handler: (params, _event, _context, svc) =>
      svc.getSensitivity(params.entity_id),
  });

  factory.register({
    channel: 'kg:sensitivity:set',
    schema: SetSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresSensitivityService,
    handler: (params, _event, _context, svc) =>
      svc.setSensitive({
        entity_id: params.entity_id,
        sensitive: params.sensitive,
      }),
  });

  factory.register({
    channel: 'kg:sensitivity:getMany',
    schema: GetManySchema,
    rateLimit: { maxRequests: 240, windowMs: 60000 },
    requires: requiresSensitivityService,
    handler: (params, _event, _context, svc) =>
      svc.getSensitiveIds(params.entity_ids),
  });
}
