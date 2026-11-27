// SPDX-License-Identifier: EUPL-1.2
/**
 * Unified Deduplication Matcher (Story 52.4, Phase 1)
 *
 * The single scoring entry-point all dedup call sites will eventually route
 * through: `ComparisonService` (composite/live pipeline), creation-time
 * duplicate checking, and the background scan path. This module ONLY
 * introduces the adapter itself — Phase 1 does NOT rewire any of those
 * callers (that's Phase 2/3). It exists in isolation, wrapping
 * `FellegiSunterMatcher` (Story 52.3) and resolving the two inputs that
 * matcher can't derive on its own:
 *
 *  - `sameSource` — whether two records/entities originate from the same
 *    connector, derived from `ContactSourceRecordRepository` when entity ids
 *    are available, or from explicit source strings passed by the caller.
 *  - `keepSeparate` — whether an aggregation "never merge" rule exists for
 *    the pair, derived from `AggregationRuleService`.
 *
 * Two entry points cover the two shapes callers already have in hand:
 *  - `scorePair` — works directly on `FsComparisonRecord`s (e.g. contact
 *    source records, LinkedIn capture payloads).
 *  - `scoreNormalized` — adapts a `NormalizedEntity` pair (the shape
 *    `ComparisonService`/`ContactDeduplicationStrategy` already produce) and
 *    returns a `SimilarityScore`, so Phase 2 can drop this in as a
 *    same-shape replacement with no caller-side type changes.
 *
 * @module deduplication/scoring/UnifiedDedupMatcher
 */
import {
  FellegiSunterMatcher,
  type FsBand,
  type FsComparisonRecord,
  type FsFieldContribution,
} from './FellegiSunterMatcher';
import type { DeduplicationConfig } from '../config/DeduplicationConfig';
import type { AggregationRuleService } from '../AggregationRuleService';
import type { ContactSourceRecordRepository } from '../../../../../repositories/ContactSourceRecordRepository';
import type { NormalizedEntity, SimilarityScore } from '../interfaces';

/**
 * Optional entity identifiers/sources accompanying a `scorePair` call. Both
 * `sameSource` and `keepSeparate` resolution are best-effort: when the
 * inputs needed to resolve them aren't supplied (no repo/service injected,
 * or no ids given), they default to `false` rather than throwing — Phase 1
 * callers that don't yet have entity ids (e.g. two raw capture payloads)
 * still get a usable score, just without the same-source/keep-separate
 * hard rules applied.
 */
export interface ScorePairIds {
  aId?: string;
  bId?: string;
  aSource?: string;
  bSource?: string;
}

/** Result of `scorePair`: the FS result plus the resolved hard-rule inputs. */
export interface UnifiedMatchResult {
  overall: number;
  band: FsBand;
  isDuplicate: boolean;
  fieldScores: Record<string, number>;
  fieldBreakdown: FsFieldContribution[];
  sameSource: boolean;
  keepSeparate: boolean;
}

/** Constructor dependencies — all optional so tests can inject a subset. */
export interface UnifiedDedupMatcherDeps {
  config?: DeduplicationConfig;
  matcher?: FellegiSunterMatcher;
  /** DW-348: same-source reads live (not tombstoned) records only. */
  sourceRecordRepo?: Pick<ContactSourceRecordRepository, 'getLiveByEntity'>;
  aggregationRuleService?: AggregationRuleService;
}

/**
 * Maps an `FsFieldContribution[]` breakdown to the `Record<field, number>`
 * shape `duplicate_group_members.field_scores` (and `SimilarityScore`)
 * expect: `agree` -> 1, `disagree` -> 0, `missing` fields are OMITTED
 * entirely (not 0) since "missing" isn't a similarity judgment.
 */
function fieldScoresFromBreakdown(
  fieldBreakdown: FsFieldContribution[]
): Record<string, number> {
  const fieldScores: Record<string, number> = {};
  for (const contribution of fieldBreakdown) {
    if (contribution.agreement === 'missing') continue;
    fieldScores[contribution.field] =
      contribution.agreement === 'agree' ? 1 : 0;
  }
  return fieldScores;
}

/**
 * Builds a short human-readable explanation string from the top (by
 * absolute weight) non-missing field contributions.
 */
function explanationFromBreakdown(
  fieldBreakdown: FsFieldContribution[]
): string {
  const ranked = fieldBreakdown
    .filter((f) => f.agreement !== 'missing')
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, 3);

  if (ranked.length === 0) return 'No comparable fields';
  return ranked.map((f) => `${f.field}: ${f.agreement}`).join(', ');
}

/**
 * Reinterprets a SQLite BLOB-as-Buffer as a Float32Array view over the same
 * underlying bytes. Mirrors the private helpers already duplicated in
 * `duplicateMatchStrategies.ts` and `DuplicationIntelligenceService.ts` —
 * there is no shared exported version to import (Phase 1 doesn't introduce
 * one; see those files for the identical pattern).
 */
