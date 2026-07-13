// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion workflow sub-service — owns the human-in-the-loop status
 * transitions (`approveSuggestion` / `dismissSuggestion` /
 * `deferSuggestion`) and their bulk counterparts.
 *
 * Phase 2.9 split. Composes:
 *  - `AISuggestionRepository` for status flips + audit row writes
 *  - `entityService` (injected) for Contact/Company/Email entity
 *    creation on approval
 *  - `relationshipService` (injected, optional) for `has_email` /
 *    `works_at` relationships on approval
 *  - `SuggestionBlocklistService` for the `dismiss` / `bulkDismiss`
 *    email-blocklisting side-effect
 *  - Pure-function helpers (`extractCompanyInfo`,
 *    `extractEmailFromPayload`, `mapSuggestionTypeToEntityType`)
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type {
  AISuggestion,
  AISuggestionRepository,
} from '../../../../repositories/AISuggestionRepository';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  ApprovalResult,
  BulkOperationResult,
  FieldConflictApplier,
  FieldConflictBroadcaster,
  SuggestionApprovalDependencies,
} from './SuggestionApproval.types';
import {
  extractCompanyInfo,
  extractEmailFromPayload,
  mapSuggestionTypeToEntityType,
} from './SuggestionApprovalHelpers';
import type { SuggestionBlocklistService } from './SuggestionBlocklistService';

import {
  isTagLinkSuggestion,
  isLinkedInFieldConflictSuggestion,
  isJobChangeHintSuggestion,
  type TagLinkApprovalPayload,
  type JobChangeHintApprovalPayload,
} from './suggestionApprovalGuards';

const SERVICE_NAME = 'SuggestionApprovalService';

export class SuggestionWorkflowService {
  private readonly entityService: SuggestionApprovalDependencies['entityService'];
  private readonly relationshipService?: SuggestionApprovalDependencies['relationshipService'];
  private readonly fieldConflictApplier?: FieldConflictApplier;
  private readonly fieldConflictBroadcaster?: FieldConflictBroadcaster;
  private readonly jobChangeHintSuppressionRepo?: SuggestionApprovalDependencies['jobChangeHintSuppressionRepo'];

  constructor(
    private readonly db: IDatabaseAccess | undefined,
    private readonly suggestionRepo: AISuggestionRepository,
    private readonly blocklist: SuggestionBlocklistService,
    dependencies: SuggestionApprovalDependencies
  ) {
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
    this.fieldConflictApplier = dependencies.fieldConflictApplier;
    this.fieldConflictBroadcaster = dependencies.fieldConflictBroadcaster;
    this.jobChangeHintSuppressionRepo =
      dependencies.jobChangeHintSuppressionRepo;
  }

  /**
   * Approve a suggestion and create the entity
   */
  async approveSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<ApprovalResult>> {
    return safeExecute(
      async () => {
        const suggestion =
          await this.suggestionRepo.findByIdAsEntity(suggestionId);
        if (!suggestion) {
          throw new Error(`Suggestion not found: ${suggestionId}`);
        }

        if (
          suggestion.status !== 'pending' &&
          suggestion.status !== 'deferred'
        ) {
          throw new Error(`Suggestion already processed: ${suggestion.status}`);
        }

        // Wrap all mutations in a transaction to prevent partial data on failure.
        // The IDatabaseAccess transaction methods are synchronous (return `void`)
        // — the legacy code had `await` keywords here as a defensive idiom; they
        // were no-ops and Sonar flagged them on this PR's new code surface.
        this.db?.beginTransaction();
        try {
          const result = await this.executeApproval(
            suggestion,
            suggestionId,
            userId
          );
          this.db?.commitTransaction();
          return result;
        } catch (error) {
          this.db?.rollbackTransaction();
          throw error;
        }
      },
      {
        service: SERVICE_NAME,
        operation: 'approveSuggestion',
      }
    );
  }

