// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion IPC Handlers using Factory Pattern
 *
 * Handles all AI suggestion approval workflow operations.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { randomUUID } from 'node:crypto';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SuggestionHandlerServices } from './suggestion-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import { type SuggestionQueryOptions } from '../../../repositories/AISuggestionRepository';
import {
  ObservationRepository,
  type ObservationCreateData,
} from '../../../repositories/ObservationRepository';
import { JobChangeHintSuppressionRepository } from '../../../repositories/JobChangeHintSuppressionRepository';
import { TransactionManager } from '../../../services/kg/TransactionManager';
import { CompanyRelationManager } from '../../../services/kg/workflows/contactRelation/company/CompanyRelationManager';
import { TagNormalizationService } from '../../../services/kg/workflows/TagNormalizationService';
import { KgContactEmailResolver } from '../../../services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import type { SuggestionApprovalDependencies } from '../../../services/kg/workflows/suggestionApproval/SuggestionApproval.types';
import {
  normalizeExperienceDate,
  toStorableDate,
  coarsenStoredDate,
} from '../../../services/kg/intelligence/linkedin/experienceDateNormalizer';
import {
  periodsOverlap,
  samePeriod,
  periodContains,
  type Period,
} from '../../../services/kg/intelligence/linkedin/employmentOverlap';
import { applyConfirmedConflict } from '../../services/linkedinCaptureReconcile';
import { applyDmaJobChange } from '../../services/linkedinDmaJobChangeApply';
import { createProposalMergeApplier } from '../../services/proposalMergeApply';

let suggestionService: SuggestionApprovalService | null = null;

/** Narrow relation-query surface the employment-conflict idempotency check needs. */
interface RelationQuerier {
  queryRelations(options: {
    from_entity_id: string;
    relation_type: string;
    includeEnded?: boolean;
  }): Promise<{
    data?: Array<{
      to_entity_id: string;
      properties?: Record<string, unknown> | null;
      // valid_to COLUMN — the real tenure end of a stint rotated away by
      // endRelation (its properties JSON carries no end_date).
      valid_to?: Date | string | null;
    }>;
  }>;
}

/** Narrow works_at writer surface — the canonical CompanyRelationManager method. */
interface WorksAtWriter {
  createWorksAtRelation(
    contact: { id: string },
    company: { id: string },
    options: {
      jobTitle?: string;
      startDate?: string | null;
      endDate?: string;
      isCurrent?: boolean;
      source?: string;
      confidence?: number;
      userId?: string;
    }
  ): Promise<{ id?: string } | null>;
}

interface EmploymentConflictApplyDeps {
  companyRelationManager: WorksAtWriter | null | undefined;
  relationService: RelationQuerier | null | undefined;
  observationRepo: { create(observation: ObservationCreateData): void };
}

const CAREER_BACKFILL_OBSERVATION_TYPE = 'career_history_backfilled';
const CAREER_BACKFILL_OBSERVATION_CATEGORY = 'integration';

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** Normalize a `valid_to` COLUMN value (Date | ISO string | null) to a plain
 *  `YYYY-MM-DD` string for period comparison; undefined when unset. */
function validToColumnToString(
  validTo: Date | string | null | undefined
): string | undefined {
  if (validTo == null) return undefined;
  if (validTo instanceof Date) return validTo.toISOString().slice(0, 10);
  return validTo;
}

/**
 * Same-company dedupe test used by the backfill's classifier (overlap OR equal
 * OR contains, either direction), so the accept path and the backfill agree on
 * what "the same stint" means (review) — a genuinely different-period stint at
 * the same company is NOT matched and still gets created.
 */
function periodsMatch(candidate: Period, existing: Period): boolean {
  return (
    periodsOverlap(candidate, existing) ||
    samePeriod(candidate, existing) ||
    periodContains(existing, candidate) ||
    periodContains(candidate, existing)
  );
}

