// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the Transformers.js wrapper service.
 *
 * Relocated from `src/services/kg/TransformersService.ts` (Phase 2.1a). The
 * legacy file re-exports these so existing import paths keep working.
 */

export interface TransformersConfig {
  useLocalModels: boolean;
  embeddingModel?: string;
  textModel?: string;
  cacheModels?: boolean;
  modelsPath?: string;
}

export interface EmbeddingResult {
  embedding: Float32Array;
  model: string;
  dimensions: number;
}

export interface TextGenerationOptions {
  max_new_tokens?: number;
  temperature?: number;
  do_sample?: boolean;
  top_p?: number;
  return_json?: boolean;
  json_schema?: any;
}
