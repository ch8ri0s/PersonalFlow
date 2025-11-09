import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipInferenceService } from '../../../../../src/services/kg/intelligence/RelationshipInferenceService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('RelationshipInferenceService', () => {
  let service: RelationshipInferenceService;
  let mockDb: any;
  let mockEntityService: any;
  let mockSearchService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockEntityService = {};
    mockSearchService = {};
    service = new RelationshipInferenceService(
      mockDb as DatabaseService,
      mockEntityService,
      mockSearchService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Relationship Inference', () => {
    it('should infer relationships from text', async () => {
      const result = await service.inferRelationships({
        text: 'John Doe works at Acme Corp',
        entity_types: ['Contact', 'Company'],
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should infer works_at relationships', async () => {
      const result = await service.inferRelationships({
        text: 'Jane Smith is a Senior Engineer at Google',
        entity_types: ['Contact', 'Company'],
      });
      expect(result.success).toBe(true);
    });

    it('should handle text with no relationships', async () => {
      const result = await service.inferRelationships({
        text: 'Just some random text',
        entity_types: ['Contact'],
      });
      expect(result.success).toBe(true);
    });
  });
});
