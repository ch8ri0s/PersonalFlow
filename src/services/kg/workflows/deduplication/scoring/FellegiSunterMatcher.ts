// SPDX-License-Identifier: EUPL-1.2
/**
 * Explainable Fellegi-Sunter Matcher (Story 52.3, Phase A)
 *
 * Computes a Fellegi-Sunter record-linkage score for a pair of contact-like
 * records: for each comparison field, `m = P(agree | match)` and
 * `u = P(agree | non-match)` combine into a per-field log-likelihood-ratio
 * contribution (`+log2(m/u)` on agreement, `+log2((1-m)/(1-u))` — negative —
 * on disagreement, `0` when either side is missing the field). The sum of
 * per-field contributions is the total match weight; it is mapped through a
 * logistic function to a `normalizedScore` in `[0, 1]` and classified into a
 * band using the SAME thresholds the composite scorer already uses
 * (`DeduplicationConfig.thresholds`).
 *
 * This module is NEW and ISOLATED: it does not touch, replace, or get wired
 * into `ContactDeduplicationStrategy` (the existing composite scorer),
 * `DetectionPipeline`, or `ClusteringService`. Wiring it into the live
 * pipeline is Story 52.4 ("one engine").
 *
 * Field normalizers are REUSED, never reimplemented, from
 * `src/shared/matching/normalize/` (email, phone, name) and
 * `src/utils/normalizationUtils.ts` / `src/utils/contactHelpers.ts`
 * (company, LinkedIn URL).
 *
 * @module deduplication/scoring/FellegiSunterMatcher
 * @see docs/05-implementation/2026-07-08-fellegi-sunter-matcher-design.md
 */
import natural from 'natural';
import {
  DEFAULT_DEDUP_CONFIG,
  validateFellegiSunterWeights,
  type DeduplicationConfig,
  type FsFieldWeights,
} from '../config/DeduplicationConfig';
import {
  EmailNormalizer,
  PhoneNormalizer,
  NameNormalizer,
} from '../../../../../shared/matching/normalize';
import { normalizeCompanyName } from '../../../../../utils/normalizationUtils';
import { normalizeLinkedInUrl } from '../../../../../utils/contactHelpers';
import { cosineSimilarity } from '../../../../ai/helpers/TransformersHelpers';

/**
 * A single contact-like record as seen by the matcher. All fields are
 * optional/nullable — a `FsComparisonRecord` may come from a partial source
 * record and need not have every field populated.
 */
export interface FsComparisonRecord {
  entityId: string;
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  company?: string | null;
  linkedinUrl?: string | null;
  /**
   * Semantic embedding vector (Story 52.4, Phase 1). Already a numeric
   * vector — callers are responsible for converting a stored BLOB (e.g.
   * `Entity.embedding: Buffer`) to `Float32Array` before constructing this
   * record; the matcher never touches raw Buffers.
   */
  embedding?: Float32Array | number[] | null;
}

/** Per-field comparison outcome. */
export type FsAgreement = 'agree' | 'disagree' | 'missing';

/** Explains one field's contribution to the total match score. */
export interface FsFieldContribution {
  field: string;
  valueA: string | null;
  valueB: string | null;
  agreement: FsAgreement;
  weight: number;
}

/** Final classification band, using the shared `DeduplicationConfig.thresholds`. */
export type FsBand = 'auto' | 'review' | 'no_match';

/** Full result of matching two records, with a per-field explanation. */
export interface FsMatchResult {
  totalScore: number;
  normalizedScore: number;
  band: FsBand;
  fieldBreakdown: FsFieldContribution[];
  sameSource: boolean;
  keepSeparate: boolean;
}

/** Options passed to `classify`/`match` that are external to the field scores. */
export interface FsMatchOptions {
  /** Whether the two records originate from the same connector/source. */
  sameSource: boolean;
  /** Whether an aggregation rule has hard-flagged this pair as "never merge". */
  keepSeparate: boolean;
}

/**
 * A single field's comparison definition: how to read its raw value off a
 * record, how to normalize it, and how to decide agreement. Table-driven so
 * `computeFieldBreakdown` is a single small loop instead of a long if-chain
 * (keeps cognitive complexity low).
 */
