import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { InsightsService } from '../../../../../src/services/kg/intelligence/InsightsService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('InsightsService', () => {
  let service: InsightsService;
  let mockDb: any;
  let mockEntityService: any;
  let mockSearchService: any;
  let mockRelationshipService: any;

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

    // Mock RelationshipService (used by GapAnalysisService, Epic 49)
    mockRelationshipService = {
      getEntityRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
    };

    service = new InsightsService(
      mockDb as unknown as IDatabaseAccess,
      mockEntityService,
      mockSearchService,
      mockRelationshipService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Insights Generation', () => {
    it('should generate exactly the expected insights for a bare Contact (no-phone + missing fields)', async () => {
      const result = await service.generateInsights('contact-123');
      expect(result.success).toBe(true);
      expect(mockEntityService.getEntity).toHaveBeenCalledWith('contact-123');
      expect(mockSearchService.getEntityNetwork).toHaveBeenCalledWith(
        'contact-123',
        2
      );

      // The seeded Contact (empty properties, empty network, created just now)
      // must yield EXACTLY two insights: the no-phone pattern and the
      // data-completeness gap for the 3 required Contact fields. A brand-new
      // never-verified contact must NOT get the staleness insight.
      const insights = result.data as any[];
      expect(insights).toHaveLength(2);
      expect(insights.map((i) => i.description)).toEqual([
        'No phone number on file',
        'Missing 3 key data fields',
      ]);
      const [phone, completeness] = insights;
      expect(phone).toMatchObject({
        entity_id: 'contact-123',
        insight_type: 'pattern',
        confidence: 1.0,
        actionable: true,
      });
      expect(completeness).toMatchObject({
        entity_id: 'contact-123',
        insight_type: 'pattern',
        evidence: ['first_name', 'last_name', 'email'],
      });
    });

    it('agrees with the missing_phone gap: a phone stored only in properties suppresses "No phone number on file"', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: { phones: [{ number: '+41 79 000 00 00' }] },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });
      const result = await service.generateInsights('contact-123');
      expect(result.success).toBe(true);
      expect((result.data as any[]).map((i) => i.description)).not.toContain(
        'No phone number on file'
      );
    });

    it('should generate the Company-specific insight set for a bare Company', async () => {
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
      expect((contactInsights.data as any[]).map((i) => i.description)).toEqual(
        ['No phone number on file', 'Missing 3 key data fields']
      );

      expect(companyInsights.success).toBe(true);
      // A bare Company (empty properties, no employees) yields EXACTLY three
      // insights — and no contact-only insight leaks in.
      expect((companyInsights.data as any[]).map((i) => i.description)).toEqual(
        [
          'Company has no linked employees',
          'Missing company information: website, industry, company size',
          'Missing 2 key data fields',
        ]
      );
      for (const insight of companyInsights.data as any[]) {
        expect(insight.entity_id).toBe('company-1');
      }
    });
  });

  describe('generateOutdatedInfoInsight — verification staleness (Story 55.3)', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const outdatedInsight = (insights: any[]) =>
      insights.find(
        (i) => i.insight_type === 'anomaly' && /verif/i.test(i.description)
      );

    it('fires off last_verified_at, NOT updated_at (edited recently but verified long ago)', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-stale',
          type: 'Contact',
          properties: {},
          created_at: '2020-01-01T00:00:00Z',
          updated_at: new Date().toISOString(), // touched just now
          last_verified_at: new Date(Date.now() - 400 * DAY).toISOString(), // ~13mo ago
        },
      });

      const result = await service.generateInsights('c-stale');
      expect(result.success).toBe(true);
      const insight = outdatedInsight(result.data as any[]);
      expect(insight).toBeDefined();
      expect(insight.description).toMatch(/not verified/i);
      // Evidence keys off verification, not last_updated.
      expect(insight.evidence[0]).toHaveProperty('last_verified');
      expect(insight.evidence[0]).not.toHaveProperty('last_updated');
    });

    it('does NOT fire when recently verified even if updated_at is ancient (regression proof)', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-fresh',
          type: 'Contact',
          properties: {},
          created_at: '2015-01-01T00:00:00Z',
          updated_at: '2015-01-01T00:00:00Z', // ancient — OLD code would fire here
          last_verified_at: new Date().toISOString(), // verified now
        },
      });

      const result = await service.generateInsights('c-fresh');
      expect(result.success).toBe(true);
      expect(outdatedInsight(result.data as any[])).toBeUndefined();
    });

    it('fires "never verified" for an OLD never-verified contact (created past the window)', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-never-old',
          type: 'Contact',
          properties: {},
          created_at: '2020-01-01T00:00:00Z', // long past the 6-month window
          updated_at: new Date().toISOString(),
          last_verified_at: null,
        },
      });

      const result = await service.generateInsights('c-never-old');
      expect(result.success).toBe(true);
      const insight = outdatedInsight(result.data as any[]);
      expect(insight).toBeDefined();
      expect(insight.description).toMatch(/never/i);
      expect(insight.evidence[0]).toEqual({ last_verified: null });
    });

    it('does NOT fire for a brand-new never-verified contact (created within the window)', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-new',
          type: 'Contact',
          properties: {},
          created_at: new Date().toISOString(), // just created — not overdue yet
          updated_at: new Date().toISOString(),
          last_verified_at: null,
        },
      });

      const result = await service.generateInsights('c-new');
      expect(result.success).toBe(true);
      expect(outdatedInsight(result.data as any[])).toBeUndefined();
    });

    it('does NOT emit the verification insight for a non-contact (Company)', async () => {
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'company-1',
          type: 'Company',
          properties: {},
          created_at: '2020-01-01T00:00:00Z', // old — would flag if it were a contact
          updated_at: new Date().toISOString(),
          last_verified_at: null,
        },
      });

      const result = await service.generateInsights('company-1');
      expect(result.success).toBe(true);
      expect(outdatedInsight(result.data as any[])).toBeUndefined();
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

  describe('gapAnalysis delegation (Epic 49)', () => {
    it('wraps GapAnalysisService output in a ServiceResult and delegates', async () => {
      const result = await service.gapAnalysis('test-id');
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      // Bare contact (empty properties, no relations) yields at least an orphan gap.
      expect((result.data as any[]).length).toBeGreaterThan(0);
      expect(mockRelationshipService.getEntityRelations).toHaveBeenCalledWith(
        'test-id',
        'both'
      );
      expect((result.data as any[])[0]).toMatchObject({
        entity_id: 'test-id',
        gap_type: expect.any(String),
        confidence: 1,
      });
    });

    it('reports a missing or soft-deleted contact as a failed result, never as "no gaps" (AC11)', async () => {
      // getEntity filters `deleted_at IS NULL`, so a soft-deleted contact reads as null.
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: null,
      });
      const result = await service.gapAnalysis('gone-id');
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
    });

    it('reports a failed relations lookup as a failed result, not as gaps', async () => {
      mockRelationshipService.getEntityRelations.mockResolvedValue({
        success: false,
        error: 'SQLITE_BUSY',
      });
      const result = await service.gapAnalysis('test-id');
      expect(result.success).toBe(false);
      expect(result.data).toBeUndefined();
    });
  });
});
