/**
 * AI IPC Handlers Unit Tests
 * Tests for AI and Machine Learning IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerAiHandlers } from '../../../src/electron/handlers/migrated/aiHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('AI IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services with Intelligence service
    mockServices = {
      kgIntelligenceService: {
        generateEmbedding: vi.fn(),
        extractEntities: vi.fn(),
        generateText: vi.fn(),
        analyzeDuplicates: vi.fn(),
        enrichEntity: vi.fn(),
        parseHtmlContent: vi.fn(),
        getProcessingStats: vi.fn(),
      },
    } as any;

    // Register handlers
    registerAiHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 14 AI handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(14);
    });

    it('should register ai:getLocalModelInfo handler', () => {
      expect(registeredHandlers.has('ai:getLocalModelInfo')).toBe(true);
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register ai:getStatus handler', () => {
      expect(registeredHandlers.has('ai:getStatus')).toBe(true);
      const handler = registeredHandlers.get('ai:getStatus');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register ai:generateEmbedding handler', () => {
      expect(registeredHandlers.has('ai:generateEmbedding')).toBe(true);
      const handler = registeredHandlers.get('ai:generateEmbedding');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register ai:extractEntities handler', () => {
      expect(registeredHandlers.has('ai:extractEntities')).toBe(true);
      const handler = registeredHandlers.get('ai:extractEntities');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register ai:generateText handler', () => {
      expect(registeredHandlers.has('ai:generateText')).toBe(true);
      const handler = registeredHandlers.get('ai:generateText');
      expect(handler.rateLimit).toEqual({
        maxRequests: 30,
        windowMs: 60000,
      });
    });

    it('should register ai:analyzeDuplicates handler', () => {
      expect(registeredHandlers.has('ai:analyzeDuplicates')).toBe(true);
      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register ai:enrichEntity handler', () => {
      expect(registeredHandlers.has('ai:enrichEntity')).toBe(true);
      const handler = registeredHandlers.get('ai:enrichEntity');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register ai:parseHtml handler', () => {
      expect(registeredHandlers.has('ai:parseHtml')).toBe(true);
      const handler = registeredHandlers.get('ai:parseHtml');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register ai:getStats handler', () => {
      expect(registeredHandlers.has('ai:getStats')).toBe(true);
      const handler = registeredHandlers.get('ai:getStats');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });
  });

  describe('ai:getLocalModelInfo Handler', () => {
    it('should return local model information', async () => {
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        textGeneration: {
          model: 'onnx-community/gemma-3-1b-it-ONNX',
          parameters: '1B',
          status: 'loaded',
          description: expect.any(String),
        },
        embeddings: {
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
          status: 'loaded',
          description: expect.any(String),
        },
        localFirst: true,
        privacyCompliant: true,
        offlineCapable: true,
      });
    });

    it('should not require any parameters', async () => {
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
    });

    it('should have schema defined', () => {
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      expect(handler.schema).toBeDefined();
    });
  });

  describe('ai:getStatus Handler', () => {
    it('should return AI service status when services are available', async () => {
      const handler = registeredHandlers.get('ai:getStatus');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        intelligenceService: true,
        transformersService: true,
        htmlParserService: true,
        localModelsReady: true,
        embeddingsEnabled: expect.any(Boolean),
      });
    });

    it('should indicate when intelligence service is not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:getStatus');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.intelligenceService).toBe(false);
    });

    it('should reflect ENABLE_EMBEDDINGS environment variable', async () => {
      const originalEnv = process.env.ENABLE_EMBEDDINGS;

      process.env.ENABLE_EMBEDDINGS = 'true';
      const handler = registeredHandlers.get('ai:getStatus');
      const result1 = await handler.handler({});
      expect(result1.data.embeddingsEnabled).toBe(true);

      process.env.ENABLE_EMBEDDINGS = 'false';
      const result2 = await handler.handler({});
      expect(result2.data.embeddingsEnabled).toBe(false);

      // Restore
      process.env.ENABLE_EMBEDDINGS = originalEnv;
    });

    it('should not require any parameters', async () => {
      const handler = registeredHandlers.get('ai:getStatus');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
    });
  });

  describe('ai:generateEmbedding Handler', () => {
    it('should generate embedding successfully', async () => {
      const mockEmbedding = new Float32Array([0.1, 0.2, 0.3, 0.4]);
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockEmbedding,
        });

      const handler = registeredHandlers.get('ai:generateEmbedding');
      const result = await handler.handler({ text: 'Test text for embedding' });

      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
      expect(
        mockServices.kgIntelligenceService!.generateEmbedding
      ).toHaveBeenCalledWith({
        text: 'Test text for embedding',
      });
    });

    it('should handle empty text', async () => {
      // Note: Zod validation should prevent this, but test service behavior
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Text cannot be empty',
        });

      const handler = registeredHandlers.get('ai:generateEmbedding');
      const result = await handler.handler({ text: '' });

      expect(result.success).toBe(false);
    });

    it('should handle long text input', async () => {
      const longText = 'word '.repeat(10000);
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2]),
        });

      const handler = registeredHandlers.get('ai:generateEmbedding');
      const result = await handler.handler({ text: longText });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgIntelligenceService!.generateEmbedding
      ).toHaveBeenCalledWith({
        text: longText,
      });
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:generateEmbedding');

      const result = await handler.handler({ text: 'test' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle special characters in text', async () => {
      const specialText = 'Test with émojis 🎉 and symbols @#$%^&*()';
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2]),
        });

      const handler = registeredHandlers.get('ai:generateEmbedding');
      const result = await handler.handler({ text: specialText });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgIntelligenceService!.generateEmbedding
      ).toHaveBeenCalledWith({
        text: specialText,
      });
    });

    it('should respect rate limits (100 per minute)', () => {
      const handler = registeredHandlers.get('ai:generateEmbedding');
      expect(handler.rateLimit.maxRequests).toBe(100);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:extractEntities Handler', () => {
    it('should extract entities from text', async () => {
      const mockExtraction = {
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Doe',
            properties: { email: 'john@example.com' },
            confidence: 0.95,
            source_text: 'John Doe (john@example.com)',
          },
        ],
      };

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtraction);

      const handler = registeredHandlers.get('ai:extractEntities');
      const result = await handler.handler({
        text: 'Contact John Doe at john@example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].type).toBe('Contact');
      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).toHaveBeenCalledWith({
        text: 'Contact John Doe at john@example.com',
        html: undefined,
        entity_types: undefined,
        use_llm: true,
        parse_html: false,
      });
    });

    it('should extract entities from HTML', async () => {
      const mockExtraction = {
        success: true,
        data: [
          {
            type: 'Company',
            name: 'Acme Corp',
            properties: { website: 'https://acme.com' },
            confidence: 0.9,
            source_text: '<a href="https://acme.com">Acme Corp</a>',
          },
        ],
      };

      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue(mockExtraction);

      const handler = registeredHandlers.get('ai:extractEntities');
      const result = await handler.handler({
        html: '<a href="https://acme.com">Acme Corp</a>',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).toHaveBeenCalledWith({
        text: undefined,
        html: '<a href="https://acme.com">Acme Corp</a>',
        entity_types: undefined,
        use_llm: true,
        parse_html: true,
      });
    });

    it('should filter by entity types', async () => {
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handler = registeredHandlers.get('ai:extractEntities');
      await handler.handler({
        text: 'Some text',
        entity_types: ['Contact', 'Company'],
      });

      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).toHaveBeenCalledWith({
        text: 'Some text',
        html: undefined,
        entity_types: ['Contact', 'Company'],
        use_llm: true,
        parse_html: false,
      });
    });

    it('should pass custom options', async () => {
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handler = registeredHandlers.get('ai:extractEntities');
      await handler.handler({
        text: 'Some text',
        options: { confidence_threshold: 0.8, max_entities: 10 },
      });

      expect(
        mockServices.kgIntelligenceService!.extractEntities
      ).toHaveBeenCalledWith({
        text: 'Some text',
        html: undefined,
        entity_types: undefined,
        use_llm: true,
        parse_html: false,
        confidence_threshold: 0.8,
        max_entities: 10,
      });
    });

    it('should handle empty extraction results', async () => {
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handler = registeredHandlers.get('ai:extractEntities');
      const result = await handler.handler({ text: 'No entities here' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:extractEntities');

      const result = await handler.handler({ text: 'test' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have stricter rate limits (20 per minute)', () => {
      const handler = registeredHandlers.get('ai:extractEntities');
      expect(handler.rateLimit.maxRequests).toBe(20);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:generateText Handler', () => {
    it('should generate text from prompt', async () => {
      const mockGeneration = {
        success: true,
        data: {
          text: 'Generated response based on the prompt',
          confidence: 0.85,
          model: 'onnx-community/gemma-3-1b-it-ONNX',
        },
      };

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue(mockGeneration);

      const handler = registeredHandlers.get('ai:generateText');
      const result = await handler.handler({
        prompt: 'Write a professional email introduction',
      });

      expect(result.success).toBe(true);
      expect(result.data.text).toBeDefined();
      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith({
        prompt: 'Write a professional email introduction',
      });
    });

    it('should pass generation options', async () => {
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { text: 'Generated text', confidence: 0.9 },
        });

      const handler = registeredHandlers.get('ai:generateText');
      await handler.handler({
        prompt: 'Test prompt',
        options: { max_length: 100, temperature: 0.7 },
      });

      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith({
        prompt: 'Test prompt',
        max_length: 100,
        temperature: 0.7,
      });
    });

    it('should handle complex prompts', async () => {
      const complexPrompt = `
        Analyze the following information and provide insights:
        - Name: John Doe
        - Company: Acme Corp
        - Role: CEO
        - Recent activity: Attended tech conference
      `;

      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { text: 'Analysis complete', confidence: 0.8 },
        });

      const handler = registeredHandlers.get('ai:generateText');
      const result = await handler.handler({ prompt: complexPrompt });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgIntelligenceService!.generateText
      ).toHaveBeenCalledWith({
        prompt: complexPrompt,
      });
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:generateText');

      const result = await handler.handler({ prompt: 'test' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have moderate rate limits (30 per minute)', () => {
      const handler = registeredHandlers.get('ai:generateText');
      expect(handler.rateLimit.maxRequests).toBe(30);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:analyzeDuplicates Handler', () => {
    it('should analyze potential duplicates', async () => {
      const entity1 = { id: 'e1', name: 'John Doe', email: 'john@example.com' };
      const entity2 = { id: 'e2', name: 'J. Doe', email: 'john@example.com' };

      const mockAnalysis = {
        success: true,
        data: {
          is_duplicate: true,
          confidence: 0.95,
          matching_fields: ['email'],
          similar_fields: ['name'],
          recommendation: 'merge',
        },
      };

      mockServices.kgIntelligenceService!.analyzeDuplicates = vi
        .fn()
        .mockResolvedValue(mockAnalysis);

      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      const result = await handler.handler({
        entity1,
        entity2,
        entity_type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data.is_duplicate).toBe(true);
      expect(result.data.confidence).toBeGreaterThan(0.9);
      expect(
        mockServices.kgIntelligenceService!.analyzeDuplicates
      ).toHaveBeenCalledWith(entity1, entity2, 'Contact');
    });

    it('should detect non-duplicates', async () => {
      const entity1 = { id: 'e1', name: 'John Doe', email: 'john@example.com' };
      const entity2 = {
        id: 'e2',
        name: 'Jane Smith',
        email: 'jane@example.com',
      };

      mockServices.kgIntelligenceService!.analyzeDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            is_duplicate: false,
            confidence: 0.1,
            matching_fields: [],
            similar_fields: [],
            recommendation: 'keep_separate',
          },
        });

      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      const result = await handler.handler({ entity1, entity2 });

      expect(result.success).toBe(true);
      expect(result.data.is_duplicate).toBe(false);
    });

    it('should work without entity type', async () => {
      const entity1 = { id: 'e1', name: 'Test 1' };
      const entity2 = { id: 'e2', name: 'Test 2' };

      mockServices.kgIntelligenceService!.analyzeDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { is_duplicate: false, confidence: 0.3 },
        });

      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      await handler.handler({ entity1, entity2 });

      expect(
        mockServices.kgIntelligenceService!.analyzeDuplicates
      ).toHaveBeenCalledWith(entity1, entity2, undefined);
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:analyzeDuplicates');

      const result = await handler.handler({ entity1: {}, entity2: {} });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have strict rate limits (20 per minute)', () => {
      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      expect(handler.rateLimit.maxRequests).toBe(20);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:enrichEntity Handler', () => {
    it('should enrich entity successfully', async () => {
      const mockEnrichment = {
        success: true,
        data: {
          entity_id: 'entity-123',
          enrichments: {
            company_info: { industry: 'Technology', size: '1000-5000' },
            social_profiles: {
              linkedin: 'https://linkedin.com/company/example',
            },
          },
          confidence: 0.85,
        },
      };

      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue(mockEnrichment);

      const handler = registeredHandlers.get('ai:enrichEntity');
      const result = await handler.handler({
        entity_id: 'entity-123',
        enrichment_type: 'company_info',
      });

      expect(result.success).toBe(true);
      expect(result.data.entity_id).toBe('entity-123');
      expect(
        mockServices.kgIntelligenceService!.enrichEntity
      ).toHaveBeenCalledWith({
        entity_id: 'entity-123',
        enrichment_type: 'company_info',
      });
    });

    it('should work without enrichment type', async () => {
      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { entity_id: 'entity-123', enrichments: {} },
        });

      const handler = registeredHandlers.get('ai:enrichEntity');
      await handler.handler({ entity_id: 'entity-123' });

      expect(
        mockServices.kgIntelligenceService!.enrichEntity
      ).toHaveBeenCalledWith({
        entity_id: 'entity-123',
        enrichment_type: undefined,
      });
    });

    it('should handle enrichment failure', async () => {
      mockServices.kgIntelligenceService!.enrichEntity = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Entity not found',
        });

      const handler = registeredHandlers.get('ai:enrichEntity');
      const result = await handler.handler({ entity_id: 'non-existent' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity not found');
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:enrichEntity');

      const result = await handler.handler({ entity_id: 'entity-123' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have strict rate limits (20 per minute)', () => {
      const handler = registeredHandlers.get('ai:enrichEntity');
      expect(handler.rateLimit.maxRequests).toBe(20);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:parseHtml Handler', () => {
    it('should parse HTML content', async () => {
      const mockParse = {
        success: true,
        data: {
          title: 'Example Page',
          description: 'An example webpage',
          main_content: 'This is the main content',
          links: ['https://example.com/link1', 'https://example.com/link2'],
          images: ['https://example.com/image.jpg'],
        },
      };

      mockServices.kgIntelligenceService!.parseHtmlContent = vi
        .fn()
        .mockResolvedValue(mockParse);

      const handler = registeredHandlers.get('ai:parseHtml');
      const result = await handler.handler({
        html: '<html><head><title>Example Page</title></head><body>Content</body></html>',
        url: 'https://example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data.title).toBe('Example Page');
      expect(
        mockServices.kgIntelligenceService!.parseHtmlContent
      ).toHaveBeenCalledWith({
        html: '<html><head><title>Example Page</title></head><body>Content</body></html>',
        url: 'https://example.com',
        parse_type: 'auto',
      });
    });

    it('should work without URL', async () => {
      mockServices.kgIntelligenceService!.parseHtmlContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { title: 'Page', main_content: 'Content' },
        });

      const handler = registeredHandlers.get('ai:parseHtml');
      await handler.handler({ html: '<html><body>Test</body></html>' });

      expect(
        mockServices.kgIntelligenceService!.parseHtmlContent
      ).toHaveBeenCalledWith({
        html: '<html><body>Test</body></html>',
        url: undefined,
        parse_type: 'auto',
      });
    });

    it('should support custom parse type', async () => {
      mockServices.kgIntelligenceService!.parseHtmlContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      const handler = registeredHandlers.get('ai:parseHtml');
      await handler.handler({
        html: '<html></html>',
        parse_type: 'linkedin_profile',
      });

      expect(
        mockServices.kgIntelligenceService!.parseHtmlContent
      ).toHaveBeenCalledWith({
        html: '<html></html>',
        url: undefined,
        parse_type: 'linkedin_profile',
      });
    });

    it('should handle complex HTML', async () => {
      const complexHtml = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8">
            <title>Complex Page</title>
            <script>var data = { test: true };</script>
          </head>
          <body>
            <header><nav></nav></header>
            <main><article>Content</article></main>
            <footer></footer>
          </body>
        </html>
      `;

      mockServices.kgIntelligenceService!.parseHtmlContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { title: 'Complex Page', main_content: 'Content' },
        });

      const handler = registeredHandlers.get('ai:parseHtml');
      const result = await handler.handler({ html: complexHtml });

      expect(result.success).toBe(true);
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:parseHtml');

      const result = await handler.handler({ html: '<html></html>' });
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have moderate rate limits (50 per minute)', () => {
      const handler = registeredHandlers.get('ai:parseHtml');
      expect(handler.rateLimit.maxRequests).toBe(50);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('ai:getStats Handler', () => {
    it('should return processing statistics', async () => {
      const mockStats = {
        success: true,
        data: {
          embeddings_generated: 1234,
          entities_extracted: 567,
          texts_generated: 89,
          duplicates_analyzed: 45,
          entities_enriched: 123,
          html_parsed: 234,
          average_processing_time: {
            embeddings: 150,
            extraction: 2000,
            generation: 3000,
          },
        },
      };

      mockServices.kgIntelligenceService!.getProcessingStats = vi
        .fn()
        .mockResolvedValue(mockStats.data);

      const handler = registeredHandlers.get('ai:getStats');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject(mockStats.data);
      expect(
        mockServices.kgIntelligenceService!.getProcessingStats
      ).toHaveBeenCalled();
    });

    it('should handle empty statistics', async () => {
      mockServices.kgIntelligenceService!.getProcessingStats = vi
        .fn()
        .mockResolvedValue({
          embeddings_generated: 0,
          entities_extracted: 0,
          texts_generated: 0,
        });

      const handler = registeredHandlers.get('ai:getStats');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.embeddings_generated).toBe(0);
    });

    it('should return SERVICE_UNAVAILABLE when service not available', async () => {
      mockServices.kgIntelligenceService = undefined;
      registerAiHandlers(factory, mockServices);

      const handler = registeredHandlers.get('ai:getStats');

      const result = await handler.handler({});
      expect(result).toMatchObject({
        success: false,
        error: 'Intelligence service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should not require any parameters', async () => {
      mockServices.kgIntelligenceService!.getProcessingStats = vi
        .fn()
        .mockResolvedValue({});

      const handler = registeredHandlers.get('ai:getStats');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
    });

    it('should have high rate limits (100 per minute)', () => {
      const handler = registeredHandlers.get('ai:getStats');
      expect(handler.rateLimit.maxRequests).toBe(100);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('Error Handling', () => {
    it('should handle service throwing exceptions', async () => {
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockRejectedValue(new Error('Model loading failed'));

      const handler = registeredHandlers.get('ai:generateEmbedding');

      await expect(handler.handler({ text: 'test' })).rejects.toThrow(
        'Model loading failed'
      );
    });

    it('should handle service returning error ServiceResult', async () => {
      mockServices.kgIntelligenceService!.extractEntities = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Extraction timeout',
          code: 'TIMEOUT',
        });

      const handler = registeredHandlers.get('ai:extractEntities');
      const result = await handler.handler({ text: 'test' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Extraction timeout');
      expect(result.code).toBe('TIMEOUT');
    });

    it('should handle network-like errors gracefully', async () => {
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockRejectedValue(new Error('Connection refused'));

      const handler = registeredHandlers.get('ai:generateText');

      await expect(handler.handler({ prompt: 'test' })).rejects.toThrow(
        'Connection refused'
      );
    });
  });

  describe('Validation Integration', () => {
    it('should have Zod schema for each handler', () => {
      const channels = [
        'ai:getLocalModelInfo',
        'ai:getStatus',
        'ai:generateEmbedding',
        'ai:extractEntities',
        'ai:generateText',
        'ai:analyzeDuplicates',
        'ai:enrichEntity',
        'ai:parseHtml',
        'ai:getStats',
      ];

      channels.forEach((channel) => {
        const config = registeredHandlers.get(channel);
        expect(config.schema).toBeDefined();
        expect(config.schema).toHaveProperty('parse');
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strictest limits for expensive operations', () => {
      const extractConfig = registeredHandlers.get('ai:extractEntities');
      const duplicateConfig = registeredHandlers.get('ai:analyzeDuplicates');
      const enrichConfig = registeredHandlers.get('ai:enrichEntity');

      // Most expensive operations: 20 per minute
      expect(extractConfig.rateLimit.maxRequests).toBe(20);
      expect(duplicateConfig.rateLimit.maxRequests).toBe(20);
      expect(enrichConfig.rateLimit.maxRequests).toBe(20);
    });

    it('should have moderate limits for text generation', () => {
      const generateConfig = registeredHandlers.get('ai:generateText');

      // Text generation: 30 per minute
      expect(generateConfig.rateLimit.maxRequests).toBe(30);
    });

    it('should have moderate limits for HTML parsing', () => {
      const parseConfig = registeredHandlers.get('ai:parseHtml');

      // HTML parsing: 50 per minute
      expect(parseConfig.rateLimit.maxRequests).toBe(50);
    });

    it('should have higher limits for embeddings', () => {
      const embeddingConfig = registeredHandlers.get('ai:generateEmbedding');

      // Embeddings: 100 per minute (hardware limited but faster)
      expect(embeddingConfig.rateLimit.maxRequests).toBe(100);
    });

    it('should have highest limits for read-only operations', () => {
      const infoConfig = registeredHandlers.get('ai:getLocalModelInfo');
      const statusConfig = registeredHandlers.get('ai:getStatus');
      const statsConfig = registeredHandlers.get('ai:getStats');

      // Read operations: 100 per minute
      expect(infoConfig.rateLimit.maxRequests).toBe(100);
      expect(statusConfig.rateLimit.maxRequests).toBe(100);
      expect(statsConfig.rateLimit.maxRequests).toBe(100);
    });

    it('should use consistent time windows', () => {
      const configs = Array.from(registeredHandlers.values());
      const windows = configs.map((c) => c.rateLimit.windowMs);

      // All should use 60 second windows
      expect(windows.every((w) => w === 60000)).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle unicode text in embeddings', async () => {
      const unicodeText = '你好世界 مرحبا بالعالم Hello World';
      mockServices.kgIntelligenceService!.generateEmbedding = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2]),
        });

      const handler = registeredHandlers.get('ai:generateEmbedding');
      const result = await handler.handler({ text: unicodeText });

      expect(result.success).toBe(true);
    });

    it('should handle malformed HTML gracefully', async () => {
      const malformedHtml =
        '<html><head><title>Test</head><body>Missing closing tags';
      mockServices.kgIntelligenceService!.parseHtmlContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { title: 'Test', main_content: 'Missing closing tags' },
        });

      const handler = registeredHandlers.get('ai:parseHtml');
      const result = await handler.handler({ html: malformedHtml });

      expect(result.success).toBe(true);
    });

    it('should handle entities with null/undefined properties', async () => {
      const entity1 = { id: 'e1', name: 'Test', properties: null };
      const entity2 = { id: 'e2', name: 'Test', properties: undefined };

      mockServices.kgIntelligenceService!.analyzeDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { is_duplicate: true, confidence: 0.9 },
        });

      const handler = registeredHandlers.get('ai:analyzeDuplicates');
      const result = await handler.handler({ entity1, entity2 });

      expect(result.success).toBe(true);
    });

    it('should handle very long prompts', async () => {
      const veryLongPrompt =
        'Analyze this information: ' + 'word '.repeat(5000);
      mockServices.kgIntelligenceService!.generateText = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { text: 'Analysis complete', confidence: 0.8 },
        });

      const handler = registeredHandlers.get('ai:generateText');
      const result = await handler.handler({ prompt: veryLongPrompt });

      expect(result.success).toBe(true);
    });
  });
});
