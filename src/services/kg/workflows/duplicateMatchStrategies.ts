// SPDX-License-Identifier: EUPL-1.2
/** Match strategy helpers for DuplicateScanService — extracted for file-size compliance. */

import type { Entity } from '../../../types/kg';
import type { MatchReason, MatchReasonType } from '../../../types/duplicate';
import { cosineSimilarity } from '../../ai/helpers/TransformersHelpers';
import { normalizeForMatch } from '../../../shared/matching/normalize';
import * as fuzz from 'fuzzball';
import type {
  FsComparisonRecord,
  FsFieldContribution,
} from './deduplication/scoring/FellegiSunterMatcher';

/**
 * Email normalization for duplicate matching.
 *
 * Must preserve raw inputs (even invalid emails) for cross-row comparison,
 * so this does NOT route through the canonical {@link Email.check} which
 * would return `null` for malformed inputs and break dup detection on
 * data-quality outliers.
 *
 * Canonical implementation lives at `src/shared/matching/normalize/Email.ts`
 * as `normalizeForMatch`. This export is kept as the stable name for the
 * three existing consumers (`DuplicateDetectionService`, `ValidationService`,
 * and the local `checkEmailExactMatch`).
 */
export const normalizeEmailForMatch = normalizeForMatch;

/**
 * Cosine-similarity threshold above which a candidate pair earns the
 * `embedding_similar` reason (Story 45.4 / Story 4.1a). 0.85 is the
 * substrate-spec default; user-tunable threshold UI is deferred.
 */
export const EMBEDDING_SIMILAR_COSINE_THRESHOLD = 0.85;

export function checkEmailExactMatch(
  contact1: Entity,
  contact2: Entity,
  reasons: MatchReason[]
): void {
  const email1 = contact1.properties?.email;
  const email2 = contact2.properties?.email;

  if (email1 && email2) {
    const normalized1 = normalizeEmailForMatch(email1);
    const normalized2 = normalizeEmailForMatch(email2);

    if (normalized1 === normalized2) {
      reasons.push({
        type: 'email_exact',
        field: 'email',
        similarity: 1.0,
        details: `Emails match: ${normalized1}`,
      });
    }
  }
}

export function checkNameFuzzyMatch(
  contact1: Entity,
  contact2: Entity,
  reasons: MatchReason[]
): void {
  const firstName1 = contact1.properties?.first_name;
  const lastName1 = contact1.properties?.last_name;
  const firstName2 = contact2.properties?.first_name;
  const lastName2 = contact2.properties?.last_name;

  if (firstName1 && firstName2) {
    const similarity =
      fuzz.ratio(firstName1.toLowerCase(), firstName2.toLowerCase()) / 100;
    if (similarity >= 0.8) {
      reasons.push({
        type: 'name_fuzzy',
        field: 'first_name',
        similarity,
        details: `First names similar: ${firstName1} ≈ ${firstName2}`,
      });
    }
  }

  if (lastName1 && lastName2) {
    const similarity =
      fuzz.ratio(lastName1.toLowerCase(), lastName2.toLowerCase()) / 100;
    if (similarity >= 0.8) {
      reasons.push({
        type: 'name_fuzzy',
        field: 'last_name',
        similarity,
        details: `Last names similar: ${lastName1} ≈ ${lastName2}`,
      });
    }
  }
}

export function checkPhoneMatch(
  contact1: Entity,
  contact2: Entity,
  reasons: MatchReason[]
): void {
  const phone1 = contact1.properties?.phone;
  const phone2 = contact2.properties?.phone;

  if (phone1 && phone2) {
    const normalized1 = phone1.replaceAll(/\D/g, '');
    const normalized2 = phone2.replaceAll(/\D/g, '');

    if (normalized1 === normalized2 && normalized1.length >= 10) {
      reasons.push({
        type: 'phone_match',
        field: 'phone',
        similarity: 1.0,
        details: `Phones match: ${normalized1}`,
      });
    }
  }
}

/**
 * Story 45.4 / Story 4.1a — populate the `embedding_similar` match reason
 * when both contacts have a stored embedding BLOB and their cosine
 * similarity meets the threshold. Skips silently when either embedding is
 * missing (the pair is re-evaluated on the next dedup pass once both
 * embeddings land via Story 45.3's pipeline).
 *
 * Cost is bounded by the candidate-pair count from blocking, NOT entity
 * count squared, so the Story 4.1 30s/1000-entity AC is preserved.
 */
