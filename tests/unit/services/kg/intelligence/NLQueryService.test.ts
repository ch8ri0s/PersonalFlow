// SPDX-License-Identifier: EUPL-1.2
/**
 * NLQueryService Unit Tests (Story 29.3)
 *
 * Tests the end-to-end NL query pipeline:
 * - Query plan generation through the generation port (Story 91.1, AD-29)
 * - Unreachable Ollama → NO_PROVIDER (never a parse error)
 * - Zod validation with retry on failure
 * - Executor delegation and error handling
 * - Timeout detection
 * - The real Ollama request body (model, num_ctx, think:false, format)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ─── Imports after mocks ────────────────────────────────────────────────────

import { NLQueryService } from '../../../../../src/services/kg/intelligence/NLQueryService';
import { AIProviderManager } from '../../../../../src/services/ai/AIProviderManager';
import { OllamaProvider } from '../../../../../src/services/ai/OllamaProvider';
import { AIModeProviderUnavailableError } from '../../../../../src/services/ai/types';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import { installOllamaFetchStub } from '../../../../helpers/ollamaFetchStub';
import type {
  KGQueryPlan,
  NLQueryResult,
} from '../../../../../src/services/kg/intelligence/nl-query-types';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const VALID_PLAN: KGQueryPlan = {
  query_type: 'fts',
  search_terms: ['alice'],
  entity_types: ['Contact'],
};

const QUERY_RESULT: NLQueryResult = {
  results: [
    {
      entity_id: 'e1',
      name: 'Alice Smith',
      entity_type: 'Contact',
      properties: { email: 'alice@example.com' },
      score: 0.95,
    },
  ],
  query_plan: VALID_PLAN,
  total: 1,
};

const mockGenerateObject = vi.fn();

function makeRegistry() {
  return {
    generateObject: mockGenerateObject,
    generateText: vi.fn(),
    classifySender: vi.fn(),
  } as any;
}

function makeExecutor(result: NLQueryResult = QUERY_RESULT) {
  return {
    execute: vi.fn().mockResolvedValue(result),
  } as any;
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('NLQueryService', () => {
  let registry: ReturnType<typeof makeRegistry>;
  let executor: ReturnType<typeof makeExecutor>;
  let service: NLQueryService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGenerateObject.mockReset();
    registry = makeRegistry();
    executor = makeExecutor();
    service = new NLQueryService(registry, executor);
  });

  // ─── No provider ────────────────────────────────────────────────────

  describe('no LLM provider available', () => {
    it('returns NO_PROVIDER when the port reports Ollama unreachable', async () => {
      mockGenerateObject.mockRejectedValueOnce(
        new AIModeProviderUnavailableError('ollama', 'ollama_unreachable')
      );

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_NO_PROVIDER');
      expect(mockGenerateObject).toHaveBeenCalledTimes(1);
      expect(executor.execute).not.toHaveBeenCalled();
    });
  });

  // ─── Successful query ───────────────────────────────────────────────

  describe('successful query', () => {
    it('generates plan via LLM and executes it', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(QUERY_RESULT);
      expect(mockGenerateObject.mock.calls[0][0].task).toBe('query');
      expect(executor.execute).toHaveBeenCalledWith(VALID_PLAN);
    });

    it('calls generateObject with system prompt, user prompt, and the plan schema', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });

      await service.query({ query: 'who works at Google?' });

      expect(mockGenerateObject).toHaveBeenCalledTimes(1);
      const callArgs = mockGenerateObject.mock.calls[0][0];
      expect(callArgs).toHaveProperty('system');
      expect(callArgs).toHaveProperty('schema');
      expect(callArgs.prompt).toContain('who works at Google?');
    });
  });

  // ─── Validation failure + retry ─────────────────────────────────────

  describe('validation failure with retry', () => {
    it('retries once when first attempt output is null, succeeds on retry', async () => {
      // First attempt: output is null (Zod validation failed)
      mockGenerateObject.mockResolvedValueOnce({
        output: null,
        error: 'query_type: Invalid enum value',
      });
      // Retry: output is valid
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });

      const result = await service.query({ query: 'find contacts at Acme' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(QUERY_RESULT);
      expect(mockGenerateObject).toHaveBeenCalledTimes(2);

      // Retry prompt should include the original question and the error
      const retryArgs = mockGenerateObject.mock.calls[1][0];
      expect(retryArgs.prompt).toContain('find contacts at Acme');
      expect(retryArgs.prompt).toContain('Validation error');
      expect(retryArgs.prompt).toContain('query_type: Invalid enum value');
    });
  });

  // ─── Both attempts fail ─────────────────────────────────────────────

  describe('both attempts fail', () => {
    it('returns PARSE_ERROR when both LLM attempts produce null output', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: null });
      mockGenerateObject.mockResolvedValueOnce({ output: null });

      const result = await service.query({ query: 'find someone' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_PARSE_ERROR');
      expect(result.error).toContain('validation failed after retry');
      expect(mockGenerateObject).toHaveBeenCalledTimes(2);
      expect(executor.execute).not.toHaveBeenCalled();
    });
  });

  // ─── Execution failure ──────────────────────────────────────────────

  describe('execution failure', () => {
    it('returns PLAN_INVALID when executor.execute throws', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });
      executor.execute.mockRejectedValueOnce(
        new Error('Entity type not recognized')
      );

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_PLAN_INVALID');
      expect(result.error).toBe('Entity type not recognized');
    });
  });

  // ─── Timeout detection ──────────────────────────────────────────────

  describe('timeout detection', () => {
    it('returns TIMEOUT when executor throws with TIMEOUT message', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });
      executor.execute.mockRejectedValueOnce(new Error('NL_QUERY_TIMEOUT'));

      const result = await service.query({ query: 'find contacts' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_TIMEOUT');
    });

    it('returns TIMEOUT when error message contains "timeout" (lowercase)', async () => {
      mockGenerateObject.mockResolvedValueOnce({ output: VALID_PLAN });
      executor.execute.mockRejectedValueOnce(
        new Error('Query execution timeout after 3s')
      );

      const result = await service.query({ query: 'find contacts' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_TIMEOUT');
    });
  });

  // ─── LLM throws ────────────────────────────────────────────────────

  describe('LLM call throws', () => {
    it('returns PARSE_ERROR when generation throws a non-connection error', async () => {
      mockGenerateObject.mockRejectedValueOnce(
        new Error('Network connection failed')
      );

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_PARSE_ERROR');
      expect(result.error).toBe('Network connection failed');
    });
  });
});

// ─── Real request through the port (Story 91.1) ─────────────────────────────

describe('NLQueryService over the real generation port', () => {
  function makePort(model: unknown): AIProviderManager {
    const settings = {
      getSetting: vi.fn(async (key: string) => ({
        success: true,
        data: key === 'ai.model' ? model : null,
      })),
    } as unknown as SettingsService;
    return new AIProviderManager({} as IDatabaseAccess, undefined, settings);
  }

  it('sends model, num_ctx 8192, think:false and a JSON-schema format', async () => {
    const stub = installOllamaFetchStub({
      kind: 'reply',
      content: JSON.stringify(VALID_PLAN),
    });
    try {
      const executor = makeExecutor();
      const service = new NLQueryService(
        makePort('qwen3.5:9b-q4_K_M'),
        executor
      );

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(true);
      expect(executor.execute).toHaveBeenCalledWith(VALID_PLAN);
      const body = stub.chatCalls()[0].body!;
      expect(body.model).toBe('qwen3.5:9b-q4_K_M');
      expect(body.options.num_ctx).toBe(8192);
      expect(body.think).toBe(false);
      expect(body.format).toMatchObject({ type: 'object' });
    } finally {
      stub.restore();
    }
  });

  it('a legacy ai.model value sends the default tag', async () => {
    const stub = installOllamaFetchStub({
      kind: 'reply',
      content: JSON.stringify(VALID_PLAN),
    });
    try {
      const service = new NLQueryService(makePort('embedded'), makeExecutor());
      await service.query({ query: 'find alice' });
      expect(stub.chatCalls()[0].body!.model).toBe('qwen3.5:4b-q4_K_M');
    } finally {
      stub.restore();
    }
  });

  it('Ollama down → NO_PROVIDER, one request, no throw', async () => {
    const stub = installOllamaFetchStub({ kind: 'down' });
    try {
      const executor = makeExecutor();
      const service = new NLQueryService(makePort(null), executor);

      const result = await service.query({ query: 'find alice' });

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
      expect(stub.chatCalls()).toHaveLength(1);
      expect(executor.execute).not.toHaveBeenCalled();
    } finally {
      stub.restore();
    }
  });

  it('a model that is not pulled (404) → NO_PROVIDER, not PARSE_ERROR', async () => {
    const stub = installOllamaFetchStub({
      kind: 'status',
      status: 404,
      error: "model 'qwen3.5:4b-q4_K_M' not found",
    });
    try {
      const executor = makeExecutor();
      const service = new NLQueryService(makePort(null), executor);

      const result = await service.query({ query: 'find alice' });

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
      expect(executor.execute).not.toHaveBeenCalled();
    } finally {
      stub.restore();
    }
  });

  it('a request that hits the time limit → NO_PROVIDER and the status is invalidated (Story 91.2)', async () => {
    // A stalled daemon: answers nothing, settles only when the request aborts.
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal!.reason)
          );
        })
    ) as unknown as typeof fetch;
    try {
      const onUnavailable = vi.fn();
      // The real provider, with a short limit standing in for the 120 s one.
      const provider = new OllamaProvider(undefined, {
        requestTimeoutMs: 20,
        onUnavailable,
      });
      const port = {
        generateObject: (r: any) => provider.generateObject(r),
        generateText: (r: any) => provider.generateText(r),
        classifySender: vi.fn(),
      } as any;
      const executor = makeExecutor();
      const service = new NLQueryService(port, executor);

      const result = await service.query({ query: 'find alice' });

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
      expect(onUnavailable).toHaveBeenCalledTimes(1);
      expect(onUnavailable.mock.calls[0][0].reason).toBe('ollama_timeout');
      expect(executor.execute).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });
});
