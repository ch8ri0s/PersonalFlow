// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM Extraction Helpers (Story 29.5)
 *
 * Helper functions for LLM-based entity extraction and dedup analysis
 * through the generation port (AD-29: Ollama via AIProviderManager).
 * Extracted to keep service files under max-lines.
 */

import type { GenerationPort } from '../../../ai/GenerationPort';
import type { SettingsService } from '../../SettingsService';
import type { ExtractedEntity } from '../../IntelligenceService.types';
import type { DuplicationAnalysis } from '../../../ai/types';
import {
  entityExtractionSchema,
  type ExtractedEntityOutput,
} from '../../../ai/schemas/entity-extraction-schema';
import { dedupAnalysisSchema } from '../../../ai/schemas/dedup-analysis-schema';
import { logger } from '../../../../utils/logger';

/** Timeout for LLM generation calls (30 seconds). */
const LLM_TIMEOUT_MS = 30_000;

/**
 * Race `run` against a timeout; when the timeout wins, the request is
 * aborted through the signal handed to `run`.
 */
function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number
): Promise<T> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error(`LLM call timed out after ${ms}ms`));
    }, ms);
  });
  return Promise.race([run(abort.signal), timeout]).finally(() =>
    clearTimeout(timer)
  );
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
      boolean | null) ?? false;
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
      boolean | null) ?? false;
  const forceRegistry =
    ((await settingsService?.getSetting('ai.localModelDeleted'))?.data as
      boolean | null) ?? false;
  return { useRegistry, forceRegistry };
}

/**
 * Try LLM registry extraction path (Story 29.5, AC #5, #6). Generation goes
 * through the port; an unreachable Ollama is a failure like any other
 * (handled only when the bundled model is gone, otherwise fall through).
 */
export async function tryRegistryExtraction(
  text: string,
  types: string[],
  llmRegistry: GenerationPort | undefined,
  settingsService: SettingsService | undefined
): Promise<RegistryExtractionResult> {
  const { useRegistry, forceRegistry } =
    await readExtractionFlags(settingsService);

  if (!(useRegistry || forceRegistry)) {
    return { handled: false };
  }
  if (!llmRegistry) {
    return { handled: !!forceRegistry };
  }

  try {
    const extracted = await extractEntitiesViaLLM(text, types, llmRegistry);
    logger.info('Entity extraction via generation port', {
      provider: 'ollama',
      entityCount: extracted.length,
    });
    return { handled: true, entities: extracted };
  } catch (err) {
    logger.warn('LLM registry extraction failed, falling back', { err });
    return { handled: !!forceRegistry };
  }
}

/**
 * Extract entities through the port with Zod schema validation.
 */
async function extractEntitiesViaLLM(
  text: string,
  entityTypes: string[],
  port: GenerationPort
): Promise<ExtractedEntity[]> {
  const prompt = buildExtractionPrompt(text, entityTypes);

  const { output } = await withTimeout(
    (abortSignal) =>
      port.generateObject({
        task: 'extraction',
        schema: entityExtractionSchema,
        prompt,
        abortSignal,
      }),
    LLM_TIMEOUT_MS
  );

  if (!output) return [];

  return mapLLMEntitiesToExtracted(output.entities, text);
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
 * Analyze duplication through the generation port (Story 29.5, AD-29).
 * @throws AIModeProviderUnavailableError when Ollama is unreachable.
 */
export async function analyzeDuplicationViaLLM(
  text1: string,
  text2: string,
  llmRegistry: GenerationPort
): Promise<DuplicationAnalysis> {
  const prompt = buildDedupPrompt(text1, text2);

  const { output } = await withTimeout(
    (abortSignal) =>
      llmRegistry.generateObject({
        task: 'dedup',
        schema: dedupAnalysisSchema,
        prompt,
        abortSignal,
      }),
    LLM_TIMEOUT_MS
  );

  if (!output) {
    return {
      isDuplicate: false,
      confidence: 0,
      reasoning: 'LLM returned no output',
      method: 'llm-registry',
    };
  }

  return {
    isDuplicate: output.isDuplicate,
    confidence: output.confidence,
    reasoning: output.reasoning || undefined,
    matchedFields: output.matchedFields,
    // Story 51.4 review follow-up: keep the port path's
    // DuplicationAnalysis shape in parity with the prompt-service path.
    conflictingFields: output.conflictingFields,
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
