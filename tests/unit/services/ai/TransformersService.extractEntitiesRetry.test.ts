// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.3 (AC1/AC2/AC4/AC5): validate-and-retry + raised token cap on
 * local entity extraction.
 *
 * Validates:
 *   - malformed output gets EXACTLY one retry carrying the concrete error;
 *   - a second failure is a TYPED ServiceResult failure, never success+[];
 *   - a genuinely empty extraction (valid `[]`) stays a success — the two
 *     outcomes are distinguishable at the call boundary;
 *   - max_new_tokens raised to 768 (multi-entity fixtures stopped
 *     truncating mid-JSON at the old 300 cap).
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

const VALID_ENTITIES = JSON.stringify([
  {
    type: 'Contact',
    name: 'Sarah Chen',
    properties: { first_name: 'Sarah', last_name: 'Chen' },
  },
  { type: 'Company', name: 'Stripe', properties: { company_name: 'Stripe' } },
]);

describe('TransformersService.extractEntitiesWithLLM retry (Story 51.3)', () => {
  let service: TransformersService;
  let mockTextPipeline: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockTextPipeline = vi.fn();
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation((task: string) =>
      task === 'text-generation'
        ? Promise.resolve(mockTextPipeline)
        : Promise.resolve(vi.fn())
    );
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

  function queueReplies(...contents: string[]): void {
    for (const content of contents) {
      mockTextPipeline.mockResolvedValueOnce([
        { generated_text: [{ role: 'assistant', content }] },
      ]);
    }
  }

  it('returns entities without retry when the first attempt validates', async () => {
    queueReplies(VALID_ENTITIES);
    const result = await service.extractEntitiesWithLLM('Sarah Chen of Stripe');
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(mockTextPipeline).toHaveBeenCalledTimes(1);
  });

  it('recovers after exactly one retry; retry prompt carries the concrete error', async () => {
    queueReplies('total garbage, no array here', VALID_ENTITIES);

    const result = await service.extractEntitiesWithLLM('Sarah Chen of Stripe');

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(mockTextPipeline).toHaveBeenCalledTimes(2);

    const retryPrompt = mockTextPipeline.mock.calls[1][0][0].content as string;
    expect(retryPrompt).toContain('previous response was invalid');
    expect(retryPrompt).toContain('<user_content>'); // original prompt retained
    // The untrusted original input is carried into the retry turn verbatim (as
    // wrapped data) — a regression that rebuilt the retry from the error alone
    // and dropped the source text would leave the model nothing to re-extract.
    expect(retryPrompt).toContain('Sarah Chen of Stripe');
  });

  it('returns a TYPED failure — not success+[] — when both attempts fail (AC2/AC5)', async () => {
    queueReplies('garbage one', 'garbage two');

    const result = await service.extractEntitiesWithLLM('Sarah Chen of Stripe');

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).toContain('entity_extraction_validation_failed');
    expect(mockTextPipeline).toHaveBeenCalledTimes(2);
  });

  it('a genuinely empty extraction (valid []) stays a success — distinguishable from failure', async () => {
    queueReplies(JSON.stringify([]));

    const result = await service.extractEntitiesWithLLM(
      'The weather was lovely.'
    );

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
    expect(mockTextPipeline).toHaveBeenCalledTimes(1);
  });

  it('uses the raised 768-token cap (AC4 — multi-entity JSON stopped truncating at 300)', async () => {
    queueReplies(VALID_ENTITIES);
    await service.extractEntitiesWithLLM('Sarah Chen of Stripe');
    const [, opts] = mockTextPipeline.mock.calls[0];
    expect(opts.max_new_tokens).toBe(768);
  });

  it('a Zod-path failure (valid JSON, wrong shape) puts the path: message pair in the retry prompt (AC3)', async () => {
    // Valid JSON that fails the array schema per-element: missing name/properties.
    queueReplies(JSON.stringify([{ type: 'Contact' }]), VALID_ENTITIES);

    const result = await service.extractEntitiesWithLLM('Sarah Chen of Stripe');

    expect(result.success).toBe(true);
    expect(mockTextPipeline).toHaveBeenCalledTimes(2);
    const retryPrompt = mockTextPipeline.mock.calls[1][0][0].content as string;
    expect(retryPrompt).toContain('0.name');
  });

  it('recovers a truncated-mid-array first reply — the 300-cap failure mode (AC4)', async () => {
    // Simulates what the old 300-token cap produced on multi-entity inputs:
    // the JSON array cut off mid-object → parse failure → (pre-51.3) silent [].
    const truncatedMidArray =
      '[{"type":"Contact","name":"Sarah Chen","properties":{"first_name":"Sa';
    queueReplies(truncatedMidArray, VALID_ENTITIES);

    const result = await service.extractEntitiesWithLLM('Sarah Chen of Stripe');

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(mockTextPipeline).toHaveBeenCalledTimes(2);
  });

  it('drops entities of non-requested types without failing (shipped filter preserved)', async () => {
    queueReplies(
      JSON.stringify([
        {
          type: 'Company',
          name: 'Stripe',
          properties: { company_name: 'Stripe' },
        },
        { type: 'Meeting', name: 'Standup', properties: { title: 'Standup' } },
      ])
    );
    const result = await service.extractEntitiesWithLLM('text', ['Company']);
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].type).toBe('Company');
  });
});
