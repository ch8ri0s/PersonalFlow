// SPDX-License-Identifier: EUPL-1.2
/**
 * Ollama AI Provider (AD-29, Story 91.1)
 *
 * The only code that talks to Ollama for generation. One `ai-sdk-ollama`
 * client; every request pins the model (from the model resolver), the
 * context size and an explicit `think` value from `ollamaConfig.ts`.
 *
 * Requests go through `globalThis.fetch` resolved at CALL time, so the
 * network guard installed on the global (`installNodeGuard`) sees them even
 * when it is installed after this module loads.
 */

import { createOllama } from 'ai-sdk-ollama';
import {
  generateText as aiGenerateText,
  NoObjectGeneratedError,
  Output,
} from 'ai';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from '../kg/EntityService.types';
import type {
  AIProvider,
  ChatOptions,
  Message,
  DuplicationAnalysis,
  ProviderModelInfo,
} from './types';
import {
  AIModeProviderUnavailableError,
  LOCAL_CHAT_MAX_NEW_TOKENS,
} from './types';
import type {
  GenerateObjectRequest,
  GenerateObjectResult,
  GenerateTextRequest,
} from './GenerationPort';
import {
  OLLAMA_BASE_URL,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_NUM_CTX,
  OLLAMA_REQUEST_TIMEOUT_MS,
  OLLAMA_THINK,
} from './ollamaConfig';
import {
  isOllamaConnectionError,
  isOllamaModelMissingError,
} from './helpers/ollamaErrors';

/** Resolves the Ollama tag a request uses (reads `ai.model` in production). */
export type OllamaModelResolver = () => Promise<string>;

export interface OllamaProviderOptions {
  /** Defaults to the pinned default tag. */
  resolveModel?: OllamaModelResolver;
  /** Per-request time limit; defaults to {@link OLLAMA_REQUEST_TIMEOUT_MS}. */
  requestTimeoutMs?: number;
}

/** Timeout for the reachability probe used by capability reporting. */
const PROBE_TIMEOUT_MS = 2000;

type AIGenerateTextOptions = Parameters<typeof aiGenerateText>[0];

export class OllamaProvider implements AIProvider {
  public readonly name = 'ollama';
  private readonly resolveModel: OllamaModelResolver;
  private readonly requestTimeoutMs: number;
  /** Result of the most recent probe (reported by getModelInfo, no new probe). */
  private lastProbeOk = false;

  constructor(_db?: IDatabaseAccess, options?: OllamaProviderOptions) {
    this.resolveModel =
      options?.resolveModel ?? (async () => OLLAMA_DEFAULT_MODEL);
    this.requestTimeoutMs =
      options?.requestTimeoutMs ?? OLLAMA_REQUEST_TIMEOUT_MS;
  }

  /**
   * Whether Ollama answers right now. Used only for capability reporting
   * (the manager caches it); generation never pre-gates on it — a request
   * is sent and a connection failure becomes the typed unavailable error.
   * Story 91.2 replaces this with the single status read.
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await globalThis.fetch(`${OLLAMA_BASE_URL}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      this.lastProbeOk = response.ok;
      return response.ok;
    } catch {
      this.lastProbeOk = false;
      return false;
    }
  }

  /** No startup work: no probe, no network (an absent Ollama never blocks). */
  async initialize(): Promise<void> {
    // Intentionally empty — the client is created eagerly and lazily connects.
  }

  /**
   * Plain text generation for one task.
   * @throws AIModeProviderUnavailableError when Ollama cannot be reached.
   */
  async generateText(request: GenerateTextRequest): Promise<string> {
    const result = await this.run(request);
    return result.text;
  }

