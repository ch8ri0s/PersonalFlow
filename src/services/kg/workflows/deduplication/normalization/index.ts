// SPDX-License-Identifier: EUPL-1.2
/**
 * Normalization Module Exports
 *
 * @module deduplication/normalization
 */

export {
  EmailNormalizer,
  type EmailNormalizerOptions,
} from './EmailNormalizer';

export {
  NameNormalizer,
  type NameNormalizerOptions,
  type ParsedName,
} from './NameNormalizer';

export {
  PhoneNormalizer,
  type PhoneNormalizerOptions,
  type ParsedPhone,
} from './PhoneNormalizer';