export function checkEmbeddingSimilar(
  contact1: Entity,
  contact2: Entity,
  reasons: MatchReason[]
): void {
  const e1 = contact1.embedding;
  const e2 = contact2.embedding;
  if (!e1 || !e2) return;

  const v1 = bufferToFloat32(e1);
  const v2 = bufferToFloat32(e2);
  if (v1.length === 0 || v1.length !== v2.length) return;

  const sim = cosineSimilarity(v1, v2);
  if (sim >= EMBEDDING_SIMILAR_COSINE_THRESHOLD) {
    reasons.push({
      type: 'embedding_similar',
      field: 'embedding',
      similarity: sim,
      details: `Semantic similarity: ${Math.round(sim * 100)}%`,
    });
  }
}

/**
 * Reinterpret a SQLite BLOB-as-Buffer as a Float32Array view over the same
 * underlying bytes. Zero-copy when byteOffset/length are aligned, which
 * better-sqlite3's Buffer payload always is.
 */
function bufferToFloat32(buf: Buffer): Float32Array {
  if (buf.byteLength % 4 !== 0) return new Float32Array(0);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

export function calculateMultiStrategyConfidence(
  reasons: MatchReason[]
): number {
  if (reasons.length === 0) return 0;

  const weights: Record<MatchReasonType, number> = {
    email_exact: 1.0,
    phone_match: 0.9,
    name_fuzzy: 0.7,
    embedding_similar: 0.8,
    linkedin_url_match: 0.95,
    company_match: 0.5,
  };

  let totalWeight = 0,
    weightedSum = 0;
  for (const reason of reasons) {
    const weight = weights[reason.type] || 0.5;
    weightedSum += (reason.similarity || 0.5) * weight;
    totalWeight += weight;
  }

  return totalWeight > 0 ? weightedSum / totalWeight : 0;
}

/**
 * Story 52.4 Phase 3: maps an `Entity` (as scanned by `DuplicateScanService`)
 * into the `FsComparisonRecord` shape `UnifiedDedupMatcher.scorePair` needs.
 * Reuses this file's own `bufferToFloat32` — kept local rather than
 * exported/shared, same rationale as `UnifiedDedupMatcher`'s own copy (see
 * that module's doc comment): there is no single shared exported version
 * across the tree.
 */
export function entityToFsRecord(entity: Entity): FsComparisonRecord {
  const props = entity.properties ?? {};
  return {
    entityId: entity.id,
    email: props.email ?? null,
    phone: props.phone ?? null,
    firstName: props.first_name ?? null,
    lastName: props.last_name ?? null,
    company: props.company ?? null,
    linkedinUrl: props.linkedin_url ?? null,
    embedding: entity.embedding ? bufferToFloat32(entity.embedding) : null,
  };
}

/**
 * Story 52.4 Phase 3: maps a Fellegi-Sunter field breakdown into the legacy
 * `MatchReason[]` shape scan consumers (`duplicate_suggestions.match_reasons`)
 * expect, so `DuplicateScanService`'s stored/returned shape is unchanged by
 * the one-engine swap. Only `agree`d fields become a reason (mirroring the
 * old per-strategy checks, which only ever pushed a reason on a match).
 *
 * Story 52.4 review: `linkedin_url` and `company` agreements now map to their
 * own reason types so a pair whose only agreement is one of these is surfaced
 * as a suggestion (previously it scored a match but was dropped by the
 * "at least one reason" gate in DuplicateScanService).
 */
const FIELD_TO_REASON_TYPE: Partial<Record<string, MatchReasonType>> = {
  email: 'email_exact',
  phone: 'phone_match',
  name: 'name_fuzzy',
  embedding: 'embedding_similar',
  linkedin_url: 'linkedin_url_match',
  company: 'company_match',
};

export function buildMatchReasonsFromBreakdown(
  fieldBreakdown: FsFieldContribution[]
): MatchReason[] {
  const reasons: MatchReason[] = [];
  for (const contribution of fieldBreakdown) {
    if (contribution.agreement !== 'agree') continue;
    const type = FIELD_TO_REASON_TYPE[contribution.field];
    if (!type) continue;
    reasons.push({
      type,
      field: contribution.field,
      similarity: 1.0,
      details: `${contribution.field} match: ${contribution.valueA} ≈ ${contribution.valueB}`,
    });
  }
  return reasons;
}
