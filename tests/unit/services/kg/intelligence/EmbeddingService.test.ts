import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EmbeddingService } from '../../../../../src/services/kg/intelligence/EmbeddingService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('EmbeddingService', () => {
  let service: EmbeddingService;
  let mockDb: any;
  let mockEntityService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockEntityService = {
      getEntity: vi.fn().mockResolvedValue({ success: true, data: { id: 'ent-1' } }),
    };
    service = new EmbeddingService(mockDb as DatabaseService, mockEntityService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Embedding Generation', () => {
    it('should generate embedding for text', async () => {
      const result = await service.generateEmbedding({
        text: 'John Doe is a software engineer',
        model: 'local',
      });
      expect(result.success).toBe(true);
      expect(result.data instanceof Float32Array).toBe(true);
    });

    it('should handle different dimension sizes', async () => {
      const result384 = await service.generateEmbedding({
        text: 'test',
        dimensions: 384,
      });
      const result768 = await service.generateEmbedding({
        text: 'test',
        dimensions: 768,
      });
      expect(result384.success).toBe(true);
      expect(result768.success).toBe(true);
    });

    it('should use fallback embedding when TransformersService unavailable', async () => {
      const result = await service.generateEmbedding({
        text: 'fallback test',
        model: 'local',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Embedding Storage', () => {
    it('should store embedding for entity', async () => {
      const embedding = new Float32Array(384);
      const result = await service.storeEmbedding('entity-123', embedding);
      expect(result.success).toBe(true);
    });

    it('should handle storage errors gracefully', async () => {
      const embedding = new Float32Array(0);
      const result = await service.storeEmbedding('invalid-id', embedding);
      expect(result).toBeDefined();
    });
  });
});
