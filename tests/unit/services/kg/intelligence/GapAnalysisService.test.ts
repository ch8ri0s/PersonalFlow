import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GapAnalysisService } from '../../../../../src/services/kg/intelligence/GapAnalysisService';
import { RECENCY_HALF_LIFE_DAYS } from '../../../../../src/services/kg/integrations/recencyConstants';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

/**
 * Story 49.1 — deterministic per-contact gap analysis.
 * Tasks 4.1–4.6: positive+negative per gap type, dual-representation (AC2),
 * determinism (AC9), recency boundary (AC6), perf (AC10), guards (AC11).
 */
describe('GapAnalysisService (Epic 49)', () => {
  const CONTACT_ID = 'gap-contact-1';
  const DAY_MS = 86_400_000;

  let service: GapAnalysisService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;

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
      is_current: 1,
    };
  }

  function setup({
    entity = makeContact(),
    relations = [],
    lastInteractionIso = null,
  }: {
    entity?: any;
    relations?: any[];
    lastInteractionIso?: string | null;
  } = {}): void {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: entity,
    });
    mockRelationshipService.getEntityRelations.mockResolvedValue({
      success: true,
      data: relations,
    });
    mockDb.get.mockResolvedValue(
      lastInteractionIso === null
        ? null
        : { last_interaction: lastInteractionIso }
    );
  }

  async function gapTypesFor(
    opts: Parameters<typeof setup>[0]
  ): Promise<string[]> {
    setup(opts);
    const gaps = await service.analyze(CONTACT_ID);
    return gaps.map((g) => g.gap_type);
  }

  beforeEach(() => {
    mockDb = createMockDatabase();
    mockEntityService = {
      getEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: makeContact() }),
    };
    mockRelationshipService = {
      getEntityRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
    };
    service = new GapAnalysisService(
      mockDb,
      mockEntityService,
      mockRelationshipService
    );
  });

  afterEach(() => vi.clearAllMocks());

  // ---- missing_email (AC2, dual representation / AC7) ----
  it('emits missing_email when absent in both properties and relations', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_email');
  });

  it('does NOT emit missing_email when email is in properties.emails[] (no relation)', async () => {
    const types = await gapTypesFor({
      entity: makeContact({
        company: 'Acme',
        emails: [{ address: 'a@b.com' }],
      }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_email');
  });

  it('does NOT emit missing_email when a has_email relation exists (no property)', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1'), rel('has_email', 'e-1')],
    });
    expect(types).not.toContain('missing_email');
  });

  // ---- missing_phone ----
  it('emits missing_phone when absent everywhere', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_phone');
  });

  it('does NOT emit missing_phone when phones[] present', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', phones: [{ number: '+1' }] }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_phone');
  });

  // ---- missing_linkedin ----
  it('emits missing_linkedin when absent everywhere', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_linkedin');
  });

  it('does NOT emit missing_linkedin when has_social_profile relation exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1'), rel('has_social_profile', 's-1')],
    });
    expect(types).not.toContain('missing_linkedin');
  });

  it('does NOT emit missing_linkedin when linkedin_url property exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', linkedin_url: 'https://li/in/x' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_linkedin');
  });

  // ---- missing_company_relation vs incomplete_role (AC4, mutually exclusive) ----
  it('emits missing_company_relation when a role exists but no company', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ job_title: 'Engineer' }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

  it('emits incomplete_role when neither role nor company', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).toContain('incomplete_role');
    expect(types).not.toContain('missing_company_relation');
  });

  it('emits neither company gap when a works_at relation exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ job_title: 'Engineer' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

  it('emits neither company gap when a company property exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', job_title: 'Engineer' }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).not.toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

  // ---- stale_interaction (AC6) ----
  it('emits stale_interaction with days-since when last interaction is old', async () => {
    setup({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 120 * DAY_MS).toISOString(),
    });
    const gaps = await service.analyze(CONTACT_ID);
    const stale = gaps.find((g) => g.gap_type === 'stale_interaction');
    expect(stale).toBeDefined();
    expect(stale!.description).toContain('120');
  });

  it('does NOT emit stale_interaction for a recent interaction', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 30 * DAY_MS).toISOString(),
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('reuses the 90-day boundary: 91 days is stale, 89 days is not', async () => {
    expect(RECENCY_HALF_LIFE_DAYS).toBe(90);
    const at91 = await gapTypesFor({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 91 * DAY_MS).toISOString(),
    });
    expect(at91).toContain('stale_interaction');

    const at89 = await gapTypesFor({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 89 * DAY_MS).toISOString(),
    });
    expect(at89).not.toContain('stale_interaction');
  });

  it('emits stale_interaction when there has never been an interaction', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('has_email', 'e-1')],
      lastInteractionIso: null,
    });
    expect(types).toContain('stale_interaction');
  });

  it('honors a staleness_days option override', async () => {
    setup({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 50 * DAY_MS).toISOString(),
    });
    const tight = await service.analyze(CONTACT_ID, { staleness_days: 30 });
    expect(tight.map((g) => g.gap_type)).toContain('stale_interaction');

    setup({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [rel('participated_in', 'm-1')],
      lastInteractionIso: new Date(Date.now() - 50 * DAY_MS).toISOString(),
    });
    const loose = await service.analyze(CONTACT_ID); // default 90
    expect(loose.map((g) => g.gap_type)).not.toContain('stale_interaction');
  });

  // ---- orphan (AC7) ----
  it('emits orphan when there are zero relations', async () => {
    const types = await gapTypesFor({ entity: makeContact({}), relations: [] });
    expect(types).toContain('orphan');
  });

  it('does NOT emit orphan when any relation exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).not.toContain('orphan');
  });

  it('treats a not-current relation as absent (orphan)', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [{ ...rel('has_email', 'e-1'), is_current: 0 }],
    });
    expect(types).toContain('orphan');
  });

  // ---- guards (AC11) ----
  it('returns [] for a non-contact entity and does not query relations', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: { id: 'co-1', type: 'Company', properties: {} },
    });
    const gaps = await service.analyze('co-1');
    expect(gaps).toEqual([]);
    expect(mockRelationshipService.getEntityRelations).not.toHaveBeenCalled();
  });

  it('returns [] when the entity does not exist', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: null,
    });
    const gaps = await service.analyze('missing-id');
    expect(gaps).toEqual([]);
  });

  // ---- shape / determinism (AC1, AC5, AC8, AC9) ----
  it('emits snake_case GapSignal with entity_id and confidence 1.0', async () => {
    setup({ entity: makeContact({}), relations: [] });
    const gaps = await service.analyze(CONTACT_ID);
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps[0]).toMatchObject({
      entity_id: CONTACT_ID,
      gap_type: expect.any(String),
      severity: expect.any(String),
      description: expect.any(String),
      recommended_action: expect.any(String),
      confidence: 1,
    });
  });

  it('returns gaps sorted by severity (high → low)', async () => {
    // A bare contact (no relations, no props) emits high + medium + low gaps.
    const gaps = await (async () => {
      setup({ entity: makeContact({}), relations: [] });
      return service.analyze(CONTACT_ID);
    })();
    const rank = { high: 0, medium: 1, low: 2 } as const;
    const ranks = gaps.map((g) => rank[g.severity]);
    const sorted = [...ranks].sort((a, b) => a - b);
    expect(ranks).toEqual(sorted);
    expect(gaps[0].severity).toBe('high'); // missing_email / orphan
  });

  it('is deterministic — computed only from entity + relationship + db (no AI)', async () => {
    setup({ entity: makeContact({}), relations: [] });
    await service.analyze(CONTACT_ID);
    expect(mockEntityService.getEntity).toHaveBeenCalledWith(CONTACT_ID);
    expect(mockRelationshipService.getEntityRelations).toHaveBeenCalledWith(
      CONTACT_ID,
      'both'
    );
    // No AI/LLM service is injected or reachable from this constructor.
  });

  it('parses properties when stored as a JSON string', async () => {
    const types = await gapTypesFor({
      entity: makeContact(
        {},
        { properties: JSON.stringify({ email: 'x@y.com', company: 'Acme' }) }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_email');
  });

  // ---- performance (AC10) ----
  it('completes in under 300ms for a contact with a large relation set', async () => {
    const relations = Array.from({ length: 10000 }, (_, i) =>
      rel('participated_in', `m-${i}`)
    );
    setup({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations,
      lastInteractionIso: new Date(Date.now() - 200 * DAY_MS).toISOString(),
    });
    const start = performance.now();
    const gaps = await service.analyze(CONTACT_ID);
    const elapsed = performance.now() - start;
    expect(Array.isArray(gaps)).toBe(true);
    expect(elapsed).toBeLessThan(300);
  });
});
