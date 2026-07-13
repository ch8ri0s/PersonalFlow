// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion IPC Handlers using Factory Pattern
 *
 * Handles all AI suggestion approval workflow operations.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SuggestionHandlerServices } from './suggestion-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import { type SuggestionQueryOptions } from '../../../repositories/AISuggestionRepository';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { JobChangeHintSuppressionRepository } from '../../../repositories/JobChangeHintSuppressionRepository';
import { TransactionManager } from '../../../services/kg/TransactionManager';
import { applyConfirmedConflict } from '../../services/linkedinCaptureReconcile';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';

let suggestionService: SuggestionApprovalService | null = null;

/** Minimal relation surface an employment-conflict apply needs. */
interface RelationCreator {
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
    source?: string;
  }): Promise<{ success: boolean; error?: string }>;
  queryRelations(options: {
    from_entity_id: string;
    relation_type: string;
  }): Promise<{ data?: Array<{ to_entity_id: string }> }>;
}

/**
 * Story 56.3 — apply a confirmed `employment_conflict` suggestion: create the
 * extracted ended historical works_at (the user chose it over the existing
 * overlapping value). Company was resolved when the conflict was queued, so its
 * id is in the payload.
 */
async function applyEmploymentConflict(
  payload: Record<string, unknown>,
  relationService: RelationCreator | null | undefined
): Promise<{ success: boolean; error?: string }> {
  const contactId = payload.contact_id;
  const companyId = payload.extracted_company_id;
  if (typeof contactId !== 'string' || typeof companyId !== 'string') {
    return {
      success: false,
      error:
        'employment_conflict payload missing contact_id / extracted_company_id',
    };
  }
  if (!relationService) {
    return { success: false, error: 'relationship service unavailable' };
  }
  // Idempotency (review P9): if the contact already has a works_at at this
  // company (e.g. a re-run created it, or the card was approved twice), don't
  // create a duplicate — approving the (stale) card is a no-op success.
  const existing = await relationService.queryRelations({
    from_entity_id: contactId,
    relation_type: 'works_at',
  });
  if ((existing.data ?? []).some((r) => r.to_entity_id === companyId)) {
    return { success: true };
  }
  const start = payload.period_start;
  const end = payload.period_end;
  const res = await relationService.createRelation({
    from: contactId,
    to: companyId,
    type: 'works_at',
    properties: {
      title: (payload.extracted_title as string) ?? '',
      start_date: typeof start === 'string' ? start : undefined,
      end_date: typeof end === 'string' ? end : undefined,
      is_current: false,
    },
    source: (payload.source as string) ?? 'linkedin_enrichment',
  });
  return { success: res.success, error: res.error };
}

/**
 * Initialize suggestion service lazily
 */
function getSuggestionService(
  services: SuggestionHandlerServices
): SuggestionApprovalService | null {
  if (!suggestionService && services.db && services.kgEntityService) {
    const db = services.db;
    suggestionService = new SuggestionApprovalService(db, {
      entityService: services.kgEntityService,
      relationshipService: services.kgRelationshipService ?? undefined,
      // Story 50.5: approving a `linkedin_field_conflict` suggestion
      // applies the confirmed value through the shared diff/apply
      // engine (works_at rotation + provenance) instead of the generic
      // create-entity path.
      fieldConflictApplier: (payload) =>
        applyConfirmedConflict(payload, {
          entityService: services.kgEntityService,
          relationService: services.kgRelationshipService,
          observationRepository: new ObservationRepository(db),
          transactionManager: new TransactionManager(db),
        }),
      // Story 50.6 patch: a confirmed field-conflict rotates works_at /
      // updates a contact scalar — broadcast kg:change so the renderer
      // refreshes, mirroring buildCaptureReconciler's post-apply broadcast.
      fieldConflictBroadcaster: (entityId) =>
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId,
        }),
      // Story 55.6: dismissing a `job_change` hint writes a permanent
      // `(contact_id, sender_domain)` suppression so the mismatch never nags
      // twice (parallel to the email blocklist, keyed on contact+domain).
      jobChangeHintSuppressionRepo: new JobChangeHintSuppressionRepository(db),
      // Story 56.3: approving an `employment_conflict` suggestion creates the
      // extracted historical works_at the user chose over the graph's existing
      // overlapping value.
      employmentConflictApplier: (payload) =>
        applyEmploymentConflict(payload, services.kgRelationshipService),
    });
  }
  return suggestionService;
}

