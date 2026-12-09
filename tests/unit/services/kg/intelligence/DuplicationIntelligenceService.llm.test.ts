// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicationIntelligenceService LLM routing (Story 29.5, re-based on the
 * generation port by Story 91.1 / AD-29). The registry is a GenerationPort;
 * an unreachable Ollama is the typed AIModeProviderUnavailableError.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DuplicationIntelligenceService } from '../../../../../src/services/kg/intelligence/DuplicationIntelligenceService';
import { AIModeProviderUnavailableError } from '../../../../../src/services/ai/types';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

function createMockAiProvider(): any {
  return {
    analyzeForDuplication: vi.fn().mockResolvedValue({
      isDuplicate: false,
      confidence: 0.3,
      reasoning: 'prompt-service analysis',
      method: 'slm',
    }),
    extractEntities: vi.fn(),
    generateEmbedding: vi.fn(),
  };
}

function createMockPort(): any {
  return {
    generateObject: vi.fn(),
    generateText: vi.fn(),
    classifySender: vi.fn(),
  };
}

function createMockSettingsService(overrides: Record<string, any> = {}): any {
  return {
    getSetting: vi.fn().mockImplementation((key: string) => {
      if (key in overrides) {
        return Promise.resolve({ success: true, data: overrides[key] });
      }
      return Promise.resolve({ success: true, data: null });
    }),
  };
}

const unreachable = () =>
  new AIModeProviderUnavailableError('ollama', 'ollama_unreachable');

describe('DuplicationIntelligenceService — LLM routing through the port', () => {
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createMockDatabase();
  });

  async function makeService(
    port: any,
    settings: any,
    aiProvider: any
  ): Promise<DuplicationIntelligenceService> {
    const service = new DuplicationIntelligenceService(
      mockDb,
      {},
      {},
      aiProvider,
      port || settings
        ? { llmRegistry: port, settingsService: settings }
        : undefined
    );
    await service.initialize();
    return service;
  }

  it('uses the port (task dedup) when useRegistryForDedup is true', async () => {
    const port = createMockPort();
    const aiProvider = createMockAiProvider();
    port.generateObject.mockResolvedValue({
      output: {
        isDuplicate: true,
        confidence: 0.92,
        reasoning: 'Names and emails match',
        matchedFields: ['name', 'email'],
        conflictingFields: [],
      },
    });
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.useRegistryForDedup': true }),
      aiProvider
    );

    const result = await service.analyzeDuplication(
      'John Doe john@acme.com CEO Acme Corp',
      'John Doe john@acme.com Chief Executive Acme Corporation'
    );

    expect(result).toMatchObject({
      isDuplicate: true,
      confidence: 0.92,
      method: 'llm-registry',
    });
    const request = port.generateObject.mock.calls[0][0];
    expect(request.task).toBe('dedup');
    expect(request.abortSignal).toBeInstanceOf(AbortSignal);
    // Mutually exclusive — the prompt-service path is NOT also called (AC #6)
    expect(aiProvider.analyzeForDuplication).not.toHaveBeenCalled();
  });

  it('falls back to the manager path when the port throws', async () => {
    const port = createMockPort();
    const aiProvider = createMockAiProvider();
    port.generateObject.mockRejectedValue(new Error('Ollama timeout'));
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.useRegistryForDedup': true }),
      aiProvider
    );

    const result = await service.analyzeDuplication(
      'Jane Smith jane@beta.com',
      'J. Smith js@beta.com'
    );

    expect(aiProvider.analyzeForDuplication).toHaveBeenCalled();
    expect(result.method).toBe('slm');
  });

  it('aborts a port call that never settles after 30s and falls back', async () => {
    vi.useFakeTimers();
    try {
      const port = createMockPort();
      const aiProvider = createMockAiProvider();
      port.generateObject.mockImplementation(() => new Promise(() => {}));
      const service = await makeService(
        port,
        createMockSettingsService({ 'ai.useRegistryForDedup': true }),
        aiProvider
      );

      const pending = service.analyzeDuplication(
        'Jane Smith jane@beta.com',
        'J. Smith js@beta.com'
      );
      await vi.advanceTimersByTimeAsync(30_001);
      const result = await pending;

      const request = port.generateObject.mock.calls[0][0];
      expect(request.abortSignal.aborted).toBe(true);
      expect(aiProvider.analyzeForDuplication).toHaveBeenCalled();
      expect(result.method).toBe('slm');
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to the manager path when Ollama is unreachable', async () => {
    const port = createMockPort();
    const aiProvider = createMockAiProvider();
    port.generateObject.mockRejectedValue(unreachable());
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.useRegistryForDedup': true }),
      aiProvider
    );

    const result = await service.analyzeDuplication(
      'Grace Hill grace@theta.com',
      'G. Hill g.hill@theta.com'
    );

    expect(aiProvider.analyzeForDuplication).toHaveBeenCalled();
    expect(result.method).toBe('slm');
  });

  it('uses the manager path when no port is provided (backward compat)', async () => {
    const aiProvider = createMockAiProvider();
    const service = await makeService(undefined, undefined, aiProvider);

    const result = await service.analyzeDuplication(
      'Bob Brown bob@gamma.com',
      'Robert Brown robert@gamma.com'
    );

    expect(aiProvider.analyzeForDuplication).toHaveBeenCalled();
    expect(result.method).toBe('slm');
  });

  it('does not call the port when the feature flag is off (default)', async () => {
    const port = createMockPort();
    const aiProvider = createMockAiProvider();
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.useRegistryForDedup': false }),
      aiProvider
    );

    await service.analyzeDuplication(
      'Carol Davis carol@delta.com',
      'C. Davis cd@delta.com'
    );

    expect(aiProvider.analyzeForDuplication).toHaveBeenCalled();
    expect(port.generateObject).not.toHaveBeenCalled();
  });

  it('local model deleted + Ollama unreachable → clean error, no crash', async () => {
    const port = createMockPort();
    port.generateObject.mockRejectedValue(unreachable());
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.localModelDeleted': true }),
      undefined
    );

    const result = await service.analyzeDuplication(
      'Eve Franklin eve@epsilon.com',
      'Eve F. eve.franklin@epsilon.com'
    );

    expect(result.isDuplicate).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.reasoning).toContain('unavailable');
  });

  it('local model deleted + generation fails → clean error', async () => {
    const port = createMockPort();
    port.generateObject.mockRejectedValue(new Error('Provider down'));
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.localModelDeleted': true }),
      undefined
    );

    const result = await service.analyzeDuplication(
      'Frank Green frank@zeta.com',
      'Franklin Green fgreen@zeta.com'
    );

    expect(result.isDuplicate).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.reasoning).toContain('unavailable');
  });

  it('NEVER calls both the port and the manager path in the same request', async () => {
    const port = createMockPort();
    const aiProvider = createMockAiProvider();
    port.generateObject.mockResolvedValue({
      output: {
        isDuplicate: false,
        confidence: 0.1,
        reasoning: 'Different people',
        matchedFields: [],
        conflictingFields: [],
      },
    });
    const service = await makeService(
      port,
      createMockSettingsService({ 'ai.useRegistryForDedup': true }),
      aiProvider
    );

    await service.analyzeDuplication(
      'Henry Irving henry@iota.com',
      'Iris Johnson iris@kappa.com'
    );

    expect(port.generateObject).toHaveBeenCalledTimes(1);
    expect(aiProvider.analyzeForDuplication).not.toHaveBeenCalled();
  });
});