interface FsFieldDefinition {
  key: keyof DeduplicationConfig['fellegiSunter']['fields'];
  valueOf: (record: FsComparisonRecord) => string | null | undefined;
  normalize: (raw: string) => string;
  agrees: (normalizedA: string, normalizedB: string) => boolean;
}

/**
 * Fields treated as decisive IDENTITY keys by the auto-band evidence gate
 * (Story 52.3 review). Agreement on any of these is strong enough to auto-
 * merge on its own; `name`/`company`/`embedding` are merely corroborating and
 * need a second agreeing field to reach `auto`.
 */
const IDENTITY_KEY_FIELDS = new Set(['email', 'phone', 'linkedin_url']);

/** Full name off a record: prefers `name`, else joins `firstName`/`lastName`. */
function fullNameOf(record: FsComparisonRecord): string | null | undefined {
  if (record.name) return record.name;
  const parts = [record.firstName, record.lastName].filter(
    (part): part is string => !!part && part.trim().length > 0
  );
  return parts.length > 0 ? parts.join(' ') : null;
}

/** `log2(m/u)` — the agreement contribution for a field's weights. */
function agreeWeight(weights: FsFieldWeights): number {
  return Math.log2(weights.m / weights.u);
}

/** `log2((1-m)/(1-u))` — the (negative) disagreement contribution. */
function disagreeWeight(weights: FsFieldWeights): number {
  return Math.log2((1 - weights.m) / (1 - weights.u));
}

/**
 * Explainable Fellegi-Sunter matcher for a pair of contact-like records.
 *
 * @example
 * ```ts
 * const matcher = new FellegiSunterMatcher();
 * const result = matcher.match(recordA, recordB, { sameSource: false, keepSeparate: false });
 * // result.band === 'auto' | 'review' | 'no_match'
 * ```
 */
export class FellegiSunterMatcher {
  private readonly config: DeduplicationConfig;
  private readonly emailNormalizer = new EmailNormalizer();
  private readonly phoneNormalizer = new PhoneNormalizer();
  private readonly nameNormalizer = new NameNormalizer();
  private readonly doubleMetaphone = new natural.DoubleMetaphone();
  private readonly fieldDefinitions: FsFieldDefinition[];

  constructor(options: { config?: DeduplicationConfig } = {}) {
    this.config = options.config ?? DEFAULT_DEDUP_CONFIG;
    // Fail fast on an invalid weight config (m/u out of (0,1) or m<=u) so a
    // bad injected config surfaces here instead of silently poisoning scores
    // with NaN/±Infinity inside the log2 math. (Story 52.3 review)
    const weightErrors = validateFellegiSunterWeights(
      this.config.fellegiSunter
    );
    if (weightErrors.length > 0) {
      throw new Error(
        `Invalid Fellegi-Sunter weight config: ${weightErrors.join('; ')}`
      );
    }
    this.fieldDefinitions = [
      {
        key: 'email',
        valueOf: (r) => r.email,
        normalize: (raw) => this.emailNormalizer.normalize(raw),
        agrees: (a, b) => a === b,
      },
      {
        key: 'phone',
        valueOf: (r) => r.phone,
        normalize: (raw) => this.phoneNormalizer.normalize(raw),
        agrees: (a, b) => a === b,
      },
      {
        key: 'linkedin_url',
        valueOf: (r) => r.linkedinUrl,
        normalize: (raw) => normalizeLinkedInUrl(raw),
        agrees: (a, b) => a === b,
      },
      {
        key: 'name',
        valueOf: fullNameOf,
        normalize: (raw) => this.nameNormalizer.normalize(raw),
        // Name agreement uses DoubleMetaphone PRIMARY-code equality, not exact
        // string equality — "Catherine" and "Katharine" must agree
        // phonetically even though their normalized strings differ. An empty
        // phonetic code (e.g. a non-Latin CJK/Cyrillic/Arabic name that
        // DoubleMetaphone can't encode) must NOT agree with another empty code
        // — otherwise unrelated non-Latin-named people would score as a name
        // match. (Story 52.3 review)
        agrees: (a, b) => {
          const codeA = this.phoneticCode(a);
          const codeB = this.phoneticCode(b);
          return codeA !== '' && codeB !== '' && codeA === codeB;
        },
      },
      {
        key: 'company',
        valueOf: (r) => r.company,
        normalize: (raw) => normalizeCompanyName(raw),
        agrees: (a, b) => a === b,
      },
    ];
  }

