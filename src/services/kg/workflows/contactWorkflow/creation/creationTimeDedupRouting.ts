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
import { buildFsPair } from '../../deduplication/scoring/buildFsPair';
import { extractScoringFields } from '../../deduplication/blocking/contactKeyFields';
import type { ContactCreationWorkflowOptions } from '../ContactWorkflowFacade.types';

/**
 * Scores the best raw-similarity candidate through `UnifiedDedupMatcher`
 * and returns its band/result, or `null` when no matcher is wired (caller
 * falls back to the pre-52.4 unconditional-merge behavior). `keepSeparate`
 * cannot be resolved here — the new contact has no entity id yet (it isn't
 * persisted until `createContactEntity` runs later in the pipeline), so a
 * same-source "never merge" aggregation rule can only be enforced once
 * both sides are real entities; that's the background sweep's job.
 * `sameSource` alone already satisfies AC5 for the case that matters most,
 * downgrading a same-source auto-band score to `review`. With no id for the
 * new contact, `sameSource` stays on the `source` string compare.
 *
 * DW-358: both sides go through the shared pair builder, built from their
 * properties with the full email/phone lists (`extractScoringFields`), so a
 * new contact whose second email is the candidate's only one scores an email
 * match, as the sweep and the scan would. Embedding is intentionally omitted
 * on both sides: the new contact is unpersisted (Stage 1b runs before
 * `createContactEntity`) and has none yet, and one side's vector alone never
 * contributes (the matcher treats a missing embedding as `missing`, weight
 * 0). The background sweep scores the pair again with both persisted.
 */
export function scoreBestMatchCandidate(
  unifiedMatcher: UnifiedDedupMatcher | undefined,
  contactData: ContactCreationWorkflowOptions['contact_data'],
  candidate: Entity
): UnifiedMatchResult | null {
  if (!unifiedMatcher) return null;

  const [newRecord, candidateRecord] = buildFsPair(
    { id: '', fields: extractScoringFields(contactData) },
    {
      id: candidate.id,
      fields: extractScoringFields(candidate.properties ?? {}),
    }
  );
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
