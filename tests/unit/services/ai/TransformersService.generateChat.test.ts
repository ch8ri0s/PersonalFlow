// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.2 (AC1/AC2): TextGenerationService.generateChat via the facade.
 *
 * Validates:
 *   - Multi-role Message[] reaches the pipeline intact (system + user turns
 *     preserved — the Gemma chat template folds system into the first user
 *     turn ITSELF; our code must not pre-flatten).
 *   - Sampling defaults mirror generateText; options override them.
 *   - `return_json` runs the same balanced-JSON extraction generateText uses.
 *   - Pipeline failure surfaces as a typed ServiceResult error, not a throw.
 *   - The caller's messages array is never mutated.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformersService } from '../../../../src/services/kg/TransformersService';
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

describe('TransformersService.generateChat (Story 51.2)', () => {
  let service: TransformersService;
  let mockTextPipeline: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockTextPipeline = vi.fn();
    const mockPipelineFactory = vi.fn().mockImplementation((task: string) => {
      if (task === 'text-generation') return Promise.resolve(mockTextPipeline);
      return Promise.resolve(vi.fn());
    });
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation(mockPipelineFactory);

    service = new TransformersService(
      createMockDatabase() as unknown as IDatabaseAccess,
      {
        useLocalModels: true,
        embeddingModel: 'Xenova/all-MiniLM-L6-v2',
        textModel: 'onnx-community/gemma-3-1b-it-ONNX',
        cacheModels: true,
        modelsPath: './test-models',
      }
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function mockLlmReply(content: string): void {
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content }] },
    ]);
  }

  const messages = [
    { role: 'system' as const, content: 'You extract structured data.' },
    { role: 'user' as const, content: 'Profile: Sarah Chen, Stripe.' },
  ];

  it('passes the full role array to the pipeline (system turn preserved)', async () => {
    mockLlmReply('ok');
    const result = await service.generateChat(messages);

    expect(result.success).toBe(true);
    expect(result.data).toBe('ok');

    const [pipelineMessages] = mockTextPipeline.mock.calls[0];
    expect(pipelineMessages).toHaveLength(2);
    expect(pipelineMessages[0]).toEqual({
      role: 'system',
      content: 'You extract structured data.',
    });
    expect(pipelineMessages[1].role).toBe('user');
  });

  it('applies the generateText sampling defaults and honors overrides', async () => {
    mockLlmReply('ok');
    await service.generateChat(messages);
    const [, defaultOpts] = mockTextPipeline.mock.calls[0];
    expect(defaultOpts).toMatchObject({
      max_new_tokens: 200,
      temperature: 0.3,
      do_sample: true,
      top_p: 0.95,
      repetition_penalty: 1.1,
      return_full_text: false,
    });

    await service.generateChat(messages, {
      max_new_tokens: 512,
      temperature: 0.1,
    });
    const [, overrideOpts] = mockTextPipeline.mock.calls[1];
    expect(overrideOpts).toMatchObject({
      max_new_tokens: 512,
      temperature: 0.1,
    });
  });

  it('return_json extracts the balanced JSON block from chatter', async () => {
    mockLlmReply(
      'Sure, here you go:\n{"first_name":"Sarah","last_name":"Chen"}\nAnything else?'
    );
    const result = await service.generateChat(messages, { return_json: true });
    expect(result.success).toBe(true);
    expect(JSON.parse(result.data as string)).toEqual({
      first_name: 'Sarah',
      last_name: 'Chen',
    });
  });

  it('return_json appends the JSON instruction without mutating the caller array', async () => {
    mockLlmReply('{"a":1}');
    const original = messages.map((m) => ({ ...m }));
    await service.generateChat(messages, { return_json: true });

    expect(messages).toEqual(original);

    const [pipelineMessages] = mockTextPipeline.mock.calls[0];
    const lastContent = pipelineMessages[pipelineMessages.length - 1].content;
    expect(lastContent).toMatch(/json/i);
  });

  it('surfaces pipeline failure as a typed ServiceResult error, never a throw', async () => {
    mockTextPipeline.mockRejectedValue(new Error('pipeline exploded'));
    const result = await service.generateChat(messages);
    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });

  it('rejects an empty messages array with a typed error before touching the pipeline', async () => {
    const result = await service.generateChat([]);
    expect(result.success).toBe(false);
    expect(mockTextPipeline).not.toHaveBeenCalled();
  });
});
