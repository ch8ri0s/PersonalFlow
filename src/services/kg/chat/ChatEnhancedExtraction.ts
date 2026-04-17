// SPDX-License-Identifier: EUPL-1.2
/**
 * Enhanced LLM extraction helper for ChatExtractionService (Story 38-4, FR-AC13).
 *
 * Attempts entity extraction via LLMProviderRegistry when a capable provider
 * is available. Returns null on any failure — callers fall through to the
 * heuristic extraction path.
 */
import type { LLMProviderRegistry } from '../../ai/LLMProviderRegistry';
import { logger } from '../../../utils/logger';

/** Minimal entity shape compatible with ChatExtractionService */
export interface EnhancedExtractedEntity {
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text?: string;
}

/** Timeout for LLM generateText calls (30 seconds). */
const LLM_TIMEOUT_MS = 30_000;

/**
 * Build extraction prompt for chat messages.
 */
function buildChatExtractionPrompt(
  message: string,
  entityTypes: string[]
): string {
  return `Extract entities from the following chat message. Only extract entities of these types: ${entityTypes.join(', ')}.

For each entity, provide:
- name: The entity's name
- type: One of ${entityTypes.join(', ')}
- confidence: A number between 0 and 1 indicating how confident you are
- fields: A key-value map of additional properties (e.g., first_name, last_name, email, company_name, industry, title, phone)

Chat message:
"""
${message.substring(0, 2000)}
"""`;
}

/**
 * Try enhanced extraction via LLMProviderRegistry.
 * Returns extracted entities if a capable provider is available, or null to fall through.
 * Never throws — silently falls back on any error.
 */
export async function tryEnhancedExtraction(
  message: string,
  entityTypes: string[],
  llmRegistry: LLMProviderRegistry | undefined
): Promise<EnhancedExtractedEntity[] | null> {
  if (!llmRegistry) return null;

  try {
    const modelId = await llmRegistry.selectModel('extraction');
    if (!modelId) return null;

    const model = llmRegistry.getModel(modelId);
    const { generateText, Output } = await import('ai');
    const { entityExtractionSchema } =
      await import('../../ai/schemas/entity-extraction-schema');

    const prompt = buildChatExtractionPrompt(message, entityTypes);

    const { output } = await Promise.race([
      generateText({
        model,
        output: Output.object({ schema: entityExtractionSchema }),
        prompt,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('LLM extraction timed out')),
          LLM_TIMEOUT_MS
        )
      ),
    ]);

    if (!output?.entities?.length) return null;

    logger.info('ChatExtractionService: enhanced LLM extraction succeeded', {
      provider: modelId.split(':')[0],
      entityCount: output.entities.length,
    });

    return output.entities
      .filter((e: { name: string; type: string }) => e.name && e.type)
      .map(
        (e: {
          name: string;
          type: string;
          confidence: number;
          fields?: Record<string, any>;
        }) => ({
          type: e.type,
          name: e.name,
          properties: e.fields || {},
          confidence: e.confidence,
          source_text: message.substring(0, 200),
        })
      );
  } catch (error) {
    logger.debug(
      'ChatExtractionService: enhanced extraction unavailable, falling back',
      { error: error instanceof Error ? error.message : String(error) }
    );
    return null;
  }
}
