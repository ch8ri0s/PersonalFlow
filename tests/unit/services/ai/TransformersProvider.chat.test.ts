// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.2 (AC1): TransformersProvider.chat() — the UU-1 fix.
 *
 * The provider used to throw unconditionally ("Chat interface not
 * supported"). It now serves chat on the bundled Gemma path via the
 * facade's generateChat. Tested through the REAL facade with the pipeline
 * mocked (native-module-free).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../helpers/mockDatabase';

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: { cacheDir: '', allowLocalModels: false },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

describe('TransformersProvider.chat (Story 51.2)', () => {
  let provider: TransformersProvider;
  let mockTextPipeline: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockTextPipeline = vi.fn();
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation((task: string) =>
      task === 'text-generation'
        ? Promise.resolve(mockTextPipeline)
        : Promise.resolve(vi.fn())
    );
    provider = new TransformersProvider(
      createMockDatabase() as unknown as IDatabaseAccess
    );
    await provider.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('serves chat on the local Gemma path instead of throwing', async () => {
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: '{"ok":true}' }] },
    ]);

    const reply = await provider.chat([
      { role: 'system', content: 'Extract data.' },
      { role: 'user', content: 'Sarah Chen, Stripe.' },
    ]);

    expect(reply).toBe('{"ok":true}');
    const [pipelineMessages, opts] = mockTextPipeline.mock.calls[0];
    expect(pipelineMessages[0].role).toBe('system');
    expect(pipelineMessages[1].role).toBe('user');
    // Chat replies (rich profiles) need more headroom than the 200-token
    // generateText default.
    expect(opts.max_new_tokens).toBe(512);
  });

  it('honours an explicit per-call max_new_tokens (DW-10 truncation retry)', async () => {
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: '{"ok":true}' }] },
    ]);

    await provider.chat([{ role: 'user', content: 'hi' }], {
      max_new_tokens: 1024,
    });

    expect(mockTextPipeline.mock.calls[0][1].max_new_tokens).toBe(1024);
  });

  it('keeps the 512 default when options carry no budget', async () => {
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: '{"ok":true}' }] },
    ]);

    await provider.chat([{ role: 'user', content: 'hi' }], {});

    expect(mockTextPipeline.mock.calls[0][1].max_new_tokens).toBe(512);
  });

  it('throws a typed Error when generation fails (extractor maps it to llm_call_failed)', async () => {
    mockTextPipeline.mockRejectedValue(new Error('model not loadable'));
    await expect(
      provider.chat([{ role: 'user', content: 'hi' }])
    ).rejects.toThrow();
  });

  it('throws a distinct diagnostic when the pipeline succeeds with an empty reply', async () => {
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: '' }] },
    ]);
    await expect(
      provider.chat([{ role: 'user', content: 'hi' }])
    ).rejects.toThrow(/empty chat reply/i);
  });
});
