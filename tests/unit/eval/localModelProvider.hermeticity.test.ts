// SPDX-License-Identifier: EUPL-1.2
/**
 * Hermeticity invariant for the eval provider (Story 51.7, AC6 / localModel
 * provider :57-72). The nightly harness must NEVER reach the network: it forces
 * `@huggingface/transformers` `env.allowRemoteModels = false` BEFORE any
 * inference pipeline is constructed, and if the library ever drops that flag it
 * must FAIL LOUDLY rather than silently re-enable remote fetches.
 *
 * This drives the invariant through the real exported `LocalModelProvider`
 * (`callApi` → `getServices`), with the transformers env, the model-cache
 * preflight, and the heavy pipeline manager mocked so no model loads. The
 * pipeline-manager mock records the value of `env.allowRemoteModels` AT
 * CONSTRUCTION TIME — proving the flag is flipped before construction, not a
 * mirror of the assignment.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const envState: {
    allowRemoteModels?: boolean;
    cacheDir: string;
    allowLocalModels: boolean;
  } = { allowRemoteModels: true, cacheDir: '', allowLocalModels: false };
  const captured = {
    pipelineConstructions: 0,
    allowRemoteAtConstruction: undefined as boolean | undefined,
  };
  return { envState, captured };
});

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: hoisted.envState,
}));

vi.mock('../../../eval/prompts/scripts/modelCache.mjs', () => ({
  MODEL_ID: 'test-model',
  assertModelCached: vi.fn(), // model presence is not what this test guards
}));

vi.mock(
  '../../../src/services/kg/transformers/pipeline/TransformersPipelineManager',
  () => ({
    // Class mock (reliably constructable under `new`): record env state at the
    // moment the pipeline is built.
    TransformersPipelineManager: class {
      constructor() {
        hoisted.captured.pipelineConstructions += 1;
        hoisted.captured.allowRemoteAtConstruction =
          hoisted.envState.allowRemoteModels;
      }
    },
  })
);

vi.mock(
  '../../../src/services/kg/transformers/text/TextGenerationService',
  () => ({
    TextGenerationService: class {
      generateText = vi.fn();
      generateChat = vi.fn();
    },
  })
);

vi.mock(
  '../../../src/services/kg/transformers/extraction/EntityExtractionService',
  () => ({
    EntityExtractionService: class {
      extractEntitiesWithLLM = vi.fn(async () => ({ success: true, data: [] }));
    },
  })
);

const PROVIDER_PATH = '../../../eval/prompts/providers/localModelProvider';

async function freshProvider() {
  vi.resetModules();
  const mod = await import(PROVIDER_PATH);
  return new mod.default();
}

describe('localModelProvider hermeticity (Story 51.7 AC6)', () => {
  beforeEach(() => {
    hoisted.envState.allowRemoteModels = true;
    hoisted.captured.pipelineConstructions = 0;
    hoisted.captured.allowRemoteAtConstruction = undefined;
  });

  it('forces env.allowRemoteModels=false BEFORE the inference pipeline is constructed', async () => {
    const provider = await freshProvider();
    const res = await provider.callApi(
      JSON.stringify({ capability: 'extraction', input: { text: 'hi' } })
    );

    // The capability dispatched successfully (no error) — proving we actually
    // reached construction, not bailed early.
    expect(res).toHaveProperty('output');
    expect(hoisted.captured.pipelineConstructions).toBe(1);
    // The flag was already false when the pipeline manager ran.
    expect(hoisted.captured.allowRemoteAtConstruction).toBe(false);
    expect(hoisted.envState.allowRemoteModels).toBe(false);
  });

  it('fails loudly (never constructs a pipeline) when env no longer exposes allowRemoteModels', async () => {
    delete hoisted.envState.allowRemoteModels;

    const provider = await freshProvider();
    const res = await provider.callApi(
      JSON.stringify({ capability: 'extraction', input: { text: 'hi' } })
    );

    expect(res).toHaveProperty('error');
    expect((res as { error: string }).error).toContain('allowRemoteModels');
    // The loud-fail guard runs BEFORE construction — nothing was built, so no
    // pipeline could have silently pulled from the network.
    expect(hoisted.captured.pipelineConstructions).toBe(0);
  });
});
