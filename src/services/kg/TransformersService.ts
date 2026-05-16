// SPDX-License-Identifier: EUPL-1.2
/**
 * Transformers.js Service for Local AI Models — facade re-export shim.
 *
 * The implementation lives in `./transformers/TransformersFacade` (Phase
 * 2.1a split). This file is kept so existing imports of `TransformersService`
 * from `services/kg/TransformersService` continue to resolve to the same
 * class. New code should prefer importing the sub-services directly.
 */
export { TransformersFacade as TransformersService } from './transformers/TransformersFacade';
export type {
  TransformersConfig,
  EmbeddingResult,
  TextGenerationOptions,
} from './transformers/TransformersFacade.types';
