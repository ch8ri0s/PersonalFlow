import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Epic 49 rules with the AD-31 list inactive: the LinkedIn gap is reported
// while LinkedIn is visible. Story 89.6 hides it while LinkedIn is hidden.
vi.mock('../../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);
import { GapAnalysisService } from '../../../../../src/services/kg/intelligence/GapAnalysisService';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../../../../../src/services/kg/integrations/recencyConstants';
import {
  resetHiddenSources,
  setHiddenSources,
} from '../../../../helpers/hiddenSourcesMock';

beforeEach(() => setHiddenSources([]));
afterEach(() => resetHiddenSources());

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

  /**
   * `notes` maps a Note id to its own `created_at`; `getEntity` serves the
   * contact for CONTACT_ID, a Note for a listed id, and null otherwise.
   */
  function setup({
    entity = makeContact(),
    relations = [],
    notes = {},
  }: {
    entity?: any;
    relations?: any[];
    notes?: Record<string, string>;
  } = {}): void {
    mockEntityService.getEntity.mockImplementation(async (id: string) => {
      if (id === entity?.id) return { success: true, data: entity };
      if (id in notes) {
        return {
          success: true,
          data: { id, type: 'Note', properties: {}, created_at: notes[id] },
        };
      }
      return { success: true, data: null };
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

  it('never emits missing_linkedin while LinkedIn is hidden (AD-31, Story 89.6)', async () => {
    setHiddenSources(['linkedin']);
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_linkedin');
    expect(types).toContain('missing_email');
  });

  it('does NOT emit missing_linkedin when a LinkedIn has_social_profile relation exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [
        rel('works_at', 'co-1'),
        rel('has_social_profile', 's-1', {
          properties: { platform: 'LinkedIn' },
        }),
      ],
    });
    expect(types).not.toContain('missing_linkedin');
  });

  it('still emits missing_linkedin when the only social profile is not LinkedIn', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme' }),
      relations: [
        rel('works_at', 'co-1'),
        rel('has_social_profile', 's-1', {
          properties: { platform: 'github', url: 'https://github.com/x' },
        }),
      ],
    });
    expect(types).toContain('missing_linkedin');
  });

  // ---- blank values are absence, not data ----
  it.each([
    ['a whitespace-only email', { email: '   ' }],
    ['an emails[] of blank strings', { emails: [''] }],
    ['an emails[] of blank entries', { emails: [{ address: ' ' }] }],
  ])('emits missing_email for %s', async (_label, props) => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', ...props }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_email');
  });

  it('emits missing_phone for phones: [null] and a blank phone', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', phones: [null], phone: ' ' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_phone');
  });

  it('emits missing_linkedin for a blank linkedin_url', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', linkedin_url: '' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).toContain('missing_linkedin');
  });

  it('does NOT emit missing_linkedin when linkedin_url property exists', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company: 'Acme', linkedin_url: 'https://li/in/x' }),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('missing_linkedin');
  });

  // ---- missing_company_relation vs incomplete_role (AC4, mutually exclusive) ----
  it('treats a typed company_name as company details (missing_company_relation, not incomplete_role)', async () => {
    const types = await gapTypesFor({
      entity: makeContact({ company_name: 'Acme', email: 'a@b.com' }),
      relations: [rel('has_email', 'e-1')],
    });
    expect(types).toContain('missing_company_relation');
    expect(types).not.toContain('incomplete_role');
  });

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
      relations: [rel('works_at', 'co-1'), rel('has_note', 'n-1')],
      notes: { 'n-1': isoDaysAgo(5) },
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
        rel('has_note', 'n-old'),
        rel('has_note', 'n-new'),
      ],
      notes: { 'n-old': isoDaysAgo(300), 'n-new': isoDaysAgo(120) },
    });
    expect(stale!.days_since).toBe(120);
  });

  it('dates a note by the Note entity, not by a relation a merge re-created', async () => {
    const stale = await staleGapFor({
      entity: makeContact({ company: 'Acme', email: 'a@b.com' }),
      relations: [
        rel('works_at', 'co-1'),
        // A merge re-creates the relation today; the note itself is old.
        rel('has_note', 'n-1', { created_at: new Date() }),
      ],
      notes: { 'n-1': isoDaysAgo(200) },
    });
    expect(stale!.days_since).toBe(200);
  });

  it('ignores a note whose Note entity is gone', async () => {
    const stale = await staleGapFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(150) }
      ),
      relations: [rel('works_at', 'co-1'), rel('has_note', 'n-deleted')],
    });
    expect(stale!.days_since).toBe(150);
  });

  it('throws when a note lookup fails', async () => {
    setup({
      entity: makeContact({ company: 'Acme' }),
      relations: [rel('has_note', 'n-1')],
    });
    const contact = makeContact({ company: 'Acme' });
    mockEntityService.getEntity.mockImplementation(async (id: string) =>
      id === CONTACT_ID
        ? { success: true, data: contact }
        : { success: false, error: 'SQLITE_BUSY' }
    );
    await expect(service.analyze(CONTACT_ID)).rejects.toThrow('SQLITE_BUSY');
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

  it('ignores a timestamp more than one window in the future (corrupt or clock skew)', async () => {
    const stale = await staleGapFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        {
          last_interaction_at: new Date(
            Date.now() + 400 * MS_PER_DAY
          ).toISOString(),
        }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    // The far-future value is discarded, so the contact is "never contacted".
    expect(stale).toBeDefined();
    expect(stale!.days_since).toBeNull();
  });

  it('reads a zone-less SQLite timestamp as UTC, whatever the local zone', async () => {
    // Under UTC-11 a local-time parse would place the moment 11 hours later
    // (90.6 days → not stale); the UTC parse gives 91 days.
    const previousTz = process.env.TZ;
    process.env.TZ = 'Pacific/Pago_Pago';
    try {
      const sqlite = isoDaysAgo(91.1)
        .replace('T', ' ')
        .replace(/\.\d+Z$/, '');
      const stale = await staleGapFor({
        entity: makeContact(
          { company: 'Acme', email: 'a@b.com' },
          { last_interaction_at: sqlite }
        ),
        relations: [rel('works_at', 'co-1')],
      });
      expect(stale!.days_since).toBe(91);
    } finally {
      if (previousTz === undefined) delete process.env.TZ;
      else process.env.TZ = previousTz;
    }
  });

  it('prefers a fresher contact_interactions row over a cached last_interaction_at', async () => {
    const reader = {
      getLatestInteraction: vi.fn().mockReturnValue({
        occurred_at: isoDaysAgo(3),
        interaction_type: 'email',
        source: 'gmail',
      }),
    };
    service = new GapAnalysisService(
      mockEntityService,
      mockRelationshipService,
      reader
    );
    const types = await gapTypesFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { last_interaction_at: isoDaysAgo(200) } // stale cached copy
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('stale_interaction');
    expect(reader.getLatestInteraction).toHaveBeenCalledWith(
      CONTACT_ID,
      expect.any(String)
    );
    // Bounded at the future horizon, one staleness window ahead.
    const [, notAfter] = reader.getLatestInteraction.mock.calls[0];
    expect(
      Math.abs(Date.parse(notAfter) - (Date.now() + 90 * 86_400_000))
    ).toBeLessThan(5_000);
  });

  it('claims no staleness for a never-contacted contact with no usable created_at', async () => {
    const types = await gapTypesFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { created_at: 'not-a-date' }
      ),
      relations: [rel('works_at', 'co-1')],
    });
    expect(types).not.toContain('stale_interaction');
  });

  it('uses whole days for a never-contacted contact too: 90.5 days old is not stale', async () => {
    const created = new Date(Date.now() - 90.5 * MS_PER_DAY).toISOString();
    const types = await gapTypesFor({
      entity: makeContact(
        { company: 'Acme', email: 'a@b.com' },
        { created_at: created }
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

  it('treats the "I know them" marker as no relation (orphan, Story 95.3)', async () => {
    setup({
      relations: [
        rel('knows', CONTACT_ID, { from_entity_id: 'me' }),
        rel('knows', CONTACT_ID, { from_entity_id: 'friend' }),
      ],
    });
    const getEntity = mockEntityService.getEntity.getMockImplementation();
    mockEntityService.getEntity.mockImplementation(async (id: string) =>
      id === 'me'
        ? { success: true, data: { id, type: 'User', properties: {} } }
        : getEntity(id)
    );
    // An incoming knows from a non-User still counts as a relation.
    expect(
      (await service.analyze(CONTACT_ID)).map((g) => g.gap_type)
    ).not.toContain('orphan');

    mockRelationshipService.getEntityRelations.mockResolvedValue({
      success: true,
      data: [rel('knows', CONTACT_ID, { from_entity_id: 'me' })],
    });
    expect(
      (await service.analyze(CONTACT_ID)).map((g) => g.gap_type)
    ).toContain('orphan');
  });

  it('treats a not-current relation as absent (orphan)', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [{ ...rel('has_email', 'e-1'), is_current: false }],
    });
    expect(types).toContain('orphan');
  });

  // ---- guards (AC11) and lookup failures ----
  it('rejects a non-contact entity instead of reporting "no gaps", and does not query relations', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: { id: 'co-1', type: 'Company', properties: {} },
    });
    await expect(service.analyze('co-1')).rejects.toThrow(
      'gapAnalysis applies to contacts only'
    );
    expect(mockRelationshipService.getEntityRelations).not.toHaveBeenCalled();
  });

  it('rejects an unknown or soft-deleted id instead of reporting "no gaps"', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: null,
    });
    await expect(service.analyze('missing-id')).rejects.toThrow(
      'entity missing-id not found'
    );
  });

  it.each([Number.NaN, -5, 0, Number.POSITIVE_INFINITY, '30' as any])(
    'rejects staleness_days = %s before any lookup',
    async (bad) => {
      await expect(
        service.analyze(CONTACT_ID, { staleness_days: bad })
      ).rejects.toThrow('staleness_days must be a positive, finite number');
      expect(mockEntityService.getEntity).not.toHaveBeenCalled();
    }
  );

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

  it('breaks severity ties in a fixed gap_type order', async () => {
    setup({ entity: makeContact({}), relations: [] });
    const gaps = await service.analyze(CONTACT_ID);
    expect(gaps.map((g) => g.gap_type)).toEqual([
      'orphan',
      'missing_email',
      'incomplete_role',
      'stale_interaction',
      'missing_phone',
      'missing_linkedin',
    ]);
  });

  it('does NOT emit orphan when the contact has only incoming relations', async () => {
    const types = await gapTypesFor({
      entity: makeContact({}),
      relations: [
        rel('knows', CONTACT_ID, { from_entity_id: 'other-contact' }),
      ],
    });
    expect(types).not.toContain('orphan');
  });

  it('holds no reference beyond the entity and relationship services (no AI path, AC9)', () => {
    expect(Object.values(service)).toEqual([
      mockEntityService,
      mockRelationshipService,
      undefined,
      undefined,
    ]);
  });

  it('holds only the interaction reader as an extra dependency when one is wired', () => {
    const reader = { getLatestInteraction: vi.fn() };
    const wired = new GapAnalysisService(
      mockEntityService,
      mockRelationshipService,
      reader
    );
    expect(Object.values(wired)).toEqual([
      mockEntityService,
      mockRelationshipService,
      reader,
      undefined,
    ]);
  });

  it('holds only the disposition reader as a further dependency when one is wired (Story 49.4)', () => {
    const reader = { getLatestInteraction: vi.fn() };
    const dispositions = {
      getDispositions: vi.fn(),
      getMergeAncestors: vi.fn(),
      getRelationWriteEvidence: vi.fn(),
    };
    const wired = new GapAnalysisService(
      mockEntityService,
      mockRelationshipService,
      reader,
      dispositions
    );
    expect(Object.values(wired)).toEqual([
      mockEntityService,
      mockRelationshipService,
      reader,
      dispositions,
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
