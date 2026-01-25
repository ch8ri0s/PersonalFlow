import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { InsightsService } from '../../../../../src/services/kg/intelligence/InsightsService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('InsightsService', () => {
  let service: InsightsService;
  let mockDb: any;
  let mockEntityService: any;
  let mockSearchService: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();

    // Mock EntityService with getEntity method
    mockEntityService = {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'test-id',
          type: 'Contact',
          properties: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    };

    // Mock SearchService with getEntityNetwork method
    mockSearchService = {
      getEntityNetwork: vi.fn().mockResolvedValue({
        success: true,
        data: {
          entity: { id: 'test-id', type: 'Contact' },
          relations: [],
          connected_entities: [],
        },
      }),
    };

    service = new InsightsService(
      mockDb as DatabaseService,
      mockEntityService,
      mockSearchService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Insights Generation', () => {
    it('should generate insights for entity', async () => {
      const result = await service.generateInsights('contact-123');
      expect(result.success).toBe(true);
      expect(mockEntityService.getEntity).toHaveBeenCalledWith('contact-123');
      expect(mockSearchService.getEntityNetwork).toHaveBeenCalledWith('contact-123', 2);
    });

    it('should generate insights for different entity types', async () => {
      const contactInsights = await service.generateInsights('contact-1');

      // Update mock for Company type
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'company-1',
          type: 'Company',
          properties: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });

      const companyInsights = await service.generateInsights('company-1');
      expect(contactInsights.success).toBe(true);
      expect(companyInsights.success).toBe(true);
    });
  });

  describe('Insight Storage', () => {
    it('should store insight', async () => {
      const result = await service.storeInsight({
        entity_id: 'contact-123',
        insight_type: 'pattern',
        description: 'Senior software engineer with 10 years experience',
        confidence: 0.9,
        evidence: [],
        actionable: true,
        recommendations: ['Update LinkedIn profile'],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('Required Fields', () => {
    it('should get required fields for Contact', () => {
      const fields = service.getRequiredFieldsForEntity('Contact');
      expect(Array.isArray(fields)).toBe(true);
      expect(fields.length).toBeGreaterThan(0);
    });

    it('should get required fields for Company', () => {
      const fields = service.getRequiredFieldsForEntity('Company');
      expect(Array.isArray(fields)).toBe(true);
    });
  });
});
