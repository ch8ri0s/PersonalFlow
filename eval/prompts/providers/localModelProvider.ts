// SPDX-License-Identifier: EUPL-1.2
/**
 * promptfoo custom provider over PersonalFLOW's REAL local inference path.
 *
 * Route chosen (Story 51.1, Task 2.2): `file://` custom provider importing the
 * shipped services directly — NOT promptfoo's built-in Transformers.js provider.
 * Why: this measures the prompt-construction code that actually ships
 * (`EntityExtractionService`, `DuplicationAnalysisService`,
 * `SenderClassificationService`, `LinkedInProfileLLMExtractor`), so prompt
 * changes in Stories 51.2–51.5 are captured automatically and there is no
 * second copy of any prompt to drift (review UU-9).
 *
 * Verified: the whole chain is Electron-free (`TransformersPipelineManager`
 * only touches `@huggingface/transformers`; `electronLogger` guards every
 * `app` usage for headless mode, same as the Epic 32 MCP server). This file is
 * `.ts` rather than the `.mjs` the story sketch named because promptfoo loads
 * TS providers via its bundled `tsx` loader, and only a TS module can
 * statically import the shipped TS services — the entire point of this route.
 *
 * Hermeticity (AC6): `env.allowRemoteModels` is forced to `false` before any
 * pipeline is created, and the model cache is pre-checked with an actionable
 * error. No code path here can reach the network.
 *
 * Determinism (AC8): each capability runs with the generation options the
 * shipped service hardcodes (temperature 0.1 etc.). A 1B q4 model is still
 * not bit-reproducible — scores carry a tolerance band, see the README.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TransformersPipelineManager } from '../../../src/services/kg/transformers/pipeline/TransformersPipelineManager';
import { TextGenerationService } from '../../../src/services/kg/transformers/text/TextGenerationService';
import { EntityExtractionService } from '../../../src/services/kg/transformers/extraction/EntityExtractionService';
import { DuplicationAnalysisService } from '../../../src/services/kg/transformers/extraction/DuplicationAnalysisService';
import { SenderClassificationService } from '../../../src/services/kg/transformers/extraction/SenderClassificationService';
import { LinkedInProfileLLMExtractor } from '../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';
import type { Message } from '../../../src/services/ai/types';

const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const modelsPath = path.join(repoRoot, 'models');

/**
 * AC6: fail fast with an actionable message when the model is not cached —
 * never fall through to a network pull. Mirrors the presence checks in
 * `scripts/download-gemma-model.cjs`.
 */
function assertModelCached(): void {
  const modelDir = path.join(modelsPath, MODEL_ID);
  const required = ['config.json', 'tokenizer.json'];
  const missing = required.filter(
    // Paths are module constants (repo-relative model cache), not user input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    (f) => !fs.existsSync(path.join(modelDir, f))
  );
  const onnxDir = path.join(modelDir, 'onnx');
  const hasWeights =
    fs.existsSync(onnxDir) &&
    fs.readdirSync(onnxDir).some((f) => f.endsWith('.onnx'));
  if (missing.length > 0 || !hasWeights) {
    throw new Error(
      `Local model cache incomplete for ${MODEL_ID} at ${modelDir} ` +
        `(missing: ${[...missing, ...(hasWeights ? [] : ['onnx weights'])].join(', ')}). ` +
        `The eval harness never downloads models. Run the model download first:\n` +
        `  npm run download-gemma`
    );
  }
}

interface EvalServices {
  textGeneration: TextGenerationService;
  entityExtraction: EntityExtractionService;
  duplicationAnalysis: DuplicationAnalysisService;
  senderClassification: SenderClassificationService;
  linkedInExtractor: LinkedInProfileLLMExtractor;
}

let servicesPromise: Promise<EvalServices> | null = null;

