// SPDX-License-Identifier: EUPL-1.2
/**
 * InsightsService.gapRollup (Epic 49, Story 49.2) over a minimal real-SQLite
 * schema: grouping rows per contact, the recency candidates, the one-clock
 * horizon and the failure envelope. Full parity with `gapAnalysis` on a
 * migrated database lives in `tests/integration/kg/gapRollupParity.test.ts`.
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
import { MS_PER_DAY } from '../../../../../src/services/kg/integrations/recencyConstants';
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

describe('InsightsService.gapRollup', () => {
  let rawDb: Database.Database;
  let seed: GapRollupSeeder;
  let service: InsightsService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    seed = gapRollupSeeder(rawDb);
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

  async function counts() {
    const result = await service.gapRollup();
    expect(result.success).toBe(true);
    return result.data!.counts;
  }

  it('reports every gap type at zero on an empty base', async () => {
    const result = await service.gapRollup();
    expect(result).toMatchObject({ success: true });
    expect(result.data).toEqual({
      counts: {
        orphan: { total: 0, open: 0 },
        missing_email: { total: 0, open: 0 },
        missing_company_relation: { total: 0, open: 0 },
        incomplete_role: { total: 0, open: 0 },
        stale_interaction: { total: 0, open: 0 },
        missing_phone: { total: 0, open: 0 },
        missing_linkedin: { total: 0, open: 0 },
      },
    });
  });

  it('counts a bare contact under every gap type but missing_company_relation', async () => {
    seed.entity('c-1', 'Contact', { createdAt: isoDaysAgo(365) });

    const { missing_company_relation, ...rest } = await counts();
    // Mutually exclusive with incomplete_role: no role, no typed company.
    expect(missing_company_relation).toEqual({ total: 0, open: 0 });
    for (const count of Object.values(rest)) {
      expect(count).toEqual({ total: 1, open: 1 });
    }
  });

  it('counts a gap tied to a hidden source as zero (AD-31, Story 89.6)', async () => {
    setHiddenSources(['linkedin']);
    seed.entity('c-1', 'Contact', { createdAt: isoDaysAgo(365) });

    const c = await counts();
    expect(c.missing_linkedin).toEqual({ total: 0, open: 0 });
    expect(c.missing_email).toEqual({ total: 1, open: 1 });
  });

  it('reads presence from each contact own outgoing relations and properties', async () => {
    seed.entity('c-full', 'Contact', {
      properties: { email: 'a@x.test', phone: '+41 79' },
      lastInteractionAt: isoDaysAgo(1),
    });
    seed.entity('c-bare', 'Contact', { createdAt: isoDaysAgo(365) });
    seed.entity('co-1', 'Company');
    seed.entity('s-1', 'SocialProfile');
    seed.relation('r-1', 'c-full', 'co-1', 'works_at');
    seed.relation('r-2', 'c-full', 's-1', 'has_social_profile', {
      properties: '{"platform":"LinkedIn"}',
    });

    const c = await counts();
    expect(c.orphan.total).toBe(1);
    expect(c.missing_email.total).toBe(1);
    expect(c.missing_phone.total).toBe(1);
    expect(c.missing_linkedin.total).toBe(1);
    expect(c.incomplete_role.total).toBe(1);
    expect(c.missing_company_relation.total).toBe(0);
    expect(c.stale_interaction.total).toBe(1);
  });

  it('takes the latest of last_interaction_at, interactions and notes, within the horizon', async () => {
    seed.entity('c-note', 'Contact', { createdAt: isoDaysAgo(365) });
    seed.entity('n-1', 'Note', { createdAt: isoDaysAgo(5) });
    seed.relation('r-1', 'c-note', 'n-1', 'has_note');

    seed.entity('c-row', 'Contact', {
      createdAt: isoDaysAgo(365),
      lastInteractionAt: isoDaysAgo(-400),
    });
    seed.interaction('i-valid', 'c-row', isoDaysAgo(10));
    seed.interaction('i-far', 'c-row', isoDaysAgo(-400));

    seed.entity('c-old', 'Contact', {
      createdAt: isoDaysAgo(365),
      lastInteractionAt: isoDaysAgo(120),
    });

    expect((await counts()).stale_interaction.total).toBe(1);
  });

  it('fails instead of reporting zeros when a query fails', async () => {
    rawDb.exec('DROP TABLE contact_interactions');

    const result = await service.gapRollup();

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });
});
