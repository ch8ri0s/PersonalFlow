// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion workflow sub-service — owns the human-in-the-loop status
 * transitions (`approveSuggestion` / `dismissSuggestion` /
 * `deferSuggestion`) and their bulk counterparts.
 *
 * Approval (Story 77.6, AD-23 / AD-24) is the one write path for a
 * suggestion: one transaction resolves the row to its `SuggestionKind`, runs
 * that kind's single applier (`suggestionAppliers.ts`), flips the status and
 * records every created or changed row with its before-value in
 * `ai_suggestion_audit`. Graph changes — the applier's and the repository's
 * `suggestion` change — are held until COMMIT (AD-28).
 *
 * Composes `AISuggestionRepository` (status flips + audit rows),
 * `SuggestionApprovalSnapshotRepository` (before-values for opaque appliers)
 * and `SuggestionBlocklistService` (the dismiss blocklist side-effect).
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type {
  AISuggestion,
  AISuggestionRepository,
} from '../../../../repositories/AISuggestionRepository';
import {
  SuggestionApprovalSnapshotRepository,
  type RowWatermark,
} from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';
import type { AuditAction } from '../../../../repositories/aiSuggestion/AISuggestion.types';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import { NOOP_GRAPH_CHANGE_PORT } from '../../graphChange/GraphChangePort';
import { openGraphChangeScope } from '../../graphChange/graphChangeScope';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  ApprovalResult,
  BulkOperationResult,
  SuggestionApprovalDependencies,
} from './SuggestionApproval.types';
import { extractEmailsFromPayload } from './SuggestionApprovalHelpers';
import type { SuggestionBlocklistService } from './SuggestionBlocklistService';
import { suppressJobChangeHint } from './jobChangeHintApproval';
import { isJobChangeHintSuggestion } from './suggestionApprovalGuards';
import { SUGGESTION_APPLIERS } from './suggestionAppliers';
import type { TouchedChange, TouchedRow } from './approvalSnapshotDiff';
import { isAgentSource, resolveSuggestionKind } from './suggestionKinds';
import {
  mergeProposalIntoExisting,
  type ProposalMergeFields,
  type ProposalMergeResult,
} from './proposalMerge';

const SERVICE_NAME = 'SuggestionApprovalService';

const AUDIT_ACTION = {
  created: 'entity_created',
  updated: 'entity_updated',
  deleted: 'entity_deleted',
} as const satisfies Record<TouchedChange, AuditAction>;

/**
 * `agent:<host_id>` for an agent proposal: the rows it writes carry it in
 * `created_by` / `updated_by` (AD-24). Any other source returns the reviewer,
 * and those rows keep the attribution they always had. Legacy `mcp-agent`
 * rows are not agent-attributed.
 */
export function approvalActor(
  suggestion: AISuggestion,
  userId: string
): string {
  return isAgentSource(suggestion.sourceContext)
    ? suggestion.sourceContext
    : userId;
}

export class SuggestionWorkflowService {
  private readonly jobChangeHintSuppressionRepo: SuggestionApprovalDependencies['jobChangeHintSuppressionRepo'];
  private readonly snapshots?: SuggestionApprovalSnapshotRepository;

