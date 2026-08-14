// SPDX-License-Identifier: EUPL-1.2
/**
 * Inferred-connection IPC handlers (factory pattern, Zod-validated).
 *
 * Slice 1 — co-attendance. Three channels under the existing `kg:relation:`
 * prefix (already preload- and security-allowed via `kg:`):
 *   - kg:relation:inferConnections  (read, ephemeral — no writes)
 *   - kg:relation:promoteInferred   (write — creates a met_at relation + audit)
 *   - kg:relation:dismissInferred   (write — suppresses the pair + audit)
 *
 * Handlers stay thin: validate at the seam, forward to
 * RelationshipInferenceService, return its ServiceResult verbatim.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { RelationInferenceHandlerServices } from './relation-inference-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

const SERVICE_UNAVAILABLE = {
  success: false as const,
  error: 'Relationship inference service not available',
  code: 'SERVICE_UNAVAILABLE' as const,
};

export function registerRelationInferenceHandlers(
  factory: IPCHandlerFactory,
  services: RelationInferenceHandlerServices
): void {
  // Read — infer connections for a focal contact (ephemeral, no writes)
  factory.register({
    channel: 'kg:relation:inferConnections',
    schema: schemas.relation.inferConnections,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    handler: async (params) => {
      const service = services.kgRelationshipInferenceService;
      if (!service) return SERVICE_UNAVAILABLE;
      return service.inferConnections({
        contact_id: params.contact_id,
        size_cap: params.size_cap,
        floor: params.floor,
        half_life_months: params.half_life_months,
      });
    },
  });

  // Promote — turn an inferred connection into a real met_at relation
  factory.register({
    channel: 'kg:relation:promoteInferred',
    schema: schemas.relation.promoteInferred,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = services.kgRelationshipInferenceService;
      if (!service) return SERVICE_UNAVAILABLE;
      logger.debug('Promoting inferred connection', {
        signal_type: params.signal_type,
      });
      return service.promoteInferred(
        {
          from_entity_id: params.from_entity_id,
          to_entity_id: params.to_entity_id,
          signal_type: params.signal_type,
          confidence: params.confidence,
          evidence: params.evidence,
        },
        context?.userId
      );
    },
  });

  // Dismiss — suppress an inferred connection on the focal contact
  factory.register({
    channel: 'kg:relation:dismissInferred',
    schema: schemas.relation.dismissInferred,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = services.kgRelationshipInferenceService;
      if (!service) return SERVICE_UNAVAILABLE;
      logger.debug('Dismissing inferred connection', {
        signal_type: params.signal_type,
      });
      return service.dismissInferred(
        {
          from_entity_id: params.from_entity_id,
          to_entity_id: params.to_entity_id,
          signal_type: params.signal_type,
        },
        context?.userId
      );
    },
  });
}