function bufferToFloat32(buf: Buffer | undefined): Float32Array | null {
  if (!buf || buf.byteLength % 4 !== 0) return null;
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

/**
 * Single scoring adapter over `FellegiSunterMatcher`. Resolves
 * `sameSource`/`keepSeparate` from injected repos/services (when available)
 * and normalizes the result into the two shapes dedup callers need.
 */
export class UnifiedDedupMatcher {
  private readonly matcher: FellegiSunterMatcher;
  private readonly sourceRecordRepo?: NonNullable<
    UnifiedDedupMatcherDeps['sourceRecordRepo']
  >;
  private readonly aggregationRuleService?: AggregationRuleService;

  constructor(deps: UnifiedDedupMatcherDeps = {}) {
    this.matcher =
      deps.matcher ?? new FellegiSunterMatcher({ config: deps.config });
    this.sourceRecordRepo = deps.sourceRecordRepo;
    this.aggregationRuleService = deps.aggregationRuleService;
  }

  /**
   * Scores a pair of `FsComparisonRecord`s end-to-end: resolves
   * `sameSource`/`keepSeparate`, delegates to `FellegiSunterMatcher.match`,
   * and adapts the result's field breakdown into a `[0,1]` `fieldScores` map.
   */
  scorePair(
    a: FsComparisonRecord,
    b: FsComparisonRecord,
    ids: ScorePairIds = {}
  ): UnifiedMatchResult {
    const sameSource = this.resolveSameSource(ids);
    const keepSeparate = this.resolveKeepSeparate(ids);

    const fs = this.matcher.match(a, b, { sameSource, keepSeparate });

    return {
      overall: fs.normalizedScore,
      band: fs.band,
      isDuplicate: fs.band !== 'no_match',
      fieldScores: fieldScoresFromBreakdown(fs.fieldBreakdown),
      fieldBreakdown: fs.fieldBreakdown,
      sameSource,
      keepSeparate,
    };
  }

  /**
   * Adapts a `NormalizedEntity` pair (the shape `ComparisonService`/
   * `ContactDeduplicationStrategy` already produce) into `FsComparisonRecord`s,
   * scores them via `scorePair`, and returns a `SimilarityScore` — the exact
   * shape `ComparisonService.compareEntities` returns today, so Phase 2 can
   * swap the call site with no consumer-facing type change.
   */
  scoreNormalized(a: NormalizedEntity, b: NormalizedEntity): SimilarityScore {
    const recordA = this.toFsRecord(a);
    const recordB = this.toFsRecord(b);

    const result = this.scorePair(recordA, recordB, {
      aId: a.id,
      bId: b.id,
      aSource: a.originalEntity?.source,
      bSource: b.originalEntity?.source,
    });

    return {
      overall: result.overall,
      fieldScores: result.fieldScores,
      explanation: explanationFromBreakdown(result.fieldBreakdown),
    };
  }

  private toFsRecord(entity: NormalizedEntity): FsComparisonRecord {
    const normalizedFields = entity.normalizedFields ?? {};
    const properties = entity.originalEntity?.properties ?? undefined;

    return {
      entityId: entity.id,
      email: normalizedFields.email ?? null,
      phone: normalizedFields.phone ?? null,
      firstName: normalizedFields.firstName ?? null,
      lastName: normalizedFields.lastName ?? null,
      company: normalizedFields.company ?? null,
      linkedinUrl: properties?.linkedin_url ?? properties?.linkedinUrl ?? null,
      embedding: bufferToFloat32(entity.originalEntity?.embedding),
    };
  }

  /**
   * `sameSource` resolution order:
   *  1. `ContactSourceRecordRepository`, if injected, both ids given and
   *     BOTH entities have at least one live source record — intersect the
   *     connectors that wrote them (DW-348: a tombstoned record — a deleted
   *     Apple card — no longer counts). DW-358: this wins over the
   *     `aSource`/`bSource` strings, so a stale `properties.source` neither
   *     joins two contacts from different connectors nor splits two from
   *     the same one.
   *  2. Explicit `aSource`/`bSource` strings, if both given — direct compare
   *     (a side without live records, or the creation-time check, which has
   *     no id for the new contact).
   *  3. Default `false` (can't determine -> treat as not same-source, the
   *     conservative choice since `sameSource=true` only ever DOWNGRADES a
   *     band, never upgrades one — see `FellegiSunterMatcher.classify`).
   */
  private resolveSameSource(ids: ScorePairIds): boolean {
    const fromRecords = this.sameSourceFromLiveRecords(ids);
    if (fromRecords !== undefined) return fromRecords;

    // Guard `!= null` (not `!== undefined`): a scanned entity with no source
    // column yields a runtime `null` (e.g. DuplicateScanService reads
    // `entity.source`), and `null.trim()` would throw and abort the whole
    // scan. A missing source on either side falls through to the
    // conservative `false` (not same-source) below.
    if (ids.aSource != null && ids.bSource != null) {
      // Normalize casing/whitespace before comparing — every other field is
      // normalized, so 'LinkedIn' vs 'linkedin' (or a trailing space from an
      // import) must not read as different sources and defeat the
      // same-source-never-auto-joins guard. (Story 52.4 review)
      return (
        ids.aSource.trim().toLowerCase() === ids.bSource.trim().toLowerCase()
      );
    }

    return false;
  }

  /**
   * Step 1 of {@link resolveSameSource}: whether the two entities' live
   * source records share a connector, or undefined when that cannot be told
   * (no repo, a missing id, or a side with no live record).
   */
  private sameSourceFromLiveRecords(ids: ScorePairIds): boolean | undefined {
    if (!this.sourceRecordRepo || !ids.aId || !ids.bId) return undefined;
    const connectorsA = new Set(
      this.sourceRecordRepo.getLiveByEntity(ids.aId).map((r) => r.connector)
    );
    if (connectorsA.size === 0) return undefined;
    const connectorsB = this.sourceRecordRepo
      .getLiveByEntity(ids.bId)
      .map((r) => r.connector);
    if (connectorsB.length === 0) return undefined;
    return connectorsB.some((connector) => connectorsA.has(connector));
  }

  /**
   * `keepSeparate` resolution: only resolvable via `AggregationRuleService`
   * with both entity ids present. Defaults `false` (no hard "never merge"
   * rule known) otherwise.
   */
  private resolveKeepSeparate(ids: ScorePairIds): boolean {
    if (this.aggregationRuleService && ids.aId && ids.bId) {
      return this.aggregationRuleService.isKeepSeparate(ids.aId, ids.bId);
    }
    return false;
  }
}
