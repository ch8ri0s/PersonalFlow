// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (AD-23, AD-24) — exactly one applier per `SuggestionKind`.
 *
 * An applier performs the graph change a suggestion describes and reports the
 * rows it changed (`touched`, with their before-values) and the rows it knows
 * it created. On a real database the workflow takes created rows from the
 * rowid watermark instead, which also sees side-effect rows; an applier's own
 * created claims are the fallback for a schema without the KG tables. It does
 * not flip the suggestion's status or write audit rows:
 * `SuggestionWorkflowService` does both, inside the same transaction, after the
 * applier returns. Any throw rolls the whole approval back and leaves the
 * suggestion pending — except inside a contact's best-effort email / company
 * step, which rolls back only its own SAVEPOINT (DW-336).
 *
 * `SUGGESTION_APPLIERS` is checked with `satisfies Record<SuggestionKind, …>`,
 * so a kind without an applier does not compile.
 */
import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';
import type { SuggestionApprovalSnapshotRepository } from '../../../../repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import {
  runBestEffortStep,
  type BestEffortStepOptions,
} from './bestEffortStep';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  ApprovalResult,
  CompanyLookupSearch,
  SuggestionApprovalDependencies,
} from './SuggestionApproval.types';
import { CompanyExtractionService } from '../../integrations/CompanyExtractionService';
import {
  extractCompanyInfo,
  extractEmailFromPayload,
} from './SuggestionApprovalHelpers';
import { diffSnapshots, type TouchedRow } from './approvalSnapshotDiff';
import type { SuggestionKind } from './suggestionKinds';
import type { TagLinkApprovalPayload } from './suggestionApprovalGuards';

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
}

export type SuggestionApplier = (
  ctx: ApplierContext
) => Promise<ApplierOutcome>;

const ENTITY_TYPE_BY_KIND = {
  contact: 'Contact',
  company: 'Company',
  email: 'Email',
  phone: 'Phone',
} as const;

type GenericKind = keyof typeof ENTITY_TYPE_BY_KIND;

/**
 * Create an entity. A console approval keeps the call it always made (the
 * entity's `created_by` is unchanged); an agent proposal names its actor.
 */
function createEntity(
  ctx: ApplierContext,
  type: string,
  data: Record<string, unknown>
): Promise<ServiceResult<Entity>> {
  const { entityService } = ctx.deps;
  return ctx.actor === ctx.user_id
    ? entityService.createEntity(type, data)
    : entityService.createEntity({ type, data, userId: ctx.actor });
}

function createdRow(id: string): TouchedRow {
  return { entity_id: id, change: 'created', before: null };
}

/** Email entity + `has_email` for a contact suggestion; best-effort. */
async function linkEmail(
  ctx: ApplierContext,
  payload: Record<string, unknown>,
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const { relationshipService } = ctx.deps;
  if (!relationshipService) return;
  const email = extractEmailFromPayload(payload, 'contact');
  if (!email) return;

  await runBestEffortStep(
    stepOptions(ctx, 'link the email', outcome),
    async (draft) => {
      const emailResult = await createEntity(ctx, 'Email', {
        address: email,
        type: 'work',
        is_verified: false,
      });
      if (!emailResult.success || !emailResult.data) return false;
      draft.result.emailEntity = emailResult.data;
      draft.touched.push(createdRow(emailResult.data.id));

      const relationResult = await relationshipService.createRelation({
        from: contactId,
        to: emailResult.data.id,
        type: 'has_email',
        properties: { is_primary: true, type: 'work' },
        source: 'suggestion_approval',
        userId: ctx.actor,
      });
      if (!relationResult.success || !relationResult.data) return false;
      draft.result.emailRelation = relationResult.data;
      draft.touched.push(createdRow(relationResult.data.id));
      return true;
    }
  );
}

type CompanyInfo = NonNullable<ReturnType<typeof extractCompanyInfo>>;

/**
 * Story 77.2: the id of an existing company the proposal names — by domain,
 * then by name (`matchCompanyInKG`) — or undefined. No domain skips the
 * domain lookup (an empty domain must not match an empty-domain company).
 */
