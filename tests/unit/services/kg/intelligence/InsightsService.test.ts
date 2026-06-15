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

  describe('gapAnalysis (Epic 49)', () => {
    const CONTACT_ID = 'gap-contact-1';
    const DAY_MS = 24 * 60 * 60 * 1000;

    function makeContact(
      properties: Record<string, any> = {},
      overrides: Record<string, any> = {}
    ): any {
      return {
        id: CONTACT_ID,
        type: 'Contact',
        properties,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...overrides,
      };
    }

    function rel(relation_type: string, to_entity_id = 'target-1'): any {
      return {
        relation_type,
        from_entity_id: CONTACT_ID,
        to_entity_id,
        is_current: true,
      };
    }

    function setup(
      entity: any,
      {
        relations = [],
        connected = [],
      }: { relations?: any[]; connected?: any[] } = {}
    ): void {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: entity,
      });
      mockSearchService.getEntityNetwork.mockResolvedValue({
        success: true,
        data: {
          central_entity: entity,
          relations,
          connected_entities: connected,
          depth: 1,
        },
      });
    }

    async function gapTypesFor(
      entity: any,
      network: { relations?: any[]; connected?: any[] } = {}
    ): Promise<string[]> {
      setup(entity, network);
      const result = await service.gapAnalysis(CONTACT_ID);
      expect(result.success).toBe(true);
      return (result.data ?? []).map((g: any) => g.gap_type);
    }

    // ---- missing_email ----
    it('emits missing_email when absent in both properties and relations', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('works_at', 'co-1')],
      });
      expect(types).toContain('missing_email');
    });

    it('does NOT emit missing_email when email is in properties.emails[] (no relation)', async () => {
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', emails: [{ address: 'a@b.com' }] }),
        { relations: [rel('works_at', 'co-1')] }
      );
      expect(types).not.toContain('missing_email');
    });

    it('does NOT emit missing_email when a has_email relation exists (no property)', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('works_at', 'co-1'), rel('has_email', 'e-1')],
      });
      expect(types).not.toContain('missing_email');
    });

    it('does NOT emit missing_email when a flat email property exists', async () => {
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', email: 'x@y.com' }),
        { relations: [rel('works_at', 'co-1')] }
      );
      expect(types).not.toContain('missing_email');
    });

    // ---- missing_phone ----
    it('emits missing_phone when absent everywhere', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('works_at', 'co-1')],
      });
      expect(types).toContain('missing_phone');
    });

    it('does NOT emit missing_phone when phones[] present', async () => {
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', phones: [{ number: '+1' }] }),
        { relations: [rel('works_at', 'co-1')] }
      );
      expect(types).not.toContain('missing_phone');
    });

    // ---- missing_linkedin ----
    it('emits missing_linkedin when absent everywhere', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('works_at', 'co-1')],
      });
      expect(types).toContain('missing_linkedin');
    });

    it('does NOT emit missing_linkedin when has_social_profile relation exists', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('works_at', 'co-1'), rel('has_social_profile', 's-1')],
      });
      expect(types).not.toContain('missing_linkedin');
    });

    it('does NOT emit missing_linkedin when linkedin_url property exists', async () => {
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', linkedin_url: 'https://li/in/x' }),
        { relations: [rel('works_at', 'co-1')] }
      );
      expect(types).not.toContain('missing_linkedin');
    });

    // ---- missing_company_relation vs incomplete_role (mutually exclusive) ----
    it('emits missing_company_relation when a role exists but no company', async () => {
      const types = await gapTypesFor(makeContact({ job_title: 'Engineer' }), {
        relations: [rel('has_email', 'e-1')],
      });
      expect(types).toContain('missing_company_relation');
      expect(types).not.toContain('incomplete_role');
    });

    it('emits incomplete_role when neither role nor company', async () => {
      const types = await gapTypesFor(makeContact({}), {
        relations: [rel('has_email', 'e-1')],
      });
      expect(types).toContain('incomplete_role');
      expect(types).not.toContain('missing_company_relation');
    });

    it('emits neither company gap when a works_at relation exists', async () => {
      const types = await gapTypesFor(makeContact({ job_title: 'Engineer' }), {
        relations: [rel('works_at', 'co-1')],
      });
      expect(types).not.toContain('missing_company_relation');
      expect(types).not.toContain('incomplete_role');
    });

    it('emits neither company gap when a company property exists', async () => {
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', job_title: 'Engineer' }),
        { relations: [rel('has_email', 'e-1')] }
      );
      expect(types).not.toContain('missing_company_relation');
      expect(types).not.toContain('incomplete_role');
    });

    // ---- stale_interaction ----
    it('emits stale_interaction with days-since when last interaction is old', async () => {
      const old = new Date(Date.now() - 200 * DAY_MS).toISOString();
      setup(makeContact({ company: 'Acme', email: 'a@b.com' }), {
        relations: [rel('participated_in', 'm-1')],
        connected: [{ id: 'm-1', type: 'Meeting', created_at: old }],
      });
      const result = await service.gapAnalysis(CONTACT_ID);
      const stale = (result.data ?? []).find(
        (g: any) => g.gap_type === 'stale_interaction'
      );
      expect(stale).toBeDefined();
      expect(stale.description).toContain('200');
    });

    it('does NOT emit stale_interaction for a recent interaction', async () => {
      const recent = new Date(Date.now() - 10 * DAY_MS).toISOString();
      const types = await gapTypesFor(
        makeContact({ company: 'Acme', email: 'a@b.com' }),
        {
          relations: [rel('participated_in', 'm-1')],
          connected: [{ id: 'm-1', type: 'Meeting', created_at: recent }],
        }
      );
      expect(types).not.toContain('stale_interaction');
    });

    it('emits stale_interaction when there has never been an interaction', async () => {
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('has_email', 'e-1')],
      });
      expect(types).toContain('stale_interaction');
    });

    it('ignores non-interaction relations (e.g. invited_to) for recency', async () => {
      const old = new Date(Date.now() - 200 * DAY_MS).toISOString();
      // Meeting reached only via invited_to (not participated_in) must NOT count.
      const types = await gapTypesFor(makeContact({ company: 'Acme' }), {
        relations: [rel('invited_to', 'm-1')],
        connected: [{ id: 'm-1', type: 'Meeting', created_at: old }],
      });
      expect(types).toContain('stale_interaction'); // treated as "never interacted"
    });

    // ---- orphan ----
    it('emits orphan when there are zero relations', async () => {
      const types = await gapTypesFor(makeContact({}), { relations: [] });
      expect(types).toContain('orphan');
    });

    it('does NOT emit orphan when any relation exists', async () => {
      const types = await gapTypesFor(makeContact({}), {
        relations: [rel('has_email', 'e-1')],
      });
      expect(types).not.toContain('orphan');
    });

    // ---- guards / contract ----
    it('returns [] for a non-contact entity and does not query the network', async () => {
      setup({ id: 'co-1', type: 'Company', properties: {} });
      const result = await service.gapAnalysis('co-1');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockSearchService.getEntityNetwork).not.toHaveBeenCalled();
    });

    it('returns [] when the entity does not exist', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: null,
      });
      const result = await service.gapAnalysis('missing-id');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockSearchService.getEntityNetwork).not.toHaveBeenCalled();
    });

    it('queries the network at depth 1', async () => {
      await gapTypesFor(makeContact({}), { relations: [] });
      expect(mockSearchService.getEntityNetwork).toHaveBeenCalledWith(
        CONTACT_ID,
        1
      );
    });

    it('parses properties when stored as a JSON string', async () => {
      const types = await gapTypesFor(
        makeContact(
          {},
          { properties: JSON.stringify({ email: 'x@y.com', company: 'Acme' }) }
        ),
        { relations: [rel('works_at', 'co-1')] }
      );
      expect(types).not.toContain('missing_email');
    });

    it('emits snake_case GapSignal fields with confidence 1.0 (deterministic)', async () => {
      setup(makeContact({}), { relations: [] });
      const result = await service.gapAnalysis(CONTACT_ID);
      const signal = (result.data ?? [])[0];
      expect(signal).toMatchObject({
        gap_type: expect.any(String),
        severity: expect.any(String),
        description: expect.any(String),
        recommended_action: expect.any(String),
        confidence: 1,
      });
    });

    it('is deterministic — succeeds with only entity/search services (no AI dependency)', async () => {
      // InsightsService is constructed with (db, entityService, searchService)
      // only — there is no AI provider on this code path.
      const types = await gapTypesFor(makeContact({}), { relations: [] });
      expect(Array.isArray(types)).toBe(true);
      expect(mockEntityService.getEntity).toHaveBeenCalled();
      expect(mockSearchService.getEntityNetwork).toHaveBeenCalled();
    });

    it('completes in under 300ms for a contact in a large (~10K) network', async () => {
      const relations: any[] = [];
      const connected: any[] = [];
      const base = Date.now() - 500 * DAY_MS;
      for (let i = 0; i < 10000; i++) {
        relations.push(rel('participated_in', `m-${i}`));
        connected.push({
          id: `m-${i}`,
          type: 'Meeting',
          created_at: new Date(base + i * 1000).toISOString(),
        });
      }
      setup(makeContact({ company: 'Acme', email: 'a@b.com' }), {
        relations,
        connected,
      });

      const start = performance.now();
      const result = await service.gapAnalysis(CONTACT_ID);
      const elapsed = performance.now() - start;

      expect(result.success).toBe(true);
      expect(elapsed).toBeLessThan(300);
    });
  });
});