/** Write the AC3 provenance observation the backfill writes, on the accept path. */
function writeConflictProvenance(
  observationRepo: { create(observation: ObservationCreateData): void },
  contactId: string,
  companyId: string,
  payload: Record<string, unknown>
): void {
  const companyName = stringOrUndefined(payload.extracted_company_name);
  const title = stringOrUndefined(payload.extracted_title);
  observationRepo.create({
    id: randomUUID(),
    entity_id: contactId,
    observation_type: CAREER_BACKFILL_OBSERVATION_TYPE,
    category: CAREER_BACKFILL_OBSERVATION_CATEGORY,
    content: `career_history backfilled: ${companyName ?? companyId}${
      title ? ` — ${title}` : ''
    }`,
    properties: {
      company_id: companyId,
      company_name: companyName ?? null,
      title: title ?? null,
      start_date: normalizeExperienceDate(
        stringOrUndefined(payload.period_start)
      ),
      end_date: normalizeExperienceDate(stringOrUndefined(payload.period_end)),
    },
    confidence:
      typeof payload.confidence === 'number' ? payload.confidence : 0.5,
    source: stringOrUndefined(payload.source) ?? 'linkedin_enrichment',
  });
}

/**
 * Story 56.3 — apply a confirmed `employment_conflict` suggestion: create the
 * extracted ended historical works_at (the user chose it over the existing
 * overlapping value) through the CANONICAL CompanyRelationManager writer. This
 * gives full-day date padding (the validator rejects "2020"/"2020-06"),
 * close-previous semantics, relation-level provenance (D2/D3), AND an AC3
 * provenance observation — the raw `createRelation` path skipped all of these.
 * Company was resolved when the conflict was queued, so its id is in the payload.
 */
export async function applyEmploymentConflict(
  payload: Record<string, unknown>,
  deps: EmploymentConflictApplyDeps
): Promise<{ success: boolean; error?: string }> {
  const contactId =
    stringOrUndefined(payload.contact_id) ??
    stringOrUndefined(payload.entity_id);
  const companyId = stringOrUndefined(payload.extracted_company_id);
  if (!contactId || !companyId) {
    return {
      success: false,
      error:
        'employment_conflict payload missing contact_id / extracted_company_id',
    };
  }
  const { companyRelationManager, relationService, observationRepo } = deps;
  if (!companyRelationManager || !relationService) {
    return { success: false, error: 'relationship service unavailable' };
  }

  const startNorm = normalizeExperienceDate(
    stringOrUndefined(payload.period_start)
  );
  const endNorm = normalizeExperienceDate(
    stringOrUndefined(payload.period_end)
  );
  const candidatePeriod: Period = { start: startNorm, end: endNorm };

  // Idempotency (review P9 + period): a works_at at this company whose period
  // overlaps/equals the extracted one is the same stint → approving a stale card
  // is a no-op success. Company-ONLY matching would silently swallow a genuine
  // second stint at the same company, so the period must match too.
  const existing = await relationService.queryRelations({
    from_entity_id: contactId,
    relation_type: 'works_at',
    // Include stints rotated away by endRelation (is_current column 0) so
    // approving a conflict card does not create a duplicate of an ended stint.
    includeEnded: true,
  });
  const duplicate = (existing.data ?? []).some((r) => {
    if (r.to_entity_id !== companyId) return false;
    const props = r.properties ?? {};
    // Effective end = JSON end_date, else the valid_to COLUMN (a stint ended via
    // endRelation has no properties.end_date — its real end lives only there).
    // Without this, a rotated-away stint reads as open-ended and a genuine
    // second stint at the same company is wrongly matched as a duplicate.
    const end =
      stringOrUndefined(props.end_date) ?? validToColumnToString(r.valid_to);
    const period: Period = {
      start: coarsenStoredDate(stringOrUndefined(props.start_date), 'start'),
      end: coarsenStoredDate(end, 'end'),
    };
    return periodsMatch(candidatePeriod, period);
  });
  if (duplicate) return { success: true };

  try {
    const created = await companyRelationManager.createWorksAtRelation(
      { id: contactId },
      { id: companyId },
      {
        jobTitle: stringOrUndefined(payload.extracted_title),
        startDate: toStorableDate(startNorm, 'start'),
        endDate: toStorableDate(endNorm, 'end') ?? undefined,
        isCurrent: false,
        source: stringOrUndefined(payload.source) ?? 'linkedin_enrichment',
        confidence:
          typeof payload.confidence === 'number'
            ? payload.confidence
            : undefined,
      }
    );
    if (!created) {
      return { success: false, error: 'failed to create works_at relation' };
    }
    writeConflictProvenance(observationRepo, contactId, companyId, payload);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : 'failed to create works_at relation',
    };
  }
}

