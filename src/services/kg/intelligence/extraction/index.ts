// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity extraction utilities
 */

export {
  ENTITY_EXTRACTION_PROMPT,
  EMAIL_SIGNATURE_PROMPT,
  LINKEDIN_BIO_PROMPT,
  buildExtractionPrompt,
  detectTextContext,
} from './prompts';

export {
  parseExtractionOutput,
  calculateConfidence,
  deduplicateEntities,
} from './parsers';
