// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock the 'ai' package before any imports
vi.mock('ai', () => ({
  generateText: vi.fn(),
  Output: {
    object: vi.fn((opts: any) => opts),
  },
}));

import { DuplicationIntelligenceService } from '../../../../../src/services/kg/intelligence/DuplicationIntelligenceService';
import { createMockDatabase } from '../../../../helpers/mockDatabase';
import { generateText } from 'ai';

const mockGenerateText = vi.mocked(generateText);

function createMockAiProvider(): any {
  return {
    analyzeForDuplication: vi.fn().mockResolvedValue({
      isDuplicate: false,
      confidence: 0.3,
      reasoning: 'SLM analysis',
      method: 'slm',
    }),
    extractEntities: vi.fn(),
    generateEmbedding: vi.fn(),
  };
}

function createMockLlmRegistry(): any {
  return {
    selectModel: vi.fn().mockResolvedValue('ollama:llama3'),
    getModel: vi.fn().mockReturnValue({ modelId: 'ollama:llama3' }),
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

describe('DuplicationIntelligenceService — LLM routing (Story 29.5)', () => {
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createMockDatabase();
  });

  describe('AC #3: Cloud dedup analysis via LLM registry', () => {
    it('uses LLM registry when useRegistryForDedup is true and model available', async () => {
      const mockRegistry = createMockLlmRegistry();
      const mockSettings = createMockSettingsService({
        'ai.useRegistryForDedup': true,
      });
      const mockAiProvider = createMockAiProvider();

      mockGenerateText.mockResolvedValue({
        experimental_output: {
          isDuplicate: true,
          confidence: 0.92,
          reasoning: 'Names and emails match',
          matchedFields: ['name', 'email'],
        },
      } as any);

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'John Doe john@acme.com CEO Acme Corp',
        'John Doe john@acme.com Chief Executive Acme Corporation'
      );

      expect(result.isDuplicate).toBe(true);
      expect(result.confidence).toBe(0.92);
      expect(result.method).toBe('llm-registry');
      expect(mockRegistry.selectModel).toHaveBeenCalledWith('dedup');
      expect(mockGenerateText).toHaveBeenCalled();
      // SLM path should NOT have been called (AC #6)
      expect(mockAiProvider.analyzeForDuplication).not.toHaveBeenCalled();
    });
  });

  describe('AC #2: Fallback to SLM when LLM fails', () => {
    it('falls back to AIProviderManager when LLM registry throws', async () => {
      const mockRegistry = createMockLlmRegistry();
      const mockSettings = createMockSettingsService({
        'ai.useRegistryForDedup': true,
      });
      const mockAiProvider = createMockAiProvider();

      mockGenerateText.mockRejectedValue(new Error('Ollama timeout'));

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'Jane Smith jane@beta.com',
        'J. Smith js@beta.com'
      );

      // Should have fallen back to SLM
      expect(mockAiProvider.analyzeForDuplication).toHaveBeenCalled();
      expect(result.method).toBe('slm');
    });

    it('uses SLM path when no LLMProviderRegistry is provided (backward compat)', async () => {
      const mockAiProvider = createMockAiProvider();

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider
        // No llmDeps
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'Bob Brown bob@gamma.com',
        'Robert Brown robert@gamma.com'
      );

      expect(mockAiProvider.analyzeForDuplication).toHaveBeenCalled();
      expect(result.method).toBe('slm');
    });
  });

  describe('AC #5: Feature-flag gated, default off', () => {
    it('uses SLM when feature flag is off (default)', async () => {
      const mockRegistry = createMockLlmRegistry();
      const mockSettings = createMockSettingsService({
        'ai.useRegistryForDedup': false,
      });
      const mockAiProvider = createMockAiProvider();

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      await service.analyzeDuplication(
        'Carol Davis carol@delta.com',
        'C. Davis cd@delta.com'
      );

      expect(mockAiProvider.analyzeForDuplication).toHaveBeenCalled();
      expect(mockGenerateText).not.toHaveBeenCalled();
    });

    it('when local SLM deleted and no registry model, returns clean error (no crash)', async () => {
      const mockRegistry = {
        selectModel: vi.fn().mockResolvedValue(null),
        getModel: vi.fn(),
      };
      const mockSettings = createMockSettingsService({
        'ai.localModelDeleted': true,
      });

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        undefined, // No SLM
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'Eve Franklin eve@epsilon.com',
        'Eve F. eve.franklin@epsilon.com'
      );

      // Should return clean result, not crash
      expect(result.isDuplicate).toBe(false);
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('unavailable');
    });

    it('when local SLM deleted and registry fails, returns clean error', async () => {
      const mockRegistry = createMockLlmRegistry();
      const mockSettings = createMockSettingsService({
        'ai.localModelDeleted': true,
      });

      mockGenerateText.mockRejectedValue(new Error('Provider down'));

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        undefined,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'Frank Green frank@zeta.com',
        'Franklin Green fgreen@zeta.com'
      );

      expect(result.isDuplicate).toBe(false);
      expect(result.confidence).toBe(0);
      expect(result.reasoning).toContain('unavailable');
    });
  });

  describe('AC #7: Privacy middleware blocks cloud dedup when consent not active', () => {
    it('only local providers proceed when cloud consent is revoked (no cloud model returned)', async () => {
      // When consent is revoked, LLMProviderRegistry.selectModel returns null for cloud
      // (API keys were cleared via updateConfig)
      const mockRegistry = {
        selectModel: vi.fn().mockResolvedValue(null), // No model available
        getModel: vi.fn(),
      };
      const mockSettings = createMockSettingsService({
        'ai.useRegistryForDedup': true,
      });
      const mockAiProvider = createMockAiProvider();

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      const result = await service.analyzeDuplication(
        'Grace Hill grace@theta.com',
        'G. Hill g.hill@theta.com'
      );

      // Should have fallen back to SLM since no registry model available
      expect(mockAiProvider.analyzeForDuplication).toHaveBeenCalled();
      expect(result.method).toBe('slm');
    });
  });

  describe('AC #6: Mutual exclusivity', () => {
    it('NEVER calls both LLM registry and SLM in the same request', async () => {
      const mockRegistry = createMockLlmRegistry();
      const mockSettings = createMockSettingsService({
        'ai.useRegistryForDedup': true,
      });
      const mockAiProvider = createMockAiProvider();

      mockGenerateText.mockResolvedValue({
        experimental_output: {
          isDuplicate: false,
          confidence: 0.1,
          reasoning: 'Different people',
          matchedFields: [],
        },
      } as any);

      const service = new DuplicationIntelligenceService(
        mockDb,
        {},
        {},
        mockAiProvider,
        { llmRegistry: mockRegistry, settingsService: mockSettings }
      );
      await service.initialize();

      await service.analyzeDuplication(
        'Henry Irving henry@iota.com',
        'Iris Johnson iris@kappa.com'
      );

      expect(mockGenerateText).toHaveBeenCalledTimes(1);
      expect(mockAiProvider.analyzeForDuplication).not.toHaveBeenCalled();
    });
  });
});
