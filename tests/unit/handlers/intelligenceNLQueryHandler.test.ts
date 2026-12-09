// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence NL Query Handler Tests (Story 29.3)
 *
 * Tests the IPC handler for kg:intelligence:nlQuery:
 * - Input validation via Zod schema (trim, min, max)
 * - NO_PROVIDER when llmRegistry is null
 * - Privacy middleware: LLM never called without a provider
 * - Rate limit configuration (30/60s)
 * - Story 91.5: the local AI status gate (aiProviderManager) and the
 *   phone/email lookup pre-route that answers without the model
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerIntelligenceHandlers } from '../../../src/electron/handlers/migrated/intelligenceHandlers';
import { intelligenceNLQuerySchema } from '../../../src/electron/validation/intelligenceSchemas';
import type { Services } from '../../../src/types/serviceManager';
import { AIModeProviderUnavailableError } from '../../../src/services/ai/types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// ─── Schema Validation Tests ────────────────────────────────────────────────

describe('intelligenceNLQuerySchema', () => {
  describe('rejects invalid input', () => {
    it('rejects empty string', () => {
      const result = intelligenceNLQuerySchema.safeParse({ query: '' });
      expect(result.success).toBe(false);
    });

    it('rejects whitespace-only string (.trim() makes it empty)', () => {
      const result = intelligenceNLQuerySchema.safeParse({ query: '   ' });
      expect(result.success).toBe(false);
    });

    it('rejects string longer than 500 chars', () => {
      const result = intelligenceNLQuerySchema.safeParse({
        query: 'a'.repeat(501),
      });
      expect(result.success).toBe(false);
    });

    it('rejects tab-only string (.trim() makes it empty)', () => {
      const result = intelligenceNLQuerySchema.safeParse({ query: '\t\t' });
      expect(result.success).toBe(false);
    });

    it('rejects newline-only string', () => {
      const result = intelligenceNLQuerySchema.safeParse({ query: '\n\n' });
      expect(result.success).toBe(false);
    });
  });

  describe('accepts valid input', () => {
    it('accepts a single character query', () => {
      const result = intelligenceNLQuerySchema.safeParse({ query: 'a' });
      expect(result.success).toBe(true);
    });

    it('accepts a query at exactly 500 chars', () => {
      const result = intelligenceNLQuerySchema.safeParse({
        query: 'a'.repeat(500),
      });
      expect(result.success).toBe(true);
    });

    it('accepts a normal NL question', () => {
      const result = intelligenceNLQuerySchema.safeParse({
        query: 'who works at Google?',
      });
      expect(result.success).toBe(true);
    });

    it('trims whitespace and accepts the inner content', () => {
      const result = intelligenceNLQuerySchema.safeParse({
        query: '  find alice  ',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.query).toBe('find alice');
      }
    });
  });
});

// ─── Handler Tests ──────────────────────────────────────────────────────────