  /**
   * Execute the approval workflow within a transaction boundary
   */
  private async executeApproval(
    suggestion: AISuggestion,
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    // Email-metadata tag-link suggestions (Epic 46) link an EXISTING contact to
    // an EXISTING tag — no entity is created, only a `tagged_with` relation.
    // Intercept before the generic create-entity path below.
    if (isTagLinkSuggestion(suggestion)) {
      return this.approveTagLink(suggestion, suggestionId, userId);
    }

    // Story 50.5: a `linkedin_field_conflict` suggestion confirms a
    // capture value that disagreed with an already-stored field —
    // approving it applies that value through the diff/apply engine
    // (works_at rotation + provenance for company changes), NOT the
    // generic create-entity path below. Intercept before
    // mapSuggestionTypeToEntityType so no other suggestion type/flow is
    // touched by this guard.
    if (isLinkedInFieldConflictSuggestion(suggestion)) {
      return this.approveFieldConflict(suggestion, suggestionId, userId);
    }

    // Story 55.6: a `job_change` hint is a "verify on LinkedIn" nudge — it
    // creates/mutates NO entity and NEVER edits `works_at`. Approving it only
    // marks the suggestion approved; the user verifies on LinkedIn and the
    // diff/apply engine (never this story) does any real employment change.
    // Intercept before mapSuggestionTypeToEntityType so the generic
    // create-entity path is bypassed (guarantees never-silent-edit).
    if (isJobChangeHintSuggestion(suggestion)) {
      return this.approveJobChangeHint(suggestionId, userId);
    }

    // Map suggestion type to entity type
    const entityType = mapSuggestionTypeToEntityType(suggestion.suggestionType);

    // Extract company info before creating the contact entity
    const companyInfo = extractCompanyInfo(suggestion.payload);

    // Remove company sub-object from contact payload before creating entity
    const entityPayload = { ...suggestion.payload };
    delete entityPayload.company;

    // Create the entity from the payload
    const entityResult = await this.entityService.createEntity(
      entityType,
      entityPayload
    );

    if (!entityResult.success || !entityResult.data) {
      throw new Error(
        `Failed to create entity: ${entityResult.error || 'Unknown error'}`
      );
    }

    // Update suggestion status to approved
    const approvedSuggestion = await this.suggestionRepo.approve(
      suggestionId,
      userId
    );

    if (!approvedSuggestion) {
      throw new Error('Failed to update suggestion status');
    }

    // Record entity creation in audit
    await this.suggestionRepo.createAuditEntry(
      suggestionId,
      'entity_created',
      userId,
      entityResult.data.id
    );

    const result: ApprovalResult = {
      suggestion: approvedSuggestion,
      entity: entityResult.data,
    };

    // Create Email entity + has_email relationship for contact suggestions
    if (suggestion.suggestionType === 'contact') {
      await this.createEmailRelationship(
        result,
        entityPayload,
        entityResult.data.id,
        userId,
        suggestionId
      );
    }

    // Create company and works_at relationship if applicable
    if (companyInfo && suggestion.suggestionType === 'contact') {
      await this.createCompanyRelationship(
        result,
        companyInfo,
        entityResult.data.id,
        userId,
        suggestionId
      );
    }

    return result;
  }