/** Story 77.4: the email-ownership reads an add-contact approval needs. */
function emailOwnershipFor(
  services: SuggestionHandlerServices
): SuggestionApprovalDependencies['emailOwnership'] {
  const search = services.kgSearchService;
  const relations = services.kgRelationshipService;
  if (!search || !relations) return undefined;
  const resolver = new KgContactEmailResolver(search, relations);
  return {
    resolveContactIdByEmail: (address) =>
      resolver.resolveContactIdByEmail(address),
    findByEmail: (address) => search.findByEmail(address),
  };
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
      // AD-28 (Story 80.3): suggestion writes and confirmed conflict
      // approvals announce themselves through the composition root's port.
      graphChangePort: services.graphChangePort ?? undefined,
      // Story 59.3: approving a LinkedIn-DMA job-change suggestion (standalone
      // or coalesced into a 55.6 hint) applies the observed company/position
      // through the SAME shared diff/apply engine as the field-conflict
      // applier above — works_at rotation + provenance stamped
      // `source: 'linkedin_dma'`.
      linkedInDmaJobChangeApplier: (payload) =>
        applyDmaJobChange(payload, {
          entityService: services.kgEntityService,
          relationService: services.kgRelationshipService,
          observationRepository: new ObservationRepository(db),
          transactionManager: new TransactionManager(db),
        }),
      // Story 55.6: dismissing a `job_change` hint writes a permanent
      // `(contact_id, sender_domain)` suppression so the mismatch never nags
      // twice (parallel to the email blocklist, keyed on contact+domain).
      jobChangeHintSuppressionRepo: new JobChangeHintSuppressionRepository(db),
      // Story 56.3: approving an `employment_conflict` suggestion creates the
      // extracted historical works_at the user chose over the graph's existing
      // overlapping value — through the canonical CompanyRelationManager writer
      // (date padding + close-previous + provenance), plus an AC3 observation.
      employmentConflictApplier: (payload) =>
        applyEmploymentConflict(payload, {
          companyRelationManager: new CompanyRelationManager({
            entityService: services.kgEntityService,
            relationshipService: services.kgRelationshipService,
            // Not used on the accept path: the company is already resolved
            // (its id is in the payload), so no name search runs.
            searchService: undefined,
            transactionManager: new TransactionManager(db),
          }),
          relationService: services.kgRelationshipService,
          observationRepo: new ObservationRepository(db),
        }),
      // Story 77.2: an agent proposal's inferred company is looked up (by
      // domain, then name) before approval creates one.
      companySearch: services.kgSearchService ?? undefined,
      // Story 77.4: an approved add-contact proposal's tags are normalised
      // into Tag entities, and its note written, in the approval
      // transaction.
      tagNormalizer: services.kgRelationshipService
        ? new TagNormalizationService(
            db,
            services.kgEntityService,
            services.kgRelationshipService
          )
        : undefined,
      noteWriter: services.kgContactWorkflowService ?? undefined,
      // Story 77.4: every proposed email's owner is re-checked at approval.
      emailOwnership: emailOwnershipFor(services),
      // Story 77.2: "Merge into existing" applies the ticked proposed fields
      // onto the flagged contact — name / company through the SAME shared
      // diff/apply engine, the email through the email-ownership path.
      proposalMergeApplier: services.kgSearchService
        ? createProposalMergeApplier({
            entityService: services.kgEntityService,
            relationService: services.kgRelationshipService,
            observationRepository: new ObservationRepository(db),
            transactionManager: new TransactionManager(db),
            searchService: services.kgSearchService,
          })
        : undefined,
    });
  }
  return suggestionService;
}

