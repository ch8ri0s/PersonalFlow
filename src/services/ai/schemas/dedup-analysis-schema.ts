// SPDX-License-Identifier: EUPL-1.2
/**
 * Zod schema for LLM-based dedup analysis (Story 29.5)
 *
 * Used with AI SDK 6 `generateText` + `Output.object()` to get structured
 * duplicate analysis output from LLMs (Ollama, Anthropic, OpenAI, Mistral).
 *
 * Liberal use of `.optional()` and `.default()` handles varying LLM output
 * quality across providers.
 */

import { z } from 'zod';

/**
 * Schema for dedup analysis LLM output.
 * Maps to the existing `DuplicationAnalysis` interface.
 */
export const dedupAnalysisSchema = z.object({
  isDuplicate: z.boolean().describe('Whether the two entities are duplicates'),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .default(0.5)
    .describe('Confidence score between 0 and 1'),
  reasoning: z
    .string()
    .optional()
    .default('')
    .describe('Explanation of why the entities are or are not duplicates'),
  matchedFields: z
    .array(z.string())
    .optional()
    .default([])
    .describe('List of fields that matched between the two entities'),
  conflictingFields: z
    .array(z.string())
    .optional()
    .default([])
    .describe(
      'Fields present in BOTH entities but with different values (Story 51.4)'
    ),
});

export type DedupAnalysisOutput = z.infer<typeof dedupAnalysisSchema>;
