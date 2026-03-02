// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager Helper Functions
 * Extracted to reduce AIProviderManager.ts file size and complexity
 */

import type { AIProvider } from '../types';

/**
 * Determine active provider based on configuration and availability
 */
export async function selectActiveProviderName(
  preferredProvider: 'auto' | 'transformers' | 'ollama',
  isProviderAvailable: (name: string) => Promise<boolean>
): Promise<string> {
  if (preferredProvider === 'auto') {
    // Auto mode: prefer Ollama if available, fall back to Transformers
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

  // Default to transformers
  return 'transformers';
}

/**
 * Execute operation with fallback to transformers provider
 */
export async function executeWithFallback<T>(
  activeProvider: AIProvider | undefined,
  activeProviderName: string,
  fallbackProvider: AIProvider | undefined,
  enableFallback: boolean,
  operation: (provider: AIProvider) => Promise<T>
): Promise<T> {
  if (!activeProvider) {
    throw new Error('No active provider available');
  }

  try {
    return await operation(activeProvider);
  } catch (error) {
    // Fall back to Transformers.js if enabled
    if (
      enableFallback &&
      activeProviderName !== 'transformers' &&
      fallbackProvider
    ) {
      return await operation(fallbackProvider);
    }
    throw error;
  }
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