  /**
   * DoubleMetaphone primary code for an already-normalized name string.
   * Returns `''` for empty input (never agrees with anything, including
   * another empty code, since callers only reach here with non-empty
   * normalized values — see `computeFieldBreakdown`'s missing-field guard).
   */
  private phoneticCode(normalizedName: string): string {
    if (!normalizedName) return '';
    const [primary] = this.doubleMetaphone.process(normalizedName);
    return primary ?? '';
  }

  /**
   * Compares two records' embedding vectors (Story 52.4, Phase 1). Unlike
   * the table-driven scalar fields, this isn't string equality — it's a
   * cosine similarity against `config.fellegiSunter.embedding.cosineThreshold`
   * — so it's kept as its own small helper rather than forced into
   * `FsFieldDefinition`'s `valueOf`/`normalize`/`agrees` shape.
   *
   * `'missing'` (weight 0) when either side lacks a usable, equal-length
   * embedding vector.
   */
  private compareEmbeddings(
    a: FsComparisonRecord,
    b: FsComparisonRecord
  ): FsFieldContribution {
    const weights = this.config.fellegiSunter.embedding;
    const va = a.embedding;
    const vb = b.embedding;

    if (!weights || !va || !vb || va.length === 0 || va.length !== vb.length) {
      return {
        field: 'embedding',
        valueA: null,
        valueB: null,
        agreement: 'missing',
        weight: 0,
      };
    }

    const cosine = cosineSimilarity(va, vb);
    const agrees = cosine >= weights.cosineThreshold;

    return {
      field: 'embedding',
      valueA: cosine.toFixed(4),
      valueB: cosine.toFixed(4),
      agreement: agrees ? 'agree' : 'disagree',
      weight: agrees ? agreeWeight(weights) : disagreeWeight(weights),
    };
  }

  /**
   * Compares every field between two records and sums their weighted
   * contributions.
   *
   * A field is `'missing'` (weight 0, excluded from agree/disagree) when
   * either side's raw or normalized value is null/empty. Otherwise it is
   * `'agree'` (`+log2(m/u)`) or `'disagree'` (`+log2((1-m)/(1-u))`) per the
   * field's comparator.
   */
  computeFieldBreakdown(
    a: FsComparisonRecord,
    b: FsComparisonRecord
  ): { fieldBreakdown: FsFieldContribution[]; totalScore: number } {
    const fieldBreakdown: FsFieldContribution[] = [];
    let totalScore = 0;

    for (const def of this.fieldDefinitions) {
      const rawA = def.valueOf(a) ?? null;
      const rawB = def.valueOf(b) ?? null;
      const trimmedA = rawA?.trim() ?? '';
      const trimmedB = rawB?.trim() ?? '';

      if (!trimmedA || !trimmedB) {
        fieldBreakdown.push({
          field: def.key,
          valueA: rawA,
          valueB: rawB,
          agreement: 'missing',
          weight: 0,
        });
        continue;
      }

      const normA = def.normalize(trimmedA);
      const normB = def.normalize(trimmedB);

      if (!normA || !normB) {
        fieldBreakdown.push({
          field: def.key,
          valueA: rawA,
          valueB: rawB,
          agreement: 'missing',
          weight: 0,
        });
        continue;
      }

      const weights = this.config.fellegiSunter.fields[def.key];
      const agrees = def.agrees(normA, normB);
      const weight = agrees ? agreeWeight(weights) : disagreeWeight(weights);

      fieldBreakdown.push({
        field: def.key,
        valueA: rawA,
        valueB: rawB,
        agreement: agrees ? 'agree' : 'disagree',
        weight,
      });
      totalScore += weight;
    }

    totalScore += this.maybeAddEmbeddingContribution(a, b, fieldBreakdown);

    return { fieldBreakdown, totalScore };
  }

