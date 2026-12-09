// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager Helper Functions
 * Extracted to reduce AIProviderManager.ts file size and complexity.
 *
 * Story 91.1 (AD-29): generation routing no longer depends on `ai.mode` or
 * on the "active" provider — it always goes to Ollama. The cloud chat
 * helpers and the cross-provider fallback executor are gone.
 */

import type { AIProvider } from '../types';

type ProviderAvailable = (name: string) => Promise<boolean>;

/**
 * Determine the provider reported as "active" in AI status (status only).
 *
 * - 'auto' → 'ollama' when it answers, otherwise 'transformers'
 * - 'ollama' → throws when Ollama is unavailable (the manager catches it)
 * - 'transformers' → 'transformers'
 */
export async function selectActiveProviderName(
  preferredProvider: 'auto' | 'transformers' | 'ollama',
  isProviderAvailable: ProviderAvailable
): Promise<string> {
  if (preferredProvider === 'auto') {
    const ollamaAvailable = await isProviderAvailable('ollama');
    return ollamaAvailable ? 'ollama' : 'transformers';
  }
  if (preferredProvider === 'ollama') {
    const ollamaAvailable = await isProviderAvailable('ollama');
    if (!ollamaAvailable) {
      throw new Error(
        'Ollama provider is not available but was explicitly requested'
      );
    }
    return 'ollama';
  }
  return 'transformers';
}

/**
 * Initialize all providers in parallel
 */
export async function initializeProviders(
  providers: Map<string, AIProvider>
): Promise<void> {
  await Promise.all(
    Array.from(providers.values()).map(async (provider) => {
      try {
        await provider.initialize();
      } catch {
        // Providers handle their own errors - continue
      }
    })
  );
}

/**
 * Cleanup all providers in parallel
 */
export async function cleanupProviders(
  providers: Map<string, AIProvider>
): Promise<void> {
  await Promise.all(
    Array.from(providers.values()).map(async (provider) => {
      if (provider.cleanup) {
        await provider.cleanup();
      }
    })
  );
}
