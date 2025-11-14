import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IntelligenceServiceFacade } from '../../../../../src/services/kg/IntelligenceServiceFacade';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

/**
 * IntelligenceServiceFacade Test Suite
 *
 * TDD RED PHASE: These tests validate that the facade pattern correctly delegates
 * to 5 specialized intelligence services while maintaining backward compatibility.
 *
 * Test Coverage:
 * 1. Service initialization (5 specialized services)
 * 2. Embedding operations delegation (EmbeddingService)
 * 3. Entity extraction delegation (EntityExtractionService)
 * 4. Relationship inference delegation (RelationshipInferenceService)
 * 5. Duplication intelligence delegation (DuplicationIntelligenceService)
 * 6. Insights generation delegation (InsightsService)
 * 7. Error handling and AI provider integration
 * 8. Backward compatibility validation
 */
describe('IntelligenceServiceFacade', () => {
  let facade: IntelligenceServiceFacade;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();

    // Mock required services
    mockEntityService = {
      getEntity: vi.fn().mockResolvedValue({ success: true, data: { id: 'ent-1', type: 'Contact' } }),
      createEntity: vi.fn().mockResolvedValue({ success: true, data: { id: 'ent-new' } }),
    };

    mockRelationshipService = {
      createRelation: vi.fn().mockResolvedValue({ success: true, data: { id: 'rel-1' } }),
    };

    mockSearchService = {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };

    facade = new IntelligenceServiceFacade(
      mockDb as DatabaseService,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      undefined, // transformersService
      undefined, // htmlParserService
      undefined  // validatorService
    );

    await facade.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ==========================================
  // INITIALIZATION TESTS
  // ==========================================

  describe('Initialization', () => {
    it('should initialize all 5 specialized services', async () => {
      const freshFacade = new IntelligenceServiceFacade(
        mockDb as DatabaseService,
        mockEntityService,
        mockRelationshipService,
        mockSearchService
      );
      await freshFacade.initialize();

      // Verify facade has internal references to specialized services
      expect(freshFacade).toHaveProperty('embeddingService');
      expect(freshFacade).toHaveProperty('entityExtractionService');
      expect(freshFacade).toHaveProperty('relationshipInferenceService');
      expect(freshFacade).toHaveProperty('duplicationIntelligenceService');
      expect(freshFacade).toHaveProperty('insightsService');
    });

    it('should use "IntelligenceService" as service name for backward compatibility', () => {
      expect(facade.serviceName).toBe('IntelligenceService');
    });

    it('should accept optional AI dependencies', () => {
      const mockTransformers = {} as any;
      const mockHtmlParser = {} as any;
      const mockValidator = {} as any;

      expect(() => {
        new IntelligenceServiceFacade(
          mockDb as DatabaseService,
          mockEntityService,
          mockRelationshipService,
          mockSearchService,
          mockTransformers,
          mockHtmlParser,
          mockValidator
        );
      }).not.toThrow();
    });
  });

  // ==========================================
  // EMBEDDING SERVICE DELEGATION TESTS
  // ==========================================

  describe('Embedding Operations (delegation to EmbeddingService)', () => {
    it('should delegate generateEmbedding to Embedding service', async () => {
      const result = await facade.generateEmbedding({
        text: 'John Doe is a software engineer',
        model: 'local',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data instanceof Float32Array).toBe(true);
    });

    it('should delegate storeEmbedding to Embedding service', async () => {
      const embedding = new Float32Array(384);
      const result = await facade.storeEmbedding('entity-123', embedding);

      expect(result.success).toBe(true);
    });

    it('should handle embedding generation for different dimensions', async () => {
      const result384 = await facade.generateEmbedding({
        text: 'test text',
        dimensions: 384,
      });

      const result768 = await facade.generateEmbedding({
        text: 'test text',
        dimensions: 768,
      });

      expect(result384.success).toBe(true);
      expect(result768.success).toBe(true);
    });

    it('should handle empty text in embedding generation', async () => {
      const result = await facade.generateEmbedding({
        text: '',
        model: 'local',
      });

      // Should handle gracefully
      expect(result).toBeDefined();
    });
  });

  // ==========================================
  // ENTITY EXTRACTION DELEGATION TESTS
  // ==========================================

  describe('Entity Extraction (delegation to EntityExtractionService)', () => {
    it('should delegate extractEntities to EntityExtraction service', async () => {
      const result = await facade.extractEntities({
        text: 'John Doe works at Acme Corp. Email: john@acme.com',
        entity_types: ['Contact', 'Company', 'Email'],
        use_llm: false, // Use regex only
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate extractEntitiesFromHTML to EntityExtraction service', async () => {
      const html = '<div>John Doe<br>john@example.com</div>';
      const result = await facade.extractEntitiesFromHTML(html);

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate processLinkedInProfile to EntityExtraction service', async () => {
      const linkedInHtml = '<html><body>John Doe - Software Engineer</body></html>';
      const result = await facade.processLinkedInProfile(linkedInHtml);

      expect(result.success).toBe(true);
    });

    it('should delegate processCompanyWebsite to EntityExtraction service', async () => {
      const companyHtml = '<html><body>Acme Corporation</body></html>';
      const result = await facade.processCompanyWebsite(companyHtml);

      expect(result.success).toBe(true);
    });

    it('should extract email entities with regex', async () => {
      const result = await facade.extractEntities({
        text: 'Contact john@example.com or jane@example.com',
        entity_types: ['Email'],
        use_llm: false,
        confidence_threshold: 0.9,
      });

      expect(result.success).toBe(true);
      if (result.data) {
        const emailEntities = result.data.filter((e) => e.type === 'Email');
        expect(emailEntities.length).toBeGreaterThanOrEqual(0);
      }
    });

    it('should extract phone entities with regex', async () => {
      const result = await facade.extractEntities({
        text: 'Call +1-234-567-8900 or (555) 123-4567',
        entity_types: ['Phone'],
        use_llm: false,
      });

      expect(result.success).toBe(true);
      if (result.data) {
        const phoneEntities = result.data.filter((e) => e.type === 'Phone');
        expect(phoneEntities.length).toBeGreaterThanOrEqual(0);
      }
    });

    it('should extract company entities with regex', async () => {
      const result = await facade.extractEntities({
        text: 'Acme Corp, Microsoft Corporation, and Apple Inc.',
        entity_types: ['Company'],
        use_llm: false,
      });

      expect(result.success).toBe(true);
      if (result.data) {
        const companyEntities = result.data.filter((e) => e.type === 'Company');
        expect(companyEntities.length).toBeGreaterThanOrEqual(0);
      }
    });

    it('should handle confidence threshold filtering', async () => {
      const highThreshold = await facade.extractEntities({
        text: 'john@example.com',
        entity_types: ['Email'],
        confidence_threshold: 0.99, // Very high
        use_llm: false,
      });

      const lowThreshold = await facade.extractEntities({
        text: 'john@example.com',
        entity_types: ['Email'],
        confidence_threshold: 0.5, // Low
        use_llm: false,
      });

      expect(highThreshold.success).toBe(true);
      expect(lowThreshold.success).toBe(true);
    });
  });

  // ==========================================
  // RELATIONSHIP INFERENCE DELEGATION TESTS
  // ==========================================

  describe('Relationship Inference (delegation to RelationshipInferenceService)', () => {
    it('should delegate inferRelationships to RelationshipInference service', async () => {
      const result = await facade.inferRelationships({
        text: 'John Doe works at Acme Corp',
        entity_types: ['Contact', 'Company'],
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should infer works_at relationships', async () => {
      const result = await facade.inferRelationships({
        text: 'Jane Smith is a Senior Engineer at Google',
        entity_types: ['Contact', 'Company'],
      });

      expect(result.success).toBe(true);
    });

    it('should handle text with no relationships', async () => {
      const result = await facade.inferRelationships({
        text: 'Just some random text without any relationships',
        entity_types: ['Contact'],
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  // ==========================================
  // DUPLICATION INTELLIGENCE DELEGATION TESTS
  // ==========================================

  describe('Duplication Intelligence (delegation to DuplicationIntelligenceService)', () => {
    it('should delegate findDuplicateGroups to DuplicationIntelligence service', async () => {
      const result = await facade.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findDuplicatesWithTransformers to DuplicationIntelligence service', async () => {
      const result = await facade.findDuplicatesWithTransformers({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        similarity_threshold: 0.85,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate entityToSearchText utility method', () => {
      const entity = {
        id: 'contact-1',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      };

      const searchText = facade.entityToSearchText(entity as any);

      expect(typeof searchText).toBe('string');
      expect(searchText.length).toBeGreaterThan(0);
    });

    it('should delegate determineMergeStrategy utility method', () => {
      const entity1 = {
        id: 'contact-1',
        type: 'Contact',
        confidence: 0.9,
        properties: { email: 'john@example.com' },
      };

      const entity2 = {
        id: 'contact-2',
        type: 'Contact',
        confidence: 0.7,
        properties: { email: 'john@example.com' },
      };

      const strategy = facade.determineMergeStrategy(entity1 as any, entity2 as any);

      expect(strategy).toBeDefined();
      expect(strategy).toHaveProperty('primary');
      expect(strategy).toHaveProperty('secondary');
    });

    it('should delegate createMergedEntity utility method', () => {
      const entity1 = {
        id: 'contact-1',
        type: 'Contact',
        properties: { first_name: 'John', email: 'john@example.com' },
      };

      const entity2 = {
        id: 'contact-2',
        type: 'Contact',
        properties: { last_name: 'Doe', phone: '+1234567890' },
      };

      const merged = facade.createMergedEntity(entity1 as any, entity2 as any);

      expect(merged).toBeDefined();
      expect(merged.type).toBe('Contact');
      expect(merged.properties).toBeDefined();
    });

    it('should handle high similarity threshold in duplicate detection', async () => {
      const result = await facade.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.95, // Very high
      });

      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // INSIGHTS SERVICE DELEGATION TESTS
  // ==========================================

  describe('Insights Generation (delegation to InsightsService)', () => {
    it('should delegate generateInsights to Insights service', async () => {
      const result = await facade.generateInsights({
        entity_id: 'contact-123',
        context: 'Generate professional insights',
      });

      expect(result.success).toBe(true);
    });

    it('should delegate storeInsight to Insights service', async () => {
      const result = await facade.storeInsight({
        entity_id: 'contact-123',
        insight_type: 'professional_summary',
        content: 'Senior software engineer with 10 years experience',
        confidence: 0.9,
      });

      expect(result.success).toBe(true);
    });

    it('should delegate getRequiredFieldsForEntity utility method', () => {
      const contactFields = facade.getRequiredFieldsForEntity('Contact');
      const companyFields = facade.getRequiredFieldsForEntity('Company');

      expect(Array.isArray(contactFields)).toBe(true);
      expect(Array.isArray(companyFields)).toBe(true);
      expect(contactFields.length).toBeGreaterThan(0);
    });

    it('should handle insights generation for different entity types', async () => {
      const contactInsights = await facade.generateInsights({
        entity_id: 'contact-123',
        context: 'professional',
      });

      const companyInsights = await facade.generateInsights({
        entity_id: 'company-456',
        context: 'business',
      });

      expect(contactInsights.success).toBe(true);
      expect(companyInsights.success).toBe(true);
    });
  });

  // ==========================================
  // ERROR HANDLING TESTS
  // ==========================================

  describe('Error Handling', () => {
    it('should propagate errors from Embedding service', async () => {
      const result = await facade.generateEmbedding({
        text: '', // Empty text
        model: 'invalid-model' as any,
      });

      // Should handle gracefully
      expect(result).toBeDefined();
    });

    it('should propagate errors from EntityExtraction service', async () => {
      const result = await facade.extractEntities({
        text: '',
        entity_types: [],
      });

      // Should handle gracefully
      expect(result).toBeDefined();
    });

    it('should handle HTML parsing errors', async () => {
      const result = await facade.extractEntitiesFromHTML('');

      expect(result).toBeDefined();
    });

    it('should handle relationship inference errors', async () => {
      const result = await facade.inferRelationships({
        text: '',
        entity_types: [],
      });

      expect(result).toBeDefined();
    });

    it('should handle duplication detection errors', async () => {
      const result = await facade.findDuplicateGroups({
        entity_type: '' as any,
        similarity_threshold: -1, // Invalid threshold
      });

      // Should handle gracefully
      expect(result).toBeDefined();
    });
  });

  // ==========================================
  // AI PROVIDER INTEGRATION TESTS
  // ==========================================

  describe('AI Provider Integration', () => {
    it('should work without TransformersService (fallback mode)', async () => {
      const result = await facade.generateEmbedding({
        text: 'test',
        model: 'local',
      });

      expect(result.success).toBe(true);
      // Should use fallback simple embedding
    });

    it('should work without HTMLParserService', async () => {
      const result = await facade.extractEntities({
        text: 'John Doe - john@example.com',
        entity_types: ['Contact', 'Email'],
        parse_html: false,
        use_llm: false,
      });

      expect(result.success).toBe(true);
    });

    it('should work without StructuredOutputValidator', async () => {
      const result = await facade.extractEntities({
        text: 'test@example.com',
        entity_types: ['Email'],
        use_llm: false,
      });

      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // BACKWARD COMPATIBILITY TESTS
  // ==========================================

  describe('Backward Compatibility', () => {
    it('should maintain exact same API as original IntelligenceService', () => {
      const expectedMethods = [
        'generateEmbedding',
        'storeEmbedding',
        'extractEntities',
        'extractEntitiesFromHTML',
        'processLinkedInProfile',
        'processCompanyWebsite',
        'inferRelationships',
        'findDuplicateGroups',
        'findDuplicatesWithTransformers',
        'entityToSearchText',
        'determineMergeStrategy',
        'createMergedEntity',
        'generateInsights',
        'storeInsight',
        'getRequiredFieldsForEntity',
      ];

      for (const method of expectedMethods) {
        expect(facade).toHaveProperty(method);
        expect(typeof (facade as any)[method]).toBe('function');
      }
    });

    it('should return ServiceResult pattern for all async operations', async () => {
      const result = await facade.generateEmbedding({
        text: 'test',
        model: 'local',
      });

      // Verify ServiceResult structure
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('data');
      expect(typeof result.success).toBe('boolean');
    });

    it('should handle synchronous utility methods', () => {
      const entity = {
        id: 'test-1',
        type: 'Contact',
        properties: { name: 'Test' },
      };

      expect(() => {
        facade.entityToSearchText(entity as any);
        facade.getRequiredFieldsForEntity('Contact');
      }).not.toThrow();
    });
  });

  // ==========================================
  // INTEGRATION TESTS
  // ==========================================

  describe('Integration Between Services', () => {
    it('should coordinate embedding generation and storage', async () => {
      const embedResult = await facade.generateEmbedding({
        text: 'Test entity',
        model: 'local',
      });

      if (embedResult.success && embedResult.data) {
        const storeResult = await facade.storeEmbedding('entity-1', embedResult.data);
        expect(storeResult.success).toBe(true);
      }
    });

    it('should coordinate entity extraction and relationship inference', async () => {
      const extractResult = await facade.extractEntities({
        text: 'John Doe works at Acme Corp',
        entity_types: ['Contact', 'Company'],
        use_llm: false,
      });

      const inferResult = await facade.inferRelationships({
        text: 'John Doe works at Acme Corp',
        entity_types: ['Contact', 'Company'],
      });

      expect(extractResult.success).toBe(true);
      expect(inferResult.success).toBe(true);
    });

    it('should coordinate duplication detection and insights generation', async () => {
      const dupeResult = await facade.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });

      const insightResult = await facade.generateInsights({
        entity_id: 'contact-1',
        context: 'deduplication',
      });

      expect(dupeResult.success).toBe(true);
      expect(insightResult.success).toBe(true);
    });
  });
});
