// SPDX-License-Identifier: EUPL-1.2
/**
 * Zod schema for LLM-based entity extraction (Story 29.5)
 *
 * Used with AI SDK 6 `generateText` + `Output.object()` to get structured
 * entity extraction output from LLMs (Ollama, Anthropic, OpenAI, Mistral).
 *
 * Liberal use of `.optional()` and `.default()` handles varying LLM output
 * quality across providers.
 */

import { z } from 'zod';

/**
 * Schema for a single extracted entity from LLM output.
 * Maps to the existing `ExtractedEntity` interface.
 */
const extractedEntitySchema = z.object({
  name: z.string().describe('The name of the extracted entity'),
  type: z
    .enum(['Contact', 'Company', 'Email', 'Phone'])
    .describe('The type of entity'),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .default(0.8)
    .describe('Confidence score between 0 and 1'),
  fields: z
    .record(z.string(), z.string())
    .optional()
    .default({})
    .describe('Additional fields extracted for this entity'),
});

/**
 * Top-level schema for entity extraction LLM output.
 */
export const entityExtractionSchema = z.object({
  entities: z
    .array(extractedEntitySchema)
    .describe('List of extracted entities'),
});

export type EntityExtractionOutput = z.infer<typeof entityExtractionSchema>;
export type ExtractedEntityOutput = z.infer<typeof extractedEntitySchema>;
