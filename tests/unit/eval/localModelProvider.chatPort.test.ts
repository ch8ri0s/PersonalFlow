// SPDX-License-Identifier: EUPL-1.2
/**
 * The eval chat port must mirror `TransformersProvider.chat()` exactly (DW-10):
 * the shipped default budget on a first attempt AND the extractor's per-call
 * raised budget on the retry of a reply cut off by that budget. A port that
 * silently drifts back to a fixed 512 would make the nightly measure a path
 * production no longer runs.
 *
 * Drives the real exported `LocalModelProvider` (`callApi` → `getServices` →
 * the real `LinkedInProfileLLMExtractor`) with the same mocks as
 * `localModelProvider.hermeticity.test.ts`; only `generateChat` is scripted.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LOCAL_CHAT_MAX_NEW_TOKENS } from '../../../src/services/ai/types';
import { RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS } from '../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';

const hoisted = vi.hoisted(() => ({
  envState: {
    allowRemoteModels: true,
    cacheDir: '',
    allowLocalModels: false,
  },
  generateChat: vi.fn(),
}));

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: hoisted.envState,
}));

vi.mock('../../../eval/prompts/scripts/modelCache.mjs', () => ({
  MODEL_ID: 'test-model',
  assertModelCached: vi.fn(),
}));

vi.mock(
  '../../../src/services/kg/transformers/pipeline/TransformersPipelineManager',
  () => ({
    TransformersPipelineManager: class {},
  })
);

vi.mock(
  '../../../src/services/kg/transformers/text/TextGenerationService',
  () => ({
    TextGenerationService: class {
      generateText = vi.fn();
      generateChat = hoisted.generateChat;
    },
  })
);

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

const PROVIDER_PATH = '../../../eval/prompts/providers/localModelProvider';

async function freshProvider() {
  vi.resetModules();
  const mod = await import(PROVIDER_PATH);
  return new mod.default();
}

const COMPLETE_REPLY = JSON.stringify({
  first_name: 'Helena',
  last_name: 'Marsh',
  current_company: 'Northwind Freight',
  experiences: [{ company: 'Northwind Freight', title: 'COO' }],
});

describe('localModelProvider chat port (DW-10)', () => {
  beforeEach(() => {
    hoisted.envState.allowRemoteModels = true;
    hoisted.generateChat.mockReset();
  });

  it('sends the shipped default budget first, then the raised budget on the retry of a truncated reply', async () => {
    hoisted.generateChat
      .mockResolvedValueOnce({
        success: true,
        data: '{"first_name": "Helena", "experiences": [{"comp',
      })
      .mockResolvedValueOnce({ success: true, data: COMPLETE_REPLY });

    const provider = await freshProvider();
    const res = await provider.callApi(
      JSON.stringify({
        capability: 'rich_profile',
        input: { visible_text: 'Helena Marsh\nCOO at Northwind Freight' },
      })
    );

    expect(res).toHaveProperty('output');
    const output = JSON.parse((res as { output: string }).output);
    expect(output.success).toBe(true);
    expect(output.profile.first_name).toBe('Helena');

    expect(hoisted.generateChat).toHaveBeenCalledTimes(2);
    expect(hoisted.generateChat.mock.calls[0][1]).toEqual({
      max_new_tokens: LOCAL_CHAT_MAX_NEW_TOKENS,
    });
    expect(hoisted.generateChat.mock.calls[1][1]).toEqual({
      max_new_tokens: RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS,
    });
  });

  it('keeps the shipped default budget on the retry of a non-truncated failure', async () => {
    hoisted.generateChat
      .mockResolvedValueOnce({
        success: true,
        data: 'I could not find a profile.',
      })
      .mockResolvedValueOnce({ success: true, data: COMPLETE_REPLY });

    const provider = await freshProvider();
    await provider.callApi(
      JSON.stringify({
        capability: 'rich_profile',
        input: { visible_text: 'Helena Marsh' },
      })
    );

    expect(hoisted.generateChat).toHaveBeenCalledTimes(2);
    for (const call of hoisted.generateChat.mock.calls) {
      expect(call[1]).toEqual({ max_new_tokens: LOCAL_CHAT_MAX_NEW_TOKENS });
    }
  });
});
