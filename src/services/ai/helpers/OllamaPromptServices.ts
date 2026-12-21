// SPDX-License-Identifier: EUPL-1.2
/**
 * Prompt-level generation services over the port (Story 91.1, AD-29).
 *
 * Builds entity extraction, sender classification and duplication analysis
 * over an Ollama `TextGenerationPort` (one per task) and keeps today's
 * fallbacks:
 * - extraction failure → `[]` (logged, never thrown — the caller's regex
 *   entities must survive);
 * - dedup failure while ready → embedding cosine on the local Transformers
 *   embeddings, kept as `confidence` only: `isDuplicate: false`,
 *   `requiresReview: true` (Story 91.8 — never a merge verdict on a guess);
 * - sender classification failure → `business_contact` / 0.
 *
 * Readiness gate (Stories 91.7, 91.8): with an `isReady` check that does
 * not answer `true` (or throws), extraction returns `[]`, sender
 * classification the fallback and dedup a review verdict (no generation, no
 * embedding), WITHOUT calling the port and without logging above debug. No
 * gate (tests, old wiring) → as before.
 *
 * Extracted from AIProviderManager to keep that file under max-lines.
 */
import type { Entity } from '../../kg/EntityService.types';
import { EntityExtractionService } from '../../kg/transformers/extraction/EntityExtractionService';
import { SenderClassificationService } from '../../kg/transformers/extraction/SenderClassificationService';
import { DuplicationAnalysisService } from '../../kg/transformers/extraction/DuplicationAnalysisService';
import { logger } from '../../../utils/logger';
import type { DuplicationAnalysis } from '../types';
import type {
  SenderClassificationInput,
  SenderClassificationResult,
} from '../GenerationPort';
import {
  createOllamaTextGeneration,
  type TextGenerator,
} from './OllamaTextGenerationAdapter';
import {
  convertToEntityFormat,
  cosineSimilarity,
  createErrorDuplicationResult,
  createReviewDuplicationResult,
} from './TransformersHelpers';

type EmbedFn = (text: string) => Promise<Float32Array | number[]>;
type ReadyFn = () => Promise<boolean>;

const SENDER_FALLBACK: SenderClassificationResult = {
  classification: 'business_contact',
  confidence: 0,
};

export class OllamaPromptServices {
  private readonly extraction: EntityExtractionService;
  private readonly senderClassification: SenderClassificationService;
  private readonly duplication: DuplicationAnalysisService;

  constructor(
    generator: TextGenerator,
    private readonly embed: EmbedFn,
    /** `state === 'ready'` from the one status read; absent → no gate. */
    private readonly isReady?: ReadyFn
  ) {
    this.extraction = new EntityExtractionService(
      createOllamaTextGeneration(generator, 'extraction')
    );
    this.senderClassification = new SenderClassificationService(
      createOllamaTextGeneration(generator, 'classification')
    );
    this.duplication = new DuplicationAnalysisService(
      createOllamaTextGeneration(generator, 'dedup')
    );
  }

  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    if (!(await this.generationReady('extractEntities'))) return [];
    const result = await this.extraction.extractEntitiesWithLLM(
      text,
      entityTypes
    );
    if (!result.success || !result.data) {
      // Story 51.3: a failure is not an empty extraction — log it, but keep
      // the Entity[] contract callers rely on.
      logger.warn(
        'extractEntities: LLM extraction FAILED (unavailable, generation or validation) — returning [] for caller compatibility; this is NOT an empty extraction',
        { error: result.error }
      );
      return [];
    }
    return result.data.map((extracted: unknown) =>
      convertToEntityFormat(extracted)
    );
  }

  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    if (!(await this.generationReady('analyzeForDuplication'))) {
      return createErrorDuplicationResult('Local AI not ready');
    }
    const result = await this.duplication.analyzeForDuplication(text1, text2);
    if (!result.success || !result.data) {
      return this.embeddingFallback(text1, text2);
    }
    return {
      isDuplicate: result.data.isDuplicate,
      confidence: result.data.confidence,
      // Schema default is '' — "no reasoning" is `undefined` on every path.
      reasoning: result.data.reasoning || undefined,
      method: 'ollama-llm',
      matchedFields: result.data.matchedFields,
      conflictingFields: result.data.conflictingFields,
    };
  }

  async classifySender(
    input: SenderClassificationInput
  ): Promise<SenderClassificationResult> {
    if (!(await this.generationReady('classifySender'))) {
      return { ...SENDER_FALLBACK };
    }
    const result = await this.senderClassification.classifySenderWithLLM(input);
    if (!result.success || !result.data) return { ...SENDER_FALLBACK };
    return result.data;
  }

  /** True when ungated or the status reads `ready`; a throwing read is not ready. */
  private async generationReady(operation: string): Promise<boolean> {
    if (!this.isReady) return true;
    let ready = false;
    try {
      ready = await this.isReady();
    } catch {
      ready = false;
    }
    if (!ready) {
      logger.debug(`${operation}: local AI not ready, skipping the model`);
    }
    return ready;
  }

  /** Embedding-only comparison (review-marked) when LLM dedup fails while ready. */
  private async embeddingFallback(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    try {
      const [emb1, emb2] = await Promise.all([
        this.embed(text1),
        this.embed(text2),
      ]);
      return createReviewDuplicationResult(
        cosineSimilarity(emb1, emb2),
        'transformers-embeddings'
      );
    } catch {
      return createErrorDuplicationResult();
    }
  }
}
