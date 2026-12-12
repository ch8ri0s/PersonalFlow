// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.5: the "What to Fix" review list agrees with per-contact
 * `gapAnalysis` on a fully migrated SQLite database, and builds a page of a
 * 10,000-contact base within the rollup's 2 s target.
 *
 * Both sides run through the production `InsightsService` wiring, against the
 * same database and the same frozen clock. Dispositions are recorded through
 * the real 49.4 recorder. A listed contact's gaps must equal its suppressed
 * `gapAnalysis` minus the surface's `missing_linkedin` display rule, and the
 * listed contacts must be exactly those with such a gap. A mismatch is a
 * parity bug, not something to paper over.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Epic 49 rules with the AD-31 list inactive: the LinkedIn gap is reported
// while LinkedIn is visible. Story 89.6 hides it while LinkedIn is hidden.
vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import { InsightsService } from '../../../src/services/kg/intelligence/InsightsService';
import {
  hasRole,
  hasTypedCompany,
} from '../../../src/services/kg/intelligence/gapPresence';
import type {
  GapReviewItem,
  GapSignal,
} from '../../../src/services/kg/IntelligenceService.types';
import { MS_PER_DAY } from '../../../src/services/kg/integrations/recencyConstants';
import {
  resetHiddenSources,
  setHiddenSources,
} from '../../helpers/hiddenSourcesMock';

beforeEach(() => setHiddenSources([]));
afterEach(() => resetHiddenSources());

const NOW = Date.parse('2026-10-15T12:00:00.000Z');

let db: BetterSqlite3.Database;
let insights: InsightsService;
let contactProps: Map<string, Record<string, unknown>>;
let relationSeq = 0;

function isoDaysAgo(days: number): string {
  return new Date(NOW - days * MS_PER_DAY).toISOString();
}

function insertEntity(
  id: string,
  type: string,
  properties: Record<string, unknown> = {},
  lastInteractionAt: string | null = null
): void {
  db.prepare(
    `INSERT INTO entities
       (id, type, name, properties, is_current, created_at, last_interaction_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(
    id,
    type,
    id,
    JSON.stringify(properties),
    isoDaysAgo(365),
    lastInteractionAt
  );
}

function contact(
  id: string,
  properties: Record<string, unknown> = {},
  lastInteractionAt: string | null = null
): string {
  insertEntity(id, 'Contact', properties, lastInteractionAt);
  contactProps.set(id, properties);
  return id;
}

function relate(
  from: string,
  to: string,
  type: string,
  properties: Record<string, unknown> = {}
): void {
  relationSeq += 1;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, ?, ?, 1)`
  ).run(`rel-${relationSeq}`, from, to, type, JSON.stringify(properties));
}

/** Mixed base: every gap type, the display rule both ways, dispositions. */
async function seedMixedBase(): Promise<void> {
  insertEntity('acme', 'Company');
  insertEntity('email-1', 'Email');
  insertEntity('social-1', 'SocialProfile');
  const fresh = isoDaysAgo(3);

  contact('bare');
  contact('orphan-titled', { title: 'VP' });
  relate(
    contact('complete', { phone: '+41', job_title: 'Eng' }, fresh),
    'email-1',
    'has_email'
  );
  relate('complete', 'social-1', 'has_social_profile', {
    platform: 'LinkedIn',
  });
  relate('complete', 'acme', 'works_at');
  relate(
    contact('li-only-no-role', { email: 'a@x.test', phone: '+41' }, fresh),
    'acme',
    'works_at'
  );
  relate(
    contact(
      'li-only-company',
      { email: 'a@x.test', phone: '+41', company_name: 'Acme' },
      fresh
    ),
    'acme',
    'works_at'
  );
  relate(
    contact(
      'stale-linked',
      {
        email: 'a@x.test',
        phone: '+41',
        linkedin_url: 'https://linkedin.com/in/s',
      },
      isoDaysAgo(200)
    ),
    'acme',
    'works_at'
  );
  relate(
    contact(
      'email-only-missing',
      { phone: '+41', linkedin_url: 'https://linkedin.com/in/e' },
      isoDaysAgo(20)
    ),
    'acme',
    'works_at'
  );
  relate(
    contact('ended-job', { email: 'a@x.test', job_title: 'Eng' }, fresh),
    'acme',
    'works_at',
    { end_date: '2025-01-01' }
  );
  relate(
    contact(
      'all-dismissed',
      { email: 'a@x.test', phone: '+41', job_title: 'Eng' },
      fresh
    ),
    'acme',
    'works_at'
  );
  relate(
    contact(
      'partly-snoozed',
      { phone: '+41', job_title: 'Eng' },
      isoDaysAgo(40)
    ),
    'acme',
    'works_at'
  );
  contact('orphan-dismissed', { email: 'a@x.test' });

  const dispose = async (
    entity_id: string,
    gap_type: GapSignal['gap_type'],
    action: 'dismiss' | 'snooze'
  ) => {
    const result = await insights.recordGapDisposition({
      entity_id,
      gap_type,
      action,
      ...(action === 'snooze' && { snooze_days: 30 }),
    });
    expect(result.success, result.error).toBe(true);
  };
  await dispose('all-dismissed', 'missing_linkedin', 'dismiss');
  await dispose('partly-snoozed', 'missing_linkedin', 'snooze');
  await dispose('orphan-dismissed', 'orphan', 'dismiss');
}

