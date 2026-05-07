// SPDX-License-Identifier: EUPL-1.2
/**
 * IEmbeddingProvider — typed abstraction over embedding generation.
 *
 * Story 45.2 of Epic 45 (Semantic Embedding Substrate + Dedup MVP).
 * Decouples EntityEmbeddingService from any concrete embedding implementation
 * so Story 2.4's fallback chain (Ollama-primary → Transformers.js-fallback)
 * can ship for embeddings the same way it shipped for text-gen via
 * AIProviderManager — by registering multiple providers behind this interface.
 *
 * MVP ships only TransformersEmbeddingProvider. Future epic adds
 * OllamaEmbeddingProvider (Metal/CUDA-accelerated local inference).
 */
export interface IEmbeddingProvider {
  /**
   * Returns true when the provider is loaded and ready to generate embeddings.
   * False if the underlying model failed to initialize, the runtime is missing,
   * or any prerequisite is absent. Consumers (e.g., EntityEmbeddingService)
   * use this for graceful degradation per Story 2.4 silent-fallback semantics.
   */
  isAvailable(): boolean | Promise<boolean>;

  /**
   * Generate a single embedding vector for the given text.
   * Returns the raw Float32Array — provider-specific result envelopes are
   * unwrapped by the implementation.
   *
   * @throws if the provider is unavailable or generation fails. Callers
   *   should check isAvailable() first or catch and degrade gracefully.
   */
  generateEmbedding(text: string): Promise<Float32Array>;

  /** Vector dimensionality. 384 for MiniLM-L6-v2. */
  readonly dimensions: number;

  /**
   * Provider-specific model identifier, persisted to entities.embedding_model
   * for provenance tracking (Story 45.2 NFR-SE7).
   * Example: 'Xenova/all-MiniLM-L6-v2'.
   */
  readonly modelId: string;

  /**
   * Bundled model version, persisted to entities.embedding_version. Used
   * to detect when a model swap has occurred and existing embeddings need
   * regeneration (handled by a future epic, not Story 45.2 MVP).
   */
  readonly modelVersion: string;
}
