// SPDX-License-Identifier: EUPL-1.2
/**
 * TransformersEmbeddingProvider — IEmbeddingProvider adapter wrapping
 * the existing TransformersService (MiniLM-L6-v2 ONNX via @huggingface/transformers).
 *
 * Story 45.2 of Epic 45. The first (and currently only) IEmbeddingProvider
 * implementation. Story 2.4's silent-fallback semantics will extend naturally
 * when a second provider (OllamaEmbeddingProvider) lands in a future epic.
 *
 * The adapter exposes the bundled model's identity statically (via constructor
 * config or defaults) rather than introspecting per-call, so consumers can
 * record provenance without paying for an extra round-trip into the wrapped
 * service.
 */
import type { TransformersService } from '../../TransformersService';
import type { IEmbeddingProvider } from './IEmbeddingProvider';

export interface TransformersEmbeddingProviderConfig {
  modelId?: string;
  modelVersion?: string;
  dimensions?: number;
}

const DEFAULT_CONFIG: Required<TransformersEmbeddingProviderConfig> = {
  modelId: 'Xenova/all-MiniLM-L6-v2',
  modelVersion: '1.0.0',
  dimensions: 384,
};

export class TransformersEmbeddingProvider implements IEmbeddingProvider {
  readonly modelId: string;
  readonly modelVersion: string;
  readonly dimensions: number;

  constructor(
    private readonly transformersService: TransformersService,
    config: TransformersEmbeddingProviderConfig = {}
  ) {
    this.modelId = config.modelId ?? DEFAULT_CONFIG.modelId;
    this.modelVersion = config.modelVersion ?? DEFAULT_CONFIG.modelVersion;
    this.dimensions = config.dimensions ?? DEFAULT_CONFIG.dimensions;
  }

  /**
   * Returns true when the wrapped TransformersService instance is non-null.
   * The actual model-loaded state is verified lazily on first generateEmbedding
   * call (the underlying pipeline manager loads on demand and caches).
   */
  isAvailable(): boolean {
    return !!this.transformersService;
  }

  /**
   * Generate an embedding vector. Unwraps the wrapped service's
   * ServiceResult<EmbeddingResult> envelope.
   *
   * @throws Error when generation fails. Callers should catch and
   *   degrade gracefully (Story 2.4 silent-fallback).
   */
  async generateEmbedding(text: string): Promise<Float32Array> {
    const result = await this.transformersService.generateEmbedding(text);
    if (!result.success || !result.data) {
      throw new Error(
        `TransformersEmbeddingProvider.generateEmbedding failed: ${result.error ?? 'no data'}`
      );
    }
    return result.data.embedding;
  }
}
