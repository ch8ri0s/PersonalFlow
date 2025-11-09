/**
 * AIProviderManager Integration Tests
 *
 * Tests the integration of AIProviderManager with Intelligence services:
 * - EmbeddingService
 * - EntityExtractionService
 * - DuplicationIntelligenceService
 *
 * These tests validate that the AI provider abstraction works correctly
 * when integrated with the full service stack.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../../src/services/DatabaseService';
import { KG_SCHEMA } from '../../../../src/database/schema';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { EmbeddingService } from '../../../../src/services/kg/intelligence/EmbeddingService';
import { EntityExtractionService } from '../../../../src/services/kg/intelligence/EntityExtractionService';
import { DuplicationIntelligenceService } from '../../../../src/services/kg/intelligence/DuplicationIntelligenceService';
import { EntityServiceFacade } from '../../../../src/services/kg/EntityServiceFacade';
import { SearchServiceFacade } from '../../../../src/services/kg/SearchServiceFacade';

describe('AIProviderManager Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let aiProviderManager: AIProviderManager;
  let entityService: any;
  let searchService: any;
  let embeddingService: EmbeddingService;
  let extractionService: EntityExtractionService;
  let duplicationService: DuplicationIntelligenceService;

  beforeEach(async () => {
    // Create real in-memory SQLite database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Create real DatabaseService
    dbService = new DatabaseService(db);
    await dbService.initialize();

    // Initialize AIProviderManager
    aiProviderManager = new AIProviderManager(dbService as any, {
      preferredProvider: 'transformers', // Use transformers for testing
      enableFallback: true,
    });
    await aiProviderManager.initialize();

    // Initialize core services
    entityService = new EntityServiceFacade(dbService as any);
    await entityService.initialize();

    searchService = new SearchServiceFacade(dbService as any, entityService);
    await searchService.initialize();

    // Initialize intelligence services with AIProviderManager
    embeddingService = new EmbeddingService(
      dbService as any,
      entityService,
      aiProviderManager
    );
    await embeddingService.initialize();

    extractionService = new EntityExtractionService(
      dbService as any,
      entityService,
      null, // relationshipService
      aiProviderManager
    );
    await extractionService.initialize();

    duplicationService = new DuplicationIntelligenceService(
      dbService as any,
      entityService,
      searchService,
      aiProviderManager
    );
    await duplicationService.initialize();
  });

  afterEach(() => {
    if (db) {
      db.close();
    }
  });

  describe('EmbeddingService Integration', () => {
    it('should generate embeddings using AIProviderManager', async () => {
      const result = await embeddingService.generateEmbedding({
        text: 'John Doe is a software engineer at Acme Corp',
        model: 'local',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
      expect(result.data!.length).toBeGreaterThan(0);
    });

    it('should store embeddings for entities', async () => {
      // Create a test entity
      const entity = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(entity.success).toBe(true);

      // Generate and store embedding
      const embedding = await embeddingService.generateEmbedding({
        text: 'John Doe',
      });

      expect(embedding.success).toBe(true);

      const storeResult = await embeddingService.storeEmbedding(
        entity.data!.id,
        embedding.data!
      );

      expect(storeResult.success).toBe(true);
    });

    it('should handle errors gracefully when provider fails', async () => {
      // Test with empty text
      const result = await embeddingService.generateEmbedding({
        text: '',
      });

      // Should return a result (may be fallback)
      expect(result.success).toBe(true);
    });
  });

  describe('EntityExtractionService Integration', () => {
    it('should extract entities using AIProviderManager', async () => {
      const result = await extractionService.extractEntities({
        text: 'John Doe works at Acme Corp. Contact: john@acme.com or call +1-234-567-8900',
        entity_types: ['Contact', 'Company', 'Email', 'Phone'],
        use_llm: false, // Use regex for faster testing
        confidence_threshold: 0.7,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);

      // Should extract at least email and phone with regex
      const emails = result.data!.filter(e => e.type === 'Email');
      const phones = result.data!.filter(e => e.type === 'Phone');

      expect(emails.length).toBeGreaterThan(0);
      expect(phones.length).toBeGreaterThan(0);
    });

    it('should filter by confidence threshold', async () => {
      const result = await extractionService.extractEntities({
        text: 'john@example.com',
        entity_types: ['Email'],
        confidence_threshold: 0.99, // Very high threshold
        use_llm: false,
      });

      expect(result.success).toBe(true);
      // Email regex has 0.95 confidence, should not pass 0.99 threshold
      expect(result.data!.length).toBe(0);
    });

    it('should convert entity to search text', async () => {
      const entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        confidence: 1.0,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const searchText = duplicationService.entityToSearchText(entity as any);

      expect(typeof searchText).toBe('string');
      expect(searchText.length).toBeGreaterThan(0);
      expect(searchText).toContain('John');
      expect(searchText).toContain('Doe');
    });
  });

  describe('DuplicationIntelligenceService Integration', () => {
    it('should find duplicate groups', async () => {
      // Create similar contacts
      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      });

      const result = await duplicationService.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
        auto_merge: false, // Don't use transformers for this test
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should determine merge strategy', async () => {
      const entity1 = {
        id: 'c1',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' },
        confidence: 0.9,
        created_at: new Date('2024-01-01'),
        updated_at: new Date('2024-01-01'),
      };

      const entity2 = {
        id: 'c2',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        confidence: 0.8,
        created_at: new Date('2024-01-02'),
        updated_at: new Date('2024-01-02'),
      };

      const strategy = duplicationService.determineMergeStrategy(
        entity1 as any,
        [entity2 as any]
      );

      expect(strategy).toBeDefined();
      expect(['properties', 'latest', 'manual']).toContain(strategy);
    });

    it('should create merged entity', async () => {
      const entity1 = {
        id: 'c1',
        type: 'Contact',
        name: 'John',
        properties: { first_name: 'John' },
        confidence: 1.0,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const entity2 = {
        id: 'c2',
        type: 'Contact',
        name: 'John Doe',
        properties: { last_name: 'Doe' },
        confidence: 1.0,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const merged = duplicationService.createMergedEntity(
        entity1 as any,
        [entity2 as any],
        'properties'
      );

      expect(merged).toBeDefined();
      expect(merged.type).toBe('Contact');
      expect(merged.properties.first_name).toBe('John');
      expect(merged.properties.last_name).toBe('Doe');
    });
  });

  describe('Provider Fallback Integration', () => {
    it('should fallback to transformers when ollama unavailable', async () => {
      // Try to use Ollama (likely unavailable in test environment)
      const manager = new AIProviderManager(dbService as any, {
        preferredProvider: 'ollama',
        enableFallback: true,
      });
      await manager.initialize();

      const activeProvider = manager.getActiveProvider();

      // Should fallback to transformers
      expect(activeProvider).toBe('transformers');
    });

    it('should work with transformers provider directly', async () => {
      // Ensure using transformers
      await aiProviderManager.setActiveProvider('transformers');

      const result = await embeddingService.generateEmbedding({
        text: 'Test text for embedding',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
    });
  });

  describe('End-to-End AI Workflow', () => {
    it('should complete full entity extraction and deduplication workflow', async () => {
      // Step 1: Extract entities from text
      const extractResult = await extractionService.extractEntities({
        text: 'John Doe (john@example.com) and Jane Smith (jane@example.com) work at Acme Corp',
        entity_types: ['Contact', 'Email', 'Company'],
        use_llm: false,
        confidence_threshold: 0.7,
      });

      expect(extractResult.success).toBe(true);
      expect(extractResult.data!.length).toBeGreaterThan(0);

      // Step 2: Create entities in database
      const createdEntities = [];
      for (const extracted of extractResult.data!) {
        const result = await entityService.createEntity(
          extracted.type,
          extracted.properties
        );
        if (result.success) {
          createdEntities.push(result.data);
        }
      }

      expect(createdEntities.length).toBeGreaterThan(0);

      // Step 3: Generate embeddings for contacts
      for (const entity of createdEntities) {
        if (entity.type === 'Contact') {
          const embeddingResult = await embeddingService.generateEmbedding({
            text: duplicationService.entityToSearchText(entity),
          });

          if (embeddingResult.success) {
            await embeddingService.storeEmbedding(
              entity.id,
              embeddingResult.data!
            );
          }
        }
      }

      // Step 4: Check for duplicates
      const dupResult = await duplicationService.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
        auto_merge: false,
      });

      expect(dupResult.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing AI provider gracefully', async () => {
      // Create service without AI provider
      const noAIService = new EmbeddingService(
        dbService as any,
        entityService,
        undefined // No AI provider
      );
      await noAIService.initialize();

      const result = await noAIService.generateEmbedding({
        text: 'Test text',
      });

      // Should fallback to simple embedding
      expect(result.success).toBe(true);
      expect(result.data).toBeInstanceOf(Float32Array);
    });

    it('should handle extraction without AI provider', async () => {
      const noAIService = new EntityExtractionService(
        dbService as any,
        entityService,
        null,
        undefined // No AI provider
      );
      await noAIService.initialize();

      const result = await noAIService.extractEntities({
        text: 'john@example.com',
        entity_types: ['Email'],
        use_llm: false,
      });

      // Should still work with regex
      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThan(0);
    });
  });
});
