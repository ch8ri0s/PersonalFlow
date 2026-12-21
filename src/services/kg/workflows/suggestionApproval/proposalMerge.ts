// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — "Merge into existing": apply the proposed fields the user
 * ticked onto the existing contact a proposal is flagged
 * `possible_duplicate_of`, and approve the proposal. No contact is created.
 *
 * One approval transaction, like `SuggestionWorkflowService.approveSuggestion`:
 * the injected {@link ProposalMergeApplier} writes (name / company through the
 * shared diff engine, the email through the email-ownership path), the status
 * flips to `approved`, and the target's before/after neighbourhood snapshots
 * name every changed row with its before-value in the audit (AD-24). Graph
 * changes are held until COMMIT, then the contact is announced (AD-28).
 *
 * Refused, with nothing written, when the suggestion is not a pending (or
 * deferred — approve accepts both)
 * `contact` proposal, the target is not its `possible_duplicate_of`, no field
 * is chosen, the target no longer exists, or the email belongs to another
 * contact. A merge is a console action only: no agent tool reaches it.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type {
  AISuggestion,
  AISuggestionRepository,
} from '../../../../repositories/AISuggestionRepository';
import type {
  RowWatermark,
  SuggestionApprovalSnapshotRepository,
} from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';
import type { AuditAction } from '../../../../repositories/aiSuggestion/AISuggestion.types';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { NOOP_GRAPH_CHANGE_PORT } from '../../graphChange/GraphChangePort';
import { openGraphChangeScope } from '../../graphChange/graphChangeScope';
import type {
  ProposalMergeRefusal,
  ProposalMergeValues,
  SuggestionApprovalDependencies,
} from './SuggestionApproval.types';
import { extractCompanyInfo } from './SuggestionApprovalHelpers';
import {
  diffSnapshots,
  type TouchedChange,
  type TouchedRow,
} from './approvalSnapshotDiff';
import { resolveSuggestionKind } from './suggestionKinds';

/** Which proposed fields the user ticked in the merge review. */
export interface ProposalMergeFields {
  name?: boolean;
  email?: boolean;
  company?: boolean;
}

export interface ProposalMergeResult {
  suggestion: AISuggestion;
  target_entity_id: string;
}

const AUDIT_ACTION = {
  created: 'entity_created',
  updated: 'entity_updated',
  deleted: 'entity_deleted',
} as const satisfies Record<TouchedChange, AuditAction>;

const REFUSAL_MESSAGE: Record<ProposalMergeRefusal, string> = {
  NOT_PENDING_CONTACT:
    'Only a pending or deferred contact proposal can be merged',
  NOT_FLAGGED_TARGET:
    'The proposal is not flagged as a possible duplicate of this contact',
  TARGET_NOT_FOUND: 'The existing contact no longer exists',
  NO_FIELDS: 'Choose at least one field to merge',
  EMAIL_OWNED_BY_OTHER: 'This email already belongs to another contact',
};

/** Thrown inside the transaction so a refusal rolls back like a failure. */
class MergeRefusedError extends Error {
  constructor(readonly code: ProposalMergeRefusal) {
    super(REFUSAL_MESSAGE[code]);
  }
}

