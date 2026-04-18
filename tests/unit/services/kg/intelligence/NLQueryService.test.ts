// SPDX-License-Identifier: EUPL-1.2
/**
 * NLQueryService Unit Tests (Story 29.3)
 *
 * Tests the end-to-end NL query pipeline:
 * - Provider availability check (selectModel)
 * - LLM query plan generation via `ai` SDK
 * - Zod validation with retry on failure
 * - Executor delegation and error handling
 * - Timeout detection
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

const mockGenerateText = vi.fn();
const mockOutputObject = vi.fn();

vi.mock('ai', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
  Output: {
    object: (...args: unknown[]) => mockOutputObject(...args),
  },
}));

// ─── Imports after mocks ────────────────────────────────────────────────────

import { NLQueryService } from '../../../../../src/services/kg/intelligence/NLQueryService';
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

function makeRegistry(hasModel = true) {
  return {
    selectModel: vi.fn().mockResolvedValue(hasModel ? 'ollama:llama3' : null),
    getModel: vi.fn().mockReturnValue({ modelId: 'ollama:llama3' }),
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
    mockOutputObject.mockReturnValue({ type: 'object', schema: {} });
    registry = makeRegistry();
    executor = makeExecutor();
    service = new NLQueryService(registry, executor);
  });

  // ─── No provider ────────────────────────────────────────────────────

  describe('no LLM provider available', () => {
    it('returns NO_PROVIDER when selectModel returns null', async () => {
      registry = makeRegistry(false);
      service = new NLQueryService(registry, executor);

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_NO_PROVIDER');
      expect(mockGenerateText).not.toHaveBeenCalled();
    });
  });

  // ─── Successful query ───────────────────────────────────────────────

  describe('successful query', () => {
    it('generates plan via LLM and executes it', async () => {
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(QUERY_RESULT);
      expect(registry.selectModel).toHaveBeenCalledWith('query');
      expect(registry.getModel).toHaveBeenCalledWith('ollama:llama3');
      expect(executor.execute).toHaveBeenCalledWith(VALID_PLAN);
    });

    it('calls generateText with system prompt, user prompt, and Output.object', async () => {
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });

      await service.query({ query: 'who works at Google?' });

      expect(mockGenerateText).toHaveBeenCalledTimes(1);
      const callArgs = mockGenerateText.mock.calls[0][0];
      expect(callArgs).toHaveProperty('model');
      expect(callArgs).toHaveProperty('system');
      expect(callArgs).toHaveProperty('prompt');
      expect(callArgs).toHaveProperty('output');
      expect(callArgs.prompt).toContain('who works at Google?');
    });
  });

  // ─── Validation failure + retry ─────────────────────────────────────

  describe('validation failure with retry', () => {
    it('retries once when first attempt output is null, succeeds on retry', async () => {
      // First attempt: output is null (Zod validation failed)
      mockGenerateText.mockResolvedValueOnce({ output: null });
      // Retry: output is valid
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });

      const result = await service.query({ query: 'find contacts at Acme' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(QUERY_RESULT);
      expect(mockGenerateText).toHaveBeenCalledTimes(2);

      // Retry prompt should include the original question
      const retryArgs = mockGenerateText.mock.calls[1][0];
      expect(retryArgs.prompt).toContain('find contacts at Acme');
      expect(retryArgs.prompt).toContain('Validation error');
    });
  });

  // ─── Both attempts fail ─────────────────────────────────────────────

  describe('both attempts fail', () => {
    it('returns PARSE_ERROR when both LLM attempts produce null output', async () => {
      mockGenerateText.mockResolvedValueOnce({ output: null });
      mockGenerateText.mockResolvedValueOnce({ output: null });

      const result = await service.query({ query: 'find someone' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_PARSE_ERROR');
      expect(result.error).toContain('validation failed after retry');
      expect(mockGenerateText).toHaveBeenCalledTimes(2);
      expect(executor.execute).not.toHaveBeenCalled();
    });
  });

  // ─── Execution failure ──────────────────────────────────────────────

  describe('execution failure', () => {
    it('returns PLAN_INVALID when executor.execute throws', async () => {
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });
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
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });
      executor.execute.mockRejectedValueOnce(new Error('NL_QUERY_TIMEOUT'));

      const result = await service.query({ query: 'find contacts' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_TIMEOUT');
    });

    it('returns TIMEOUT when error message contains "timeout" (lowercase)', async () => {
      mockGenerateText.mockResolvedValueOnce({ output: VALID_PLAN });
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
    it('returns PARSE_ERROR when generateText throws an exception', async () => {
      mockGenerateText.mockRejectedValueOnce(
        new Error('Network connection failed')
      );

      const result = await service.query({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_PARSE_ERROR');
      expect(result.error).toBe('Network connection failed');
    });
  });
});