const SERVICE_UNAVAILABLE_RESPONSE = {
  success: false,
  error: 'Suggestion service not available',
  code: 'SERVICE_UNAVAILABLE' as const,
};

export function registerSuggestionHandlers(
  factory: IPCHandlerFactory,
  services: SuggestionHandlerServices
): void {
  // Suggestion: List pending suggestions
  factory.register({
    channel: 'suggestion:list',
    schema: schemas.suggestion.list,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;

      const options: SuggestionQueryOptions = {
        status: params.status || 'pending',
        suggestionType: params.type,
        minConfidence: params.min_confidence,
        maxConfidence: params.max_confidence,
        limit: params.limit || 50,
        offset: params.offset || 0,
        orderBy: params.order_by || 'confidence',
        orderDirection: params.order_direction || 'DESC',
      };

      const result = await service.querySuggestions(options);
      logger.debug('suggestion:list result', {
        status: params.status,
        count: result.success ? (result.data?.length ?? 0) : 0,
        error: result.error,
      });
      return result;
    },
  });

  // Suggestion: Get single suggestion
  factory.register({
    channel: 'suggestion:get',
    schema: schemas.suggestion.get,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.getSuggestion(params.id);
    },
  });

  // Suggestion: Approve (creates entity)
  factory.register({
    channel: 'suggestion:approve',
    schema: schemas.suggestion.approve,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.approveSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Dismiss
  factory.register({
    channel: 'suggestion:dismiss',
    schema: schemas.suggestion.dismiss,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.dismissSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Defer
  factory.register({
    channel: 'suggestion:defer',
    schema: schemas.suggestion.defer,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.deferSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Bulk approve
  factory.register({
    channel: 'suggestion:bulkApprove',
    schema: schemas.suggestion.bulkApprove,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.bulkApprove(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Bulk dismiss
  factory.register({
    channel: 'suggestion:bulkDismiss',
    schema: schemas.suggestion.bulkDismiss,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params, _event, context) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.bulkDismiss(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Get counts by status
  factory.register({
    channel: 'suggestion:counts',
    schema: schemas.suggestion.counts,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.getSuggestionCounts();
    },
  });

  // Suggestion: Get audit history
  factory.register({
    channel: 'suggestion:auditHistory',
    schema: schemas.suggestion.auditHistory,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      return await service.getAuditHistory(params.id);
    },
  });

  // Suggestion: Check if email is blocked
  factory.register({
    channel: 'suggestion:isEmailBlocked',
    schema: schemas.suggestion.isEmailBlocked,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      const blocked = await service.isEmailBlocked(params.email);
      return { success: true, data: blocked };
    },
  });

  // Suggestion: Get blocked emails list
  factory.register({
    channel: 'suggestion:blockedEmails',
    schema: schemas.suggestion.blockedEmails,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async () => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      const emails = await service.getBlockedEmails();
      return { success: true, data: emails };
    },
  });

  // Suggestion: Remove email from blocklist
  factory.register({
    channel: 'suggestion:unblockEmail',
    schema: schemas.suggestion.unblockEmail,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      const service = getSuggestionService(services);
      if (!service) return SERVICE_UNAVAILABLE_RESPONSE;
      const removed = await service.removeFromBlocklist(params.email);
      return { success: true, data: removed };
    },
  });

  logger.info('Suggestion handlers registered with factory');
}