function refusal<T>(code: ProposalMergeRefusal): ServiceResult<T> {
  return { success: false, error: REFUSAL_MESSAGE[code], code };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** The ticked fields, read from the proposal's own payload. */
export function chosenMergeValues(
  payload: Record<string, unknown>,
  fields: ProposalMergeFields
): ProposalMergeValues {
  const values: ProposalMergeValues = {};
  if (fields.name) {
    const first_name = stringOrNull(payload.first_name);
    const last_name = stringOrNull(payload.last_name);
    if (first_name || last_name) {
      values.first_name = first_name;
      values.last_name = last_name;
    }
  }
  const email = stringOrNull(payload.email);
  if (fields.email && email) values.email = email.toLowerCase();
  const company = extractCompanyInfo(payload);
  if (fields.company && company?.company_name) {
    values.company = company.company_name;
    if (company.domain) values.company_domain = company.domain;
    if (company.matched_company_id) {
      values.company_id = company.matched_company_id;
    }
  }
  return values;
}

function isPendingContactProposal(suggestion: AISuggestion | null): boolean {
  // Approve accepts pending and deferred; so does the merge (Keep as new's
  // alternative must stay available on a snoozed card).
  if (suggestion?.status !== 'pending' && suggestion?.status !== 'deferred') {
    return false;
  }
  try {
    return resolveSuggestionKind(suggestion) === 'contact';
  } catch {
    return false;
  }
}

export interface ProposalMergeContext {
  db: IDatabaseAccess | undefined;
  suggestionRepo: AISuggestionRepository;
  snapshots: SuggestionApprovalSnapshotRepository | undefined;
  deps: SuggestionApprovalDependencies;
}

export interface ProposalMergeRequest {
  suggestion_id: string;
  target_entity_id: string;
  fields: ProposalMergeFields;
  user_id: string;
  /** Computes the write actor (`agent:<host_id>` or the reviewer). */
  actorFor: (suggestion: AISuggestion) => string;
}

/** Created rows from the watermark when it exists, else none (see 77.6). */
function touchedRows(
  snapshots: SuggestionApprovalSnapshotRepository | undefined,
  mark: RowWatermark,
  changed: TouchedRow[]
): TouchedRow[] {
  if (!snapshots || Object.keys(mark).length === 0) return changed;
  const created: TouchedRow[] = snapshots.rowsCreatedSince(mark).map((ref) => ({
    entity_id: ref.id,
    table: ref.table,
    change: 'created',
    before: null,
  }));
  return [...created, ...changed];
}

/** Everything that runs inside the transaction; throws to roll back. */
async function applyInsideTransaction(
  ctx: ProposalMergeContext,
  request: ProposalMergeRequest,
  suggestion: AISuggestion,
  values: ProposalMergeValues
): Promise<ProposalMergeResult> {
  const { snapshots, suggestionRepo, deps } = ctx;
  const target = request.target_entity_id;
  const applier = deps.proposalMergeApplier;
  if (!applier) {
    throw new Error('proposalMergeApplier is required to merge a proposal');
  }

  const mark = snapshots?.watermark() ?? {};
  const snapshot = () => snapshots?.snapshotEntityNeighbourhood(target) ?? [];
  const before = snapshot();
  const applied = await applier({
    target_entity_id: target,
    values,
    actor: request.actorFor(suggestion),
  });
  if (!applied.success) {
    if (applied.code) throw new MergeRefusedError(applied.code);
    throw new Error(applied.error || 'Failed to merge into the contact');
  }

  const approved = await suggestionRepo.approve(
    request.suggestion_id,
    request.user_id
  );
  if (!approved) throw new Error('Failed to update suggestion status');

  (deps.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT).emit({
    entity_type: 'Contact',
    operation: 'updated',
    entity_ids: [target],
  });

  const rows = touchedRows(snapshots, mark, diffSnapshots(before, snapshot()));
  for (const row of rows) {
    suggestionRepo.recordApprovalRow({
      suggestion_id: request.suggestion_id,
      action: AUDIT_ACTION[row.change],
      user_id: request.user_id,
      entity_id: row.entity_id,
      before_json:
        row.before === null ? null : { table: row.table, row: row.before },
    });
  }
  return { suggestion: approved, target_entity_id: target };
}

/** Merge a flagged contact proposal into its existing contact (Story 77.2). */
export async function mergeProposalIntoExisting(
  ctx: ProposalMergeContext,
  request: ProposalMergeRequest
): Promise<ServiceResult<ProposalMergeResult>> {
  const suggestion = await ctx.suggestionRepo.findByIdAsEntity(
    request.suggestion_id
  );
  if (!suggestion || !isPendingContactProposal(suggestion)) {
    return refusal('NOT_PENDING_CONTACT');
  }
  const payload = (suggestion.payload ?? {}) as Record<string, unknown>;
  if (
    !request.target_entity_id ||
    payload.possible_duplicate_of !== request.target_entity_id
  ) {
    return refusal('NOT_FLAGGED_TARGET');
  }
  const values = chosenMergeValues(payload, request.fields);
  if (Object.keys(values).length === 0) return refusal('NO_FIELDS');

  const changeScope = openGraphChangeScope();
  ctx.db?.beginTransaction();
  try {
    const result = await changeScope.run(() =>
      applyInsideTransaction(ctx, request, suggestion, values)
    );
    ctx.db?.commitTransaction();
    changeScope.commit();
    return { success: true, data: result };
  } catch (error) {
    changeScope.discard();
    ctx.db?.rollbackTransaction();
    if (error instanceof MergeRefusedError) return refusal(error.code);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