  /**
   * Structured generation: the request carries the JSON schema as Ollama
   * `format`. Parse/validation failures resolve to `{ output: null }`.
   * @throws AIModeProviderUnavailableError when Ollama cannot be reached.
   */
  async generateObject<T>(
    request: GenerateObjectRequest<T>
  ): Promise<GenerateObjectResult<T>> {
    try {
      const result = await this.run(
        request,
        Output.object({ schema: request.schema })
      );
      return { output: (result.output as T | undefined) ?? null };
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        return { output: null, error: error.message };
      }
      throw error;
    }
  }

  /**
   * Chat (task `chat`). `options.max_new_tokens` becomes `num_predict`; when
   * absent the shipped chat budget ({@link LOCAL_CHAT_MAX_NEW_TOKENS}) applies,
   * so a caller's truncation retry with a raised budget really raises it.
   * @throws AIModeProviderUnavailableError when Ollama cannot be reached.
   */
  async chat(messages: Message[], options?: ChatOptions): Promise<string> {
    return this.generateText({
      task: 'chat',
      messages,
      maxOutputTokens: options?.max_new_tokens ?? LOCAL_CHAT_MAX_NEW_TOKENS,
    });
  }

  private async run(
    request: GenerateTextRequest,
    output?: AIGenerateTextOptions['output']
  ) {
    const modelId = await this.resolveModel();
    // Always bounded: the caller's signal (if any) or the request time limit.
    const timeout = AbortSignal.timeout(this.requestTimeoutMs);
    const abortSignal = request.abortSignal
      ? AbortSignal.any([request.abortSignal, timeout])
      : timeout;
    // One client per request: the `ollama` client drops the signal that
    // ai-sdk-ollama hands it on non-streaming chat, so the signal is bound
    // here, in the fetch wrapper. `globalThis.fetch` is resolved per call
    // (never captured), so the network guard on the global sees it.
    const client = createOllama({
      baseURL: OLLAMA_BASE_URL,
      fetch: (input, init) =>
        globalThis.fetch(input, { ...init, signal: abortSignal }),
    });
    const model = client(modelId, {
      think: OLLAMA_THINK[request.task],
      options: {
        num_ctx: OLLAMA_NUM_CTX,
        ...(request.maxOutputTokens === undefined
          ? {}
          : { num_predict: request.maxOutputTokens }),
      },
      // Structured output: keep the provider's JSON repair, but no hidden
      // re-requests (callers own retry; a dead daemon is one request) and no
      // invented fallback values (an unparseable answer must stay null).
      objectGenerationOptions: { maxRetries: 0, useFallbacks: false },
    });
    // Chat callers pass system turns inside `messages` (role separation,
    // Story 51.2 AC2); ai v7 rejects those unless explicitly allowed.
    const system = request.system ? { system: request.system } : {};
    const input = request.messages?.length
      ? {
          messages: request.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })) as NonNullable<AIGenerateTextOptions['messages']>,
          allowSystemInMessages: true,
          ...system,
        }
      : { prompt: request.prompt ?? '', ...system };
    try {
      return await aiGenerateText({
        model,
        ...input,
        ...(output ? { output } : {}),
        ...(request.temperature === undefined
          ? {}
          : { temperature: request.temperature }),
        abortSignal,
        // One call = one request; callers own their retry policy.
        maxRetries: 0,
      } as AIGenerateTextOptions);
    } catch (error) {
      if (isOllamaConnectionError(error)) {
        throw new AIModeProviderUnavailableError(
          'ollama',
          'ollama_unreachable',
          `Ollama is not reachable on ${OLLAMA_BASE_URL}`
        );
      }
      if (isOllamaModelMissingError(error)) {
        throw new AIModeProviderUnavailableError(
          'ollama',
          'model_missing',
          `Model '${modelId}' is not pulled in Ollama`
        );
      }
      throw error;
    }
  }

  /**
   * Embeddings always run on Transformers.js (384-dim vectors stored in
   * SQLite); Ollama embedding models are dimensionally incompatible.
   */
  async generateEmbedding(_text: string): Promise<Float32Array | number[]> {
    throw new Error(
      'OllamaProvider.generateEmbedding is unsupported: embeddings always route through the Transformers provider — see AIProviderManager.generateEmbedding().'
    );
  }

  /** Extraction runs through the port's extraction services, not here. */
  async extractEntities(
    _text: string,
    _entityTypes: string[]
  ): Promise<Entity[]> {
    throw new Error(
      'OllamaProvider.extractEntities is unsupported: use AIProviderManager.extractEntities(), which runs the extraction prompt over this provider.'
    );
  }

  /** Dedup analysis runs through the port's extraction services, not here. */
  async analyzeForDuplication(
    _text1: string,
    _text2: string
  ): Promise<DuplicationAnalysis> {
    throw new Error(
      'OllamaProvider.analyzeForDuplication is unsupported: use AIProviderManager.analyzeForDuplication(), which runs the dedup prompt over this provider.'
    );
  }

  async getModelInfo(): Promise<ProviderModelInfo> {
    return {
      name: this.name,
      chatModel: await this.resolveModel(),
      embeddingDimensions: undefined,
      available: this.lastProbeOk,
      active: false,
    };
  }

  async cleanup(): Promise<void> {
    // Stateless client — nothing to release.
  }
}
