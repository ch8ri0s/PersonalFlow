// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.4 Phase 3: creation-time dedup-routing helpers, extracted from
 * `ContactCreationWorkflow` to keep that file under the project's
 * `max-lines` ESLint budget.
 *
 * Maps the new (unpersisted) contact + the best raw-similarity candidate
 * into `FsComparisonRecord`s and scores them through `UnifiedDedupMatcher`,
 * so `trySimilarityDedup`'s auto-merge DECISION is band-based rather than
 * a raw-similarity-threshold comparison.
 */
import type { Entity } from '../../../EntityService.types';
import type {
  UnifiedDedupMatcher,
  UnifiedMatchResult,
} from '../../deduplication/scoring/UnifiedDedupMatcher';
import type { FsComparisonRecord } from '../../deduplication/scoring/FellegiSunterMatcher';
import type { ContactCreationWorkflowOptions } from '../ContactWorkflowFacade.types';

/**
 * Maps contact-shaped properties (new `contactData`, or an existing
 * entity's `properties`) into the `FsComparisonRecord` shape
 * `UnifiedDedupMatcher.scorePair` expects. Embedding is intentionally
 * OMITTED here: the new contact is unpersisted at this point in the
 * pipeline (Stage 1b runs before `createContactEntity`) and has no
 * embedding computed yet, so including one side's vector and not the
 * other would never contribute (the matcher treats a missing embedding
 * on either side as `missing`, weight 0). The candidate entity's own
 * embedding is picked up later by the background sweep
 * (`runBackgroundDuplicateCheck` -> `DuplicateScanService`), which runs
 * with both persisted entities.
 */
export function contactDataToFsRecord(props: {
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  linkedin_url?: string;
}): FsComparisonRecord {
  return {
    entityId: '',
    email: props.email ?? null,
    phone: props.phone ?? null,
    firstName: props.first_name ?? null,
    lastName: props.last_name ?? null,
    company: props.company ?? null,
    linkedinUrl: props.linkedin_url ?? null,
  };
}

/**
 * Scores the best raw-similarity candidate through `UnifiedDedupMatcher`
 * and returns its band/result, or `null` when no matcher is wired (caller
 * falls back to the pre-52.4 unconditional-merge behavior). `keepSeparate`
 * cannot be resolved here — the new contact has no entity id yet (it isn't
 * persisted until `createContactEntity` runs later in the pipeline), so a
 * same-source "never merge" aggregation rule can only be enforced once
 * both sides are real entities; that's the background sweep's job.
 * `sameSource` alone already satisfies AC5 for the case that matters most,
 * downgrading a same-source auto-band score to `review`.
 */
export function scoreBestMatchCandidate(
  unifiedMatcher: UnifiedDedupMatcher | undefined,
  contactData: ContactCreationWorkflowOptions['contact_data'],
  candidate: Entity
): UnifiedMatchResult | null {
  if (!unifiedMatcher) return null;

  const newRecord = contactDataToFsRecord(contactData);
  const candidateRecord = contactDataToFsRecord(candidate.properties || {});
  const candidateSource =
    (candidate.properties?.source as string | undefined) ?? candidate.source;

  return unifiedMatcher.scorePair(newRecord, candidateRecord, {
    bId: candidate.id,
    aSource: contactData.source,
    bSource: candidateSource,
  });
}

/**
 * Collect primary + secondary emails and phones for dedupe-key
 * generation. Extracted from `tryHashBasedDedup` so the hash dedup
 * method's cyclomatic complexity stays inside the project budget —
 * each `?.` and `||` counts as a branch (and, since Story 54.2, out of
 * `ContactCreationWorkflow` to keep that file under `max-lines`).
 */
export function gatherDedupeKeyInput(
  contactData: ContactCreationWorkflowOptions['contact_data']
): {
  primaryEmail: string;
  primaryPhone: string;
  allEmails: string[];
  allPhones: string[];
} {
  const primaryEmail = contactData.email || '';
  const primaryPhone = contactData.phone || '';
  const allEmails = [
    primaryEmail,
    ...(contactData.emails?.map((e) => e.address) || []),
  ].filter(Boolean);
  const allPhones = [
    primaryPhone,
    ...(contactData.phones?.map((p) => p.number) || []),
  ].filter(Boolean);
  return { primaryEmail, primaryPhone, allEmails, allPhones };
}
