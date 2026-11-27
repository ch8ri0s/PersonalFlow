// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionApproval service facade — composes the four sub-services
 * (Query, Workflow, Audit, Blocklist) and forwards every public method
 * verbatim. Behaviour, signatures, and telemetry preserved exactly —
 * Phase 2.9 is structural-only.
 *
 * The legacy `SuggestionApprovalService.ts` is reduced to a one-line
 * re-export shim aliasing this class as `SuggestionApprovalService`,
 * so existing import sites (handlers, tests, integration pipelines)
 * keep resolving unchanged.
 *
 * Sub-service wiring: `SuggestionWorkflowService` takes
 * `SuggestionBlocklistService` as a constructor dep so dismiss /
 * bulkDismiss can blocklist emails through a single source of truth.
 */

import { BaseService } from '../../../BaseService';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import {
  AISuggestionRepository,
  type AISuggestion,
  type CreateSuggestionInput,
  type SuggestionQueryOptions,
} from '../../../../repositories/AISuggestionRepository';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { SuggestionAuditService } from './SuggestionAuditService';
import { SuggestionBlocklistService } from './SuggestionBlocklistService';
import { SuggestionQueryService } from './SuggestionQueryService';
import { SuggestionWorkflowService } from './SuggestionWorkflowService';
import type {
  ProposalMergeFields,
  ProposalMergeResult,
} from './proposalMerge';
import type {
  ApprovalResult,
  BulkOperationResult,
  SuggestionApprovalDependencies,
  SuggestionCounts,
} from './SuggestionApproval.types';

export class SuggestionApprovalServiceFacade extends BaseService {
  private readonly query: SuggestionQueryService;
  private readonly workflow: SuggestionWorkflowService;
  private readonly audit: SuggestionAuditService;
  private readonly blocklist: SuggestionBlocklistService;

  constructor(
    db: IDatabaseAccess,
    dependencies: SuggestionApprovalDependencies
  ) {
    super('SuggestionApprovalService', db as any);
    const suggestionRepo = new AISuggestionRepository(db, {
      graphChangePort: dependencies.graphChangePort,
    });

    this.blocklist = new SuggestionBlocklistService(db);
    this.query = new SuggestionQueryService(suggestionRepo);
    this.audit = new SuggestionAuditService(suggestionRepo);
    this.workflow = new SuggestionWorkflowService(
      db,
      suggestionRepo,
      this.blocklist,
      dependencies
    );
  }

  protected async initializeService(): Promise<void> {
    // Repository is ready after construction
  }

  // ---- Query (forward to query sub-service) ----

  async createSuggestion(
    input: CreateSuggestionInput
  ): Promise<ServiceResult<AISuggestion>> {
    return this.query.createSuggestion(input);
  }

  async createSuggestions(
    inputs: CreateSuggestionInput[]
  ): Promise<ServiceResult<AISuggestion[]>> {
    return this.query.createSuggestions(inputs);
  }

  async getSuggestion(id: string): Promise<ServiceResult<AISuggestion | null>> {
    return this.query.getSuggestion(id);
  }

  async getPendingSuggestions(
    limit = 50
  ): Promise<ServiceResult<AISuggestion[]>> {
    return this.query.getPendingSuggestions(limit);
  }

  async querySuggestions(
    options: SuggestionQueryOptions
  ): Promise<ServiceResult<AISuggestion[]>> {
    return this.query.querySuggestions(options);
  }

  // ---- Workflow (forward to workflow sub-service) ----

  async approveSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<ApprovalResult>> {
    return this.workflow.approveSuggestion(suggestionId, userId);
  }

  /** Story 77.2: "Merge into existing" on a flagged contact proposal. */
  async mergeIntoExisting(
    request: {
      suggestion_id: string;
      target_entity_id: string;
      fields: ProposalMergeFields;
    },
    userId: string
  ): Promise<ServiceResult<ProposalMergeResult>> {
    return this.workflow.mergeIntoExisting(request, userId);
  }

  async dismissSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return this.workflow.dismissSuggestion(suggestionId, userId);
  }

  async deferSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return this.workflow.deferSuggestion(suggestionId, userId);
  }

  async bulkApprove(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return this.workflow.bulkApprove(suggestionIds, userId);
  }

  async bulkDismiss(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return this.workflow.bulkDismiss(suggestionIds, userId);
  }

  // ---- Audit + stats (forward to audit sub-service) ----

  async getSuggestionCounts(): Promise<ServiceResult<SuggestionCounts>> {
    return this.audit.getSuggestionCounts();
  }

  async getAuditHistory(suggestionId: string): Promise<ServiceResult<any[]>> {
    return this.audit.getAuditHistory(suggestionId);
  }

  // ---- Blocklist (forward to blocklist sub-service) ----

  async addToBlocklist(
    email: string,
    reason?: string,
    userId?: string
  ): Promise<void> {
    return this.blocklist.addToBlocklist(email, reason, userId);
  }

  async isEmailBlocked(email: string): Promise<boolean> {
    return this.blocklist.isEmailBlocked(email);
  }

  async getBlockedEmails(options?: {
    limit?: number;
    offset?: number;
  }): Promise<string[]> {
    return this.blocklist.getBlockedEmails(options);
  }

  async removeFromBlocklist(email: string): Promise<boolean> {
    return this.blocklist.removeFromBlocklist(email);
  }
}
