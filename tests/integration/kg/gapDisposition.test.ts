// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.4: gap dismissals and snoozes on a fully migrated SQLite database,
 * through the production `InsightsService` wiring (recorder, per-contact
 * reader and rollup).
 *
 * Covers the I/O matrix of the spec: dismiss, continuity per gap type (AC2)
 * with the background writes that must NOT end a dismissal, snooze bounds and
 * expiry (AC3), latest-wins and undo (AC4), resolution (AC5), read-through
 * merge inheritance (chain, undone merge, equal-time ranking — AC6), the
 * observation filters (AC7), parity between `gapAnalysis`, the IPC handler and
 * the rollup's `open` count (AC8), AC12 and orphan grouping (AC13).
 *
 * Every read builds fresh services, so no entity or relation cache can hide a
 * row written straight to SQLite.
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
import { EntityQueryRepository } from '../../../src/repositories/entity/EntityQueryRepository';
import {
  GAP_DISPOSITION_OBSERVATION_TYPE,
  ObservationRepository,
} from '../../../src/repositories/ObservationRepository';
import { registerIntelligenceHandlers } from '../../../src/electron/handlers/migrated/intelligenceHandlers';
import { makeMockFactory } from '../../unit/handlers/helpers/handlerTestKit';
import type {
  GapSignal,
  GapType,
  RecordGapDispositionOptions,
} from '../../../src/services/kg/IntelligenceService.types';
import { MS_PER_DAY } from '../../../src/services/kg/integrations/recencyConstants';
import { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import { rawDatabaseAccess } from '../../helpers/rawDatabaseAccess';
import {
  resetHiddenSources,
  setHiddenSources,
} from '../../helpers/hiddenSourcesMock';

beforeEach(() => setHiddenSources([]));
afterEach(() => resetHiddenSources());

const T0 = Date.parse('2026-10-15T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

const GAP_TYPES: GapType[] = [
  'orphan',
  'missing_email',
  'missing_company_relation',
  'incomplete_role',
  'stale_interaction',
  'missing_phone',
  'missing_linkedin',
];

let db: BetterSqlite3.Database;
let dbWrapper: ReturnType<typeof createDatabaseWrapper>;
let relationSeq = 0;
let observationSeq = 0;

const iso = (ms: number) => new Date(ms).toISOString();
/** SQLite `CURRENT_TIMESTAMP` shape: zone-less UTC. */
const zoneless = (ms: number) => iso(ms).slice(0, 19).replace('T', ' ');

function insertEntity(
  id: string,
  type: string,
  properties: Record<string, unknown> = {},
  createdAt = iso(T0 - 365 * MS_PER_DAY)
): string {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(id, type, id, JSON.stringify(properties), createdAt, createdAt);
  return id;
}

const contact = (id: string, properties: Record<string, unknown> = {}) =>
  insertEntity(id, 'Contact', properties);

interface RelationSeed {
  properties?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
  isCurrent?: number;
  source?: string | null;
}

function relate(
  from: string,
  to: string,
  type: string,
  {
    properties = {},
    createdAt = iso(T0 - 300 * MS_PER_DAY),
    updatedAt = createdAt,
    deletedAt = null,
    isCurrent = 1,
    source = null,
  }: RelationSeed = {}
): string {
  relationSeq += 1;
  const id = `rel-${relationSeq}`;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties,
        is_current, created_at, updated_at, deleted_at, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    from,
    to,
    type,
    JSON.stringify(properties),
    isCurrent,
    createdAt,
    updatedAt,
    deletedAt,
    source
  );
  return id;
}

/** A relation that keeps a contact from being an orphan, written long ago. */
const anchor = (id: string) =>
  relate(id, insertEntity(`tag-${id}`, 'Tag'), 'tagged_with');

/** Soft-delete a relation at `at`, as the relation writers do. */
function endRelation(id: string, at: number): void {
  db.prepare(
    `UPDATE relations SET is_current = 0, deleted_at = ?, updated_at = ? WHERE id = ?`
  ).run(iso(at), iso(at), id);
}

function softDeleteEntity(id: string): void {
  db.prepare(
    `UPDATE entities SET is_current = 0, deleted_at = ? WHERE id = ?`
  ).run(iso(Date.now()), id);
}

function merge(
  losers: string[],
  survivor: string,
  { undone = false, raw }: { undone?: boolean; raw?: string } = {}
): void {
  db.prepare(
    `INSERT INTO merge_history
       (id, source_entity_ids, source_entity_type, target_entity_id,
        field_selections, merged_by, is_undone)
     VALUES (?, ?, 'Contact', ?, '{}', 'test', ?)`
  ).run(
    `merge-${survivor}-${losers.join('-')}`,
    raw ?? JSON.stringify(losers),
    survivor,
    undone ? 1 : 0
  );
}

/** A raw disposition row, for timestamps the recorder cannot produce. */
function storeDisposition(
  entityId: string,
  properties: Record<string, unknown>,
  observedAt: string
): string {
  observationSeq += 1;
  const id = `disp-${observationSeq}`;
  db.prepare(
    `INSERT INTO observations
       (id, entity_id, observed_at, observer_type, observation_type, data, created_at)
     VALUES (?, ?, ?, 'user', ?, ?, ?)`
  ).run(
    id,
    entityId,
    observedAt,
    GAP_DISPOSITION_OBSERVATION_TYPE,
    JSON.stringify({
      category: 'user_action',
      source: 'gap_analysis',
      properties,
    }),
    observedAt
  );
  return id;
}

async function services() {
  const entities = createEntityServiceFacade(db as never, dbWrapper);
  await entities.initialize();
  const relationships = createRelationshipServiceFacade(db as never);
  await relationships.initialize();
  const insights = new InsightsService(
    dbWrapper,
    entities,
    null,
    relationships
  );
  await insights.initialize();
  return { entities, relationships, insights };
}

async function analyze(
  id: string,
  include_dismissed = false
): Promise<GapSignal[]> {
  const { insights } = await services();
  const result = await insights.gapAnalysis(
    id,
    include_dismissed ? { include_dismissed } : undefined
  );
  if (!result.success) throw new Error(`gapAnalysis(${id}): ${result.error}`);
  return result.data!;
}

const shownTypes = async (id: string) =>
  (await analyze(id)).map((g) => g.gap_type);

async function record(
  options: Omit<RecordGapDispositionOptions, 'entity_id'> & {
    entity_id: string;
  }
) {
  const { insights } = await services();
  return insights.recordGapDisposition(options);
}

async function recordOk(
  options: Omit<RecordGapDispositionOptions, 'entity_id'> & {
    entity_id: string;
  }
) {
  const result = await record(options);
  if (!result.success) throw new Error(`record: ${result.error}`);
  return result.data!;
}

async function rollup() {
  const { insights } = await services();
  const result = await insights.gapRollup();
  if (!result.success) throw new Error(`gapRollup: ${result.error}`);
  return result.data!.counts;
}

const dispositionCount = () =>
  (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM observations WHERE observation_type = ?`
      )
      .get(GAP_DISPOSITION_OBSERVATION_TYPE) as { n: number }
  ).n;

const at = (ms: number) => vi.setSystemTime(ms);

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  dbWrapper = createDatabaseWrapper(db as never);
  relationSeq = 0;
  observationSeq = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  at(T0);
});

afterEach(() => {
  vi.useRealTimers();
  db?.close();
  vi.restoreAllMocks();
});

describe('dismiss (AC1, AC8, AC11)', () => {
  it('appends an immutable observation and hides only that gap type', async () => {
    anchor(contact('c'));
    expect(await shownTypes('c')).toContain('missing_email');

    const rec = await recordOk({
      entity_id: 'c',
      gap_type: 'missing_email',
      action: 'dismiss',
      reason: 'never shares one',
      created_by: 'user-1',
    });

    const shown = await shownTypes('c');
    expect(shown).not.toContain('missing_email');
    expect(shown).toEqual(
      expect.arrayContaining(['missing_phone', 'missing_linkedin'])
    );

    const [stored] = new ObservationRepository(dbWrapper).findByEntityAndType(
      ['c'],
      GAP_DISPOSITION_OBSERVATION_TYPE
    );
    expect(stored).toMatchObject({
      id: rec.id,
      entity_id: 'c',
      observed_at: rec.observed_at,
      data: {
        category: 'user_action',
        source: 'gap_analysis',
        created_by: 'user-1',
        properties: {
          gap_type: 'missing_email',
          action: 'dismiss',
          reason: 'never shares one',
        },
      },
    });
  });

  it('returns the raw list with include_dismissed, each signal annotated', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_linkedin',
      action: 'snooze',
      snooze_days: 30,
    });

    const raw = await analyze('c', true);
    const byType = Object.fromEntries(
      raw.map((g) => [g.gap_type, g.disposition])
    );
    expect(byType.missing_phone).toEqual({ action: 'dismiss' });
    expect(byType.missing_linkedin).toEqual({
      action: 'snooze',
      until: iso(T0 + 30 * MS_PER_DAY),
    });
    expect(byType.missing_email).toBeNull();
  });

  it('never moves entities.updated_at or a relation timestamp (AC12)', async () => {
    anchor(contact('c'));
    const before = db
      .prepare(`SELECT updated_at FROM entities WHERE id = 'c'`)
      .get();
    const relationsBefore = db
      .prepare(`SELECT created_at, updated_at, deleted_at FROM relations`)
      .all();
    at(T0 + HOUR);
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    expect(
      db.prepare(`SELECT updated_at FROM entities WHERE id = 'c'`).get()
    ).toEqual(before);
    expect(
      db
        .prepare(`SELECT created_at, updated_at, deleted_at FROM relations`)
        .all()
    ).toEqual(relationsBefore);
  });
});

describe('snooze (AC3)', () => {
  it('hides the gap until snooze_until, then shows it again if unresolved', async () => {
    anchor(contact('c'));
    const rec = await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 7,
    });
    expect(rec.snooze_until).toBe(iso(T0 + 7 * MS_PER_DAY));
    expect(await shownTypes('c')).not.toContain('missing_phone');

    at(T0 + 7 * MS_PER_DAY - 1);
    expect(await shownTypes('c')).not.toContain('missing_phone');
    at(T0 + 7 * MS_PER_DAY);
    expect(await shownTypes('c')).toContain('missing_phone');
  });

  it('ignores continuity evidence: a relation write does not end a snooze', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 30,
    });
    const phone = relate('c', insertEntity('ph', 'Phone'), 'has_phone', {
      createdAt: iso(T0 + HOUR),
    });
    endRelation(phone, T0 + 2 * HOUR);
    at(T0 + 3 * HOUR);
    expect(await shownTypes('c')).not.toContain('missing_phone');
  });

  it.each([
    [1, true],
    [365, true],
    [0, false],
    [366, false],
    [1.5, false],
  ])(
    'snooze_days %s accepted: %s; nothing written when rejected',
    async (days, ok) => {
      anchor(contact('c'));
      const result = await record({
        entity_id: 'c',
        gap_type: 'missing_phone',
        action: 'snooze',
        snooze_days: days,
      });
      expect(result.success).toBe(ok);
      expect(dispositionCount()).toBe(ok ? 1 : 0);
    }
  );
});

describe('latest wins; undo appends (AC4)', () => {
  it('takes the latest disposition by observed_at', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    at(T0 + HOUR);
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 1,
    });
    at(T0 + 2 * MS_PER_DAY);
    // The later snooze has expired; the older dismissal no longer counts.
    expect(await shownTypes('c')).toContain('missing_phone');
  });

  it('breaks an observed_at tie by insertion order', async () => {
    anchor(contact('c'));
    const stamp = iso(T0 - HOUR);
    storeDisposition(
      'c',
      { gap_type: 'missing_phone', action: 'dismiss' },
      stamp
    );
    storeDisposition(
      'c',
      {
        gap_type: 'missing_phone',
        action: 'snooze',
        snooze_until: iso(T0 - 1),
      },
      stamp
    );
    expect(await shownTypes('c')).toContain('missing_phone');

    storeDisposition(
      'c',
      {
        gap_type: 'missing_email',
        action: 'snooze',
        snooze_until: iso(T0 - 1),
      },
      stamp
    );
    storeDisposition(
      'c',
      { gap_type: 'missing_email', action: 'dismiss' },
      stamp
    );
    expect(await shownTypes('c')).not.toContain('missing_email');
  });

  it('compares a zone-less observed_at with an ISO one as UTC instants', async () => {
    anchor(contact('c'));
    // 09:00 zone-less is later than 08:30Z, though "2026-…T08" sorts after "2026-… 09" as text.
    storeDisposition(
      'c',
      { gap_type: 'missing_phone', action: 'dismiss' },
      zoneless(T0 - 3 * HOUR)
    );
    storeDisposition(
      'c',
      {
        gap_type: 'missing_phone',
        action: 'snooze',
        snooze_until: iso(T0 - 1),
      },
      iso(T0 - 3.5 * HOUR)
    );
    expect(await shownTypes('c')).not.toContain('missing_phone');
  });

  it('a clear reverts the disposition in force and restores a snooze it replaced', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 30,
    });
    at(T0 + HOUR);
    const dismissal = await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    at(T0 + 2 * HOUR);
    const clear = await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'clear',
    });
    expect(clear.reverts_id).toBe(dismissal.id);

    const raw = await analyze('c', true);
    expect(
      raw.find((g) => g.gap_type === 'missing_phone')!.disposition
    ).toEqual({
      action: 'snooze',
      until: iso(T0 + 30 * MS_PER_DAY),
    });

    at(T0 + 3 * HOUR);
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'clear',
    });
    expect(await shownTypes('c')).toContain('missing_phone');
    expect(dispositionCount()).toBe(4);
  });

  it('rejects a clear of an expired snooze, so an older dismissal is not revived', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    at(T0 + HOUR);
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 1,
    });
    at(T0 + 2 * MS_PER_DAY);
    expect(await shownTypes('c')).toContain('missing_phone');

    const result = await record({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'clear',
    });
    expect(result.success).toBe(false);
    expect(dispositionCount()).toBe(2);
    expect(await shownTypes('c')).toContain('missing_phone');
  });

  it('rejects a clear with nothing to clear', async () => {
    anchor(contact('c'));
    const result = await record({
      entity_id: 'c',
      gap_type: 'missing_phone',
      action: 'clear',
    });
    expect(result.success).toBe(false);
    expect(dispositionCount()).toBe(0);
  });
});

describe('resolution (AC5)', () => {
  it('drops a filled gap whatever its disposition and keeps the history', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    at(T0 + HOUR);
    const email = relate('c', insertEntity('em', 'Email'), 'has_email', {
      createdAt: iso(T0 + HOUR),
    });
    expect((await analyze('c', true)).map((g) => g.gap_type)).not.toContain(
      'missing_email'
    );
    expect(dispositionCount()).toBe(1);

    // The email goes again: the dismissal ended when the email was written.
    at(T0 + 2 * HOUR);
    endRelation(email, T0 + 2 * HOUR);
    expect(await shownTypes('c')).toContain('missing_email');
  });
});

describe('continuity per gap type (AC2)', () => {
  const RELATION_CASES: Array<{
    gap: GapType;
    type: string;
    props?: Record<string, unknown>;
    contactProps?: Record<string, unknown>;
  }> = [
    { gap: 'missing_email', type: 'has_email' },
    { gap: 'missing_phone', type: 'has_phone' },
    {
      gap: 'missing_linkedin',
      type: 'has_social_profile',
      props: { platform: 'LinkedIn' },
    },
    { gap: 'incomplete_role', type: 'works_at' },
    {
      gap: 'missing_company_relation',
      type: 'works_at',
      contactProps: { job_title: 'CTO' },
    },
  ];

  it.each(RELATION_CASES)(
    '$gap: a $type written after the dismissal and since ended shows the recurring gap',
    async ({ gap, type, props, contactProps }) => {
      anchor(contact('c', contactProps));
      await recordOk({ entity_id: 'c', gap_type: gap, action: 'dismiss' });
      expect(await shownTypes('c')).not.toContain(gap);

      const rel = relate('c', insertEntity('target', 'Thing'), type, {
        properties: props,
        createdAt: iso(T0 + HOUR),
      });
      endRelation(rel, T0 + 2 * HOUR);
      at(T0 + 3 * HOUR);
      expect(await shownTypes('c')).toContain(gap);
    }
  );

  it('orphan: any relation written after the dismissal, either direction, ends it', async () => {
    contact('c');
    await recordOk({ entity_id: 'c', gap_type: 'orphan', action: 'dismiss' });
    const incoming = relate(insertEntity('other', 'Contact'), 'c', 'knows', {
      createdAt: iso(T0 + HOUR),
    });
    endRelation(incoming, T0 + 2 * HOUR);
    at(T0 + 3 * HOUR);
    expect(await shownTypes('c')).toContain('orphan');
  });

  it('works_at: a properties-only update that ends the job ends the dismissal', async () => {
    anchor(contact('c', { job_title: 'CTO' }));
    await recordOk({
      entity_id: 'c',
      gap_type: 'missing_company_relation',
      action: 'dismiss',
    });
    const job = relate('c', insertEntity('acme', 'Company'), 'works_at', {
      createdAt: iso(T0 - 400 * MS_PER_DAY),
      properties: { end_date: '2025-01-01' },
    });
    expect(await shownTypes('c')).not.toContain('missing_company_relation');

    at(T0 + HOUR);
    db.prepare(
      `UPDATE relations SET properties = ?, updated_at = ? WHERE id = ?`
    ).run(JSON.stringify({ end_date: '2026-10-15' }), iso(T0 + HOUR), job);
    expect(await shownTypes('c')).toContain('missing_company_relation');
  });

  it('stale_interaction: a backfilled interaction dated before the dismissal ends it', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'stale_interaction',
      action: 'dismiss',
    });
    at(T0 + 70 * MS_PER_DAY);
    expect(await shownTypes('c')).not.toContain('stale_interaction');

    // Recorded now (a Gmail backfill), dated 30 days before the dismissal:
    // at that time the contact was not stale, so the gap was absent.
    db.prepare(
      `INSERT INTO contact_interactions
         (id, contact_id, source, interaction_type, occurred_at, source_ref)
       VALUES ('i1', 'c', 'agent', 'email', ?, 'm1')`
    ).run(iso(T0 - 30 * MS_PER_DAY));
    const stale = (await analyze('c')).find(
      (g) => g.gap_type === 'stale_interaction'
    );
    expect(stale?.days_since).toBe(100);
  });

  it('stale_interaction: an interaction older than the window keeps the dismissal', async () => {
    anchor(contact('c'));
    await recordOk({
      entity_id: 'c',
      gap_type: 'stale_interaction',
      action: 'dismiss',
    });
    db.prepare(
      `INSERT INTO contact_interactions
         (id, contact_id, source, interaction_type, occurred_at, source_ref)
       VALUES ('i1', 'c', 'agent', 'email', ?, 'm1')`
    ).run(iso(T0 - 91 * MS_PER_DAY));
    expect(await shownTypes('c')).not.toContain('stale_interaction');
  });

  describe('background writes keep the dismissal', () => {
    const FIELD_GAPS: GapType[] = [
      'missing_email',
      'missing_phone',
      'missing_linkedin',
      'incomplete_role',
    ];

    async function dismissAll(): Promise<void> {
      anchor(contact('c'));
      for (const gap of FIELD_GAPS) {
        await recordOk({ entity_id: 'c', gap_type: gap, action: 'dismiss' });
      }
      at(T0 + HOUR);
    }

    async function expectAllHidden(): Promise<void> {
      at(T0 + 2 * HOUR);
      const shown = await shownTypes('c');
      for (const gap of FIELD_GAPS) expect(shown).not.toContain(gap);
    }

    it('an embedding or dedupe-key write (entities.updated_at bump)', async () => {
      await dismissAll();
      db.prepare(
        `UPDATE entities SET updated_at = ?, embedding_status = 'completed' WHERE id = 'c'`
      ).run(iso(T0 + HOUR));
      await expectAllHidden();
    });

    it('a note and a participated_in relation', async () => {
      await dismissAll();
      relate('c', insertEntity('n1', 'Note', {}, iso(T0 + HOUR)), 'has_note', {
        createdAt: iso(T0 + HOUR),
      });
      relate('c', insertEntity('m1', 'Meeting'), 'participated_in', {
        createdAt: iso(T0 + HOUR),
      });
      await expectAllHidden();
    });

    it('a no-op contact update through the entity service', async () => {
      await dismissAll();
      const { entities } = await services();
      const result = await entities.updateEntity('c', { properties: {} });
      expect(result.success).toBe(true);
      await expectAllHidden();
    });

    it('a relation a merge copied onto the contact', async () => {
      await dismissAll();
      for (const type of ['has_email', 'has_phone', 'works_at']) {
        relate('c', insertEntity(`copy-${type}`, 'Thing'), type, {
          createdAt: iso(T0 + HOUR),
          isCurrent: 0,
          deletedAt: zoneless(T0 + HOUR),
          source: 'merged_from_loser',
        });
      }
      await expectAllHidden();
    });

    it('another disposition write', async () => {
      await dismissAll();
      await recordOk({
        entity_id: 'c',
        gap_type: 'stale_interaction',
        action: 'snooze',
        snooze_days: 7,
      });
      await expectAllHidden();
    });

    it('a property typed and then cleared (accepted deviation: no history)', async () => {
      await dismissAll();
      const { entities } = await services();
      await entities.updateEntity('c', { properties: { email: 'a@x.test' } });
      expect(await shownTypes('c')).not.toContain('missing_email');
      await entities.updateEntity('c', { properties: { email: '' } });
      await expectAllHidden();
    });
  });
});

describe('merge read-through (AC6)', () => {
  it('the survivor inherits an active dismissal and an unexpired snooze only', async () => {
    anchor(contact('loser'));
    await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_linkedin',
      action: 'snooze',
      snooze_days: 30,
    });
    await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_email',
      action: 'snooze',
      snooze_days: 1,
    });
    await recordOk({
      entity_id: 'loser',
      gap_type: 'incomplete_role',
      action: 'dismiss',
    });
    await recordOk({
      entity_id: 'loser',
      gap_type: 'incomplete_role',
      action: 'clear',
    });

    at(T0 + 2 * MS_PER_DAY);
    anchor(contact('survivor'));
    merge(['loser'], 'survivor');
    softDeleteEntity('loser');
    // The merge copies the loser's relations onto the survivor.
    relate('survivor', 'tag-loser', 'tagged_with', {
      createdAt: iso(Date.now()),
      source: 'merged_from_loser',
    });

    const shown = await shownTypes('survivor');
    expect(shown).not.toContain('missing_phone');
    expect(shown).not.toContain('missing_linkedin');
    expect(shown).toContain('missing_email'); // expired snooze
    expect(shown).toContain('incomplete_role'); // cleared dismissal
  });

  it('follows a chain A into B into C', async () => {
    anchor(contact('a'));
    await recordOk({
      entity_id: 'a',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    anchor(contact('b'));
    anchor(contact('c'));
    merge(['a'], 'b');
    softDeleteEntity('a');
    merge(['b'], 'c');
    softDeleteEntity('b');

    expect(await shownTypes('c')).not.toContain('missing_phone');
  });

  it('an undone merge contributes nothing; malformed history is skipped', async () => {
    anchor(contact('loser'));
    await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    anchor(contact('survivor'));
    merge(['loser'], 'survivor', { undone: true });
    merge(['x'], 'survivor', { raw: 'not json' });

    expect(await shownTypes('survivor')).toContain('missing_phone');
    expect(await shownTypes('loser')).not.toContain('missing_phone');
  });

  it("ranks the survivor's own disposition above an inherited one at an equal time", async () => {
    anchor(contact('loser'));
    anchor(contact('survivor'));
    const stamp = iso(T0 - HOUR);
    storeDisposition(
      'loser',
      { gap_type: 'missing_phone', action: 'dismiss' },
      stamp
    );
    storeDisposition(
      'survivor',
      {
        gap_type: 'missing_phone',
        action: 'snooze',
        snooze_until: iso(T0 - 1),
      },
      stamp
    );
    merge(['loser'], 'survivor');
    softDeleteEntity('loser');

    // The survivor's own (expired) snooze wins, so the gap is shown.
    expect(await shownTypes('survivor')).toContain('missing_phone');
  });

  it('a clear on the survivor reverts an inherited dismissal', async () => {
    anchor(contact('loser'));
    const dismissal = await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    anchor(contact('survivor'));
    merge(['loser'], 'survivor');
    softDeleteEntity('loser');
    at(T0 + HOUR);

    const clear = await recordOk({
      entity_id: 'survivor',
      gap_type: 'missing_phone',
      action: 'clear',
    });
    expect(clear.reverts_id).toBe(dismissal.id);
    expect(await shownTypes('survivor')).toContain('missing_phone');
  });
});

describe('a real merge does not end a dismissal (AC2, AC6)', () => {
  it('an ended works_at transferred by EntityMergeService keeps an active incomplete_role dismissal', async () => {
    vi.useRealTimers(); // merged_at is SQLite CURRENT_TIMESTAMP, the real clock
    const survivor = '22222222-2222-4222-8222-222222222222';
    const loser = '33333333-3333-4333-8333-333333333333';
    anchor(contact(survivor));
    contact(loser);
    relate(
      loser,
      insertEntity('44444444-4444-4444-8444-444444444444', 'Company'),
      'works_at',
      {
        properties: { end_date: '2025-01-01', is_current: false },
      }
    );
    await recordOk({
      entity_id: survivor,
      gap_type: 'incomplete_role',
      action: 'dismiss',
    });
    expect(await shownTypes(survivor)).not.toContain('incomplete_role');

    const { entities, relationships } = await services();
    const merger = new EntityMergeService(dbWrapper, {
      entityService: entities,
      relationshipService: relationships,
      transactionManager: new TransactionManager(dbWrapper),
      mergeHistoryRepo: new MergeHistoryRepository(dbWrapper),
      snapshotRepo: new ContactSnapshotRepository(dbWrapper),
      fieldProvenanceRepo: new FieldProvenanceRepository(rawDatabaseAccess(db)),
      deduplicationService: new DeduplicationService(dbWrapper),
    } as never);
    await merger.initialize();
    const merged = await merger.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [loser],
      merge_strategy: 'properties',
    });
    expect(merged.success, String(merged.error)).toBe(true);

    // The merge wrote a works_at on the survivor after the dismissal.
    const moved = db
      .prepare(
        `SELECT source FROM relations WHERE from_entity_id = ? AND relation_type = 'works_at'`
      )
      .all(survivor) as { source: string | null }[];
    expect(moved).toHaveLength(1);
    expect(moved[0].source ?? '').not.toMatch(/^merged_from_/);

    expect(await shownTypes(survivor)).not.toContain('incomplete_role');
    const raw = await analyze(survivor, true);
    expect(
      raw.find((g) => g.gap_type === 'incomplete_role')?.disposition
    ).toEqual({
      action: 'dismiss',
    });
  });
});

describe('orphan grouping (AC13)', () => {
  it('dismissing orphan hides its grouped gaps until orphan resolves', async () => {
    contact('c');
    const before = await shownTypes('c');
    expect(before).toContain('orphan');

    await recordOk({ entity_id: 'c', gap_type: 'orphan', action: 'dismiss' });
    expect(await shownTypes('c')).toEqual([]);
    const raw = await analyze('c', true);
    expect(raw.map((g) => g.gap_type)).toEqual(before);
    expect(raw.every((g) => g.disposition?.action === 'dismiss')).toBe(true);

    const counts = await rollup();
    for (const type of before) {
      expect(counts[type]).toEqual({ total: 1, open: 0 });
    }

    at(T0 + HOUR);
    relate('c', insertEntity('tag', 'Tag'), 'tagged_with', {
      createdAt: iso(T0 + HOUR),
    });
    const after = await shownTypes('c');
    expect(after).not.toContain('orphan');
    expect(after).toEqual(before.filter((t) => t !== 'orphan'));
  });

  it('snoozing orphan hides the group for the window only', async () => {
    contact('c');
    await recordOk({
      entity_id: 'c',
      gap_type: 'orphan',
      action: 'snooze',
      snooze_days: 7,
    });
    expect(await shownTypes('c')).toEqual([]);
    at(T0 + 8 * MS_PER_DAY);
    expect(await shownTypes('c')).toContain('missing_email');
  });
});

describe('a disposition targets a gap that is shown (AC12)', () => {
  it('rejects dismissing a gap analyze does not emit, writing nothing', async () => {
    anchor(contact('c', { email: 'a@x.test' }));
    const result = await record({
      entity_id: 'c',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    expect(result.success).toBe(false);
    expect(dispositionCount()).toBe(0);
  });

  it('rejects an unknown, soft-deleted or non-Contact id', async () => {
    insertEntity('acme', 'Company');
    contact('gone');
    softDeleteEntity('gone');
    for (const id of ['nope', 'gone', 'acme']) {
      const result = await record({
        entity_id: id,
        gap_type: 'orphan',
        action: 'dismiss',
      });
      expect(result.success, id).toBe(false);
    }
    expect(dispositionCount()).toBe(0);
  });
});

describe('observation filters and counts ignore dispositions (AC7)', () => {
  // getCascadeImpact only accepts UUID ids.
  const C = '11111111-1111-4111-8111-111111111111';

  it('leaves has_observations and the delete impact unchanged', async () => {
    anchor(contact(C));
    await recordOk({
      entity_id: C,
      gap_type: 'missing_phone',
      action: 'dismiss',
    });
    const repo = new EntityQueryRepository(dbWrapper);
    const ids = (has: boolean) =>
      repo
        .searchByEntityQuery({ type: 'Contact', has_observations: has })
        .map((e) => e.id);

    expect(ids(true)).not.toContain(C);
    expect(ids(false)).toContain(C);
    const { entities } = await services();
    expect((await entities.getCascadeImpact(C)).data?.observationCount).toBe(0);

    new ObservationRepository(dbWrapper).create({
      id: 'insight-1',
      entity_id: C,
      observation_type: 'anomaly',
      category: 'ai_generated',
      content: 'x',
      properties: {},
      confidence: 1,
      source: 'intelligence_service',
    });
    expect(ids(true)).toContain(C);
    expect(ids(false)).not.toContain(C);
    expect((await entities.getCascadeImpact(C)).data?.observationCount).toBe(1);

    const deleted = await entities.deleteEntity(C);
    expect(deleted.data?.cascadeCounts.observations).toBe(1);
  });
});

describe('one suppression for every reader (AC8 parity)', () => {
  it('gapAnalysis, the IPC handler and the rollup open count agree', async () => {
    anchor(contact('plain'));
    contact('orphaned');
    await recordOk({
      entity_id: 'orphaned',
      gap_type: 'orphan',
      action: 'dismiss',
    });
    anchor(contact('dismissed'));
    await recordOk({
      entity_id: 'dismissed',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    anchor(contact('snoozed'));
    await recordOk({
      entity_id: 'snoozed',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 30,
    });
    anchor(contact('expired'));
    await recordOk({
      entity_id: 'expired',
      gap_type: 'missing_phone',
      action: 'snooze',
      snooze_days: 1,
    });
    anchor(contact('ended'));
    await recordOk({
      entity_id: 'ended',
      gap_type: 'missing_email',
      action: 'dismiss',
    });
    anchor(contact('loser'));
    await recordOk({
      entity_id: 'loser',
      gap_type: 'missing_linkedin',
      action: 'dismiss',
    });
    anchor(contact('survivor'));
    merge(['loser'], 'survivor');
    softDeleteEntity('loser');
    // Dismissed 8 days ago; an interaction backfilled now, dated 85 days
    // before the dismissal, ends it although the contact is stale again.
    anchor(contact('stale-ended'));
    storeDisposition(
      'stale-ended',
      { gap_type: 'stale_interaction', action: 'dismiss' },
      iso(T0 - 8 * MS_PER_DAY)
    );
    db.prepare(
      `INSERT INTO contact_interactions
         (id, contact_id, source, interaction_type, occurred_at, source_ref)
       VALUES ('i-stale', 'stale-ended', 'agent', 'email', ?, 'm-stale')`
    ).run(iso(T0 - 93 * MS_PER_DAY));

    at(T0 + 2 * MS_PER_DAY);
    endRelation(
      relate('ended', insertEntity('em', 'Email'), 'has_email', {
        createdAt: iso(T0 + MS_PER_DAY),
      }),
      T0 + MS_PER_DAY + HOUR
    );

    const live = [
      'plain',
      'orphaned',
      'dismissed',
      'snoozed',
      'expired',
      'ended',
      'survivor',
      'stale-ended',
    ];
    expect(await shownTypes('stale-ended')).toContain('stale_interaction');
    const { insights } = await services();
    const { factory, registeredHandlers } = makeMockFactory();
    registerIntelligenceHandlers(factory, {
      kgIntelligenceService: insights,
    } as never);
    const handler = registeredHandlers.get(
      'kg:intelligence:gapAnalysis'
    )!.handler;

    const perContact = Object.fromEntries(
      GAP_TYPES.map((t) => [t, 0])
    ) as Record<GapType, number>;
    const totals = { ...perContact };
    for (const id of live) {
      const direct = await analyze(id);
      const viaIpc = await handler({ entity_id: id });
      expect(viaIpc.data, id).toEqual(direct);
      for (const gap of direct) perContact[gap.gap_type] += 1;
      for (const gap of await analyze(id, true)) totals[gap.gap_type] += 1;
    }

    const counts = await rollup();
    for (const type of GAP_TYPES) {
      expect(counts[type], type).toEqual({
        total: totals[type],
        open: perContact[type],
      });
    }
    // The fixture actually exercises suppression.
    expect(GAP_TYPES.some((t) => counts[t].open < counts[t].total)).toBe(true);
  });
});
