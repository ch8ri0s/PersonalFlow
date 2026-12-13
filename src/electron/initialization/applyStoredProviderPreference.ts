// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../utils/logger';
import type { AIProviderManager } from '../../services/ai/AIProviderManager';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';

/** The one settings call this step makes. */
export interface ProviderPreferenceSettings {
  getSetting(key: string): Promise<ServiceResult<unknown>>;
}

const KNOWN_PREFERENCES = ['ollama', 'auto', 'transformers'] as const;
type ProviderPreference = (typeof KNOWN_PREFERENCES)[number];

function isKnownPreference(value: unknown): value is ProviderPreference {
  return KNOWN_PREFERENCES.includes(value as ProviderPreference);
}

/**
 * Apply a stored AI provider preference (Story 23.0, Phase 5.5).
 *
 * Nothing writes `ai_provider_preference` any more: the first-launch hardware
 * check that set it was retired with its IPC channels (DW-823), so a new
 * install stays on the manager's default (`auto`). An install that the old
 * check pinned (for example to `ollama`) keeps that preference. Any failure
 * leaves the default in place; startup never stops here.
 */
export async function applyStoredProviderPreference(
  settings: ProviderPreferenceSettings | null | undefined,
  aiProviderManager: Pick<AIProviderManager, 'setActiveProvider'>
): Promise<void> {
  if (!settings) {
    logger.debug(
      'Settings service not available, skipping provider preference'
    );
    return;
  }

  const prefResult = await settings
    .getSetting('ai_provider_preference')
    .catch(() => null);
  if (!prefResult?.success || !isKnownPreference(prefResult.data)) return;

  const pref = prefResult.data;
  try {
    await aiProviderManager.setActiveProvider(pref);
    logger.info(`Stored AI provider preference applied: ${pref}`);
  } catch (error) {
    logger.debug('AI provider preference not applied (will use default)', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
