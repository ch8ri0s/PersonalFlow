import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkSearchService } from '../../../../../src/services/kg/search/NetworkSearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('NetworkSearchService', () => {
  let service: NetworkSearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new NetworkSearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Entity Network', () => {
    it('should get entity network', async () => {
      const result = await service.getEntityNetwork('contact-1', 2);
      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-1');
    });

    it('should handle different depth levels', async () => {
      const shallow = await service.getEntityNetwork('contact-1', 1);
      const deep = await service.getEntityNetwork('contact-1', 3);
      expect(shallow.success).toBe(true);
      expect(deep.success).toBe(true);
    });
  });

  describe('Network Stats', () => {
    it('should get network statistics', async () => {
      const result = await service.getNetworkStats('contact-1');
      expect(result.success).toBe(true);
    });
  });

  describe('Path Finding', () => {
    it('should find path between entities', async () => {
      const result = await service.findPath('contact-1', 'company-1', 3);
      expect(result.success).toBe(true);
    });
  });
});
