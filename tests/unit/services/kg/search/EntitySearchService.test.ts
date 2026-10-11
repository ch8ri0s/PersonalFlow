import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntitySearchService } from '../../../../../src/services/kg/search/EntitySearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('EntitySearchService', () => {
  let service: EntitySearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new EntitySearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Universal Search', () => {
    it('should search across all entities', async () => {
      const result = await service.search({
        query: 'john',
        entity_types: ['Contact'],
      });
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should search multiple entity types', async () => {
      const result = await service.search({
        query: 'acme',
        entity_types: ['Contact', 'Company'],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Entity-Specific Search', () => {
    it('should search entities by type and properties', async () => {
      const result = await service.searchEntities({
        entity_types: ['Contact'],
        properties: { first_name: 'John' },
      });
      expect(result.success).toBe(true);
    });

    it('should search by name', async () => {
      const result = await service.searchByName('John Doe', 'Contact');
      expect(result.success).toBe(true);
    });

    it('should search by exact first + last name', async () => {
      const result = await service.searchByExactName('John', 'Doe', 'Contact');
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('Property Search', () => {
    it('should find by property', async () => {
      const result = await service.findByProperty(
        'Contact',
        'email',
        'john@example.com'
      );
      expect(result.success).toBe(true);
    });

    it('should find by email', async () => {
      const result = await service.findByEmail('john@example.com');
      expect(result.success).toBe(true);
    });

    it('should find by phone', async () => {
      const result = await service.findByPhone('+1234567890');
      expect(result.success).toBe(true);
    });
  });

  describe('Company Operations', () => {
    it('should find company by domain', async () => {
      const result = await service.findCompanyByDomain('example.com');
      expect(result.success).toBe(true);
    });

    it('should get company dashboard', async () => {
      const result = await service.getCompanyDashboard({
        limit: 10,
        sortBy: 'name',
      });
      expect(result.success).toBe(true);
    });
  });
});
