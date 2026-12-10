// SPDX-License-Identifier: EUPL-1.2
/**
 * TransformersProvider Helper Functions
 * Extracted to reduce TransformersProvider.ts file size
 */

import type { Entity } from '../../kg/EntityService.types';
import type { DuplicationAnalysis } from '../types';

/**
 * Extract assistant reply from Gemma chat-style pipeline output.
 *
 * Handles every shape Transformers.js may return:
 *   - undefined / null / empty array              -> ''
 *   - [{ generated_text: 'string' }]              -> 'string' (legacy/plain)
 *   - [{ generated_text: [{role, content}, ...] }] -> last assistant message content
 *   - [{ generated_text: { role, content } }]     -> single-message object form
 *
 * Prefers the last assistant message when multiple are present (the model's
 * final reply), falling back to the last message of any role, then to ''.
 * Never returns undefined, never string-coerces an object to '[object Object]'.
 */
export function extractAssistantReply(output: unknown): string {
  if (!Array.isArray(output) || output.length === 0) return '';

  const first = output[0] as { generated_text?: unknown } | undefined;
  const generated = first?.generated_text;

  if (generated == null) return '';

  // Plain string (legacy / non-chat pipelines)
  if (typeof generated === 'string') return generated;

  // Array of chat messages
  if (Array.isArray(generated)) {
    if (generated.length === 0) return '';
    const assistantMessages = generated.filter(
      (m: { role?: unknown }) => m?.role === 'assistant'
    );
    const chosen =
      assistantMessages.length > 0
        ? assistantMessages[assistantMessages.length - 1]
        : generated[generated.length - 1];
    const content = (chosen as { content?: unknown })?.content;
    return typeof content === 'string' ? content : '';
  }

  // Single message object { role, content }
  if (typeof generated === 'object') {
    const content = (generated as { content?: unknown }).content;
    return typeof content === 'string' ? content : '';
  }

  return '';
}

/**
 * Calculate cosine similarity between embeddings
 */
export function cosineSimilarity(
  a: Float32Array | number[],
  b: Float32Array | number[]
): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) return 0;

  return dotProduct / (normA * normB);
}

/**
 * Convert extracted data to Entity format
 */
export function convertToEntityFormat(extracted: any): Entity {
  return {
    id: `temp-${Date.now()}-${Math.random()}`,
    type: extracted.type,
    name: extracted.name,
    properties: extracted.properties || {},
    is_current: 1,
    confidence: 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    deleted_at: null,
  };
}

/**
 * Embedding-only dedup verdict (Story 91.8): the cosine is kept as
 * `confidence`, but a guess is never a merge verdict — `isDuplicate: false`
 * and the pair goes to review.
 */
export function createReviewDuplicationResult(
  similarity: number,
  method: string
): DuplicationAnalysis {
  return {
    isDuplicate: false,
    confidence: similarity,
    reasoning: `Embedding-based similarity: ${(similarity * 100).toFixed(1)}% (no AI verdict, needs review)`,
    method,
    requiresReview: true,
  };
}

/**
 * Create error duplication result (always for review, Story 91.8).
 */
export function createErrorDuplicationResult(
  reasoning = 'Analysis failed'
): DuplicationAnalysis {
  return {
    isDuplicate: false,
    confidence: 0,
    reasoning,
    method: 'error',
    requiresReview: true,
  };
}