  /**
   * Create Email entity + has_email relationship on contact approval
   */
  private async createEmailRelationship(
    result: ApprovalResult,
    payload: Record<string, unknown>,
    contactEntityId: string,
    userId: string,
    suggestionId: string
  ): Promise<void> {
    if (!this.relationshipService) return;

    const email = extractEmailFromPayload(payload, 'contact');
    if (!email) return;

    try {
      // Create the Email entity
      const emailResult = await this.entityService.createEntity('Email', {
        address: email,
        type: 'work',
        is_verified: false,
      });

      if (!emailResult.success || !emailResult.data) return;

      result.emailEntity = emailResult.data;

      // Create has_email relationship: Contact -> Email
      const relationResult = await this.relationshipService.createRelation({
        from: contactEntityId,
        to: emailResult.data.id,
        type: 'has_email',
        properties: { is_primary: true, type: 'work' },
        source: 'suggestion_approval',
        userId,
      });

      if (relationResult.success && relationResult.data) {
        result.emailRelation = relationResult.data;
      }
    } catch (error) {
      logger.warn('Failed to create email relationship during approval', {
        suggestionId,
        email,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Create company entity and works_at relationship on contact approval
   */
  private async createCompanyRelationship(
    result: ApprovalResult,
    companyInfo: NonNullable<ReturnType<typeof extractCompanyInfo>>,
    contactEntityId: string,
    userId: string,
    suggestionId: string
  ): Promise<void> {
    if (!this.relationshipService) return;

    try {
      let companyId = companyInfo.matched_company_id;

      // Create company entity if no existing match
      if (!companyId && companyInfo.company_name) {
        const companyResult = await this.entityService.createEntity('Company', {
          name: companyInfo.company_name,
          domain: companyInfo.domain,
        });

        if (companyResult.success && companyResult.data) {
          companyId = companyResult.data.id;
          result.companyEntity = companyResult.data;
        }
      }

      if (!companyId) return;

      // Create works_at relationship
      const relationResult = await this.relationshipService.createRelation({
        from: contactEntityId,
        to: companyId,
        type: 'works_at',
        properties: { is_current: true, source: 'suggestion_approval' },
        confidence: companyInfo.confidence,
        source: 'suggestion_approval',
        userId,
      });

      if (relationResult.success && relationResult.data) {
        result.relation = relationResult.data;
      }
    } catch (error) {
      logger.warn('Failed to create company relationship during approval', {
        suggestionId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Approve an email-metadata tag-link suggestion (Epic 46): create the
   * `tagged_with` relation from the existing contact to the existing tag.
   * No entity is created — both endpoints already exist in the graph.
   */
  private async approveTagLink(
    suggestion: AISuggestion,
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    const payload = suggestion.payload as TagLinkApprovalPayload;
    const contactId =
      typeof payload.contactId === 'string' ? payload.contactId : '';
    const tagId = typeof payload.tagId === 'string' ? payload.tagId : '';
    if (!contactId || !tagId) {
      throw new Error('tag_link suggestion missing contactId or tagId');
    }
    if (!this.relationshipService) {
      throw new Error(
        'relationshipService is required to approve a tag_link suggestion'
      );
    }

    const sourceMessageIds = Array.isArray(payload.evidence)
      ? payload.evidence
          .map((e) => e?.messageId)
          .filter((id): id is string => typeof id === 'string')
      : [];

    const relationResult = await this.relationshipService.createRelation({
      from: contactId,
      to: tagId,
      type: 'tagged_with',
      properties: {
        source: 'email_metadata_v1',
        source_message_ids: sourceMessageIds,
        approved_by: userId,
      },
      source: 'email_metadata_v1',
      userId,
    });

    if (!relationResult.success || !relationResult.data) {
      throw new Error(
        `Failed to create tagged_with relation: ${relationResult.error || 'Unknown error'}`
      );
    }

    const approvedSuggestion = await this.suggestionRepo.approve(
      suggestionId,
      userId
    );
    if (!approvedSuggestion) {
      throw new Error('Failed to update suggestion status');
    }

    await this.suggestionRepo.createAuditEntry(
      suggestionId,
      'entity_created',
      userId,
      relationResult.data.id
    );

    return { suggestion: approvedSuggestion, relation: relationResult.data };
  }

  /**
   * Approve a Story 50.5 `linkedin_field_conflict` suggestion: apply the
   * confirmed value through the diff/apply engine (via the injected
   * `fieldConflictApplier`) instead of creating a new entity — both
   * endpoints (the contact, and the company for a confirmed company
   * change) already exist in the graph.
   *
   * No `fieldConflictApplier` dependency wired → throw. The caller
   * (`approveSuggestion`) rolls back its transaction on any thrown
   * error, so the suggestion stays `pending` rather than being silently
   * marked approved with no effect — data-safe by construction.
   */
  private async approveFieldConflict(
    suggestion: AISuggestion,
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    if (!this.fieldConflictApplier) {
      throw new Error(
        'fieldConflictApplier is required to approve a linkedin_field_conflict suggestion'
      );
    }

    const applyResult = await this.fieldConflictApplier(suggestion.payload);
    if (!applyResult.success) {
      throw new Error(
        `Failed to apply linkedin_field_conflict: ${applyResult.error || 'Unknown error'}`
      );
    }

    const approvedSuggestion = await this.suggestionRepo.approve(
      suggestionId,
      userId
    );
    if (!approvedSuggestion) {
      throw new Error('Failed to update suggestion status');
    }

    // Project rule: every graph mutation broadcasts kg:change. The apply
    // above rotated works_at / updated a contact scalar — tell the renderer
    // to refresh. Fired only after the approval fully succeeded (never on
    // the applier-failure or status-flip-failure throws above); broadcast is
    // skipped when unwired (tests / non-electron callers).
    const entityId = (suggestion.payload as { entity_id?: unknown }).entity_id;
    if (this.fieldConflictBroadcaster && typeof entityId === 'string') {
      this.fieldConflictBroadcaster(entityId);
    }

    // No extra 'entity_created' audit row — nothing is created (both the
    // contact and, for a confirmed company change, the company already
    // exist). The `approve()` call above already wrote the 'approved'
    // audit entry; the applied-field provenance lives on the
    // `linkedin_diff_applied` observation the engine wrote (prior/new
    // value + source), per Story 50.5's decision to skip a duplicate
    // provenance trail.
    return { suggestion: approvedSuggestion };
  }

  /**
   * Approve a Story 55.6 `job_change` hint: mark it approved and do NOTHING
   * else — no entity is created, no relation is written, `works_at` is never
   * touched. This is the whole point of the never-silent-edit guard: a mismatch
   * is a hint, not an edit. The renderer's accept action navigates the user to
   * the contact for LinkedIn verification (v1 AC5).
   */
  private async approveJobChangeHint(
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    const approvedSuggestion = await this.suggestionRepo.approve(
      suggestionId,
      userId
    );
    if (!approvedSuggestion) {
      throw new Error('Failed to update suggestion status');
    }
    // No `entity_created` audit row — nothing is created. The `approve()` call
    // already wrote the 'approved' audit entry.
    return { suggestion: approvedSuggestion };
  }

  /**
   * Story 55.6 — persist a permanent `(contact_id, sender_domain)` suppression
   * from a dismissed `job_change` hint's payload. No-op when the repo is unwired
   * (tests) or the payload is malformed — a suppression is a nicety, never a
   * reason to fail the dismiss.
   */
  private suppressJobChangeHint(
    suggestion: AISuggestion,
    userId: string,
    suggestionId: string
  ): void {
    if (!this.jobChangeHintSuppressionRepo) return;
    const payload = suggestion.payload as JobChangeHintApprovalPayload;
    const contactId =
      typeof payload.contact_id === 'string' ? payload.contact_id : '';
    const senderDomain =
      typeof payload.sender_domain === 'string' ? payload.sender_domain : '';
    if (!contactId || !senderDomain) return;
    this.jobChangeHintSuppressionRepo.addSuppression({
      contact_id: contactId,
      sender_domain: senderDomain,
      dismissed_by: userId,
      suggestion_id: suggestionId,
    });
  }

  /**
   * Dismiss a suggestion without creating an entity.
   * Adds the email to the blocklist to prevent re-suggesting.
   */
  async dismissSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        // Get suggestion details before dismissing to extract email
        const suggestionBefore =
          await this.suggestionRepo.findByIdAsEntity(suggestionId);

        const suggestion = await this.suggestionRepo.dismiss(
          suggestionId,
          userId
        );
        if (!suggestion) {
          throw new Error(
            `Suggestion not found or already processed: ${suggestionId}`
          );
        }

        // Post-dismiss side-effects keyed by suggestion type.
        if (suggestionBefore) {
          if (isJobChangeHintSuggestion(suggestionBefore)) {
            // Story 55.6: dismissing a job-change hint writes a permanent
            // `(contact_id, sender_domain)` suppression so the same mismatch
            // never re-surfaces — the parallel of the email blocklist below,
            // but keyed on the contact+domain pair (not an email address).
            this.suppressJobChangeHint(suggestionBefore, userId, suggestionId);
          } else {
            // Add email to blocklist if available in the payload
            const email = extractEmailFromPayload(
              suggestionBefore.payload,
              suggestionBefore.suggestionType
            );
            if (email) {
              await this.blocklist.addToBlocklist(
                email,
                'user_dismissed',
                userId,
                suggestionId
              );
            }
          }
        }

        return suggestion;
      },
      {
        service: SERVICE_NAME,
        operation: 'dismissSuggestion',
      }
    );
  }

  /**
   * Defer a suggestion for later review
   */
  async deferSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        const suggestion = await this.suggestionRepo.defer(
          suggestionId,
          userId
        );
        if (!suggestion) {
          throw new Error(
            `Suggestion not found or already processed: ${suggestionId}`
          );
        }
        return suggestion;
      },
      {
        service: SERVICE_NAME,
        operation: 'deferSuggestion',
      }
    );
  }

  /**
   * Bulk approve suggestions
   */
  async bulkApprove(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return safeExecute(
      async () => {
        const result: BulkOperationResult = {
          processed: suggestionIds.length,
          succeeded: 0,
          failed: 0,
          errors: [],
        };

        for (const id of suggestionIds) {
          try {
            const approvalResult = await this.approveSuggestion(id, userId);
            if (approvalResult.success) {
              result.succeeded++;
            } else {
              result.failed++;
              result.errors.push({
                id,
                error: approvalResult.error || 'Unknown error',
              });
            }
          } catch (error) {
            result.failed++;
            result.errors.push({
              id,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }

        return result;
      },
      {
        service: SERVICE_NAME,
        operation: 'bulkApprove',
      }
    );
  }

  /**
   * Bulk dismiss suggestions
   */
  async bulkDismiss(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return safeExecute(
      async () => {
        // Fetch emails before dismissing so we can blocklist them
        const emailsToBlock: string[] = [];
        for (const suggestionId of suggestionIds) {
          const suggestion =
            await this.suggestionRepo.findByIdAsEntity(suggestionId);
          if (suggestion) {
            const email = extractEmailFromPayload(
              suggestion.payload,
              suggestion.suggestionType
            );
            if (email) emailsToBlock.push(email);
          }
        }

        const count = await this.suggestionRepo.bulkDismiss(
          suggestionIds,
          userId
        );

        // Add all emails to blocklist after dismissal
        for (const email of emailsToBlock) {
          await this.blocklist.addToBlocklist(email, 'user_dismissed', userId);
        }

        return {
          processed: suggestionIds.length,
          succeeded: count,
          failed: suggestionIds.length - count,
          errors: [],
        };
      },
      {
        service: SERVICE_NAME,
        operation: 'bulkDismiss',
      }
    );
  }
}
