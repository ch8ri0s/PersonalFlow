import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DuplicationIntelligenceService } from '../../../../../src/services/kg/intelligence/DuplicationIntelligenceService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('DuplicationIntelligenceService', () => {
  let service: DuplicationIntelligenceService;
  let mockDb: any;
  let mockEntityService: any;
  let mockSearchService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockEntityService = {};
    mockSearchService = {};
    service = new DuplicationIntelligenceService(
      mockDb as DatabaseService,
      mockEntityService,
      mockSearchService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Duplicate Group Detection', () => {
    it('should find duplicate groups', async () => {
      mockEntityService.getEntitiesByType = vi.fn().mockResolvedValue({ data: [] });
      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({ data: [] });

      const result = await service.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.8,
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle high similarity threshold', async () => {
      mockEntityService.getEntitiesByType = vi.fn().mockResolvedValue({ data: [] });
      mockSearchService.findDuplicates = vi.fn().mockResolvedValue({ data: [] });

      const result = await service.findDuplicateGroups({
        entity_type: 'Contact',
        similarity_threshold: 0.95,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Transformer-Based Duplication', () => {
    it('should find duplicates with transformers', async () => {
      const entities = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
          },
        },
      ];

      const result = await service.findDuplicatesWithTransformers(entities as any, 0.85);
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('Embedding reuse (stored BLOB vs. regeneration)', () => {
    let mockAiProvider: any;

    // Build a 384-dim Float32 SQLite-style BLOB buffer (zero-copy view compatible).
    function embeddingBuffer(fillValue: number): Buffer {
      const floats = new Float32Array(384).fill(fillValue);
      return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength);
    }

    beforeEach(() => {
      mockAiProvider = {
        generateEmbedding: vi.fn().mockResolvedValue(new Float32Array(384).fill(0.5)),
      };
      service = new DuplicationIntelligenceService(
        mockDb as DatabaseService,
        mockEntityService,
        mockSearchService,
        mockAiProvider
      );
    });

    it('does not call generateEmbedding for entities that already carry a stored embedding', async () => {
      const entities = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
          embedding: embeddingBuffer(0.1),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          properties: { first_name: 'Jon', last_name: 'Doe' },
          embedding: embeddingBuffer(0.1), // near-identical stored embedding
        },
      ];

      const groups = await service.findDuplicatesWithTransformers(
        entities as any,
        0.9
      );

      expect(mockAiProvider.generateEmbedding).not.toHaveBeenCalled();
      // Stored embeddings are identical → cosine similarity 1.0 → grouped.
      expect(groups).toHaveLength(1);
      expect(groups[0].duplicates.map((d: any) => d.id)).toEqual(['contact-2']);
    });

    it('generates an embedding only for entities lacking a stored one', async () => {
      const entities = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
          embedding: embeddingBuffer(0.1),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          properties: { first_name: 'Jane', last_name: 'Smith' },
          // no stored embedding — must be generated
        },
      ];

      await service.findDuplicatesWithTransformers(entities as any, 0.9);

      expect(mockAiProvider.generateEmbedding).toHaveBeenCalledTimes(1);
      expect(mockAiProvider.generateEmbedding).toHaveBeenCalledWith(
        service.entityToSearchText(entities[1] as any)
      );
    });

    it('regenerates when the stored embedding has the wrong dimensionality', async () => {
      const wrongDims = Buffer.from(new Float32Array(3).fill(0.1).buffer);
      const entities = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
          embedding: wrongDims,
        },
      ];

      await service.findDuplicatesWithTransformers(entities as any, 0.9);

      expect(mockAiProvider.generateEmbedding).toHaveBeenCalledTimes(1);
    });

    it('falls back to generateEmbedding for all entities when none have a stored embedding', async () => {
      const entities = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
        {
          id: 'contact-2',
          type: 'Contact',
          properties: { first_name: 'Jane', last_name: 'Smith' },
        },
      ];

      await service.findDuplicatesWithTransformers(entities as any, 0.9);

      expect(mockAiProvider.generateEmbedding).toHaveBeenCalledTimes(2);
    });
  });

  describe('Utility Methods', () => {
    it('should convert entity to search text', () => {
      const entity = {
        id: 'contact-1',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
      };
      const text = service.entityToSearchText(entity as any);
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(0);
    });

    it('should determine merge strategy', () => {
      const entity1 = {
        id: 'c1',
        type: 'Contact',
        confidence: 0.9,
        properties: {},
      };
      const entity2 = {
        id: 'c2',
        type: 'Contact',
        confidence: 0.7,
        properties: {},
      };
      const strategy = service.determineMergeStrategy(entity1 as any, [entity2 as any]);
      expect(strategy).toBeDefined();
    });

    it('should create merged entity', () => {
      const entity1 = {
        id: 'c1',
        type: 'Contact',
        properties: { first_name: 'John' },
      };
      const entity2 = {
        id: 'c2',
        type: 'Contact',
        properties: { last_name: 'Doe' },
      };
      const merged = service.createMergedEntity(entity1 as any, [entity2 as any], 'properties');
      expect(merged).toBeDefined();
      expect(merged.type).toBe('Contact');
    });
  });
});