  /**
   * Appends the embedding field's contribution to `fieldBreakdown` when
   * `config.fellegiSunter.embedding.enabled`, returning its weight (0 when
   * disabled/absent — nothing is appended in that case). Kept as its own
   * method, rather than an inline branch in `computeFieldBreakdown`, purely
   * to keep that method's cyclomatic complexity within the project's Sonar
   * threshold.
   */
  private maybeAddEmbeddingContribution(
    a: FsComparisonRecord,
    b: FsComparisonRecord,
    fieldBreakdown: FsFieldContribution[]
  ): number {
    if (!this.config.fellegiSunter.embedding?.enabled) return 0;
    const contribution = this.compareEmbeddings(a, b);
    fieldBreakdown.push(contribution);
    return contribution.weight;
  }

  /**
   * Maps a log-odds total score to a `[0, 1]` normalized score via the
   * logistic function `1 / (1 + 2^(-totalScore))`.
   */
  normalizeScore(totalScore: number): number {
    return 1 / (1 + Math.pow(2, -totalScore));
  }

  /**
   * Classifies a normalized score into a band, honoring two hard rules:
   *  - `keepSeparate` (an aggregation "never merge" rule) always forces
   *    `'no_match'`, regardless of score.
   *  - `sameSource` (both records from the same connector) never reaches
   *    `'auto'` — an auto-band score is downgraded to `'review'` so a human
   *    confirms same-source merges.
   */
  classify(normalizedScore: number, opts: FsMatchOptions): FsBand {
    if (opts.keepSeparate) return 'no_match';

    const { autoMerge, reviewThreshold } = this.config.thresholds;
    if (normalizedScore >= autoMerge) {
      return opts.sameSource ? 'review' : 'auto';
    }
    if (normalizedScore >= reviewThreshold) return 'review';
    return 'no_match';
  }

  /**
   * Evidence gate on the `auto` band (Story 52.3 review decisions a + "yes").
   * The logistic score lets a single field clear the auto threshold on its
   * own (`m/(m+u)`), which would auto-merge two people who merely share a
   * company or a phonetic name. So the auto band additionally requires that
   * the agreement is *decisive*:
   *  - a strong IDENTITY-KEY agreement (email / phone / linkedin_url), OR
   *  - at least two agreeing fields (corroboration).
   * And an actively DISAGREEING identity key (e.g. a conflicting phone) caps
   * the band at `review` — a real "these might be different people" signal
   * must never be silently outweighed. Only the `auto` band is gated;
   * `review`/`no_match` pass through unchanged.
   */
  private applyEvidenceGate(
    band: FsBand,
    fieldBreakdown: FsFieldContribution[]
  ): FsBand {
    if (band !== 'auto') return band;

    const agreed = fieldBreakdown.filter((f) => f.agreement === 'agree');
    const identityDisagrees = fieldBreakdown.some(
      (f) => f.agreement === 'disagree' && IDENTITY_KEY_FIELDS.has(f.field)
    );
    if (identityDisagrees) return 'review';

    const hasIdentityAgreement = agreed.some((f) =>
      IDENTITY_KEY_FIELDS.has(f.field)
    );
    if (!hasIdentityAgreement && agreed.length < 2) return 'review';

    return 'auto';
  }

  /**
   * Matches two records end-to-end: field breakdown, total score,
   * normalized score, and band.
   */
  match(
    a: FsComparisonRecord,
    b: FsComparisonRecord,
    opts: FsMatchOptions
  ): FsMatchResult {
    const { fieldBreakdown, totalScore } = this.computeFieldBreakdown(a, b);
    const normalizedScore = this.normalizeScore(totalScore);
    const band = this.applyEvidenceGate(
      this.classify(normalizedScore, opts),
      fieldBreakdown
    );

    return {
      totalScore,
      normalizedScore,
      band,
      fieldBreakdown,
      sameSource: opts.sameSource,
      keepSeparate: opts.keepSeparate,
    };
  }
}
