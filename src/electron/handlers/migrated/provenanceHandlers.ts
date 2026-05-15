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
    handler: async (params) => {
      if (!services.kgProvenanceService) {
        return {
          success: false,
          error: 'Provenance service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await services.kgProvenanceService.getByEntity(params.entity_id);
    },
  });
}