export async function findExistingCompany(
  search: CompanyLookupSearch | undefined,
  companyInfo: Pick<CompanyInfo, 'company_name' | 'domain' | 'confidence'>
): Promise<string | undefined> {
  if (!search || !companyInfo.company_name) return undefined;
  const matched = await new CompanyExtractionService().matchCompanyInKG(
    {
      domain: companyInfo.domain ?? '',
      company_name: companyInfo.company_name,
      confidence: companyInfo.confidence ?? 0.5,
      source: 'domain',
    },
    {
      findCompanyByDomain: async (domain) => {
        if (!domain) return { success: true, data: null };
        const found = await search.findCompanyByDomain(domain);
        return { success: found.success, data: found.data?.[0] ?? null };
      },
      fullTextSearch: (query, entityTypes) =>
        search.fullTextSearch(query, entityTypes),
    }
  );
  return matched.matched_company_id;
}

/**
 * Company (matched or created) + `works_at` for a contact; best-effort.
 * Story 77.2: an unmatched company is looked up before one is created, in
 * the same approval transaction.
 */
async function linkCompany(
  ctx: ApplierContext,
  companyInfo: CompanyInfo,
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const { relationshipService } = ctx.deps;
  if (!relationshipService) return;

  await runBestEffortStep(
    stepOptions(ctx, 'link the company', outcome),
    async (draft) => {
      let companyId =
        companyInfo.matched_company_id ??
        (await findExistingCompany(ctx.deps.companySearch, companyInfo));
      if (!companyId) {
        if (!companyInfo.company_name) return false;
        const companyResult = await createEntity(ctx, 'Company', {
          name: companyInfo.company_name,
          domain: companyInfo.domain,
        });
        if (!companyResult.success || !companyResult.data) return false;
        companyId = companyResult.data.id;
        draft.result.companyEntity = companyResult.data;
        draft.touched.push(createdRow(companyId));
      }

      const relationResult = await relationshipService.createRelation({
        from: contactId,
        to: companyId,
        type: 'works_at',
        properties: { is_current: true, source: 'suggestion_approval' },
        confidence: companyInfo.confidence,
        source: 'suggestion_approval',
        userId: ctx.actor,
      });
      if (!relationResult.success || !relationResult.data) return false;
      draft.result.relation = relationResult.data;
      draft.touched.push(createdRow(relationResult.data.id));
      return true;
    }
  );
}

function stepOptions(
  ctx: ApplierContext,
  label: string,
  outcome: ApplierOutcome
): BestEffortStepOptions {
  return { db: ctx.db, suggestionId: ctx.suggestion.id, label, into: outcome };
}

/** contact / company / email / phone: create the entity the payload holds. */
function createEntityApplier(kind: GenericKind): SuggestionApplier {
  return async (ctx) => {
    const companyInfo = extractCompanyInfo(ctx.suggestion.payload);
    const entityPayload = { ...ctx.suggestion.payload };
    delete entityPayload.company;
    // AD-24: an agent's Provenance stamp and its own confidence (77.1) live
    // in the proposal, never in entity properties.
    delete entityPayload.provenance;
    delete entityPayload.agent_confidence;
    // Story 77.2: the duplicate flag describes the proposal, not the person.
    delete entityPayload.possible_duplicate_of;

    const entityResult = await createEntity(
      ctx,
      ENTITY_TYPE_BY_KIND[kind],
      entityPayload
    );
    if (!entityResult.success || !entityResult.data) {
      throw new Error(
        `Failed to create entity: ${entityResult.error || 'Unknown error'}`
      );
    }

    const outcome: ApplierOutcome = {
      result: { entity: entityResult.data },
      touched: [createdRow(entityResult.data.id)],
    };
    if (kind === 'contact') {
      await linkEmail(ctx, entityPayload, entityResult.data.id, outcome);
      if (companyInfo) {
        await linkCompany(ctx, companyInfo, entityResult.data.id, outcome);
      }
    }
    return outcome;
  };
}

