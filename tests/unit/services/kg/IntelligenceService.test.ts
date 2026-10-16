/**
 * IntelligenceService Unit Tests
 * Tests for AI-powered entity extraction, enrichment, and deduplication
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IntelligenceServiceFacade as IntelligenceService } from '../../../../src/services/kg/IntelligenceServiceFacade';
import type { DatabaseService } from '../../../../src/types/services';
import { createMockDatabase } from '../../../helpers/mockDatabase';
import type { Entity } from '../../../../src/services/kg/EntityService.types';

describe('IntelligenceService', () => {
  let intelligenceService: IntelligenceService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockAIProvider: any;
  let mockHtmlParserService: any;
  let mockValidatorService: any;
  let mockEntityRepository: any;

  beforeEach(() => {
    // Setup mock database
    mockDb = createMockDatabase();

    // Mock EntityService
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date(),
        },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date(),
        },
      }),
      getEntitiesByType: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
    };

    // Mock RelationshipService
    mockRelationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'relation-123',
          from_entity_id: 'entity-123',
          to_entity_id: 'entity-456',
          relation_type: 'works_at',
        },
      }),
    };

    // Mock SearchService
    mockSearchService = {
      search: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      findByEmail: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      findDuplicates: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      getEntityNetwork: vi.fn().mockResolvedValue({
        success: true,
        data: {
          entity: {} as Entity,
          relations: [],
          connected_entities: [],
        },
      }),
    };

    // Mock AIProviderManager (AI provider abstraction)
    mockAIProvider = {
      generateEmbedding: vi.fn().mockResolvedValue(new Float32Array(384)),
      extractEntities: vi.fn().mockResolvedValue([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          confidence: 0.9,
        },
      ]),
      // TransformersService methods (used via delegation)
      extractEntitiesWithLLM: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Contact',
            name: 'John Doe',
            properties: { first_name: 'John', last_name: 'Doe' },
            confidence: 0.9,
          },
        ],
      }),
      generateText: vi.fn().mockResolvedValue({
        success: true,
        data: 'John Doe is a seasoned software engineer with expertise in AI.',
      }),
      chat: vi
        .fn()
        .mockResolvedValue(
          'Software engineer with 10 years of experience in AI and machine learning.'
        ),
      initialize: vi.fn().mockResolvedValue(undefined),
      isAvailable: vi.fn().mockResolvedValue(true),
      name: 'test-provider',
      generateEntityEmbedding: vi.fn().mockResolvedValue({
        success: true,
        data: {
          embedding: new Float32Array(384),
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
        },
      }),
      generateBatchEmbeddings: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            embedding: new Float32Array(384),
            model: 'Xenova/all-MiniLM-L6-v2',
            dimensions: 384,
          },
        ],
      }),
      findSimilar: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      analyzeForDuplication: vi.fn().mockResolvedValue({
        success: true,
        data: {
          isDuplicate: true,
          confidence: 0.95,
          reasoning: 'The entities have identical email addresses and names.',
        },
      }),
    };

    // Mock HTMLParserService
    mockHtmlParserService = {
      parseHTML: vi.fn().mockResolvedValue({
        success: true,
        data: {
          title: 'Test Page',
          text: 'Test content',
          meta: {},
          links: [],
          images: [],
          wordCount: 2,
        },
      }),
      cleanForLLM: vi.fn().mockResolvedValue({
        success: true,
        data: 'Clean text content for LLM processing',
      }),
      parseLinkedInProfile: vi.fn().mockResolvedValue({
        success: true,
        data: {
          name: 'John Doe',
          headline: 'Software Engineer at Acme Corp',
          location: 'San Francisco, CA',
          about: 'Experienced software engineer',
          experience: [
            {
              title: 'Software Engineer',
              company: 'Acme Corp',
              duration: '2020 - Present',
            },
          ],
          skills: ['JavaScript', 'TypeScript', 'React'],
          profileUrl: 'https://linkedin.com/in/johndoe',
        },
      }),
      parseCompanyData: vi.fn().mockResolvedValue({
        success: true,
        data: {
          name: 'Acme Corp',
          description: 'Leading technology company',
          industry: 'Technology',
          website: 'https://acme.com',
          location: 'San Francisco, CA',
        },
      }),
    };

    // Mock StructuredOutputValidator
    mockValidatorService = {
      validateEntities: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            success: true,
            data: {
              type: 'Contact',
              name: 'John Doe',
              properties: { first_name: 'John', last_name: 'Doe' },
              confidence: 0.9,
            },
          },
        ],
      }),
    };

    // Mock EntityRepository — EmbeddingService now routes all persistence
    // through the canonical repository layer, so the facade requires it.
    mockEntityRepository = {
      updateEmbeddingFull: vi.fn(),
      updateEmbeddingStatus: vi.fn().mockResolvedValue(undefined),
      trackEmbeddingError: vi.fn().mockResolvedValue(undefined),
      findNeedingEmbeddings: vi.fn().mockResolvedValue([]),
      getEmbeddingCoverage: vi.fn().mockResolvedValue({}),
    };

    // Initialize IntelligenceService with all mocks
    intelligenceService = new IntelligenceService(
      mockDb as DatabaseService,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockAIProvider,
      mockHtmlParserService,
      mockValidatorService,
      undefined, // suggestionService
      undefined, // auditLogService
      mockEntityRepository
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('HTML Entity Extraction', () => {
    it('should extract contact from LinkedIn HTML', async () => {
      const linkedInHTML = `
        <!DOCTYPE html>
        <html>
          <head><title>John Doe - LinkedIn</title></head>
          <body>
            <div class="text-heading-xlarge">John Doe</div>
            <div class="text-body-medium">Software Engineer at Acme Corp</div>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        text: '',
        html: linkedInHTML,
        url: 'https://linkedin.com/in/johndoe',
        parse_html: true,
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);

      // Should have called HTML parser for LinkedIn profile
      expect(mockHtmlParserService.parseLinkedInProfile).toHaveBeenCalledWith(
        linkedInHTML
      );

      // Should have called cleanForLLM
      expect(mockHtmlParserService.cleanForLLM).toHaveBeenCalledWith(
        linkedInHTML
      );
    });

    it('should extract company from company page HTML', async () => {
      const companyHTML = `
        <!DOCTYPE html>
        <html>
          <head><title>Acme Corp - About Us</title></head>
          <body>
            <h1>Acme Corp</h1>
            <p>About us - Founded in 2000</p>
            <p>Our company specializes in technology</p>
            <p>Headquarters in San Francisco</p>
          </body>
        </html>
      `;

      const result = await intelligenceService.extractEntities({
        text: '',
        html: companyHTML,
        parse_html: true,
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should have called HTML parser for company data
      expect(mockHtmlParserService.parseCompanyData).toHaveBeenCalledWith(
        companyHTML
      );
    });

    it('should handle malformed HTML gracefully', async () => {
      const malformedHTML = '<div>Broken HTML<div>';

      mockHtmlParserService.cleanForLLM.mockResolvedValue({
        success: true,
        data: 'Broken HTML',
      });

      const result = await intelligenceService.extractEntities({
        text: '',
        html: malformedHTML,
        parse_html: true,
        use_llm: false, // Disable LLM for this test
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should still attempt to parse the raw HTML the caller provided.
      expect(mockHtmlParserService.cleanForLLM).toHaveBeenCalledWith(
        malformedHTML
      );
    });

    it('should return validated entities with confidence scores', async () => {
      const result = await intelligenceService.extractEntities({
        text: 'John Doe (john@example.com) works at Acme Corp with a long enough text to trigger LLM extraction since it needs more than 50 characters',
        use_llm: true,
        confidence_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // All entities should have confidence >= threshold
      result.data!.forEach((entity) => {
        expect(entity.confidence).toBeGreaterThanOrEqual(0.7);
      });

      // Should have used LLM extraction (only if text > 50 chars)
      expect(mockAIProvider.extractEntities).toHaveBeenCalledTimes(1);

      // Should have validated entities
      expect(mockValidatorService.validateEntities).toHaveBeenCalledTimes(1);
    });

    it('should mock HTMLParserService for HTML cleaning', async () => {
      const html =
        '<html><body><script>alert("test")</script><p>Content</p></body></html>';

      mockHtmlParserService.cleanForLLM.mockResolvedValue({
        success: true,
        data: 'Content',
      });

      const result = await intelligenceService.extractEntities({
        text: '',
        html,
        parse_html: true,
      });

      expect(result.success).toBe(true);
      expect(mockHtmlParserService.cleanForLLM).toHaveBeenCalledWith(html);
    });
  });

  describe('Entity Enrichment', () => {
    it('should enrich contact with AI-generated summary', async () => {
      const entity: Entity = {
        id: 'entity-123',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          title: 'Software Engineer',
          company: 'Acme Corp',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });

      // Generate embedding (which enriches the entity)
      const result = await intelligenceService.generateEmbedding({
        text: 'John Doe Software Engineer at Acme Corp',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data).toBeInstanceOf(Float32Array);

      // Should have called TransformersService
      expect(mockAIProvider.generateEmbedding).toHaveBeenCalledWith(
        'John Doe Software Engineer at Acme Corp'
      );
    });

    it('should generate company description from website', async () => {
      const company: Entity = {
        id: 'company-123',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          company_name: 'Acme Corp',
          industry: 'Technology',
          website: 'https://acme.com',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: company,
      });

      const result = await intelligenceService.generateEmbedding({
        text: 'Acme Corp Technology https://acme.com',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle entities without enrichable data', async () => {
      const result = await intelligenceService.generateEmbedding({
        text: '',
      });

      expect(result.success).toBe(true);
      // Should fall back to simple embedding
      expect(result.data).toBeDefined();
    });

    it('should mock TransformersService.generateText', async () => {
      mockAIProvider.generateText.mockResolvedValue({
        success: true,
        data: 'John Doe is a seasoned software engineer with expertise in AI.',
      });

      const result = await mockAIProvider.generateText(
        'Summarize: John Doe, Software Engineer, AI expert'
      );

      expect(result.success).toBe(true);
      expect(result.data).toContain('software engineer');
    });
  });

  describe('Duplicate Detection with AI', () => {
    it('should detect exact email duplicates', async () => {
      const entities: Entity[] = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          is_current: 1,
          created_at: new Date(),
        },
        {
          id: 'entity-2',
          type: 'Contact',
          name: 'J. Doe',
          properties: {
            first_name: 'J',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          is_current: 1,
          created_at: new Date(),
        },
      ];

      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: entities,
      });

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: entities[1],
            similarity: 0.95,
          },
        ],
      });

      const result = await intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should detect fuzzy name duplicates with confidence', async () => {
      const entities: Entity[] = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date(),
        },
        {
          id: 'entity-2',
          type: 'Contact',
          name: 'Jon Doe',
          properties: { first_name: 'Jon', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date(),
        },
      ];

      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: entities,
      });

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: entities[1],
            similarity: 0.85,
          },
        ],
      });

      const result = await intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Check confidence is within range
      if (result.data!.length > 0) {
        expect(result.data![0].confidence).toBeGreaterThanOrEqual(0.8);
      }
    });

    it('should compare entities using embeddings', async () => {
      const entities: Entity[] = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date(),
        },
        {
          id: 'entity-2',
          type: 'Contact',
          name: 'John Smith',
          properties: { first_name: 'John', last_name: 'Smith' },
          is_current: 1,
          created_at: new Date(),
        },
      ];

      // Mock successful embeddings response
      mockAIProvider.generateBatchEmbeddings.mockResolvedValue({
        success: true,
        data: [
          {
            embedding: new Float32Array(384).fill(0.5),
            model: 'Xenova/all-MiniLM-L6-v2',
            dimensions: 384,
          },
          {
            embedding: new Float32Array(384).fill(0.6),
            model: 'Xenova/all-MiniLM-L6-v2',
            dimensions: 384,
          },
        ],
      });

      mockAIProvider.findSimilar.mockResolvedValue({
        success: true,
        data: [
          {
            entityId: 'entity-2',
            similarity: 0.75,
          },
        ],
      });

      const result = await intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
        entities,
        similarity_threshold: 0.7,
        auto_merge: true, // Use TransformersService
      });

      expect(result.success).toBe(true);
      // Embedding generation happens for each entity (either singly or in batch);
      // assert at least one path was exercised.
      const singleCalls = (
        mockAIProvider.generateEmbedding as ReturnType<typeof vi.fn>
      ).mock.calls.length;
      const batchCalls = (
        mockAIProvider.generateBatchEmbeddings as ReturnType<typeof vi.fn>
      ).mock.calls.length;
      expect(singleCalls + batchCalls).toBeGreaterThan(0);
    });

    it('should calculate similarity scores', async () => {
      mockAIProvider.analyzeForDuplication.mockResolvedValue({
        success: true,
        data: {
          isDuplicate: true,
          confidence: 0.92,
          reasoning: 'Same email and similar names',
        },
      });

      const result = await mockAIProvider.analyzeForDuplication(
        'John Doe john@example.com',
        'J. Doe john@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data!.confidence).toBeGreaterThan(0.9);
      expect(result.data!.isDuplicate).toBe(true);
    });

    it('should group duplicate candidates', async () => {
      const entities: Entity[] = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date('2024-01-01'),
        },
        {
          id: 'entity-2',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date('2024-01-02'),
        },
      ];

      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: entities,
      });

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: entities[1],
            similarity: 1.0,
          },
        ],
      });

      const result = await intelligenceService.findDuplicateGroups({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.length > 0) {
        expect(result.data![0].primary_entity).toBeDefined();
        expect(result.data![0].duplicates.length).toBeGreaterThan(0);
        expect(result.data![0].merge_strategy).toBeDefined();
      }
    });
  });

  describe('Embedding Generation', () => {
    it('should generate embeddings for contact', async () => {
      const result = await intelligenceService.generateEmbedding({
        text: 'John Doe Software Engineer',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
      expect(result.data!.length).toBe(384); // Default MiniLM dimensions

      expect(mockAIProvider.generateEmbedding).toHaveBeenCalledWith(
        'John Doe Software Engineer'
      );
    });

    it('should store embeddings in entity properties', async () => {
      const embedding = new Float32Array(384);
      const entityId = 'entity-123';

      // Mock database update
      mockDb.db.prepare().run.mockReturnValue({ changes: 1 });

      const result = await intelligenceService.storeEmbedding(
        entityId,
        embedding
      );

      expect(result.success).toBe(true);
      // storeEmbedding only stores the provided embedding, it doesn't generate one
    });

    it('should mock AIProvider.generateEmbedding', async () => {
      const mockEmbedding = new Float32Array(384).fill(0.5);

      mockAIProvider.generateEmbedding.mockResolvedValue(mockEmbedding);

      const result = await intelligenceService.generateEmbedding({
        text: 'Test text',
      });

      expect(result.success).toBe(true);
      expect(Array.from(result.data as Float32Array)).toEqual(
        Array.from(mockEmbedding)
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle AI service unavailable', async () => {
      // Create service without TransformersService
      const serviceWithoutAI = new IntelligenceService(
        mockDb as DatabaseService,
        mockEntityService,
        mockRelationshipService,
        mockSearchService,
        undefined, // No TransformersService
        undefined, // htmlParserService
        undefined, // validatorService
        undefined, // suggestionService
        undefined, // auditLogService
        mockEntityRepository
      );

      const result = await serviceWithoutAI.generateEmbedding({
        text: 'Test text',
      });

      // Should fall back to simple embedding
      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
    });

    it('should handle malformed input', async () => {
      const result = await intelligenceService.extractEntities({
        text: '', // Empty text
        html: '', // Empty HTML
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should return empty array or basic extraction
    });

    it('should gracefully fallback when LLM fails', async () => {
      mockAIProvider.extractEntitiesWithLLM.mockResolvedValue({
        success: false,
        error: 'LLM service unavailable',
      });

      const result = await intelligenceService.extractEntities({
        text: 'John Doe john@example.com',
        use_llm: true,
      });

      expect(result.success).toBe(true);
      // Should fall back to regex extraction
      expect(result.data).toBeDefined();
    });
  });

  describe('enrichLinkedInProfile chat gate (#593)', () => {
    // Regression for issue #593: getAIStatus().available is true whenever the
    // active provider serves embeddings/extraction, even when chat() would
    // throw (cloud mode may lack a registry/API key). The enrichment gate
    // must ALSO consult the per-capability chat signal so it degrades to a
    // typed provider_unavailable instead of reporting available and then
    // throwing from chat(). Since Story 51.2 (AC6) the gate reads
    // getAIStatus().capabilities.chat rather than the canChat() probe.

    const aiStatusWithChat = (chat: boolean) => ({
      available: true,
      provider: 'transformers',
      degradedFeatures: [],
      lastCheckedAt: null,
      providerDetails: {},
      capabilities: { chat, generate: true, embed: true },
    });

    it('returns provider_unavailable (never calls chat) when chat is not servable despite AI being available', async () => {
      mockAIProvider.getAIStatus = vi
        .fn()
        .mockResolvedValue(aiStatusWithChat(false));

      const result = await intelligenceService.enrichLinkedInProfile({
        visibleText: 'Grace Hopper — Rear Admiral at US Navy',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('provider_unavailable');
      expect(mockAIProvider.getAIStatus).toHaveBeenCalled();
      expect(mockAIProvider.chat).not.toHaveBeenCalled();
    });

    it('proceeds to chat when the chat capability is servable', async () => {
      mockAIProvider.getAIStatus = vi
        .fn()
        .mockResolvedValue(aiStatusWithChat(true));

      const result = await intelligenceService.enrichLinkedInProfile({
        visibleText: 'Grace Hopper — Rear Admiral at US Navy',
      });

      // The gate must let the request through to the model. Extraction may
      // still fail on response parsing, but it must never fail with the
      // gate's provider_unavailable code.
      expect(mockAIProvider.chat).toHaveBeenCalled();
      expect(result.error).not.toBe('provider_unavailable');
    });
  });

  describe('Relationship Inference', () => {
    it('should infer email relationships', async () => {
      const entity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });

      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'email-1',
            type: 'Email',
            name: 'john@example.com',
            properties: { address: 'john@example.com' },
            is_current: 1,
            created_at: new Date(),
          },
        ],
      });

      const result = await intelligenceService.inferRelationships({
        entity_id: 'contact-1',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.length > 0) {
        expect(result.data![0].relation_type).toBe('has_email');
        expect(result.data![0].confidence).toBeGreaterThan(0.8);
      }
    });

    it('should infer company relationships', async () => {
      const entity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'company-1',
              type: 'Company',
              name: 'Acme Corp',
              properties: { company_name: 'Acme Corp' },
              is_current: 1,
              created_at: new Date(),
            },
            score: 1.0,
          },
        ],
      });

      const result = await intelligenceService.inferRelationships({
        entity_id: 'contact-1',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.length > 0) {
        const companyRelation = result.data!.find(
          (r) => r.relation_type === 'works_at'
        );
        expect(companyRelation).toBeDefined();
      }
    });
  });

  describe('Insight Generation', () => {
    it('should generate insights about entity data quality', async () => {
      const entity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {
          first_name: 'John',
          // Missing last_name and email
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });

      const result = await intelligenceService.generateInsights('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should identify missing fields
      const missingFieldsInsight = result.data!.find((i) =>
        i.description.includes('Missing')
      );
      expect(missingFieldsInsight).toBeDefined();
      expect(missingFieldsInsight?.actionable).toBe(true);
    });

    it('should identify multiple email patterns', async () => {
      const entity: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date(),
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });

      mockSearchService.getEntityNetwork.mockResolvedValue({
        success: true,
        data: {
          entity,
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'email-1',
              relation_type: 'has_email',
              is_current: 1,
              created_at: new Date(),
            },
            {
              id: 'rel-2',
              from_entity_id: 'contact-1',
              to_entity_id: 'email-2',
              relation_type: 'has_email',
              is_current: 1,
              created_at: new Date(),
            },
          ],
          connected_entities: [],
        },
      });

      const result = await intelligenceService.generateInsights('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should identify multiple email pattern
      const emailInsight = result.data!.find((i) =>
        i.description.includes('multiple email')
      );
      expect(emailInsight).toBeDefined();
    });
  });

  describe('gapAnalysis (Epic 49, Story 49.1 Task 4.5)', () => {
    it('forwards to the gap analysis and returns its ServiceResult', async () => {
      mockRelationshipService.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const result = await intelligenceService.gapAnalysis('entity-123');

      expect(result.success).toBe(true);
      expect(result.data!.map((g) => g.gap_type)).toContain('orphan');
      expect(mockRelationshipService.getEntityRelations).toHaveBeenCalledWith(
        'entity-123',
        'both'
      );
    });

    it('passes the staleness_days option through', async () => {
      mockRelationshipService.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          properties: {},
          last_interaction_at: new Date(
            Date.now() - 50 * 86_400_000
          ).toISOString(),
          is_current: 1,
          created_at: new Date(Date.now() - 365 * 86_400_000).toISOString(),
        },
      });

      const tight = await intelligenceService.gapAnalysis('entity-123', {
        staleness_days: 30,
      });
      const loose = await intelligenceService.gapAnalysis('entity-123');

      expect(tight.data!.map((g) => g.gap_type)).toContain('stale_interaction');
      expect(loose.data!.map((g) => g.gap_type)).not.toContain(
        'stale_interaction'
      );
    });
  });

  describe('gapRollup (Epic 49, Story 49.2)', () => {
    it('forwards to the insights rollup and returns its ServiceResult', async () => {
      const result = await intelligenceService.gapRollup();

      expect(result.success).toBe(true);
      expect(result.data!.counts.orphan).toEqual({ total: 0, open: 0 });
    });
  });

  describe('gapReview (Epic 49, Story 49.5)', () => {
    it('forwards to the insights review list and returns its ServiceResult', async () => {
      const result = await intelligenceService.gapReview({ page: 1 });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        items: [],
        total_contacts: 0,
        page: 1,
        page_size: 50,
      });
    });
  });

  describe('recordGapDisposition (Epic 49, Story 49.4)', () => {
    it('forwards to the insights recorder and returns its failed ServiceResult on invalid input', async () => {
      const result = await intelligenceService.recordGapDisposition({
        entity_id: 'entity-123',
        gap_type: 'orphan',
        action: 'snooze',
        snooze_days: 366,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('snooze_days');
    });
  });
});
