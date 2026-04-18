/**
 * AI Worker Unit Tests
 * Tests for AI worker process message handling
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const intervalHandles: Array<ReturnType<typeof setInterval>> = [];
const mockParentPortOn = vi.fn();

Object.defineProperty(process, 'parentPort', {
  configurable: true,
  value: {
    on: mockParentPortOn,
  },
});

// Mock @huggingface/transformers before importing ai-worker
const mockEmbeddingPipeline = vi.fn().mockResolvedValue({
  data: new Float32Array(384).fill(0.5),
});

const mockTextPipeline = vi
  .fn()
  .mockResolvedValue([
    { generated_text: [{ role: 'assistant', content: '[]' }] },
  ]);

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn().mockImplementation(async (task: string) => {
    if (task === 'feature-extraction') {
      return mockEmbeddingPipeline;
    } else if (task === 'text-generation') {
      return mockTextPipeline;
    }
    return vi.fn();
  }),
  env: {
    allowLocalModels: false,
    useBrowserCache: false,
  },
}));

describe('AI Worker Message Handlers', () => {
  let handleRequest: any;
  let handleHealthCheck: any;
  let handleEmbedding: any;
  let handleExtraction: any;

  beforeEach(async () => {
    // Clear mocks but keep implementations
    mockEmbeddingPipeline.mockClear();
    mockTextPipeline.mockClear();

    // Reset default mock implementations
    mockEmbeddingPipeline.mockResolvedValue({
      data: new Float32Array(384).fill(0.5),
    });
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: '[]' }] },
    ]);
    mockParentPortOn.mockClear();

    // Import handlers from ai-worker
    const aiWorkerModule =
      await import('../../../../src/electron/ai-worker/index');
    handleRequest = aiWorkerModule.handleRequest;
    handleHealthCheck = aiWorkerModule.handleHealthCheck;
    handleEmbedding = aiWorkerModule.handleEmbedding;
    handleExtraction = aiWorkerModule.handleExtraction;
  });

  afterEach(() => {
    vi.clearAllMocks();
    for (const handle of intervalHandles.splice(0)) {
      clearInterval(handle);
    }
  });

  describe('worker lifecycle', () => {
    it('keeps the worker alive after the MessagePort is connected', async () => {
      const realSetInterval = globalThis.setInterval;
      const setIntervalSpy = vi
        .spyOn(globalThis, 'setInterval')
        .mockImplementation((callback: TimerHandler, delay?: number) => {
          const handle = realSetInterval(callback as () => void, delay);
          intervalHandles.push(handle);
          return handle;
        });

      const port = {
        on: vi.fn(),
        postMessage: vi.fn(),
        start: vi.fn(),
        close: vi.fn(),
      };

      const parentPortHandler = mockParentPortOn.mock.calls[0]?.[1];

      expect(parentPortHandler).toBeTypeOf('function');

      parentPortHandler({
        data: { type: 'init' },
        ports: [port],
      });

      expect(port.start).toHaveBeenCalled();
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);

      setIntervalSpy.mockRestore();
    });
  });

  describe('handleHealthCheck', () => {
    it('should return success with pong result', () => {
      const request = {
        id: 'health-1',
        type: 'health' as const,
        payload: null,
      };
      const response = handleHealthCheck(request);

      expect(response).toEqual({
        id: 'health-1',
        success: true,
        result: 'pong',
      });
    });

    it('should echo the request id', () => {
      const request = {
        id: 'custom-id-123',
        type: 'health' as const,
        payload: null,
      };
      const response = handleHealthCheck(request);

      expect(response.id).toBe('custom-id-123');
    });
  });

  describe('handleEmbedding', () => {
    it('should generate embedding for valid text', async () => {
      const request = {
        id: 'embed-1',
        type: 'embedding' as const,
        payload: { text: 'Test text for embedding' },
      };

      const response = await handleEmbedding(request);

      expect(response.success).toBe(true);
      expect(response.result).toBeDefined();
      expect((response.result as any).embedding).toBeInstanceOf(Array);
      expect((response.result as any).dimensions).toBe(384);
      expect((response.result as any).model).toBe('Xenova/all-MiniLM-L6-v2');
    });

    it('should return error for invalid text input', async () => {
      const request = {
        id: 'embed-2',
        type: 'embedding' as const,
        payload: { text: null },
      };

      const response = await handleEmbedding(request);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid text input for embedding');
    });

    it('should return error for missing text', async () => {
      const request = {
        id: 'embed-3',
        type: 'embedding' as const,
        payload: {},
      };

      const response = await handleEmbedding(request);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid text input for embedding');
    });

    it('should convert Float32Array to regular array for serialization', async () => {
      const request = {
        id: 'embed-5',
        type: 'embedding' as const,
        payload: { text: 'Test' },
      };

      const response = await handleEmbedding(request);

      expect(response.success).toBe(true);
      // Should be a regular array (for JSON serialization), not Float32Array
      expect(Array.isArray((response.result as any).embedding)).toBe(true);
    });
  });

  describe('handleExtraction', () => {
    it('should extract entities from text', async () => {
      const extractedEntities = [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { email: 'john@example.com' },
        },
      ];

      mockTextPipeline.mockResolvedValueOnce([
        {
          generated_text: [
            { role: 'assistant', content: JSON.stringify(extractedEntities) },
          ],
        },
      ]);

      const request = {
        id: 'extract-1',
        type: 'extraction' as const,
        payload: { text: 'John Doe (john@example.com)' },
      };

      const response = await handleExtraction(request);

      expect(response.success).toBe(true);
      expect(response.result).toEqual(extractedEntities);
    });

    it('should return error for invalid text input', async () => {
      const request = {
        id: 'extract-4',
        type: 'extraction' as const,
        payload: { text: null },
      };

      const response = await handleExtraction(request);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid text input for extraction');
    });

    it('should return empty array for malformed JSON response', async () => {
      mockTextPipeline.mockResolvedValueOnce([
        {
          generated_text: [
            { role: 'assistant', content: 'This is not valid JSON {broken' },
          ],
        },
      ]);

      const request = {
        id: 'extract-5',
        type: 'extraction' as const,
        payload: { text: 'Some text' },
      };

      const response = await handleExtraction(request);

      expect(response.success).toBe(true);
      expect(response.result).toEqual([]);
    });

    it('should return empty array when no JSON found in response', async () => {
      mockTextPipeline.mockResolvedValueOnce([
        {
          generated_text: [
            { role: 'assistant', content: 'No entities found in this text.' },
          ],
        },
      ]);

      const request = {
        id: 'extract-6',
        type: 'extraction' as const,
        payload: { text: 'Random text' },
      };

      const response = await handleExtraction(request);

      expect(response.success).toBe(true);
      expect(response.result).toEqual([]);
    });
  });

  describe('handleRequest (Router)', () => {
    it('should route health requests correctly', async () => {
      const request = { id: 'test-1', type: 'health' as const, payload: null };
      const response = await handleRequest(request);

      expect(response.success).toBe(true);
      expect(response.result).toBe('pong');
    });

    it('should route embedding requests correctly', async () => {
      const request = {
        id: 'test-2',
        type: 'embedding' as const,
        payload: { text: 'Test' },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(true);
      expect(response.result).toBeDefined();
    });

    it('should route extraction requests correctly', async () => {
      mockTextPipeline.mockResolvedValueOnce([
        { generated_text: [{ role: 'assistant', content: '[]' }] },
      ]);

      const request = {
        id: 'test-3',
        type: 'extraction' as const,
        payload: { text: 'Test' },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(true);
    });

    it('should route inference requests correctly', async () => {
      mockTextPipeline.mockResolvedValueOnce([
        {
          generated_text: [
            { role: 'assistant', content: 'Generated text response' },
          ],
        },
      ]);

      const request = {
        id: 'test-4',
        type: 'inference' as const,
        payload: { prompt: 'Generate something' },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(true);
      expect(response.result).toBe('Generated text response');
    });

    it('should return error for unknown request types', async () => {
      const request = {
        id: 'test-5',
        type: 'unknown' as any,
        payload: null,
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(false);
      expect(response.error).toContain('Unknown request type');
    });
  });

  describe('Inference Handling', () => {
    it('should generate text from prompt', async () => {
      mockTextPipeline.mockResolvedValueOnce([
        {
          generated_text: [
            { role: 'assistant', content: 'Summary of the text' },
          ],
        },
      ]);

      const request = {
        id: 'infer-1',
        type: 'inference' as const,
        payload: { prompt: 'Summarize: Hello world' },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(true);
      expect(response.result).toBe('Summary of the text');
    });

    it('should return error for invalid prompt', async () => {
      const request = {
        id: 'infer-2',
        type: 'inference' as const,
        payload: { prompt: null },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid prompt for inference');
    });

    it('should return empty string when generated_text is missing', async () => {
      mockTextPipeline.mockResolvedValueOnce([{}]);

      const request = {
        id: 'infer-3',
        type: 'inference' as const,
        payload: { prompt: 'Test prompt' },
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(true);
      expect(response.result).toBe('');
    });

    it('should handle missing prompt', async () => {
      const request = {
        id: 'infer-4',
        type: 'inference' as const,
        payload: {},
      };

      const response = await handleRequest(request);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Invalid prompt for inference');
    });
  });
});
