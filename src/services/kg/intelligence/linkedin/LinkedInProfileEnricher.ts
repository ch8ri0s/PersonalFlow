// SPDX-License-Identifier: EUPL-1.2
import type { Message } from '../../../ai/types';
import {
  LinkedInProfileLLMExtractor,
  type ExtractRichProfileInput,
  type RichProfileFailure,
} from './LinkedInProfileLLMExtractor';
import type { LinkedInRichProfile } from './linkedInProfileSchema';

/**
 * Backend integration glue: turns captured LinkedIn page content into a
 * validated rich profile by routing it through the app's AI provider.
 *
 * This is the single point where "wire a smarter model" is realised: it calls
 * `AIProviderManager.chat()`, which honours the `ai.mode` setting strictly —
 * mode='ollama' → local Ollama, mode='cloud' → the consented
 * LLMProviderRegistry-selected cloud provider (#593), mode='local' → in-app
 * Gemma chat (pending #565; reported chat-unavailable until then). Swapping
 * models is therefore a configuration change, not a code change. The enricher
 * gates on chat servability (getAIStatus + canChat) so a missing/offline
 * model degrades to a typed `provider_unavailable` result rather than
 * throwing into the caller.
 *
 * PRIVACY: routing here follows the user's `ai.mode`. The privacy-safe default
 * is local; the caller/UI is responsible for not enabling a cloud provider for
 * LinkedIn content without explicit consent.
 */

/** Narrow port over AIProviderManager — only what the enricher needs. */
export interface AIProviderManagerLike {
  chat(messages: Message[]): Promise<string>;
  getStatus(): Promise<{ available: boolean; provider?: string | null }>;
  /** Honest chat-capability probe (#593, Story 51.2 AC6) — see AIProviderManager.canChat. */
  canChat(): Promise<boolean>;
}

export type EnrichFailure = RichProfileFailure | 'provider_unavailable';

export interface EnrichResult {
  success: boolean;
  data?: LinkedInRichProfile;
  error?: EnrichFailure;
  detail?: string;
  /** The provider that served (or would have served) the request. */
  provider?: string | null;
}

export class LinkedInProfileEnricher {
  private readonly extractor: LinkedInProfileLLMExtractor;

  constructor(
    private readonly ai: AIProviderManagerLike,
    extractor?: LinkedInProfileLLMExtractor
  ) {
    // Default extractor adapts the manager's chat() into the narrow port the
    // extractor depends on — keeps the model choice entirely in ai.mode.
    this.extractor =
      extractor ??
      new LinkedInProfileLLMExtractor({
        chat: (messages: Message[]) => this.ai.chat(messages),
      });
  }

  async enrich(input: ExtractRichProfileInput): Promise<EnrichResult> {
    let available = false;
    let provider: string | null = null;
    try {
      const status = await this.ai.getStatus();
      available = status.available;
      provider = status.provider ?? null;
    } catch (e) {
      return {
        success: false,
        error: 'provider_unavailable',
        detail: e instanceof Error ? e.message : String(e),
      };
    }

    if (!available) {
      return {
        success: false,
        error: 'provider_unavailable',
        detail: 'No AI provider is currently available for extraction.',
        provider,
      };
    }

    let chatServable = false;
    try {
      chatServable = await this.ai.canChat();
    } catch (e) {
      return {
        success: false,
        error: 'provider_unavailable',
        detail: e instanceof Error ? e.message : String(e),
        provider,
      };
    }

    if (!chatServable) {
      return {
        success: false,
        error: 'provider_unavailable',
        detail: 'AI provider is available but chat is not currently servable.',
        provider,
      };
    }

    const result = await this.extractor.extractRichProfile(input);
    return { ...result, provider };
  }
}