function getServices(): Promise<EvalServices> {
  servicesPromise ??= (async () => {
    assertModelCached();

    // Force offline BEFORE any pipeline is constructed. The pipeline manager
    // sets cacheDir/allowLocalModels but not allowRemoteModels; the eval
    // harness must be hermetic (AC6).
    const { env } = await import('@huggingface/transformers');
    (env as { allowRemoteModels: boolean }).allowRemoteModels = false;

    const pipelineManager = new TransformersPipelineManager({
      useLocalModels: true,
      textModel: MODEL_ID,
      cacheModels: true,
      modelsPath,
    });
    const textGeneration = new TextGenerationService(pipelineManager);

    // Eval-only chat shim: the local path has no chat() until Story 51.2.
    // The prompt CONTENT still comes verbatim from the extractor's own
    // buildMessages(); this shim only flattens roles into the single-user
    // envelope TextGenerationService already applies to every prompt.
    const chatPort = {
      chat: async (messages: Message[]): Promise<string> => {
        const flattened = messages.map((m) => m.content).join('\n\n');
        const result = await textGeneration.generateText(flattened, {
          max_new_tokens: 512,
          temperature: 0.1,
        });
        if (!result.success || !result.data) {
          throw new Error(
            typeof result.error === 'string'
              ? result.error
              : ((result.error as { message?: string } | undefined)?.message ??
                  'generateText failed')
          );
        }
        return result.data;
      },
    };

    return {
      textGeneration,
      entityExtraction: new EntityExtractionService(textGeneration),
      duplicationAnalysis: new DuplicationAnalysisService(textGeneration),
      senderClassification: new SenderClassificationService(textGeneration),
      linkedInExtractor: new LinkedInProfileLLMExtractor(chatPort),
    };
  })();
  return servicesPromise;
}

type Capability =
  | 'extraction'
  | 'dedup'
  | 'classification'
  | 'linkedin_text'
  | 'echo';

interface EvalPayload {
  capability: Capability;
  input: Record<string, unknown>;
}

type CapabilityInput = Record<string, unknown>;
type CapabilityHandler = (
  services: EvalServices,
  input: CapabilityInput
) => Promise<unknown>;

function optionalString(value: unknown): string | undefined {
  return value === undefined ? undefined : String(value);
}

async function runExtraction(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.entityExtraction.extractEntitiesWithLLM(
    String(input.text ?? '')
  );
  return {
    success: result.success,
    entities: result.data ?? [],
  };
}

async function runDedup(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.duplicationAnalysis.analyzeForDuplication(
    String(input.entity1_text ?? ''),
    String(input.entity2_text ?? '')
  );
  return {
    success: result.success,
    isDuplicate: result.data?.isDuplicate ?? false,
    confidence: result.data?.confidence ?? 0,
    reasoning: result.data?.reasoning ?? '',
  };
}

async function runClassification(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.senderClassification.classifySenderWithLLM({
    email: String(input.email ?? ''),
    displayName: optionalString(input.display_name),
    headers: input.headers as Record<string, string> | undefined,
  });
  return {
    success: result.success,
    classification: result.data?.classification ?? null,
    confidence: result.data?.confidence ?? 0,
  };
}

async function runLinkedInText(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.linkedInExtractor.extractRichProfile({
    visibleText: String(input.visible_text ?? ''),
    profileUrl: optionalString(input.profile_url),
  });
  return {
    success: result.success,
    profile: result.data ?? null,
    error: result.error ?? null,
  };
}

const capabilityHandlers = new Map<Capability, CapabilityHandler>([
  ['extraction', runExtraction],
  ['dedup', runDedup],
  ['classification', runClassification],
  ['linkedin_text', runLinkedInText],
]);

async function dispatch(payload: EvalPayload): Promise<unknown> {
  // 'echo' is a model-free smoke path so the config/scorer plumbing can be
  // exercised in CI without the cached model.
  if (payload.capability === 'echo') {
    return { success: true, echoed: payload.input };
  }

  const handler = capabilityHandlers.get(payload.capability);
  if (!handler) {
    throw new Error(`Unknown eval capability: ${payload.capability}`);
  }
  return handler(await getServices(), payload.input);
}

export default class LocalModelProvider {
  private readonly providerId: string;

  constructor(options?: { id?: string }) {
    this.providerId = options?.id ?? 'personalflow-local-gemma-3-1b-q4';
  }

  id(): string {
    return this.providerId;
  }

  async callApi(
    prompt: string
  ): Promise<{ output: string } | { error: string }> {
    let payload: EvalPayload;
    try {
      payload = JSON.parse(prompt) as EvalPayload;
    } catch {
      return {
        error: `Eval payload is not valid JSON: ${prompt.slice(0, 200)}`,
      };
    }
    try {
      const result = await dispatch(payload);
      return { output: JSON.stringify(result) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
}
