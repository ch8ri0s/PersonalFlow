/**
 * Story 5.13: TransformersService.classifySenderWithLLM
 *
 * Validates:
 *   - Prompt contains the email, display name, and selected header signals.
 *   - JSON-only response parses correctly into the typed result.
 *   - Malformed output falls back to `business_contact / 0` and emits a warn log.
 *   - JSON embedded in surrounding chatter is extracted via regex.
 *   - Empty/missing headers don't break prompt construction.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformersService } from '../../../../src/services/kg/TransformersService';
import type { DatabaseService } from '../../../../src/types/services';
import { createMockDatabase } from '../../../helpers/mockDatabase';

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: { cacheDir: '', allowLocalModels: false },
}));

const warnSpy = vi.fn();
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: (...args: unknown[]) => warnSpy(...args),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('TransformersService.classifySenderWithLLM', () => {
  let service: TransformersService;
  let mockDb: any;
  let mockTextPipeline: ReturnType<typeof vi.fn>;
  let mockPipelineFactory: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    warnSpy.mockReset();

    mockTextPipeline = vi.fn();
    mockPipelineFactory = vi.fn().mockImplementation((task: string) => {
      if (task === 'text-generation') return Promise.resolve(mockTextPipeline);
      return Promise.resolve(vi.fn());
    });

    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation(mockPipelineFactory);

    service = new TransformersService(mockDb as DatabaseService, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'onnx-community/gemma-3-1b-it-ONNX',
      cacheModels: true,
      modelsPath: './test-models',
    });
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

  it('builds a well-formed prompt containing email, display name, and headers', async () => {
    mockLlmReply(
      JSON.stringify({
        classification: 'business_contact',
        confidence: 0.8,
        reasoning: 'real human at company',
      })
    );

    await service.classifySenderWithLLM({
      email: 'jane@stripe.com',
      displayName: 'Jane Doe',
      headers: {
        'list-unsubscribe': '<mailto:u@stripe.com>',
        precedence: 'bulk',
        from: 'Jane Doe <jane@stripe.com>',
      },
    });

    expect(mockTextPipeline).toHaveBeenCalled();
    const callArgs = mockTextPipeline.mock.calls[0];
    const messages = callArgs[0];
    expect(Array.isArray(messages)).toBe(true);
    const promptContent = messages[0].content;

    // Email and display name must be present
    expect(promptContent).toContain('jane@stripe.com');
    expect(promptContent).toContain('Jane Doe');

    // The prompt must enumerate the four target labels
    expect(promptContent).toContain('personal_contact');
    expect(promptContent).toContain('business_contact');
    expect(promptContent).toContain('automated_service');
    expect(promptContent).toContain('mailing_list');

    // The classification-relevant headers must be summarized
    expect(promptContent).toContain('list-unsubscribe');
    expect(promptContent).toContain('precedence');

    // JSON-only output is requested
    expect(promptContent).toMatch(/json/i);
  });

  it('parses a clean JSON response into the typed result', async () => {
    mockLlmReply(
      JSON.stringify({
        classification: 'mailing_list',
        confidence: 0.92,
        reasoning: 'unsub header present',
      })
    );

    const result = await service.classifySenderWithLLM({
      email: 'team@stripe.com',
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      classification: 'mailing_list',
      confidence: 0.92,
    });
  });

  it('extracts JSON from response with surrounding chatter', async () => {
    mockLlmReply(
      'Here is my answer:\n```json\n{"classification":"automated_service","confidence":0.85,"reasoning":"noreply"}\n```\nDone.'
    );

    const result = await service.classifySenderWithLLM({
      email: 'noreply@example.com',
    });

    expect(result.success).toBe(true);
    expect(result.data?.classification).toBe('automated_service');
    expect(result.data?.confidence).toBe(0.85);
  });

  it('falls back to business_contact / 0 on malformed JSON and logs a warn', async () => {
    mockLlmReply('not valid json {broken');

    const result = await service.classifySenderWithLLM({
      email: 'someone@example.com',
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      classification: 'business_contact',
      confidence: 0,
    });
    expect(warnSpy).toHaveBeenCalled();
  });

  it('falls back when classification field is missing from the JSON', async () => {
    mockLlmReply(JSON.stringify({ confidence: 0.9 })); // no classification
    const result = await service.classifySenderWithLLM({
      email: 'someone@example.com',
    });
    expect(result.data).toEqual({
      classification: 'business_contact',
      confidence: 0,
    });
    expect(warnSpy).toHaveBeenCalled();
  });

  it('falls back when classification is not one of the allowed labels', async () => {
    mockLlmReply(JSON.stringify({ classification: 'spam', confidence: 0.9 }));
    const result = await service.classifySenderWithLLM({
      email: 'someone@example.com',
    });
    expect(result.data).toEqual({
      classification: 'business_contact',
      confidence: 0,
    });
    expect(warnSpy).toHaveBeenCalled();
  });

  it('clamps invalid confidence to 0', async () => {
    mockLlmReply(
      JSON.stringify({ classification: 'mailing_list', confidence: 'high' })
    );
    const result = await service.classifySenderWithLLM({
      email: 'someone@example.com',
    });
    expect(result.data?.classification).toBe('mailing_list');
    expect(result.data?.confidence).toBe(0);
  });

  it('clamps out-of-range confidence to 0', async () => {
    mockLlmReply(
      JSON.stringify({ classification: 'mailing_list', confidence: 1.5 })
    );
    const result = await service.classifySenderWithLLM({
      email: 'someone@example.com',
    });
    expect(result.data?.confidence).toBe(0);
  });

  it('handles missing display name and missing headers gracefully', async () => {
    mockLlmReply(
      JSON.stringify({ classification: 'business_contact', confidence: 0.7 })
    );

    const result = await service.classifySenderWithLLM({
      email: 'plain@stripe.com',
    });

    expect(result.success).toBe(true);
    expect(result.data?.classification).toBe('business_contact');
    expect(mockTextPipeline).toHaveBeenCalled();
    const promptContent = mockTextPipeline.mock.calls[0][0][0].content;
    expect(promptContent).toContain('plain@stripe.com');
    // display_name with default placeholder
    expect(promptContent).toMatch(/display_name:\s*\(none\)/);
    // headers section present even when none of interest provided
    expect(promptContent).toMatch(/headers/i);
  });
});
