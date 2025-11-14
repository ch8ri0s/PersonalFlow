import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FullTextSearchService } from '../../../../../src/services/kg/search/FullTextSearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('FullTextSearchService', () => {
  let service: FullTextSearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new FullTextSearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('FTS5 Full-Text Search', () => {
    it('should perform full-text search across entity types', async () => {
      const result = await service.fullTextSearch('software engineer', ['Contact']);
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle multi-word queries', async () => {
      const result = await service.fullTextSearch('acme corporation', ['Company']);
      expect(result.success).toBe(true);
    });

    it('should search across multiple entity types', async () => {
      const result = await service.fullTextSearch('john', ['Contact', 'Company']);
      expect(result.success).toBe(true);
    });

    it('should handle special characters in query', async () => {
      const result = await service.fullTextSearch('john@example.com', ['Contact']);
      expect(result.success).toBe(true);
    });

    it('should return empty results for no matches', async () => {
      const result = await service.fullTextSearch('nonexistentxyz123', ['Contact']);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('FTS Initialization', () => {
    it('should initialize FTS5 tables', async () => {
      const result = await service.initializeFTS();
      expect(result.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle empty query', async () => {
      const result = await service.fullTextSearch('', ['Contact']);
      expect(result.success).toBe(true);
    });

    it('should handle empty entity types', async () => {
      const result = await service.fullTextSearch('test', []);
      expect(result).toBeDefined();
    });
  });
});
