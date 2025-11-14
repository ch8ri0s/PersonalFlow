import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DuplicateSearchService } from '../../../../../src/services/kg/search/DuplicateSearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('DuplicateSearchService', () => {
  let service: DuplicateSearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new DuplicateSearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Duplicate Detection', () => {
    it('should find duplicates by properties', async () => {
      const result = await service.findDuplicates({
        entity_type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        similarity_threshold: 0.8,
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should handle high similarity threshold', async () => {
      const result = await service.findDuplicates({
        entity_type: 'Contact',
        properties: { email: 'test@example.com' },
        similarity_threshold: 0.95,
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Contact Duplicate Detection', () => {
    it('should find duplicate contacts', async () => {
      const result = await service.findDuplicateContacts({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });
      expect(result.success).toBe(true);
    });

    it('should find duplicates with partial data', async () => {
      const result = await service.findDuplicateContacts({
        email: 'john@example.com',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Vector-Based Duplicate Detection', () => {
    it('should find vector duplicates', async () => {
      const result = await service.findVectorDuplicates({
        entity_type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
        similarity_threshold: 0.85,
        use_embeddings: true,
      });
      expect(result.success).toBe(true);
    });
  });
});
