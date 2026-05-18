// SPDX-License-Identifier: EUPL-1.2
/**
 * Match-side normalization seam.
 *
 * Re-exports the per-field normalizers used by the deduplication scoring
 * pipeline and the workflow-level cross-row match comparisons.
 *
 * For the validation-side equivalents (acceptable-to-store checks), see
 * `src/shared/validation/field/`. The two modules answer different questions
 * and must not be unified.
 *
 * @module shared/matching/normalize
 */

export {
  EmailNormalizer,
  type EmailNormalizerOptions,
  normalizeForMatch,
} from './Email';

export {
  NameNormalizer,
  type NameNormalizerOptions,
  type ParsedName,
} from './Name';

export {
  PhoneNormalizer,
  type PhoneNormalizerOptions,
  type ParsedPhone,
} from './Phone';
