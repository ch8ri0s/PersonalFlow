// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager Helper Functions
 * Extracted to reduce AIProviderManager.ts file size and complexity
 */

import type { AIMode, AIProvider, Message } from '../types';
import { AIModeProviderUnavailableError } from '../types';
import type { LLMTask } from '../llm-types';

type ProviderAvailable = (name: string) => Promise<boolean>;

async function selectForMode(
  mode: AIMode,
  isProviderAvailable: ProviderAvailable
): Promise<string> {
  if (mode === 'local') return 'transformers';
  // mode='cloud': the active provider stays 'transformers' for the local-only
  // pipelines (embeddings/extraction/dedup). Chat is served by the
  // LLMProviderRegistry-selected cloud provider via AIProviderManager.chat()'s
  // cloud branch (#593), not by the active provider.
  if (mode === 'cloud') return 'transformers';
  // mode === 'ollama'
  const ollamaAvailable = await isProviderAvailable('ollama');
  if (!ollamaAvailable) {
    throw new AIModeProviderUnavailableError(
      'ollama',
      'ollama_unreachable',
      'Ollama is not running or unreachable'
    );
  }
  return 'ollama';
}

async function selectForLegacy(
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
 * Determine active provider based on configuration and availability.
 *
 * When `mode` is provided it takes precedence over `preferredProvider`:
 * - mode='local'  → always 'transformers' (Transformers.js in-app SLM)
 * - mode='ollama' → 'ollama' if available, otherwise throws
 *   AIModeProviderUnavailableError (no silent cross-mode fallback)
 * - mode='cloud'  → 'transformers' for embeddings/extraction/dedup; chat is
 *   served by the LLMProviderRegistry-selected provider inside
 *   AIProviderManager.chat() (#593), not by the active provider
 *
 * When `mode` is undefined, falls back to legacy `preferredProvider`
 * behavior (auto/transformers/ollama) for backward compatibility.
 */
export async function selectActiveProviderName(
  preferredProvider: 'auto' | 'transformers' | 'ollama',
  isProviderAvailable: ProviderAvailable,
  mode?: AIMode
): Promise<string> {
  if (mode) {
    return selectForMode(mode, isProviderAvailable);
  }
  return selectForLegacy(preferredProvider, isProviderAvailable);
}

/**
 * Options for executeWithFallback. An options object is used because the
 * helper has many optional dimensions (legacy single-step fallback vs
 * explicit chain) and we respect the project's options-object rule
 * (ESLint max-params=5).
 */
export interface ExecuteWithFallbackOptions<T> {
  activeProvider: AIProvider | undefined;
  activeProviderName: string;
  operation: (provider: AIProvider) => Promise<T>;
  /**
   * Ordered list of provider names to try on failure. Empty array = strict
   * mode with no fallback. Takes precedence over the legacy options.
   */
  fallbackChain?: string[];
  /** Map of provider name → instance. Required when `fallbackChain` is set. */
  providersMap?: Map<string, AIProvider>;
  /** Legacy: the single fallback provider instance (Transformers.js). */
  legacyFallbackProvider?: AIProvider;
  /** Legacy: whether the single-step fallback is enabled. */
  legacyEnableFallback?: boolean;
}

async function tryFallbackChain<T>(
  chain: string[],
  activeProviderName: string,
  providersMap: Map<string, AIProvider> | undefined,
  operation: (provider: AIProvider) => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false }> {
  for (const name of chain) {
    if (name === activeProviderName) continue;
    const provider = providersMap?.get(name);
    if (!provider) continue;
    try {
      return { ok: true, value: await operation(provider) };
    } catch {
      // Try next in chain
    }
  }
  return { ok: false };
}

/**
 * Execute an operation on the active provider with optional fallback.
 *
 * Strict mode: pass `fallbackChain: []` — errors propagate unchanged.
 * Explicit chain: pass `fallbackChain: ['transformers']` etc.
 * Legacy: omit `fallbackChain` and use `legacyEnableFallback` + `legacyFallbackProvider`.
 */
export async function executeWithFallback<T>(
  options: ExecuteWithFallbackOptions<T>
): Promise<T> {
  const {
    activeProvider,
    activeProviderName,
    operation,
    fallbackChain,
    providersMap,
    legacyFallbackProvider,
    legacyEnableFallback,
  } = options;

  if (!activeProvider) {
    throw new Error('No active provider available');
  }

  try {
    return await operation(activeProvider);
  } catch (error) {
    if (fallbackChain !== undefined) {
      const result = await tryFallbackChain(
        fallbackChain,
        activeProviderName,
        providersMap,
        operation
      );
      if (result.ok) return result.value;
      throw error;
    }

    if (
      legacyEnableFallback &&
      activeProviderName !== 'transformers' &&
      legacyFallbackProvider
    ) {
      return await operation(legacyFallbackProvider);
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

/**
 * Narrow structural port over LLMProviderRegistry — only what cloud-mode chat
 * needs. Kept structural (no import of the registry class) so
 * AIProviderManager stays module-independent from LLMProviderRegistry
 * (Story 29.1 invariant, asserted by LLMProviderRegistry.test 6.14).
 */
export interface LLMRegistryChatPort {
  /** Returns a "provider:model" id, null (route to in-app SLM), or throws
   *  AIModeProviderUnavailableError when the pinned mode cannot be served. */
  selectModel(task: LLMTask): Promise<string | null>;
  /** Returns a Vercel AI SDK LanguageModel for the given model id. */
  getModel(modelId: string): unknown;
}

/**
 * Whether a chat() call routed through the registry can be serviced right
 * now (mode='cloud'). Never throws — selection failures (no API key, consent
 * missing, registry not wired) all mean "not servable".
 */
export async function canChatViaRegistry(
  registry: LLMRegistryChatPort | undefined
): Promise<boolean> {
  if (!registry) return false;
  try {
    return (await registry.selectModel('chat')) !== null;
  } catch {
    return false;
  }
}

/**
 * Execute chat through the LLMProviderRegistry-selected provider (#593,
 * mode='cloud'). Selection errors (AIModeProviderUnavailableError with
 * no_api_key / consent_missing) propagate unchanged so callers get the typed,
 * honest failure. `generateText` is imported lazily — same convention as
 * ChatEnhancedExtraction — so this module stays light at load time.
 */
export async function chatViaRegistry(
  registry: LLMRegistryChatPort,
  messages: Message[]
): Promise<string> {
  const modelId = await registry.selectModel('chat');
  if (!modelId) {
    // selectModel returned null → registry thinks we should use the in-app
    // SLM (its mode disagrees with the manager's). Fail honestly instead of
    // silently rerouting across modes.
    throw new AIModeProviderUnavailableError(
      'cloud',
      'unknown',
      'LLMProviderRegistry did not select a cloud model for chat'
    );
  }
  const model = registry.getModel(modelId);
  const { generateText } = await import('ai');
  type GenerateTextOptions = Parameters<typeof generateText>[0];
  const result = await generateText({
    model: model as GenerateTextOptions['model'],
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
    })) as NonNullable<GenerateTextOptions['messages']>,
  });
  return result.text;
}
