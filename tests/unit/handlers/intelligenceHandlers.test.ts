/**
 * Intelligence IPC Handlers Unit Tests
 * Tests for intelligence IPC handlers with factory pattern and Zod validation
 *
 * Tests cover:
 * - Handler registration with proper rate limits
 * - Text generation operations
 * - Entity enrichment operations
 * - Entity extraction from text/HTML
 * - Embedding generation
 * - Error handling and service availability
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerIntelligenceHandlers } from '../../../src/electron/handlers/migrated/intelligenceHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';
// Story 80.3 (AD-28): these handlers no longer broadcast — the gap
// disposition and career backfill announce themselves from the services
// (tests/unit/services/kg/intelligence/gapDisposition.test.ts,
// tests/unit/services/kg/IntelligenceServiceFacade.graphChange.test.ts).

describe('Intelligence IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock intelligence service with all required methods
    mockServices = {
      kgIntelligenceService: {
        generateText: vi.fn(),
        enrichEntity: vi.fn(),
        gapAnalysis: vi.fn(),
        recordGapDisposition: vi.fn(),
        gapReview: vi.fn(),
        extractEntities: vi.fn(),
        generateEmbedding: vi.fn(),
        storeEmbedding: vi.fn(),
        extractEntitiesFromHTML: vi.fn(),
        processCompanyWebsite: vi.fn(),
        inferRelationships: vi.fn(),
        findDuplicateGroups: vi.fn(),
        findDuplicatesWithTransformers: vi.fn(),
        generateInsights: vi.fn(),
        storeInsight: vi.fn(),
        // Extraction queue methods
        getExtractionQueueStatus: vi.fn(),
        enqueueExtraction: vi.fn(),
        cancelExtraction: vi.fn(),
        getExtractionResult: vi.fn(),
        // Embedding queue methods
        getEmbeddingQueueStatus: vi.fn(),
        queueEntityEmbedding: vi.fn(),
        cancelEmbeddingRequest: vi.fn(),
        getEmbeddingResult: vi.fn(),
        // AI status
        getAIStatus: vi.fn(),
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
    } as any;

    // Register handlers
    registerIntelligenceHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:intelligence:generateText',
        'kg:intelligence:gapAnalysis',
        'kg:intelligence:gapDisposition',
        'kg:intelligence:gapReview',
        'kg:intelligence:extraction:status',
        'kg:intelligence:extraction:enqueue',
        'kg:intelligence:extraction:cancel',
        'kg:intelligence:extraction:result',
        'kg:intelligence:embedding:status',
        'kg:intelligence:embedding:enqueue',
        'kg:intelligence:embedding:cancel',
        'kg:intelligence:embedding:result',
        'kg:intelligence:ai:status',
        'kg:intelligence:embedding:coverage',
        'kg:intelligence:embedding:backfill',
        'kg:intelligence:nlQuery',
        'kg:intelligence:backfillCareerHistory',
      ]);
    });
  });

  describe('kg:intelligence:generateText Handler', () => {
    it('should generate text successfully with prompt only', async () => {
      const mockResult = {
        success: true,
        data: {
          text: 'Generated text response',
          confidence: 0.95,
          model: 'gemma-3-1b-it-ONNX',
        },
      };

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      const result = await handlerConfig.handler({
        prompt: 'Generate a summary of this contact',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith('Generate a summary of this contact', undefined);
    });

    it('should generate text with prompt and options', async () => {
      const mockResult = {
        success: true,
        data: {
          text: 'Customized generated text',
          confidence: 0.92,
          model: 'gemma-3-1b-it-ONNX',
        },
      };

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      const result = await handlerConfig.handler({
        prompt: 'Summarize this profile',
        options: {
          max_length: 100,
          temperature: 0.7,
        },
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith('Summarize this profile', {
        max_length: 100,
        temperature: 0.7,
      });
    });

    it('should handle long prompts', async () => {
      const longPrompt = 'A'.repeat(5000);
      const mockResult = {
        success: true,
        data: {
          text: 'Response to long prompt',
          confidence: 0.85,
          model: 'gemma-3-1b-it-ONNX',
        },
      };

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      const result = await handlerConfig.handler({
        prompt: longPrompt,
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith(longPrompt, undefined);
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgIntelligenceService = undefined;

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );

      const result = await handlerConfig.handler({ prompt: 'test' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle service errors', async () => {
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'AI model not loaded',
          code: 'MODEL_UNAVAILABLE',
        });

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      const result = await handlerConfig.handler({
        prompt: 'test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('AI model not loaded');
      expect(result.code).toBe('MODEL_UNAVAILABLE');
    });

    it('should respect rate limit of 30 requests per minute', () => {
      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      expect(handlerConfig.rateLimit.maxRequests).toBe(30);
      expect(handlerConfig.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('kg:intelligence:gapAnalysis Handler (Story 49.3)', () => {
    const channel = 'kg:intelligence:gapAnalysis';

    it('forwards entity_id and returns the ServiceResult unchanged', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            entity_id: 'contact-1',
            gap_type: 'missing_email',
            severity: 'high',
            description: 'No email address on file',
            recommended_action: 'Add an email address',
            confidence: 1,
            days_since: null,
          },
        ],
      };
      mockServices.kgIntelligenceService!.gapAnalysis = vi
        .fn()
        .mockResolvedValue(mockResult);

      const result = await registeredHandlers
        .get(channel)
        .handler({ entity_id: 'contact-1' });

      expect(result).toBe(mockResult);
      expect(
        mockServices.kgIntelligenceService!.gapAnalysis
      ).toHaveBeenCalledWith('contact-1');
    });

    it('passes a failed ServiceResult through (never "no gaps")', async () => {
      const failure = {
        success: false,
        error: 'Entity not found',
        code: 'NOT_FOUND',
      };
      mockServices.kgIntelligenceService!.gapAnalysis = vi
        .fn()
        .mockResolvedValue(failure);

      const result = await registeredHandlers
        .get(channel)
        .handler({ entity_id: 'missing' });

      expect(result).toBe(failure);
    });

    it('returns SERVICE_UNAVAILABLE when the service is absent', async () => {
      mockServices.kgIntelligenceService = undefined;

      const result = await registeredHandlers
        .get(channel)
        .handler({ entity_id: 'contact-1' });

      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('validates a strict { entity_id } schema with no staleness_days', () => {
      const { schema } = registeredHandlers.get(channel);
      expect(() => schema.parse({})).toThrow();
      expect(() => schema.parse({ entity_id: '' })).toThrow();
      expect(() =>
        schema.parse({ entity_id: 'contact-1', staleness_days: 30 })
      ).toThrow();
      expect(schema.parse({ entity_id: 'contact-1' })).toEqual({
        entity_id: 'contact-1',
      });
    });

    it('rate-limits to 60 requests per minute', () => {
      const { rateLimit } = registeredHandlers.get(channel);
      expect(rateLimit.maxRequests).toBe(60);
      expect(rateLimit.windowMs).toBe(60000);
    });
  });

  describe('kg:intelligence:gapAnalysis include_dismissed (Story 49.4)', () => {
    const channel = 'kg:intelligence:gapAnalysis';

    it('accepts include_dismissed and forwards it as an option', async () => {
      const { schema, handler } = registeredHandlers.get(channel);
      expect(
        schema.parse({ entity_id: 'contact-1', include_dismissed: true })
      ).toEqual({ entity_id: 'contact-1', include_dismissed: true });
      expect(() =>
        schema.parse({ entity_id: 'contact-1', include_dismissed: 'yes' })
      ).toThrow();

      mockServices.kgIntelligenceService!.gapAnalysis = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      await handler({ entity_id: 'contact-1', include_dismissed: true });
      expect(
        mockServices.kgIntelligenceService!.gapAnalysis
      ).toHaveBeenCalledWith('contact-1', { include_dismissed: true });
    });
  });

  describe('kg:intelligence:gapReview Handler (Story 49.5)', () => {
    const channel = 'kg:intelligence:gapReview';

    it('forwards page and page_size and returns the ServiceResult unchanged', async () => {
      const page = {
        success: true,
        data: { items: [], total_contacts: 0, page: 2, page_size: 50 },
      };
      mockServices.kgIntelligenceService!.gapReview = vi
        .fn()
        .mockResolvedValue(page);

      const result = await registeredHandlers
        .get(channel)
        .handler({ page: 2, page_size: 50 });

      expect(result).toBe(page);
      expect(
        mockServices.kgIntelligenceService!.gapReview
      ).toHaveBeenCalledWith({
        page: 2,
        page_size: 50,
        focus_entity_ids: undefined,
      });

      await registeredHandlers
        .get(channel)
        .handler({ page: 1, focus_entity_ids: ['contact-1'] });
      expect(
        mockServices.kgIntelligenceService!.gapReview
      ).toHaveBeenLastCalledWith({
        page: 1,
        page_size: undefined,
        focus_entity_ids: ['contact-1'],
      });
    });

    it('validates bounded paging and rejects staleness_days and include_dismissed (AC3, AC12)', () => {
      const { schema } = registeredHandlers.get(channel);
      expect(schema.parse({})).toEqual({});
      expect(schema.parse({ page: 3, page_size: 100 })).toEqual({
        page: 3,
        page_size: 100,
      });
      for (const bad of [
        { page: 0 },
        { page: 1.5 },
        { page_size: 0 },
        { page_size: 101 },
        { focus_entity_ids: [''] },
        { focus_entity_ids: [] },
        { focus_entity_ids: Array.from({ length: 51 }, (_, i) => `c-${i}`) },
        { page: 100_001 },
        { staleness_days: 30 },
        { include_dismissed: true },
      ]) {
        expect(() => schema.parse(bad), JSON.stringify(bad)).toThrow();
      }
    });

    it('returns SERVICE_UNAVAILABLE when the service is absent', async () => {
      mockServices.kgIntelligenceService = undefined;

      const result = await registeredHandlers.get(channel).handler({});

      expect(result).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('passes a service failure through unchanged', async () => {
      const failure = { success: false, error: 'boom' };
      mockServices.kgIntelligenceService!.gapReview = vi
        .fn()
        .mockResolvedValue(failure);

      await expect(registeredHandlers.get(channel).handler({})).resolves.toBe(
        failure
      );
    });
  });

  describe('kg:intelligence:gapDisposition Handler (Story 49.4)', () => {
    const channel = 'kg:intelligence:gapDisposition';
    const record = {
      id: 'obs-1',
      entity_id: 'contact-1',
      gap_type: 'missing_email',
      action: 'dismiss',
      observed_at: '2026-10-16T10:00:00.000Z',
      snooze_until: null,
      reverts_id: null,
    };

    it('forwards the disposition with the caller', async () => {
      mockServices.kgIntelligenceService!.recordGapDisposition = vi
        .fn()
        .mockResolvedValue({ success: true, data: record });

      const result = await registeredHandlers.get(channel).handler(
        {
          entity_id: 'contact-1',
          gap_type: 'missing_email',
          action: 'dismiss',
        },
        {},
        { userId: 'user-7' }
      );

      expect(result).toEqual({ success: true, data: record });
      expect(
        mockServices.kgIntelligenceService!.recordGapDisposition
      ).toHaveBeenCalledWith({
        entity_id: 'contact-1',
        gap_type: 'missing_email',
        action: 'dismiss',
        created_by: 'user-7',
      });
    });

    it('passes a failed write through unchanged (non-Contact id)', async () => {
      const failure = {
        success: false,
        error: 'gapAnalysis applies to contacts only',
        code: 'VALIDATION_ERROR',
      };
      mockServices.kgIntelligenceService!.recordGapDisposition = vi
        .fn()
        .mockResolvedValue(failure);

      const result = await registeredHandlers.get(channel).handler({
        entity_id: 'company-1',
        gap_type: 'orphan',
        action: 'dismiss',
      });

      expect(result).toBe(failure);
    });

    it('returns SERVICE_UNAVAILABLE when the service is absent', async () => {
      mockServices.kgIntelligenceService = undefined;
      const result = await registeredHandlers.get(channel).handler({
        entity_id: 'contact-1',
        gap_type: 'orphan',
        action: 'dismiss',
      });
      expect(result).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    });

    it('validates the schema: gap type, action and snooze_days only with snooze', () => {
      const { schema } = registeredHandlers.get(channel);
      const base = { entity_id: 'contact-1', gap_type: 'missing_phone' };
      expect(schema.safeParse({ ...base, action: 'dismiss' }).success).toBe(
        true
      );
      expect(
        schema.safeParse({ ...base, action: 'snooze', snooze_days: 1 }).success
      ).toBe(true);
      expect(
        schema.safeParse({ ...base, action: 'snooze', snooze_days: 365 })
          .success
      ).toBe(true);
      for (const snooze_days of [0, 366, 1.5]) {
        expect(
          schema.safeParse({ ...base, action: 'snooze', snooze_days }).success
        ).toBe(false);
      }
      expect(schema.safeParse({ ...base, action: 'snooze' }).success).toBe(
        false
      );
      expect(
        schema.safeParse({ ...base, action: 'dismiss', snooze_days: 7 }).success
      ).toBe(false);
      expect(
        schema.safeParse({ ...base, gap_type: 'nope', action: 'dismiss' })
          .success
      ).toBe(false);
      expect(schema.safeParse({ ...base, action: 'delete' }).success).toBe(
        false
      );
      expect(
        schema.safeParse({ ...base, action: 'clear', extra: 1 }).success
      ).toBe(false);
      expect(
        schema.safeParse({ ...base, entity_id: '', action: 'clear' }).success
      ).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle service throwing exceptions in generateText', async () => {
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockRejectedValue(new Error('Model initialization failed'));

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );

      await expect(handlerConfig.handler({ prompt: 'test' })).rejects.toThrow(
        'Model initialization failed'
      );
    });

    it('should handle service returning error ServiceResult', async () => {
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Internal service error',
          code: 'INTERNAL_ERROR',
        });

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      const result = await handlerConfig.handler({
        prompt: 'test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Internal service error');
      expect(result.code).toBe('INTERNAL_ERROR');
    });

    it('should handle null/undefined service gracefully', async () => {
      mockServices.kgIntelligenceService = null as any;

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );

      const result = await handlerConfig.handler({ prompt: 'test' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Validation Integration', () => {
    it('should validate prompt is required for generateText', () => {
      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );
      expect(handlerConfig.schema).toBeDefined();

      // Schema should require prompt
      expect(() => handlerConfig.schema.parse({})).toThrow();
      expect(() => handlerConfig.schema.parse({ prompt: '' })).toThrow();
      expect(() =>
        handlerConfig.schema.parse({ prompt: 'valid prompt' })
      ).not.toThrow();
    });
  });

  describe('Handler Logging and Debugging', () => {
    it('should log prompt length for generateText', async () => {
      const mockResult = {
        success: true,
        data: { text: 'result' },
      };

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:generateText'
      );

      // Should not throw when logging
      await expect(
        handlerConfig.handler({ prompt: 'test prompt' })
      ).resolves.toEqual(mockResult);
    });
  });

  describe('kg:intelligence:backfillCareerHistory (Story 56.3)', () => {
    it('delegates contact_id + experiences + options to the facade', async () => {
      const mockResult = {
        success: true,
        data: {
          created: 2,
          skipped: 0,
          conflicts: 0,
          skippedCurrent: 1,
          skippedNoCompany: 0,
        },
      };
      mockServices.kgIntelligenceService!.backfillCareerHistory = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:backfillCareerHistory'
      );
      const result = await handlerConfig.handler({
        contact_id: 'jane',
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
        source: 'linkedin_enrichment',
        confidence: 0.9,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgIntelligenceService!.backfillCareerHistory
      ).toHaveBeenCalledWith(
        'jane',
        {
          experiences: [
            { company: 'Acme', start_date: '2018', end_date: '2020' },
          ],
        },
        { source: 'linkedin_enrichment', confidence: 0.9 }
      );
    });

    it('returns SERVICE_UNAVAILABLE when the intelligence service is absent', async () => {
      mockServices.kgIntelligenceService = null as never;
      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:backfillCareerHistory'
      );
      const result = await handlerConfig.handler({
        contact_id: 'jane',
        experiences: [],
      });
      expect(result).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns the service result untouched (the service and facades announce the writes)', async () => {
      const serviceResult = {
        success: true,
        data: {
          created: 2,
          skipped: 0,
          conflicts: 0,
          skippedCurrent: 0,
          skippedNoCompany: 0,
          createdCompanyIds: ['co-1', 'co-2'],
        },
      };
      mockServices.kgIntelligenceService!.backfillCareerHistory = vi
        .fn()
        .mockResolvedValue(serviceResult);

      const handlerConfig = registeredHandlers.get(
        'kg:intelligence:backfillCareerHistory'
      );
      const result = await handlerConfig.handler({
        contact_id: 'jane',
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
        source: 'linkedin_enrichment',
        confidence: 0.9,
      });

      expect(result).toBe(serviceResult);
    });
  });
});
