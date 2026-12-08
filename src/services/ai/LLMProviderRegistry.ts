// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM Provider Registry — stateless delegate (AD-29, Story 91.1).
 *
 * Historically (Story 29.1) a second generation client with its own Ollama
 * client, cloud SDKs, default model, availability probe and cache. AD-29
 * allows exactly one generation client: `AIProviderManager`. The registry now
 * holds no client, cache, default model or setting — it forwards every port
 * call to the manager. It remains only so existing wiring
 * (`services.llmRegistry`) keeps its shape; callers type it as
 * `GenerationPort`.
 *
 * It imports only the port TYPE, never the manager class, so the manager
 * stays module-independent from this file.
 */

import type {
  GenerateObjectRequest,
  GenerateObjectResult,
  GenerateTextRequest,
  GenerationPort,
  SenderClassificationInput,
  SenderClassificationResult,
} from './GenerationPort';

export class LLMProviderRegistry implements GenerationPort {
  constructor(private readonly port: GenerationPort) {}

  generateText(request: GenerateTextRequest): Promise<string> {
    return this.port.generateText(request);
  }

  generateObject<T>(
    request: GenerateObjectRequest<T>
  ): Promise<GenerateObjectResult<T>> {
    return this.port.generateObject(request);
  }

  classifySender(
    input: SenderClassificationInput
  ): Promise<SenderClassificationResult> {
    return this.port.classifySender(input);
  }
}
