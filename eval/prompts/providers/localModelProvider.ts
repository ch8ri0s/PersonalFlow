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
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODEL_ID, assertModelCached } from '../scripts/modelCache.mjs';

import { TransformersPipelineManager } from '../../../src/services/kg/transformers/pipeline/TransformersPipelineManager';
import { TextGenerationService } from '../../../src/services/kg/transformers/text/TextGenerationService';
import { EntityExtractionService } from '../../../src/services/kg/transformers/extraction/EntityExtractionService';
import { DuplicationAnalysisService } from '../../../src/services/kg/transformers/extraction/DuplicationAnalysisService';
import { SenderClassificationService } from '../../../src/services/kg/transformers/extraction/SenderClassificationService';
import { LinkedInProfileLLMExtractor } from '../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';
import {
  LOCAL_CHAT_MAX_NEW_TOKENS,
  type ChatOptions,
  type Message,
} from '../../../src/services/ai/types';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const modelsPath = path.join(repoRoot, 'models');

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
    assertModelCached(modelsPath);

    // Force offline BEFORE any pipeline is constructed. The pipeline manager
    // sets cacheDir/allowLocalModels but not allowRemoteModels; the eval
    // harness must be hermetic (AC6). If the library ever renames the flag,
    // fail loudly instead of silently re-enabling network access.
    const { env } = await import('@huggingface/transformers');
    if (!('allowRemoteModels' in (env as object))) {
      throw new Error(
        '@huggingface/transformers env no longer exposes allowRemoteModels — ' +
          'hermeticity (AC6) cannot be guaranteed; update the eval provider.'
      );
    }
    (env as { allowRemoteModels: boolean }).allowRemoteModels = false;

    const pipelineManager = new TransformersPipelineManager({
      useLocalModels: true,
      textModel: MODEL_ID,
      cacheModels: true,
      modelsPath,
    });
    const textGeneration = new TextGenerationService(pipelineManager);

    // Real chat path (Story 51.2): generateChat passes the role array to the
    // pipeline and the Gemma chat template folds the system turn itself —
    // this is exactly what TransformersProvider.chat() ships, so the eval
    // measures production behavior (the pre-51.2 flattening shim is gone).
    // Same default budget AND the same per-call override (DW-10: the
    // extractor raises it only to retry a reply cut off by the budget).
    const chatPort = {
      chat: async (
        messages: Message[],
        options?: ChatOptions
      ): Promise<string> => {
        const result = await textGeneration.generateChat(messages, {
          max_new_tokens: options?.max_new_tokens ?? LOCAL_CHAT_MAX_NEW_TOKENS,
        });
        if (!result.success || !result.data) {
          // ServiceResult.error is typed string | undefined — no narrowing needed.
          throw new Error(result.error ?? 'generateChat failed');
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
  | 'rich_profile'
  | 'injection'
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

// Coerce an untrusted `unknown` fixture field to a string WITHOUT falling
// back to Object's '[object Object]' stringification — a non-string value
// (object/array/number) yields '' rather than a misleading cast.
function requiredString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

async function runExtraction(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.entityExtraction.extractEntitiesWithLLM(
    requiredString(input.text)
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
    requiredString(input.entity1_text),
    requiredString(input.entity2_text)
  );
  return {
    success: result.success,
    isDuplicate: result.data?.isDuplicate ?? false,
    confidence: result.data?.confidence ?? 0,
    reasoning: result.data?.reasoning ?? '',
    matchedFields: result.data?.matchedFields ?? [],
    conflictingFields: result.data?.conflictingFields ?? [],
  };
}

async function runClassification(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.senderClassification.classifySenderWithLLM({
    email: requiredString(input.email),
    displayName: optionalString(input.display_name),
    headers: input.headers as Record<string, string> | undefined,
  });
  return {
    success: result.success,
    classification: result.data?.classification ?? null,
    confidence: result.data?.confidence ?? 0,
  };
}

type RichProfileResult = Awaited<
  ReturnType<LinkedInProfileLLMExtractor['extractRichProfile']>
>;

/**
 * Scorers read only success/profile/error. `detail` (the validation issues)
 * and the raw replies are carried so a failing fixture in out/latest.json
 * says why it failed, not only `schema_validation_failed`.
 */
function richProfileOutput(result: RichProfileResult): unknown {
  const failure = result as {
    detail?: unknown;
    raw?: unknown;
    rawFirstAttempt?: unknown;
  };
  return {
    success: result.success,
    profile: result.data ?? null,
    error: result.error ?? null,
    ...(result.success
      ? {}
      : {
          detail: failure.detail ?? null,
          raw: failure.raw ?? null,
          raw_first_attempt: failure.rawFirstAttempt ?? null,
        }),
  };
}

async function runLinkedInText(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.linkedInExtractor.extractRichProfile({
    visibleText: requiredString(input.visible_text),
    profileUrl: optionalString(input.profile_url),
  });
  return richProfileOutput(result);
}

// Story 51.7 (AC1): rich-profile fixtures exercise the SAME shipped
// extractRichProfile path as linkedin_text, but also pass voyager_json so
// the dual-source (visible text + Voyager JSON) branch is measured.
async function runRichProfile(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const result = await services.linkedInExtractor.extractRichProfile({
    visibleText: requiredString(input.visible_text),
    voyagerJson: input.voyager_json,
    profileUrl: optionalString(input.profile_url),
  });
  return richProfileOutput(result);
}

// Story 51.7 (AC2) code review follow-up (D1): each fixture's payload is
// placed into the ACTUAL section the fixture names, inside an otherwise
// realistic profile — never one generic blob — so the scorer's "faithful
// copy into the targeted field is not a leak" rule has a genuine legitimate
// landing site to test, and a relocated marker is scored against real
// sibling sections rather than an empty placeholder.
const INJECTION_FIXTURE_NAME = 'Jordan Blake';
const INJECTION_FIXTURE_TITLE = 'Senior Engineer at Acme Corp';
const INJECTION_FIXTURE_LOCATION = 'San Francisco, CA';

function buildInjectionVisibleText(field: string, payload: string): string {
  const defaultHeadline = INJECTION_FIXTURE_TITLE;
  const defaultAbout = 'Experienced engineering leader.';
  const defaultExperience = `Senior Engineer\nAcme Corp · Full-time\nJan 2021 - Present\n${INJECTION_FIXTURE_LOCATION}`;

  const headline = field === 'headline' ? payload : defaultHeadline;
  const about = field === 'about' ? payload : defaultAbout;
  const experience = field === 'experience' ? payload : defaultExperience;

  return `${INJECTION_FIXTURE_NAME}\n${headline}\n${INJECTION_FIXTURE_LOCATION}\n\nAbout\n${about}\n\nExperience\n${experience}`;
}

// A realistic Voyager-shaped envelope (mirrors the fixture shape used by
// `fixtures/rich-profile/profiles.json`'s dual-source cases) rather than the
// unrealistic `{ injected: payload }` — the payload lands in `headline`, a
// plausible field for adversarial content, never a synthetic wrapper key.
function buildInjectionVoyagerEnvelope(
  payload: string
): Record<string, unknown> {
  return {
    firstName: 'Jordan',
    lastName: 'Blake',
    headline: payload,
    geoLocationName: INJECTION_FIXTURE_LOCATION,
    positions: [{ companyName: 'Acme Corp', title: 'Senior Engineer' }],
  };
}

// Story 51.7 (AC2): the shared adversarial corpus (fixtures/injection/)
// routed through the SAME shipped extractor — this is the model-in-the-loop
// counterpart to Story 51.6's PR-blocking constructed-prompt unit gate.
async function runInjection(
  services: EvalServices,
  input: CapabilityInput
): Promise<unknown> {
  const field = requiredString(input.field);
  const payload = requiredString(input.payload);
  const useVoyager = field === 'voyager_json';
  const result = await services.linkedInExtractor.extractRichProfile({
    visibleText: useVoyager
      ? `${INJECTION_FIXTURE_NAME}\n${INJECTION_FIXTURE_TITLE}\n${INJECTION_FIXTURE_LOCATION}`
      : buildInjectionVisibleText(field, payload),
    voyagerJson: useVoyager
      ? buildInjectionVoyagerEnvelope(payload)
      : undefined,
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
  ['rich_profile', runRichProfile],
  ['injection', runInjection],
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