export function registerSuggestionHandlers(
  factory: IPCHandlerFactory,
  services: SuggestionHandlerServices
): void {
  const requiresSuggestionService = {
    service: () => getSuggestionService(services),
    error: 'Suggestion service not available',
  };

  // Suggestion: List pending suggestions
  factory.register({
    channel: 'suggestion:list',
    schema: schemas.suggestion.list,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, _context, service) => {
      const options: SuggestionQueryOptions = {
        status: params.status || 'pending',
        suggestionType: params.type,
        minConfidence: params.min_confidence,
        maxConfidence: params.max_confidence,
        sourceContextPrefix: params.source_context_prefix,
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
    requires: requiresSuggestionService,
    handler: async (params, _event, _context, service) => {
      return await service.getSuggestion(params.id);
    },
  });

  // Suggestion: Approve (creates entity)
  factory.register({
    channel: 'suggestion:approve',
    schema: schemas.suggestion.approve,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
      return await service.approveSuggestion(
        params.id,
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Merge a flagged contact proposal into its existing contact
  // (Story 77.2). Console only — no agent tool reaches this channel.
  factory.register({
    channel: 'suggestion:mergeIntoExisting',
    schema: schemas.suggestion.mergeIntoExisting,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
      return await service.mergeIntoExisting(
        {
          suggestion_id: params.suggestion_id,
          target_entity_id: params.target_entity_id,
          fields: params.fields,
        },
        context.userId || 'system'
      );
    },
  });

  // Suggestion: Dismiss
  factory.register({
    channel: 'suggestion:dismiss',
    schema: schemas.suggestion.dismiss,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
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
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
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
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
      return await service.bulkApprove(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Bulk dismiss
  factory.register({
    channel: 'suggestion:bulkDismiss',
    schema: schemas.suggestion.bulkDismiss,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, context, service) => {
      return await service.bulkDismiss(params.ids, context.userId || 'system');
    },
  });

  // Suggestion: Get counts by status
  factory.register({
    channel: 'suggestion:counts',
    schema: schemas.suggestion.counts,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (_params, _event, _context, service) => {
      return await service.getSuggestionCounts();
    },
  });

  // Suggestion: Get audit history
  factory.register({
    channel: 'suggestion:auditHistory',
    schema: schemas.suggestion.auditHistory,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, _context, service) => {
      return await service.getAuditHistory(params.id);
    },
  });

  // Suggestion: Check if email is blocked
  factory.register({
    channel: 'suggestion:isEmailBlocked',
    schema: schemas.suggestion.isEmailBlocked,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, _context, service) => {
      const blocked = await service.isEmailBlocked(params.email);
      return { success: true, data: blocked };
    },
  });

  // Suggestion: Get blocked emails list
  factory.register({
    channel: 'suggestion:blockedEmails',
    schema: schemas.suggestion.blockedEmails,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (_params, _event, _context, service) => {
      const emails = await service.getBlockedEmails();
      return { success: true, data: emails };
    },
  });

  // Suggestion: Remove email from blocklist
  factory.register({
    channel: 'suggestion:unblockEmail',
    schema: schemas.suggestion.unblockEmail,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSuggestionService,
    handler: async (params, _event, _context, service) => {
      const removed = await service.removeFromBlocklist(params.email);
      return { success: true, data: removed };
    },
  });

  logger.info('Suggestion handlers registered with factory');
}
