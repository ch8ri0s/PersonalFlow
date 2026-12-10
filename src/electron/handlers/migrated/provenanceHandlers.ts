// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ProvenanceHandlerServices } from './provenance-services.types';

export function registerProvenanceHandlers(
  factory: IPCHandlerFactory,
  services: ProvenanceHandlerServices
): void {
  factory.register({
    channel: 'kg:provenance:getByEntity',
    schema: z.object({ entity_id: z.string().uuid() }),
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: {
      service: () => services.kgProvenanceService,
      error: 'Provenance service not available',
    },
    handler: async (params, _event, _context, kgProvenanceService) => {
      return await kgProvenanceService.getByEntity(params.entity_id);
    },
  });
}