  constructor(
    private readonly db: IDatabaseAccess | undefined,
    private readonly suggestionRepo: AISuggestionRepository,
    private readonly blocklist: SuggestionBlocklistService,
    private readonly dependencies: SuggestionApprovalDependencies
  ) {
    this.jobChangeHintSuppressionRepo =
      dependencies.jobChangeHintSuppressionRepo;
    this.snapshots = db
      ? new SuggestionApprovalSnapshotRepository(db)
      : undefined;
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
        // AD-28: hold the applier's graph changes until COMMIT; a rolled-back
        // approval must not announce the contact it never created.
        const changeScope = openGraphChangeScope();
        this.db?.beginTransaction();
        try {
          const result = await changeScope.run(() =>
            this.executeApproval(suggestion, suggestionId, userId)
          );
          this.db?.commitTransaction();
          changeScope.commit();
          return result;
        } catch (error) {
          changeScope.discard();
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
   * Story 77.2: apply the ticked proposed fields onto the existing contact a
   * proposal is flagged `possible_duplicate_of`, and approve the proposal —
   * one transaction, audited and announced like an approval
   * (`proposalMerge.ts`). Refusals carry a `code` and write nothing.
   */
  async mergeIntoExisting(
    request: {
      suggestion_id: string;
      target_entity_id: string;
      fields: ProposalMergeFields;
    },
    userId: string
  ): Promise<ServiceResult<ProposalMergeResult>> {
    return mergeProposalIntoExisting(
      {
        db: this.db,
        suggestionRepo: this.suggestionRepo,
        snapshots: this.snapshots,
        deps: this.dependencies,
      },
      {
        ...request,
        user_id: userId,
        actorFor: (suggestion) => approvalActor(suggestion, userId),
      }
    );
  }

  /**
   * Execute the approval inside the transaction (AD-24): resolve the kind,
   * run its one applier, flip the status, then record each row the applier
   * created or changed — with its before-value — on its own audit row.
   */
  private async executeApproval(
    suggestion: AISuggestion,
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    const kind = resolveSuggestionKind(suggestion);
    const mark = this.snapshots?.watermark() ?? {};
    const outcome = await SUGGESTION_APPLIERS[kind]({
      suggestion,
      user_id: userId,
      actor: approvalActor(suggestion, userId),
      deps: this.dependencies,
      snapshots: this.snapshots,
      db: this.db,
    });

    if (outcome.payload_patch) {
      await this.suggestionRepo.updatePayload(suggestionId, {
        ...suggestion.payload,
        ...outcome.payload_patch,
      });
    }

    const approvedSuggestion = await this.suggestionRepo.approve(
      suggestionId,
      userId
    );
    if (!approvedSuggestion) {
      throw new Error('Failed to update suggestion status');
    }

    const contactIds = outcome.announce_contact_ids ?? [];
    if (contactIds.length > 0) {
      (this.dependencies.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT).emit({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: contactIds,
      });
    }

    for (const row of this.touchedRows(mark, outcome.touched)) {
      this.suggestionRepo.recordApprovalRow({
        suggestion_id: suggestionId,
        action: AUDIT_ACTION[row.change],
        user_id: userId,
        entity_id: row.entity_id,
        before_json:
          row.before === null ? null : { table: row.table, row: row.before },
      });
    }

    return { suggestion: approvedSuggestion, ...outcome.result };
  }

  /**
   * Created rows come from the rowid watermark when the KG tables exist (it
   * sees side-effect rows and ignores pre-existing rows a service handed
   * back); the applier's own created claims are the fallback otherwise.
   * Changed and deleted rows always come from the applier.
   */
  private touchedRows(mark: RowWatermark, claimed: TouchedRow[]): TouchedRow[] {
    if (!this.snapshots || Object.keys(mark).length === 0) return claimed;
    const created: TouchedRow[] = this.snapshots
      .rowsCreatedSince(mark)
      .map((ref) => ({
        entity_id: ref.id,
        table: ref.table,
        change: 'created',
        before: null,
      }));
    return [...created, ...claimed.filter((row) => row.change !== 'created')];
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
            suppressJobChangeHint(
              suggestionBefore,
              userId,
              suggestionId,
              this.jobChangeHintSuppressionRepo
            );
          } else {
            // Blocklist every address the payload carries (Story 77.4: an
            // add-contact proposal can carry several).
            for (const email of extractEmailsFromPayload(
              suggestionBefore.payload,
              suggestionBefore.suggestionType
            )) {
              await this.blocklist.addToBlocklist(
                email,
                'user_dismissed',
                userId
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
            emailsToBlock.push(
              ...extractEmailsFromPayload(
                suggestion.payload,
                suggestion.suggestionType
              )
            );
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