/** Epic 46: `tagged_with` from an existing contact to an existing tag. */
const tagLinkApplier: SuggestionApplier = async (ctx) => {
  const payload = ctx.suggestion.payload as TagLinkApprovalPayload;
  const contactId =
    typeof payload.contactId === 'string' ? payload.contactId : '';
  const tagId = typeof payload.tagId === 'string' ? payload.tagId : '';
  if (!contactId || !tagId) {
    throw new Error('tag_link suggestion missing contactId or tagId');
  }
  const { relationshipService } = ctx.deps;
  if (!relationshipService) {
    throw new Error(
      'relationshipService is required to approve a tag_link suggestion'
    );
  }

  const sourceMessageIds = Array.isArray(payload.evidence)
    ? payload.evidence
        .map((e) => e?.messageId)
        .filter((id): id is string => typeof id === 'string')
    : [];

  const relationResult = await relationshipService.createRelation({
    from: contactId,
    to: tagId,
    type: 'tagged_with',
    properties: {
      source: 'email_metadata_v1',
      source_message_ids: sourceMessageIds,
      approved_by: ctx.user_id,
    },
    source: 'email_metadata_v1',
    userId: ctx.actor,
  });
  if (!relationResult.success || !relationResult.data) {
    throw new Error(
      `Failed to create tagged_with relation: ${relationResult.error || 'Unknown error'}`
    );
  }
  return {
    result: { relation: relationResult.data },
    touched: [createdRow(relationResult.data.id)],
  };
};

type OpaqueApplierName =
  | 'fieldConflictApplier'
  | 'employmentConflictApplier'
  | 'linkedInDmaJobChangeApplier';

/**
 * An injected engine that reports only success. The target contact's
 * neighbourhood is snapshotted before and after so the audit names every row
 * it changed, with its old values (AD-24); its new rows come from the
 * workflow's rowid watermark. A payload without its target is refused: the
 * engine could not apply it, and nothing could be recorded.
 */
function opaqueApplier(
  name: OpaqueApplierName,
  label: string,
  targetKey: 'entity_id' | 'contact_id'
): SuggestionApplier {
  return async (ctx) => {
    const applier = ctx.deps[name];
    if (!applier) {
      throw new Error(`${name} is required to approve a ${label} suggestion`);
    }
    const target = (ctx.suggestion.payload as Record<string, unknown>)[
      targetKey
    ];
    if (typeof target !== 'string' || target === '') {
      throw new Error(`${label} suggestion has no ${targetKey}`);
    }
    const snapshot = () =>
      ctx.snapshots?.snapshotEntityNeighbourhood(target) ?? [];

    const before = snapshot();
    const applied = await applier(ctx.suggestion.payload);
    if (!applied.success) {
      throw new Error(
        `Failed to apply ${label}: ${applied.error || 'Unknown error'}`
      );
    }
    const touched = diffSnapshots(before, snapshot());

    // AD-28: the workflow announces the contact whose employment / scalars
    // changed, after the status flip (same order as before 77.6).
    return {
      result: {},
      touched,
      announce_contact_ids: [target],
    };
  };
}

/**
 * Story 55.6: a job-change hint is a "verify on LinkedIn" nudge. It creates
 * and changes nothing — `works_at` is never touched (never-silent-edit).
 */
const jobChangeHintApplier: SuggestionApplier = async () => ({
  result: {},
  touched: [],
});

export const SUGGESTION_APPLIERS = {
  contact: createEntityApplier('contact'),
  company: createEntityApplier('company'),
  email: createEntityApplier('email'),
  phone: createEntityApplier('phone'),
  tag_link: tagLinkApplier,
  // Story 50.5: a confirmed capture value, through the diff/apply engine.
  linkedin_field_conflict: opaqueApplier(
    'fieldConflictApplier',
    'linkedin_field_conflict',
    'entity_id'
  ),
  // Story 56.3: the extracted historical works_at the user chose.
  employment_conflict: opaqueApplier(
    'employmentConflictApplier',
    'employment_conflict',
    'contact_id'
  ),
  // Story 59.3: a directly observed LinkedIn company/position change. Keyed
  // on `contact_id`, which both the standalone and the coalesced payload carry.
  linkedin_dma_job_change: opaqueApplier(
    'linkedInDmaJobChangeApplier',
    'linkedin_dma_job_change',
    'contact_id'
  ),
  job_change_hint: jobChangeHintApplier,
} satisfies Record<SuggestionKind, SuggestionApplier>;
