// SPDX-License-Identifier: EUPL-1.2
/**
 * Test helper (Story 91.1): build the prompt-level extraction services over
 * a mocked text-generation pipeline.
 *
 * Since AD-29 the services (entity extraction, sender classification, dedup
 * analysis) are no longer exposed by `TransformersService`; production runs
 * them over the Ollama `TextGenerationPort`. Their prompt / parse / retry
 * logic is backend-independent, so these contract tests drive them through
 * `TextGenerationService` over a fake pipeline manager — the pipeline mock
 * still captures the exact messages and generation options per call.
 */
import type { Mock } from 'vitest';
import { TextGenerationService } from '../../src/services/kg/transformers/text/TextGenerationService';
import { EntityExtractionService } from '../../src/services/kg/transformers/extraction/EntityExtractionService';
import { SenderClassificationService } from '../../src/services/kg/transformers/extraction/SenderClassificationService';
import { DuplicationAnalysisService } from '../../src/services/kg/transformers/extraction/DuplicationAnalysisService';
import type { TransformersPipelineManager } from '../../src/services/kg/transformers/pipeline/TransformersPipelineManager';

export interface PromptServicesUnderTest {
  extractEntitiesWithLLM: EntityExtractionService['extractEntitiesWithLLM'];
  classifySenderWithLLM: SenderClassificationService['classifySenderWithLLM'];
  analyzeForDuplication: DuplicationAnalysisService['analyzeForDuplication'];
}

export function buildPromptServicesOverPipeline(
  textPipeline: Mock
): PromptServicesUnderTest {
  const pipelineManager = {
    getTextGenerationPipeline: async () => textPipeline,
  } as unknown as TransformersPipelineManager;
  const textGeneration = new TextGenerationService(pipelineManager);
  const extraction = new EntityExtractionService(textGeneration);
  const sender = new SenderClassificationService(textGeneration);
  const dedup = new DuplicationAnalysisService(textGeneration);
  return {
    extractEntitiesWithLLM: (text, types) =>
      extraction.extractEntitiesWithLLM(text, types),
    classifySenderWithLLM: (input) => sender.classifySenderWithLLM(input),
    analyzeForDuplication: (a, b) => dedup.analyzeForDuplication(a, b),
  };
}
