/**
 * FullTextSearchService — FTS5 trigger DDL semantics (unit, mocked DB)
 *
 * Pins the invariant that fixed the contact-delete Undo bug
 * (SQLITE_CORRUPT_VTAB on restore): entities_fts must MIRROR the entities
 * table exactly, so the sync triggers must be symmetric — no `is_current`
 * conditions on any leg. An asymmetric pair (guarded insert + unconditional
 * FTS 'delete') lets soft delete remove the index row and the restore UPDATE
 * then corrupts the index by deleting an absent row.
 *
 * Real-SQLite behavior is covered by
 * tests/integration/kg/fts-soft-delete-restore.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FullTextSearchService } from '../FullTextSearchService';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';

interface MockDb {
  access: IDatabaseAccess;
  execCalls: string[];
  runCalls: string[];
}

function createMockDb(options?: { rebuildFails?: boolean }): MockDb {
  const execCalls: string[] = [];
  const runCalls: string[] = [];

  const access = {
    db: {
      exec: vi.fn((sql: string) => {
        execCalls.push(sql);
      }),
      prepare: vi.fn(() => ({
        all: vi.fn(() => []),
        get: vi.fn(),
        run: vi.fn(),
      })),
    },
    get: vi.fn(async () => undefined),
    all: vi.fn(async () => []),
    run: vi.fn(async (sql: string) => {
      runCalls.push(sql);
      if (options?.rebuildFails && sql.includes(`'rebuild'`)) {
        throw new Error(
          'SQLITE_CORRUPT_VTAB: database disk image is malformed'
        );
      }
      return { changes: 0, lastID: 0 };
    }),
    isConnected: vi.fn(() => true),
    initialize: vi.fn(async () => {}),
    shutdown: vi.fn(async () => {}),
  } as unknown as IDatabaseAccess;

  return { access, execCalls, runCalls };
}

const normalize = (sql: string): string => sql.replace(/\s+/g, ' ').trim();

describe('FullTextSearchService FTS trigger DDL', () => {
  let mock: MockDb;

  beforeEach(async () => {
    mock = createMockDb();
    const service = new FullTextSearchService(mock.access);
    await service.initialize();
  });

  it('drops each legacy trigger before recreating it (startup self-heal)', () => {
    const ddl = mock.execCalls.map(normalize);
    for (const trigger of [
      'entities_fts_insert',
      'entities_fts_delete',
      'entities_fts_update',
    ]) {
      const dropIdx = ddl.findIndex((sql) =>
        sql.startsWith(`DROP TRIGGER IF EXISTS ${trigger}`)
      );
      const createIdx = ddl.findIndex((sql) =>
        sql.includes(`CREATE TRIGGER ${trigger} `)
      );
      expect(dropIdx, `missing DROP for ${trigger}`).toBeGreaterThanOrEqual(0);
      expect(createIdx, `missing CREATE for ${trigger}`).toBeGreaterThan(
        dropIdx
      );
    }
  });

  it('creates symmetric triggers with no is_current conditions on any leg', () => {
    const triggerDdl = mock.execCalls
      .map(normalize)
      .filter((sql) => sql.includes('CREATE TRIGGER entities_fts_'));
    expect(triggerDdl).toHaveLength(3);

    for (const sql of triggerDdl) {
      // The mirror invariant: every entities row is indexed, so no trigger
      // leg may be guarded — an is_current condition anywhere reintroduces
      // the drift that corrupted the index on restore.
      expect(sql, `conditional leg found in: ${sql}`).not.toMatch(/is_current/);
      expect(sql).not.toMatch(/\bWHEN\b/);
      expect(sql).not.toMatch(/\bWHERE\b/);
    }
  });

  it('pairs every FTS delete command with old.* values and every insert with new.* values', () => {
    const ddl = mock.execCalls.map(normalize);

    const updateTrigger = ddl.find((sql) =>
      sql.includes('CREATE TRIGGER entities_fts_update')
    )!;
    expect(updateTrigger).toContain(
      `VALUES ('delete', old.rowid, old.id, old.name, old.properties)`
    );
    expect(updateTrigger).toContain(
      `VALUES (new.rowid, new.id, new.name, new.properties)`
    );

    const deleteTrigger = ddl.find((sql) =>
      sql.includes('CREATE TRIGGER entities_fts_delete')
    )!;
    expect(deleteTrigger).toContain(
      `VALUES ('delete', old.rowid, old.id, old.name, old.properties)`
    );

    const insertTrigger = ddl.find((sql) =>
      sql.includes('CREATE TRIGGER entities_fts_insert')
    )!;
    expect(insertTrigger).toContain(
      `VALUES (new.rowid, new.id, new.name, new.properties)`
    );
  });

  it('rebuilds the index after (re)installing the triggers', () => {
    const rebuildIdx = mock.runCalls.findIndex((sql) =>
      normalize(sql).includes(
        `INSERT INTO entities_fts(entities_fts) VALUES('rebuild')`
      )
    );
    expect(rebuildIdx).toBeGreaterThanOrEqual(0);
    // Triggers must already be in place before the rebuild runs
    expect(
      mock.execCalls.some((sql) =>
        sql.includes('CREATE TRIGGER entities_fts_update')
      )
    ).toBe(true);
  });
});

describe('FullTextSearchService rebuild fallback', () => {
  it('falls back to delete-all + full (unfiltered) repopulate when rebuild fails', async () => {
    const mock = createMockDb({ rebuildFails: true });
    const service = new FullTextSearchService(mock.access);
    await service.initialize();

    const runs = mock.runCalls.map(normalize);
    expect(runs).toContain(
      `INSERT INTO entities_fts(entities_fts) VALUES('delete-all')`
    );

    const repopulate = runs.find((sql) =>
      sql.includes('INSERT INTO entities_fts(rowid, id, name, properties)')
    );
    expect(repopulate).toBeDefined();
    expect(repopulate).toContain(
      'SELECT rowid, id, name, properties FROM entities'
    );
    // Mirror invariant: repopulation must NOT filter on is_current
    expect(repopulate).not.toMatch(/is_current/);
  });
});
