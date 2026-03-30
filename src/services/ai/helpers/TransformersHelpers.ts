// SPDX-License-Identifier: EUPL-1.2
/**
 * TransformersProvider Helper Functions
 * Extracted to reduce TransformersProvider.ts file size
 */

import type { Entity } from '../../kg/EntityService.types';
import type { DuplicationAnalysis } from '../types';

/**
 * Extract assistant reply from Gemma chat-style pipeline output.
 * Handles both array-of-messages (chat format) and plain string (legacy) formats.
 */
export function extractAssistantReply(output: any[]): string {
  const generated = output[0]?.generated_text;
  return Array.isArray(generated)
    ? (generated.find((m: any) => m.role === 'assistant')?.content ?? '')
    : (generated ?? '');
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
 * Create duplication analysis result from similarity score
 */
export function createDuplicationResult(
  similarity: number,
  method: string
): DuplicationAnalysis {
  return {
    isDuplicate: similarity > 0.85,
    confidence: similarity,
    reasoning: `Embedding-based similarity: ${(similarity * 100).toFixed(1)}%`,
    method,
  };
}

/**
 * Create error duplication result
 */
export function createErrorDuplicationResult(): DuplicationAnalysis {
  return {
    isDuplicate: false,
    confidence: 0,
    reasoning: 'Analysis failed',
    method: 'error',
  };
}