describe('kg:intelligence:nlQuery handler', () => {
  let factory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();

    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
      kgIntelligenceService: {
        generateText: vi.fn(),
        enrichEntity: vi.fn(),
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
        getExtractionQueueStatus: vi.fn(),
        enqueueExtraction: vi.fn(),
        cancelExtraction: vi.fn(),
        getExtractionResult: vi.fn(),
        getEmbeddingQueueStatus: vi.fn(),
        queueEntityEmbedding: vi.fn(),
        cancelEmbeddingRequest: vi.fn(),
        getEmbeddingResult: vi.fn(),
        getAIStatus: vi.fn(),
        getEmbeddingCoverage: vi.fn(),
        backfillEmbeddings: vi.fn(),
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
      kgSearchService: {
        fullTextSearch: vi.fn(),
        semanticSearch: vi.fn(),
        searchContacts: vi.fn().mockResolvedValue({
          success: true,
          data: [
            {
              entity: {
                id: 'c-phone',
                type: 'Contact',
                name: 'Anna',
                properties: {},
              },
            },
          ],
        }),
      },
      kgRelationshipService: {
        traverseRelations: vi.fn(),
      },
      // No llmRegistry — tests NO_PROVIDER path by default
      llmRegistry: null,
    } as any;

    registerIntelligenceHandlers(factory, mockServices);
  });

  // ─── Registration ───────────────────────────────────────────────────

  describe('registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:intelligence:generateText',
        'kg:intelligence:enrichEntity',
        'kg:intelligence:gapAnalysis',
        'kg:intelligence:gapDisposition',
        'kg:intelligence:gapReview',
        'kg:intelligence:extractEntities',
        'kg:intelligence:generateEmbedding',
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

  // ─── NO_PROVIDER when llmRegistry is null ──────────────────────────

  describe('NO_PROVIDER error', () => {
    it('returns NO_PROVIDER when llmRegistry is null', async () => {
      const config = registeredHandlers.get('kg:intelligence:nlQuery');
      const result = await config.handler({ query: 'find alice' });

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
    });

    it('does not call NLQueryService when no provider is available', async () => {
      const config = registeredHandlers.get('kg:intelligence:nlQuery');
      await config.handler({ query: 'find alice' });

      // No LLM interaction should happen
      expect(
        mockServices.kgSearchService!.fullTextSearch
      ).not.toHaveBeenCalled();
    });
  });

  // ─── Privacy middleware ────────────────────────────────────────────

  describe('privacy middleware', () => {
    it('an unreachable Ollama returns NO_PROVIDER and never touches the graph', async () => {
      (mockServices as any).llmRegistry = {
        generateObject: vi
          .fn()
          .mockRejectedValue(
            new AIModeProviderUnavailableError('ollama', 'ollama_unreachable')
          ),
        generateText: vi.fn(),
        classifySender: vi.fn(),
      };

      // Must re-register to pick up the new registry
      registeredHandlers.clear();
      registerIntelligenceHandlers(factory, mockServices);

      const config = registeredHandlers.get('kg:intelligence:nlQuery');
      const result = await config.handler({ query: 'find alice' });

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_NO_PROVIDER');
      expect(
        mockServices.kgSearchService!.fullTextSearch
      ).not.toHaveBeenCalled();
    });
  });

  // ─── Story 91.5: status gate and lookup pre-route ──────────────────

  describe('local AI status gate (Story 91.5)', () => {
    function wire(state: string | Error) {
      const generateObject = vi.fn().mockResolvedValue({
        output: {
          query_type: 'fts',
          search_terms: ['acme'],
          entity_types: ['Contact'],
        },
      });
      (mockServices as any).llmRegistry = {
        generateObject,
        generateText: vi.fn(),
        classifySender: vi.fn(),
      };
      (mockServices as any).aiProviderManager = {
        getLocalAIStatus: vi.fn(async () => {
          if (state instanceof Error) throw state;
          return { state };
        }),
      };
      registeredHandlers.clear();
      registerIntelligenceHandlers(factory, mockServices);
      return {
        generateObject,
        handler: registeredHandlers.get('kg:intelligence:nlQuery').handler,
      };
    }

    it('not ready: NO_PROVIDER without calling the port', async () => {
      const { generateObject, handler } = wire('not_running');

      const result = await handler({ query: 'who works at Acme?' });

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
      expect(generateObject).not.toHaveBeenCalled();
    });

    it('a status read that throws: NO_PROVIDER without calling the port', async () => {
      const { generateObject, handler } = wire(new Error('boom'));

      const result = await handler({ query: 'who works at Acme?' });

      expect(result.error_code).toBe('NL_QUERY_NO_PROVIDER');
      expect(generateObject).not.toHaveBeenCalled();
    });

    it('ready: the question is planned through the port', async () => {
      const { generateObject, handler } = wire('ready');

      const result = await handler({ query: 'who works at Acme?' });

      expect(result.success).toBe(true);
      expect(generateObject).toHaveBeenCalledTimes(1);
      expect(generateObject.mock.calls[0][0].task).toBe('query');
    });

    it('a phone lookup answers with searchContacts while not ready', async () => {
      const { generateObject, handler } = wire('not_installed');

      const result = await handler({ query: 'who has 079 123 45 67' });

      expect(result.success).toBe(true);
      expect(result.data.answered_by).toBe('lookup');
      expect(result.data.results[0].entity_id).toBe('c-phone');
      expect(mockServices.kgSearchService!.searchContacts).toHaveBeenCalledWith(
        '079 123 45 67',
        { entity_types: ['Contact'], limit: 50 }
      );
      expect(generateObject).not.toHaveBeenCalled();
    });
  });
});

