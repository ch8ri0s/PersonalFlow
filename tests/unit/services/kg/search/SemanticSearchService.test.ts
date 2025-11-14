import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SemanticSearchService } from '../../../../../src/services/kg/search/SemanticSearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('SemanticSearchService', () => {
  let service: SemanticSearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new SemanticSearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Semantic Search', () => {
    it('should perform semantic search with query', async () => {
      const result = await service.semanticSearch({
        query: 'software engineers in San Francisco',
        entity_types: ['Contact'],
        limit: 10,
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle similarity threshold', async () => {
      const result = await service.semanticSearch({
        query: 'senior developers',
        entity_types: ['Contact'],
        threshold: 0.8,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Vector Search', () => {
    it('should perform vector-based semantic search', async () => {
      const result = await service.vectorSemanticSearch({
        query: 'machine learning expert',
        limit: 5,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Utility Methods', () => {
    it('should create search text from properties', () => {
      const text = service.createSearchTextFromProperties({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(0);
    });

    it('should identify matching fields', () => {
      const matches = service.identifyMatchingFields(
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'John', email: 'jane@example.com' }
      );
      expect(matches).toHaveProperty('first_name');
    });
  });
});