/** Per-contact `gapAnalysis` (suppressed) minus the surface's display rule. */
async function expectedListedGaps(): Promise<Map<string, GapSignal[]>> {
  const expected = new Map<string, GapSignal[]>();
  for (const [id, properties] of contactProps) {
    const result = await insights.gapAnalysis(id);
    if (!result.success) {
      throw new Error(`gapAnalysis(${id}) failed: ${result.error}`);
    }
    const keepLinkedin = hasRole(properties) || hasTypedCompany(properties);
    const gaps = result.data!.filter(
      (g) => keepLinkedin || g.gap_type !== 'missing_linkedin'
    );
    if (gaps.length > 0) expected.set(id, gaps);
  }
  return expected;
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  const dbWrapper = createDatabaseWrapper(db as never);
  const entities = createEntityServiceFacade(db as never, dbWrapper);
  await entities.initialize();
  const relationships = createRelationshipServiceFacade(db as never);
  await relationships.initialize();
  insights = new InsightsService(dbWrapper, entities, null, relationships);
  await insights.initialize();
  contactProps = new Map();
  relationSeq = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  db?.close();
  vi.restoreAllMocks();
});

describe('gapReview parity with gapAnalysis on a migrated database (Story 49.5)', () => {
  it('lists exactly the contacts with open gaps, each with its per-contact gap set', async () => {
    await seedMixedBase();

    const expected = await expectedListedGaps();
    const result = await insights.gapReview();

    expect(result.success, result.error).toBe(true);
    const items: GapReviewItem[] = result.data!.items;
    expect(result.data!.total_contacts).toBe(expected.size);
    expect(new Set(items.map((i) => i.entity_id))).toEqual(
      new Set(expected.keys())
    );
    for (const item of items) {
      expect(item.gaps, item.entity_id).toEqual(expected.get(item.entity_id));
    }
    // The seed exercises both sides of the rules, so equality is not trivial.
    const listed = new Set(items.map((i) => i.entity_id));
    expect(listed.has('li-only-company')).toBe(true);
    expect(listed.has('li-only-no-role')).toBe(false);
    expect(listed.has('all-dismissed')).toBe(false);
    expect(listed.has('orphan-dismissed')).toBe(false);
    expect(listed.has('complete')).toBe(false);
    expect(
      items
        .find((i) => i.entity_id === 'partly-snoozed')!
        .gaps.map((g) => g.gap_type)
    ).toEqual(['missing_email']);
  });

  it('orders the parity seed by severity, then open count', async () => {
    await seedMixedBase();

    const result = await insights.gapReview();
    const items = result.data!.items;
    const rank = { high: 0, medium: 1, low: 2 } as const;
    const keyOf = (i: GapReviewItem) => [
      Math.min(...i.gaps.map((g) => rank[g.severity])),
      -i.gaps.length,
    ];

    for (let n = 1; n < items.length; n++) {
      const [sevA, countA] = keyOf(items[n - 1]);
      const [sevB, countB] = keyOf(items[n]);
      expect(sevA < sevB || (sevA === sevB && countA <= countB)).toBe(true);
    }
  });
});

describe('gapReview performance on a migrated database (Story 49.5)', () => {
  it('builds the first page of a 10,000-contact base within 2 s', async () => {
    insertEntity('acme', 'Company');
    const insertMany = db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_interaction_at)
         VALUES (?, 'Contact', ?, ?, 1, ?, ?)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
         VALUES (?, ?, 'acme', 'works_at', '{}', 1)`
      );
      for (let i = 0; i < 10_000; i++) {
        const id = `bulk-${i}`;
        const props =
          i % 3 === 0
            ? { email: `p${i}@x.test`, job_title: 'Engineer' }
            : { phones: [{ number: `+41 ${i}` }] };
        ent.run(
          id,
          id,
          JSON.stringify(props),
          isoDaysAgo(365),
          i % 2 === 0 ? isoDaysAgo(i % 200) : null
        );
        if (i % 4 === 0) rel.run(`bulk-w-${i}`, id);
      }
    });
    insertMany();

    const started = performance.now();
    const result = await insights.gapReview({ page: 1 });
    const elapsed = performance.now() - started;

    expect(result.success, result.error).toBe(true);
    expect(result.data!.items).toHaveLength(50);
    expect(result.data!.total_contacts).toBeGreaterThan(50);
    expect(elapsed).toBeLessThan(2_000);
  }, 30_000);
});
