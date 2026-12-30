// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — the shapes every suggestion applier shares, and the two
 * helpers each one uses to create a row (attributed to its actor) and to
 * report it. Split out of `suggestionAppliers.ts` (Story 77.4) so the contact
 * proposal's extra fields (`contactProposalFields.ts`) build on the same
 * primitives without an import cycle.
 */
import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';
import type { SuggestionApprovalSnapshotRepository } from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';
import type { Entity } from '../../EntityService.types';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  ApprovalResult,
  SuggestionApprovalDependencies,
} from './SuggestionApproval.types';
import type { TouchedRow } from './approvalSnapshotDiff';

export interface ApplierContext {
  suggestion: AISuggestion;
  /** The reviewer; becomes `reviewed_by` and the audit `user_id`. */
  user_id: string;
  /** `agent:<host_id>` for an agent proposal, otherwise the reviewer. */
  actor: string;
  deps: SuggestionApprovalDependencies;
  snapshots?: SuggestionApprovalSnapshotRepository;
  /**
   * The approval's database handle (DW-336): each best-effort step runs in a
   * nested transaction (a SAVEPOINT) on it, so a failed step leaves no rows.
   */
  db?: IDatabaseAccess;
}

export interface ApplierOutcome {
  result: Omit<ApprovalResult, 'suggestion'>;
  touched: TouchedRow[];
  /**
   * Contacts an opaque engine changed, which no service announced. The
   * workflow emits them through the port after the status flip.
   */
  announce_contact_ids?: string[];
  /**
   * Story 95.7: keys merged into the suggestion's payload before its status
   * flips, in the approval transaction (a `new_relation` accepted as a
   * duplicate keeps the stored relation, so its card can say so).
   */
  payload_patch?: Record<string, unknown>;
}

export type SuggestionApplier = (
  ctx: ApplierContext
) => Promise<ApplierOutcome>;

/**
 * Create an entity. A console approval keeps the call it always made (the
 * entity's `created_by` is unchanged); an agent proposal names its actor.
 */
export function createEntity(
  ctx: ApplierContext,
  type: string,
  data: Record<string, unknown>
): Promise<ServiceResult<Entity>> {
  const { entityService } = ctx.deps;
  return ctx.actor === ctx.user_id
    ? entityService.createEntity(type, data)
    : entityService.createEntity({ type, data, userId: ctx.actor });
}

export function createdRow(id: string): TouchedRow {
  return { entity_id: id, change: 'created', before: null };
}
