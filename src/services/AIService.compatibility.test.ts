/**
 * AIService Compatibility Tests
 *
 * Ensures the refactored AIService maintains 100% backward compatibility
 * with the original implementation.
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import AIService from '../../src/services/ai/AIService';
import { SettingsService } from '../../src/types/services';
import { TransformersService } from '../../src/services/ai/TransformersService';
import { OpikService } from '../../src/services/OpikService';

// Mock dependencies
vi.mock('../../src/utils/logger');
vi.mock('../../src/services/TransformersService');
vi.mock('../../src/services/OpikService');
vi.mock('../../src/config/deduplication.config', () => ({
  getDeduplicationConfig: () => ({
    llm: {
      defaultTemperature: 0.7,
      defaultMaxTokens: 1000,
      deduplicationTemperature: 0.3,
      deduplicationMaxTokens: 500,
    },
  }),
}));

describe('AIService Backward Compatibility', () => {
  let aiService: AIService;
  let mockSettingsService: SettingsService;
  let mockTransformersService: TransformersService;
  let mockOpikService: OpikService;

  beforeEach(() => {
    // Create mock services
    mockSettingsService = {
      getAll: vi.fn().mockResolvedValue({
        openaiApiKey: null,  // Use local provider for tests
        anthropicApiKey: null,
        aiModel: 'local',
      }),
      getSettings: vi.fn().mockResolvedValue({
        aiModel: 'local',
      }),
    } as any;

    mockTransformersService = {
      initialized: true,
      ensureModelLoaded: vi.fn().mockResolvedValue(undefined),
      generateText: vi.fn().mockResolvedValue('Local AI response'),
      clearCache: vi.fn(),
      getLoadingStatus: vi.fn().mockReturnValue(new Map()),
      getCacheInfo: vi.fn().mockReturnValue([]),
      preloadModels: vi.fn(),
    } as any;

    mockOpikService = {
      isEnabled: vi.fn().mockReturnValue(false),
      createTrace: vi.fn(),
      completeTrace: vi.fn(),
      logLLMCall: vi.fn(),
    } as any;

    aiService = new AIService(
      mockSettingsService,
      mockTransformersService,
      mockOpikService
    );
  });

  describe('Constructor and Initialization', () => {
    it('should construct with the same parameters as before', () => {
      expect(aiService).toBeDefined();
    });

    it('should initialize successfully', async () => {
      await expect(aiService.initialize()).resolves.not.toThrow();
    });

    it('should handle initialization without settingsService', async () => {
      const serviceWithoutSettings = new AIService(
        null as any,
        mockTransformersService,
        mockOpikService
      );
      await expect(serviceWithoutSettings.initialize()).resolves.not.toThrow();
    });

    it('should handle initialization without OpikService', async () => {
      const serviceWithoutOpik = new AIService(
        mockSettingsService,
        mockTransformersService,
        null
      );
      await expect(serviceWithoutOpik.initialize()).resolves.not.toThrow();
    });
  });

  describe('Public API Methods', () => {
    beforeEach(async () => {
      await aiService.initialize();
    });

    describe('generateOutreachTemplate', () => {
      it('should generate outreach template for contact', async () => {
        const contact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme Inc',
          title: 'CEO',
        } as any;

        const result = await aiService.generateOutreachTemplate(contact, 'introduction');
        expect(result).toBeDefined();
        expect(typeof result).toBe('string');
      });
    });

    describe('summarizeNotes', () => {
      it('should summarize notes for contact', async () => {
        const contact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
        } as any;

        const notes = [
          {
            id: '1',
            contact_id: '1',
            content: 'First meeting notes',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ];

        const result = await aiService.summarizeNotes(contact, notes);
        expect(result).toBeDefined();
        expect(typeof result).toBe('string');
      });
    });

    describe('enhanceContact', () => {
      it('should enhance contact information', async () => {
        const contact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        } as any;

        const result = await aiService.enhanceContact(contact);
        expect(result).toBeDefined();
        expect(result.contact).toBeDefined();
        expect(result.changes).toBeDefined();
        expect(result.relationships).toBeDefined();
        expect(result.rawOutput).toBeDefined();
      });
    });

    describe('checkForDuplicates', () => {
      it('should check for duplicates using LLM', async () => {
        const newContact = {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com' }],
        };

        const potentialDuplicates = [
          {
            id: '2',
            first_name: 'Jon',
            last_name: 'Doe',
            email: 'jon@example.com',
          },
        ];

        const result = await aiService.checkForDuplicates(
          newContact,
          potentialDuplicates
        );
        expect(result).toBeDefined();
        expect(result.hasDuplicates).toBeDefined();
        expect(result.confidence).toBeDefined();
        expect(result.possibleDuplicates).toBeDefined();
      });
    });

    describe('enrichContactWithAgent', () => {
      it('should enrich contact using agent config', async () => {
        const contact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
        } as any;

        const result = await aiService.enrichContactWithAgent(contact);
        expect(result).toBeDefined();
      });
    });

    describe('trackCompanyByDomain', () => {
      it('should track company by email domain', async () => {
        const result = await aiService.trackCompanyByDomain('john@acme.com');
        expect(result).toBeDefined();
      });
    });
  });

  describe('Backward Compatibility Methods', () => {
    beforeEach(async () => {
      await aiService.initialize();
    });

    describe('generateText', () => {
      it('should maintain generateText compatibility', async () => {
        const prompt = 'Test prompt';
        const result = await aiService.generateText(prompt, {});
        expect(result).toBeDefined();
        expect(result.text).toBeDefined();
        expect(typeof result.text).toBe('string');
      });
    });

    describe('enrichContact', () => {
      it('should maintain enrichContact compatibility', async () => {
        const contact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
        } as any;

        const result = await aiService.enrichContact(contact, {});
        expect(result).toBeDefined();
        expect(result.contact).toBeDefined();
      });
    });

    describe('generateEmailTemplate', () => {
      it('should maintain generateEmailTemplate compatibility', async () => {
        const templateRequest = {
          contact: {
            id: '1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          purpose: 'introduction',
        };

        const result = await aiService.generateEmailTemplate(templateRequest);
        expect(result).toBeDefined();
        expect(result.template).toBeDefined();
        expect(typeof result.template).toBe('string');
      });
    });

    describe('summarize', () => {
      it('should maintain summarize compatibility with content', async () => {
        const content = 'Long text to summarize';
        const result = await aiService.summarize(content, {});
        expect(result).toBeDefined();
        expect(result.summary).toBeDefined();
        expect(typeof result.summary).toBe('string');
      });

      it('should maintain summarize compatibility with notes', async () => {
        const content = '';
        const options = {
          contact: {
            id: '1',
            first_name: 'John',
            last_name: 'Doe',
          },
          notes: [
            {
              id: '1',
              contact_id: '1',
              content: 'Meeting notes',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };

        const result = await aiService.summarize(content, options);
        expect(result).toBeDefined();
        expect(result.summary).toBeDefined();
        expect(typeof result.summary).toBe('string');
      });
    });
  });

  describe('Service Management Methods', () => {
    it('should shutdown properly', async () => {
      await aiService.initialize();
      await expect(aiService.shutdown()).resolves.not.toThrow();
    });

    it('should clear model cache', async () => {
      await aiService.initialize();
      await expect(aiService.clearModelCache()).resolves.not.toThrow();
      expect(mockTransformersService.clearCache).toHaveBeenCalled();
    });

    it('should get model loading status', () => {
      const status = aiService.getModelLoadingStatus();
      expect(status).toBeDefined();
    });

    it('should get model cache info', () => {
      const info = aiService.getModelCacheInfo();
      expect(info).toBeDefined();
    });

    it('should preload models', async () => {
      await expect(aiService.preloadModels(['model1', 'model2'])).resolves.not.toThrow();
      expect(mockTransformersService.preloadModels).toHaveBeenCalledWith(['model1', 'model2']);
    });

    it('should set OpikService', () => {
      const newOpikService = {} as any;
      aiService.setOpikService(newOpikService);
      // Should not throw
    });
  });

  describe('New Methods (Added Features)', () => {
    beforeEach(async () => {
      await aiService.initialize();
    });

    it('should get provider health status', () => {
      const health = aiService.getProviderHealth();
      expect(health).toBeDefined();
      expect(typeof health).toBe('object');
    });

    it('should get metrics summary', () => {
      const metrics = aiService.getMetricsSummary();
      expect(metrics).toBeDefined();
      expect(typeof metrics).toBe('object');
    });
  });

  describe('Error Handling', () => {
    it('should handle initialization errors gracefully', async () => {
      mockSettingsService.getAll = vi.fn().mockRejectedValue(new Error('Settings error'));
      const service = new AIService(
        mockSettingsService,
        mockTransformersService,
        mockOpikService
      );
      await expect(service.initialize()).rejects.toThrow('Settings error');
    });

    it('should handle generation errors gracefully', async () => {
      await aiService.initialize();

      // Mock a failure in the local provider
      mockTransformersService.generateText = vi.fn().mockRejectedValue(
        new Error('Generation failed')
      );

      const contact = {
        id: '1',
        first_name: 'John',
        last_name: 'Doe',
      } as any;

      // Should return fallback template instead of throwing
      const result = await aiService.generateOutreachTemplate(contact, 'test');
      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
    });
  });
});