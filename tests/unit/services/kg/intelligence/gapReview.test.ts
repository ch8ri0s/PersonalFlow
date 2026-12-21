// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.5 — the "What to Fix" review list (`gapReview.ts`) over a minimal
 * real-SQLite schema: every AC1 ordering key and its tie-break, relationship
 * strength absent today (AC2), suppression (AC3), the `missing_linkedin`
 * display rule (AC4), paging (AC5) and the failure envelope. Parity with
 * per-contact `gapAnalysis` on a migrated database lives in
 * `tests/integration/kg/gapReview.test.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Epic 49 rules with the AD-31 list inactive: the LinkedIn gap is reported
// while LinkedIn is visible. Story 89.6 hides it while LinkedIn is hidden.
vi.mock('../../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { InsightsService } from '../../../../../src/services/kg/intelligence/InsightsService';
import {
  computeGapReview,
  getRelationshipStrengthCapability,
} from '../../../../../src/services/kg/intelligence/gapReview';
import { GapRollupRepository } from '../../../../../src/repositories/GapRollupRepository';
import { GapDispositionRepository } from '../../../../../src/repositories/GapDispositionRepository';
import { MS_PER_DAY } from '../../../../../src/services/kg/integrations/recencyConstants';
import type { GapReviewPage } from '../../../../../src/services/kg/IntelligenceService.types';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
  type GapRollupSeeder,
} from '../../../../helpers/gapRollupTestDb';
import {
  resetHiddenSources,
  setHiddenSources,
} from '../../../../helpers/hiddenSourcesMock';

beforeEach(() => setHiddenSources([]));
afterEach(() => resetHiddenSources());

const NOW = Date.parse('2026-10-15T12:00:00.000Z');

function isoDaysAgo(days: number): string {
  return new Date(NOW - days * MS_PER_DAY).toISOString();
}

describe('gapReview (Story 49.5)', () => {
  let rawDb: Database.Database;
  let seed: GapRollupSeeder;
  let service: InsightsService;
  let relationSeq = 0;
  let observationSeq = 0;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    seed = gapRollupSeeder(rawDb);
    seed.entity('acme', 'Company');
    service = new InsightsService(
      gapRollupDbAccess(rawDb),
      { getEntity: vi.fn() },
      null,
      { getEntityRelations: vi.fn() }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    rawDb.close();
  });

  const COMPLETE = {
    email: 'a@x.test',
    phone: '+41 79 000 00 00',
    linkedin_url: 'https://linkedin.com/in/a',
    job_title: 'Engineer',
  };

  /**
   * A contact with no gap except the ones `omit` removes: linked to a
   * company (not an orphan, no company gap) and recently contacted.
   */
  function contact(
    id: string,
    {
      omit = [] as (keyof typeof COMPLETE)[],
      extra = {} as Record<string, unknown>,
      lastInteractionAt = isoDaysAgo(5) as string | null,
      createdAt = isoDaysAgo(10),
      linked = true,
      name = null as string | null,
    } = {}
  ): string {
    const properties: Record<string, unknown> = { ...COMPLETE, ...extra };
    for (const key of omit) delete properties[key];
    seed.entity(id, 'Contact', {
      name,
      properties,
      createdAt,
      lastInteractionAt,
    });
    if (linked) {
      relationSeq += 1;
      seed.relation(`rel-${relationSeq}`, id, 'acme', 'works_at');
    }
    return id;
  }

  function dispose(
    entityId: string,
    gapType: string,
    action: 'dismiss' | 'snooze',
    snoozeUntil?: string
  ): void {
    observationSeq += 1;
    rawDb
      .prepare(
        `INSERT INTO observations
           (id, entity_id, observed_at, observer_type, observation_type, data, created_at)
         VALUES (?, ?, ?, 'user', 'gap_disposition', ?, ?)`
      )
      .run(
        `obs-${observationSeq}`,
        entityId,
        isoDaysAgo(1),
        JSON.stringify({
          properties: {
            gap_type: gapType,
            action,
            ...(snoozeUntil && { snooze_until: snoozeUntil }),
          },
        }),
        isoDaysAgo(1)
      );
  }

  async function review(options = {}): Promise<GapReviewPage> {
    const result = await service.gapReview(options);
    expect(result.success, result.error).toBe(true);
    return result.data!;
  }

  const ids = (page: GapReviewPage) => page.items.map((i) => i.entity_id);

  it('returns an empty first page on a base with no open gaps', async () => {
    contact('complete');

    expect(await review()).toEqual({
      items: [],
      total_contacts: 0,
      page: 1,
      page_size: 50,
    });
  });

  it('orders contacts by their highest gap severity first (AC1.1)', async () => {
    contact('low', { omit: ['phone'] });
    contact('medium', { lastInteractionAt: isoDaysAgo(200) });
    contact('high', { omit: ['email'] });

    const page = await review();

    expect(ids(page)).toEqual(['high', 'medium', 'low']);
    expect(page.items.map((i) => i.gaps.map((g) => g.gap_type))).toEqual([
      ['missing_email'],
      ['stale_interaction'],
      ['missing_phone'],
    ]);
  });

  it('puts more open gaps first within a severity (AC1.2)', async () => {
    contact('one', { omit: ['email'] });
    contact('three', { omit: ['email', 'phone', 'linkedin_url'] });
    contact('two', { omit: ['email', 'phone'] });

    expect(ids(await review())).toEqual(['three', 'two', 'one']);
  });

  it('breaks ties by last_interaction_at, most recent first, nulls last, then by entity_id (AC1.3, AC1.4)', async () => {
    contact('z-null', { omit: ['email'], lastInteractionAt: null });
    contact('a-null', { omit: ['email'], lastInteractionAt: null });
    contact('older', { omit: ['email'], lastInteractionAt: isoDaysAgo(30) });
    contact('recent', { omit: ['email'], lastInteractionAt: isoDaysAgo(2) });
    contact('b-same', { omit: ['email'], lastInteractionAt: isoDaysAgo(9) });
    contact('a-same', { omit: ['email'], lastInteractionAt: isoDaysAgo(9) });

    expect(ids(await review())).toEqual([
      'recent',
      'a-same',
      'b-same',
      'older',
      'a-null',
      'z-null',
    ]);
  });

  it('keeps gaps within a contact in gapAnalysis order and groups orphan field gaps with it', async () => {
    contact('orphan', {
      omit: ['email', 'phone'],
      linked: false,
      createdAt: isoDaysAgo(10),
    });

    const [item] = (await review()).items;

    expect(item.gaps.map((g) => g.gap_type)).toEqual([
      'orphan',
      'missing_email',
      'missing_company_relation',
      'missing_phone',
    ]);
    expect(item.gaps.every((g) => g.entity_id === 'orphan')).toBe(true);
  });

  it('leaves out dismissed and unexpired snoozed gaps, and a contact whose gaps are all hidden (AC3)', async () => {
    contact('dismissed', { omit: ['email'] });
    dispose('dismissed', 'missing_email', 'dismiss');
    contact('snoozed', { omit: ['email'] });
    dispose('snoozed', 'missing_email', 'snooze', isoDaysAgo(-30));
    contact('expired', { omit: ['email'] });
    dispose('expired', 'missing_email', 'snooze', isoDaysAgo(1));
    contact('partly', { omit: ['email', 'phone'] });
    dispose('partly', 'missing_phone', 'dismiss');

    const page = await review();

    expect(ids(page)).toEqual(['expired', 'partly']);
    expect(page.items[1].gaps.map((g) => g.gap_type)).toEqual([
      'missing_email',
    ]);
    expect(page.items.flatMap((i) => i.gaps)).not.toContainEqual(
      expect.objectContaining({ disposition: expect.anything() })
    );
  });

  it('lists missing_linkedin only with a role or a typed company, and never counts a filtered one (AC4)', async () => {
    contact('li-only-no-role', { omit: ['linkedin_url', 'job_title'] });
    contact('li-role', { omit: ['linkedin_url'] });
    contact('li-title', {
      omit: ['linkedin_url', 'job_title'],
      extra: { title: 'CTO' },
    });
    contact('li-company', {
      omit: ['linkedin_url', 'job_title'],
      extra: { company_name: 'Acme' },
    });
    // Two gaps, one of them filtered: counts as one open gap.
    contact('b-email-li-filtered', {
      omit: ['email', 'linkedin_url', 'job_title'],
      lastInteractionAt: isoDaysAgo(1),
    });
    contact('a-email-phone', { omit: ['email', 'phone'] });

    const page = await review();

    expect(ids(page)).toEqual([
      'a-email-phone',
      'b-email-li-filtered',
      'li-company',
      'li-role',
      'li-title',
    ]);
    expect(page.items[1].gaps.map((g) => g.gap_type)).toEqual([
      'missing_email',
    ]);
    expect(page.total_contacts).toBe(5);
  });

  it('leaves excluded gap types out of items, total_contacts and paging (Story 89.4)', async () => {
    contact('li-role', { omit: ['linkedin_url'] });
    contact('email-li-role', {
      omit: ['email', 'linkedin_url'],
      lastInteractionAt: isoDaysAgo(1),
    });
    contact('phone', { omit: ['phone'] });

    // Without the option, list inactive: every gap type is listed.
    const inApp = await review();
    expect(ids(inApp)).toEqual(['email-li-role', 'li-role', 'phone']);
    expect(inApp.total_contacts).toBe(3);

    const agent = await review({
      exclude_gap_types: ['missing_linkedin'],
      page_size: 1,
    });
    expect(ids(agent)).toEqual(['email-li-role']);
    expect(agent.items[0].gaps.map((g) => g.gap_type)).toEqual([
      'missing_email',
    ]);
    // `li-role`'s only gap is excluded: not listed, not counted.
    expect(agent.total_contacts).toBe(2);
    const second = await review({
      exclude_gap_types: ['missing_linkedin'],
      page: 2,
      page_size: 1,
    });
    expect(ids(second)).toEqual(['phone']);
  });

  it('never lists a gap tied to a hidden source in the app (AD-31, Story 89.6)', async () => {
    setHiddenSources(['linkedin']);
    contact('li-role', { omit: ['linkedin_url'] });
    contact('email-li-role', {
      omit: ['email', 'linkedin_url'],
      lastInteractionAt: isoDaysAgo(1),
    });

    const inApp = await review();
    expect(ids(inApp)).toEqual(['email-li-role']);
    expect(inApp.items[0].gaps.map((g) => g.gap_type)).toEqual([
      'missing_email',
    ]);
    expect(inApp.total_contacts).toBe(1);
  });

  it('pages 50 contacts at a time, stable and without overlap (AC5)', async () => {
    for (let i = 0; i < 120; i++) {
      contact(`c-${String(i).padStart(3, '0')}`, { omit: ['email'] });
    }

    const pages = [
      await review({ page: 1 }),
      await review({ page: 2 }),
      await review({ page: 3 }),
    ];

    expect(pages.map((p) => p.items.length)).toEqual([50, 50, 20]);
    expect(pages.every((p) => p.total_contacts === 120)).toBe(true);
    expect(pages.every((p) => p.page_size === 50)).toBe(true);
    const all = pages.flatMap(ids);
    expect(new Set(all).size).toBe(120);
    expect(all).toEqual([...all].sort());
    expect(ids(await review({ page: 2 }))).toEqual(ids(pages[1]));

    const past = await review({ page: 4 });
    expect(past.items).toEqual([]);
    expect(past.total_contacts).toBe(120);

    expect((await review({ page: 2, page_size: 100 })).items).toHaveLength(20);
  });

  it.each([
    [{ page: 0 }],
    [{ page: 1.5 }],
    [{ page: 100_001 }],
    [{ page_size: 0 }],
    [{ page_size: 101 }],
    [{ focus_entity_ids: Array.from({ length: 51 }, (_, i) => `c-${i}`) }],
  ])('fails on invalid paging %j', async (options) => {
    const result = await service.gapReview(options);

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });

  it('recomputes focused contacts wherever they sit, null once they have no listed gap (AC7)', async () => {
    contact('on-page-1', { omit: ['email'] });
    contact('on-page-2', { omit: ['phone'] });
    contact('fixed');

    const second = await review({
      page_size: 1,
      focus_entity_ids: ['on-page-2', 'fixed'],
    });
    expect(ids(second)).toEqual(['on-page-1']);
    expect(second.focus).toEqual([
      {
        entity_id: 'on-page-2',
        item: expect.objectContaining({
          gaps: [expect.objectContaining({ gap_type: 'missing_phone' })],
        }),
      },
      { entity_id: 'fixed', item: null },
    ]);
    expect((await review()).focus).toBeUndefined();
  });

  it('accepts the largest page and page size the schema allows', async () => {
    contact('c', { omit: ['email'] });

    const last = await review({ page: 100_000, page_size: 100 });

    expect(last.items).toEqual([]);
    expect(last.total_contacts).toBe(1);
  });

  it('fails rather than returning an empty list when a query fails', async () => {
    contact('high', { omit: ['email'] });
    rawDb.exec('DROP TABLE relations');

    const result = await service.gapReview();

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });

  it('returns the display name from display_name, then name, then first and last name, then the first email', async () => {
    contact('d-display', {
      omit: ['email'],
      name: 'Row Name',
      extra: { display_name: ' Shown ', first_name: 'First' },
    });
    contact('d-name', { omit: ['email'], name: 'Row Name' });
    contact('d-parts', {
      omit: ['email'],
      extra: { first_name: 'Ada', last_name: 'Lovelace' },
    });
    contact('d-none', { omit: ['email'], extra: { first_name: '  ' } });
    contact('d-email', { omit: ['phone'] });
    contact('d-emails', {
      omit: ['email', 'phone'],
      extra: { emails: [{ address: 'first@x.test' }] },
    });

    const names = Object.fromEntries(
      (await review()).items.map((i) => [i.entity_id, i.display_name])
    );

    expect(names).toEqual({
      'd-display': 'Shown',
      'd-name': 'Row Name',
      'd-parts': 'Ada Lovelace',
      'd-none': null,
      'd-email': 'a@x.test',
      'd-emails': 'first@x.test',
    });
  });

  it('returns last_interaction_at as stored', async () => {
    contact('c', { omit: ['email'], lastInteractionAt: '2026-10-10 08:00:00' });

    const [item] = (await review()).items;

    expect(item.last_interaction_at).toBe('2026-10-10 08:00:00');
  });

  describe('relationship strength (AC2)', () => {
    it('reports no strength capability today', () => {
      expect(getRelationshipStrengthCapability()).toBeNull();
    });

    it('slots a detected strength right after severity, nulls last', () => {
      contact('weak-many', { omit: ['email', 'phone'] });
      contact('strong-one', { omit: ['email'] });
      contact('none-many', { omit: ['email', 'phone', 'linkedin_url'] });
      contact('strong-low', { omit: ['phone'] });
      const db = gapRollupDbAccess(rawDb);
      const scores: Record<string, number> = {
        'weak-many': 0.1,
        'strong-one': 0.9,
        'strong-low': 1,
      };

      const page = computeGapReview(
        new GapRollupRepository(db),
        new GapDispositionRepository(db),
        {
          now: NOW,
          strength: { strengthOf: (id) => scores[id] ?? null },
        }
      );

      expect(page.items.map((i) => i.entity_id)).toEqual([
        'strong-one',
        'weak-many',
        'none-many',
        'strong-low',
      ]);
    });
  });
});
