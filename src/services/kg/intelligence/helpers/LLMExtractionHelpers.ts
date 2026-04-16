// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM Extraction Helpers (Story 29.5)
 *
 * Helper functions for LLM-based entity extraction and dedup analysis
 * via the LLMProviderRegistry. Extracted to keep service files under max-lines.
 */

import { generateText, Output } from 'ai';
import type { LLMProviderRegistry } from '../../../ai/LLMProviderRegistry';
import type { SettingsService } from '../../SettingsService';
import type { ExtractedEntity } from '../../IntelligenceService.types';
import type { DuplicationAnalysis } from '../../../ai/types';
import {
  entityExtractionSchema,
  type ExtractedEntityOutput,
} from '../../../ai/schemas/entity-extraction-schema';
import { dedupAnalysisSchema } from '../../../ai/schemas/dedup-analysis-schema';
import { logger } from '../../../../utils/logger';

/** Timeout for LLM generateText calls (30 seconds). */
const LLM_TIMEOUT_MS = 30_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`LLM call timed out after ${ms}ms`)),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Result from attempting LLM registry extraction.
 * `handled: true` means the registry path was used (success or blocked).
 * `handled: false` means fall through to SLM.
 */
export interface RegistryExtractionResult {
  handled: boolean;
  entities?: ExtractedEntity[];
}

/**
 * Read feature flag settings for extraction routing.
 */
async function readExtractionFlags(settingsService?: SettingsService): Promise<{
  useRegistry: boolean;
  forceRegistry: boolean;
}> {
  const useRegistry =
    ((await settingsService?.getSetting('ai.useRegistryForExtraction'))
      ?.data as boolean | null) ?? false;
  const forceRegistry =
    ((await settingsService?.getSetting('ai.localModelDeleted'))?.data as
      | boolean
      | null) ?? false;
  return { useRegistry, forceRegistry };
}

/**
 * Read feature flag settings for dedup routing.
 */
export async function readDedupFlags(
  settingsService?: SettingsService
): Promise<{
  useRegistry: boolean;
  forceRegistry: boolean;
}> {
  const useRegistry =
    ((await settingsService?.getSetting('ai.useRegistryForDedup'))?.data as
      | boolean
      | null) ?? false;
  const forceRegistry =
    ((await settingsService?.getSetting('ai.localModelDeleted'))?.data as
      | boolean
      | null) ?? false;
  return { useRegistry, forceRegistry };
}

/**
 * Try LLM registry extraction path (Story 29.5, AC #5, #6).
 */
export async function tryRegistryExtraction(
  text: string,
  types: string[],
  llmRegistry: LLMProviderRegistry | undefined,
  settingsService: SettingsService | undefined
): Promise<RegistryExtractionResult> {
  const { useRegistry, forceRegistry } =
    await readExtractionFlags(settingsService);

  if (!(useRegistry || forceRegistry) || !llmRegistry) {
    return { handled: false };
  }

  const modelId = await llmRegistry.selectModel('extraction');
  if (!modelId) return { handled: !!forceRegistry };

  try {
    const model = llmRegistry.getModel(modelId);
    const extracted = await extractEntitiesViaLLM(text, types, model);
    logger.info('Entity extraction via LLM registry', {
      provider: modelId.split(':')[0],
      entityCount: extracted.length,
    });
    return { handled: true, entities: extracted };
  } catch (err) {
    logger.warn('LLM registry extraction failed, falling back', { err });
    return { handled: !!forceRegistry };
  }
}

/**
 * Extract entities using LLM via a pre-resolved model.
 * Uses AI SDK 6 generateText + Output.object() with Zod schema validation.
 *
 * Note: `experimental_output` is the AI SDK 6 field for structured output.
 * Track https://github.com/vercel/ai/issues — when promoted to stable,
 * the field name will change (gracefully returns undefined until updated).
 */
async function extractEntitiesViaLLM(
  text: string,
  entityTypes: string[],
  model: ReturnType<LLMProviderRegistry['getModel']>
): Promise<ExtractedEntity[]> {
  const prompt = buildExtractionPrompt(text, entityTypes);

  const { experimental_output } = await withTimeout(
    generateText({
      model,
      output: Output.object({ schema: entityExtractionSchema }),
      prompt,
    }),
    LLM_TIMEOUT_MS
  );

  if (!experimental_output) return [];

  return mapLLMEntitiesToExtracted(experimental_output.entities, text);
}

/**
 * Build a prompt for LLM-based entity extraction.
 */
function buildExtractionPrompt(text: string, entityTypes: string[]): string {
  return `Extract entities from the following text. Only extract entities of these types: ${entityTypes.join(', ')}.

For each entity, provide:
- name: The entity's name
- type: One of ${entityTypes.join(', ')}
- confidence: A number between 0 and 1 indicating how confident you are
- fields: A key-value map of additional properties (e.g., first_name, last_name, email, company_name, industry)

Text to analyze:
"""
${text.substring(0, 2000)}
"""`;
}

/**
 * Map LLM-extracted entities to the ExtractedEntity interface.
 */
function mapLLMEntitiesToExtracted(
  llmEntities: ExtractedEntityOutput[],
  sourceText: string
): ExtractedEntity[] {
  return llmEntities
    .filter((e) => e.name && e.type)
    .map((e) => ({
      type: e.type as ExtractedEntity['type'],
      name: e.name,
      properties: e.fields || {},
      confidence: e.confidence,
      source_text: sourceText.substring(0, 200),
    }));
}

/**
 * Analyze duplication using LLM via the LLMProviderRegistry (Story 29.5).
 * Uses AI SDK 6 generateText + Output.object() with Zod schema validation.
 */
export async function analyzeDuplicationViaLLM(
  text1: string,
  text2: string,
  llmRegistry: LLMProviderRegistry
): Promise<DuplicationAnalysis> {
  const modelId = await llmRegistry.selectModel('dedup');
  if (!modelId) {
    return {
      isDuplicate: false,
      confidence: 0,
      reasoning: 'No LLM model available',
      method: 'none',
    };
  }

  const model = llmRegistry.getModel(modelId);
  const prompt = buildDedupPrompt(text1, text2);

  const { experimental_output } = await withTimeout(
    generateText({
      model,
      output: Output.object({ schema: dedupAnalysisSchema }),
      prompt,
    }),
    LLM_TIMEOUT_MS
  );

  if (!experimental_output) {
    return {
      isDuplicate: false,
      confidence: 0,
      reasoning: 'LLM returned no output',
      method: 'llm-registry',
    };
  }

  return {
    isDuplicate: experimental_output.isDuplicate,
    confidence: experimental_output.confidence,
    reasoning: experimental_output.reasoning || undefined,
    matchedFields: experimental_output.matchedFields,
    method: 'llm-registry',
  };
}

/**
 * Build a prompt for LLM-based dedup analysis.
 */
function buildDedupPrompt(text1: string, text2: string): string {
  return `Analyze whether the following two entity descriptions refer to the same real-world entity (person, company, etc.).

Entity 1:
"""
${text1.substring(0, 1000)}
"""

Entity 2:
"""
${text2.substring(0, 1000)}
"""

Determine if they are duplicates. Consider name variations, shared contact info, and company associations.`;
}
