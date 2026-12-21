// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — the injected `ProposalMergeApplier`: apply the proposed fields
 * a user ticked in "Merge into existing" onto the existing contact.
 *
 * - **Email** goes through the email-ownership path the agent surface uses
 *   (`findByEmail` → `Email` entity → reverse `has_email` → Contact): owned by
 *   the target → nothing to do; owned by another contact → refused before
 *   anything is written; otherwise the `Email` entity is found or created and
 *   linked as an extra, non-primary `has_email`. It never replaces an email.
 * - **Name / company** go through the shared `applyProfileDiff` engine, with
 *   a provenance source label; with no current employment the company becomes
 *   the contact's first `works_at`. A merge is not a verification, so
 *   `last_verified_at` is left alone.
 *
 * Runs inside the approval transaction `proposalMerge.ts` opens; every throw
 * or failure rolls the whole merge back.
 */
import type { Entity } from '../../types/kg/entity.types';
import type { Relation } from '../../services/kg/RelationshipService.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  CompanyLookupSearch,
  ProposalMergeApplier,
  ProposalMergeValues,
} from '../../services/kg/workflows/suggestionApproval/SuggestionApproval.types';
import { KgContactEmailResolver } from '../../services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import { findExistingCompany } from '../../services/kg/workflows/suggestionApproval/suggestionAppliers';
import { isPublicEmailProvider } from '../../config/publicEmailProviders';
import { applyProfileDiff, type ApplyDiffDeps } from './linkedinTabDiff';
import {
  findOrCreateCompany,
  type CompanyResolver,
} from './linkedinTabDiffRelationApply';

export interface ProposalMergeApplyDeps extends ApplyDiffDeps {
  searchService: CompanyLookupSearch & {
    findByEmail(email: string): Promise<ServiceResult<Entity[]>>;
  };
}

/** Source of an entity or relation the merge creates. */
const MERGE_SOURCE = 'suggestion_approval';

/** `personal` for a public provider's address, otherwise `work`. */
export function emailTypeFor(email: string): 'work' | 'personal' {
  const domain = email.split('@')[1] ?? '';
  return isPublicEmailProvider(domain) ? 'personal' : 'work';
}

/**
 * Resolve the proposal's company as approval does: its matched id, else an
 * existing company by domain then name (`matchCompanyInKG`), creating one
 * (with the domain, stamped as an approval) only when nothing matches.
 */
function companyResolver(
  values: ProposalMergeValues,
  actor: string,
  deps: ProposalMergeApplyDeps
): CompanyResolver {
  return async (name) => {
    const id =
      values.company_id ??
      (await findExistingCompany(deps.searchService, {
        company_name: name,
        domain: values.company_domain,
        confidence: 0.5,
      }));
    if (id) {
      const found = await deps.entityService.getEntity(id);
      if (found.success && found.data)
        return { success: true, data: found.data };
    }
    return findOrCreateCompany(name, deps.entityService, {
      source: MERGE_SOURCE,
      data: values.company_domain ? { domain: values.company_domain } : {},
      userId: actor,
    });
  };
}

/** Observation source of a merged agent proposal (provenance). */
export function proposalMergeSourceLabel(now: string): string {
  return `agent_proposal_merge_${now}`;
}

function isLiveContact(entity: Entity | null | undefined): boolean {
  if (!entity) return false;
  const current = (entity as { is_current?: unknown }).is_current;
  return entity.type === 'Contact' && current !== false && current !== 0;
}

/** Link `email` to the target as an extra address; refuses another's. */
async function addEmail(
  targetId: string,
  email: string,
  actor: string,
  deps: ProposalMergeApplyDeps
): Promise<'owned_by_other' | 'ok'> {
  const resolver = new KgContactEmailResolver(
    deps.searchService,
    deps.relationService
  );
  const owner = await resolver.resolveContactIdByEmail(email);
  if (owner === targetId) return 'ok';
  if (owner) return 'owned_by_other';

  const found = await deps.searchService.findByEmail(email);
  let emailEntity = found.success ? found.data?.[0] : undefined;
  const type = emailTypeFor(email);
  if (!emailEntity) {
    const created = await deps.entityService.createEntity({
      type: 'Email',
      data: { address: email, type, is_verified: false },
      userId: actor,
    });
    if (!created.success || !created.data) {
      throw new Error(created.error || 'Failed to create the email');
    }
    emailEntity = created.data;
  }
  const linked: ServiceResult<Relation> =
    await deps.relationService.createRelation({
      from: targetId,
      to: emailEntity.id,
      type: 'has_email',
      properties: { is_primary: false, type },
      source: MERGE_SOURCE,
      userId: actor,
    });
  if (!linked.success || !linked.data) {
    throw new Error(linked.error || 'Failed to link the email');
  }
  return 'ok';
}

/** Build the applier `SuggestionApprovalDependencies.proposalMergeApplier`. */
export function createProposalMergeApplier(
  deps: ProposalMergeApplyDeps
): ProposalMergeApplier {
  return async ({ target_entity_id, values, actor }) => {
    const target = await deps.entityService.getEntity(target_entity_id);
    if (!target.success || !isLiveContact(target.data)) {
      return { success: false, code: 'TARGET_NOT_FOUND' };
    }

    if (values.email) {
      const added = await addEmail(target_entity_id, values.email, actor, deps);
      if (added === 'owned_by_other') {
        return { success: false, code: 'EMAIL_OWNED_BY_OTHER' };
      }
    }

    const hasName = Boolean(values.first_name || values.last_name);
    if (!hasName && !values.company) return { success: true };

    const applied = await applyProfileDiff(
      {
        contactId: target_entity_id,
        applyFirstName: values.first_name ?? undefined,
        applyLastName: values.last_name ?? undefined,
        applyCompany: values.company,
        sourceLabel: proposalMergeSourceLabel(new Date().toISOString()),
        createEmploymentIfMissing: true,
        markVerified: false,
        resolveCompany: companyResolver(values, actor, deps),
      },
      deps
    );
    return applied.success
      ? { success: true }
      : { success: false, error: applied.error };
  };
}
