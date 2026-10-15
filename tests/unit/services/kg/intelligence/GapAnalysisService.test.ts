import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GapAnalysisService } from '../../../../../src/services/kg/intelligence/GapAnalysisService';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../../../../../src/services/kg/integrations/recencyConstants';

/**
 * Story 49.1 — deterministic per-contact gap analysis.
 * Tasks 4.1–4.6: positive+negative per gap type, dual-representation (AC2),
 * determinism (AC9), recency boundary (AC6), perf (AC10), guards (AC11).
 * 2026-10-14 code review: recency reads `entities.last_interaction_at` plus
 * notes (D1), a never-contacted contact gets a grace window (D2), only a
 * current `works_at` counts as a company link (D3), `days_since` (D4).
 */
describe('GapAnalysisService (Epic 49)', () => {
  const CONTACT_ID = 'gap-contact-1';

  let service: GapAnalysisService;
  let mockEntityService: any;
  let mockRelationshipService: any;

  function isoDaysAgo(days: number): string {
    return new Date(Date.now() - days * MS_PER_DAY).toISOString();
  }

  /** A contact added a year ago, so the D2 grace window never hides a gap. */
  function makeContact(
    properties: Record<string, any> = {},
    overrides: Record<string, any> = {}
  ): any {
    return {
      id: CONTACT_ID,
      type: 'Contact',
      properties,
      last_interaction_at: null,
      created_at: isoDaysAgo(365),
      updated_at: isoDaysAgo(365),
      ...overrides,
    };
  }

  function rel(
    relation_type: string,
    to_entity_id = 'target-1',
    extra: Record<string, any> = {}
  ): any {
    return {
      relation_type,
      from_entity_id: CONTACT_ID,
      to_entity_id,
      properties: {},
      is_current: true,
      created_at: new Date(Date.now() - 365 * MS_PER_DAY),
      ...extra,
    };
  }

  function setup({
    entity = makeContact(),
    relations = [],
  }: {
    entity?: any;
    relations?: any[];
  } = {}): void {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: entity,
    });
    mockRelationshipService.getEntityRelations.mockResolvedValue({
      success: true,
      data: relations,
    });
  }

  async function gapTypesFor(
    opts: Parameters<typeof setup>[0]
  ): Promise<string[]> {
    setup(opts);
    const gaps = await service.analyze(CONTACT_ID);
    return gaps.map((g) => g.gap_type);
  }

  async function staleGapFor(opts: Parameters<typeof setup>[0]) {
    setup(opts);
    const gaps = await service.analyze(CONTACT_ID);
    return gaps.find((g) => g.gap_type === 'stale_interaction');
  }

  beforeEach(() => {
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

  // ---- missing_phone (AC3) ----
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

  it('does NOT emit missing_phone when a has_phone relation exists (no property)', async () => {
    // Apple Contacts stores phones only as has_phone relations.
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1'), rel('has_phone', 'p-1')],
    });
    expect(types).not.toContain('missing_phone');
  });

  // ---- missing_linkedin (AC5) ----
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

  it('emits neither company gap when a current works_at relation exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ job_title: 'Engineer' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

  it('emits missing_company_relation for a typed company name with no works_at relation', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

  it('emits missing_company_relation for a company_id property with no works_at relation', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company_id: 'co-9' }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).toContain('missing_company_relation');
  });

  it('treats a works_at with an end_date as a past job, not a company link', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ job_title: 'Engineer' }),
      relations: [
        rel('works_at', 'co-old', { properties: { end_date: '2024-06' } }),
      ],
    });
    expect(types).toContain('missing_company_relation');
  });

  it('treats a works_at marked is_current:false as a past job', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [
        rel('works_at', 'co-old', { properties: { is_current: false } }),
      ],
    });
    expect(types).toContain('incomplete_role');
  });

  // ---- stale_interaction (AC6; D1 source, D2 grace, D4 days_since) ----
  it('emits stale_interaction with days-since when last_interaction_at is old', async () => {
    const stale = await staleGapFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(120) }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(stale).toBeDefined();
    expect(stale!.description).toContain('120');
    expect(stale!.days_since).toBe(120);
  });

  it('does NOT emit stale_interaction when last_interaction_at is recent (email or calendar)', async () => {
    const types = await gapTypesFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(10) }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('counts a recent note (has_note) as an interaction', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [
        rel('works_at', 'co-1'),
        rel('has_note', 'n-1', {
          created_at: new Date(Date.now() - 5 * MS_PER_DAY),
        }),
      ],
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('takes the later of last_interaction_at and the newest note', async () => {
    const stale = await staleGapFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(200) }
      ),
      relations: [
        rel('works_at', 'co-1'),
        rel('has_note', 'n-old', {
          created_at: new Date(Date.now() - 300 * MS_PER_DAY),
        }),
        rel('has_note', 'n-new', {
          created_at: new Date(Date.now() - 120 * MS_PER_DAY),
        }),
      ],
    });
    expect(stale!.days_since).toBe(120);
  });

  it('does not let a meeting sync time (participated_in created_at) reset recency', async () => {
    const stale = await staleGapFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(200) }
      ),
      relations: [
        rel('works_at', 'co-1'),
        rel('participated_in', 'm-1', {
          created_at: new Date(Date.now() - 2 * MS_PER_DAY),
        }),
      ],
    });
    expect(stale!.days_since).toBe(200);
  });

  it('treats an upcoming interaction (future timestamp) as fresh', async () => {
    const types = await gapTypesFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        {
          last_interaction_at: new Date(
            Date.now() + 3 * MS_PER_DAY
          ).toISOString(),
        }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('reuses the 90-day boundary: 91 days is stale, 90 and 89 days are not', async () => {
    expect(RECENCY_HALF_LIFE_DAYS).toBe(90);
    const typesAt = (days: number) =>
      gapTypesFor({
        entity: makeContact(
          { company: 'Acme', email: 'a@b.com' },
          { last_interaction_at: isoDaysAgo(days) }
        ),
        relations: [rel('works_at', 'co-1')],
      });
    expect(await typesAt(91)).toContain('stale_interaction');
    expect(await typesAt(90)).not.toContain('stale_interaction');
    expect(await typesAt(89)).not.toContain('stale_interaction');
  });

  it('emits stale_interaction (days_since null) for a contact never contacted since it was added long ago', async () => {
    const stale = await staleGapFor({
      entity: makeContact({ company: 'Acme' }, { created_at: isoDaysAgo(200) }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(stale).toBeDefined();
    expect(stale!.days_since).toBeNull();
  });

  it('does NOT emit stale_interaction for a never-contacted contact added within the window', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }, { created_at: isoDaysAgo(10) }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('honors a staleness_days option override', async () => {
    const fiftyDaysAgo = {
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(50) }
      ),
      relations: [rel('works_at', 'co-1')],
    };
    setup(fiftyDaysAgo);
    const tight = await service.analyze(CONTACT_ID, { staleness_days: 30 });
    expect(tight.map((g) => g.gap_type)).toContain('stale_interaction');

    setup(fiftyDaysAgo);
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
      relations: [{ ...rel('has_email', 'e-1'), is_current: false }],
    });
    expect(types).toContain('orphan');
  });

  // ---- guards (AC11) and lookup failures ----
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

  it('throws instead of reporting gaps when the relations lookup fails', async () => {
    setup({ entity: makeContact({ job_title: 'Engineer' }) });
    mockRelationshipService.getEntityRelations.mockResolvedValue({
      success: false,
      error: 'SQLITE_BUSY',
    });
    await expect(service.analyze(CONTACT_ID)).rejects.toThrow('SQLITE_BUSY');
  });

  it('throws instead of reporting no gaps when the entity lookup fails', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: false,
      error: 'SQLITE_BUSY',
    });
    await expect(service.analyze(CONTACT_ID)).rejects.toThrow('SQLITE_BUSY');
  });

  // ---- shape / determinism (AC1, AC5, AC8, AC9) ----
  it('emits snake_case GapSignal with entity_id, confidence 1.0 and days_since', async () => {
    setup({ entity: makeContact({}), relations: [] });
    const gaps = await service.analyze(CONTACT_ID);
    const orphan = gaps.find((g) => g.gap_type === 'orphan');
    expect(orphan).toEqual({
      entity_id: CONTACT_ID,
      gap_type: 'orphan',
      severity: 'high',
      description: expect.any(String),
      recommended_action: expect.any(String),
      confidence: 1,
      days_since: null,
    });
  });

  it('returns gaps sorted by severity (high → low)', async () => {
    // A bare contact (no relations, no props) emits high + medium + low gaps.
    setup({ entity: makeContact({}), relations: [] });
    const gaps = await service.analyze(CONTACT_ID);
    const rank = { high: 0, medium: 1, low: 2 } as const;
    const ranks = gaps.map((g) => rank[g.severity]);
    const sorted = [...ranks].sort((a, b) => a - b);
    expect(ranks).toEqual(sorted);
    expect(gaps[0].severity).toBe('high'); // missing_email / orphan
  });

  it('holds no reference beyond the entity and relationship services (no AI path, AC9)', () => {
    expect(Object.values(service)).toEqual([
      mockEntityService,
      mockRelationshipService,
    ]);
  });

  it('is deterministic: two evaluations of the same graph state are identical', async () => {
    setup({
      entity: makeContact(
        { job_title: 'Engineer' },
        { last_interaction_at: isoDaysAgo(150) }
      ),
      relations: [rel('has_email', 'e-1')],
    });
    const first = await service.analyze(CONTACT_ID);
    const second = await service.analyze(CONTACT_ID);
    expect(second).toEqual(first);
    expect(mockEntityService.getEntity).toHaveBeenCalledWith(CONTACT_ID);
    expect(mockRelationshipService.getEntityRelations).toHaveBeenCalledWith(
      CONTACT_ID,
      'both'
    );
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

  // ---- performance (AC10) — mocked; the seeded-DB assertion is deferred ----
  it('completes in under 300ms for a contact with a large relation set', async () => {
    const relations = Array.from({ length: 10000 }, (_, i) =>
      rel('participated_in', `m-${i}`)
    );
    setup({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(200) }
      ),
      relations,
    });
    const start = performance.now();
    const gaps = await service.analyze(CONTACT_ID);
    const elapsed = performance.now() - start;
    expect(gaps.map((g) => g.gap_type)).toContain('stale_interaction');
    expect(elapsed).toBeLessThan(300);
  });
});
