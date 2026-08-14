// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests — EntityEmbeddingRepository → vec_entities sync (contract §A5, §B2, §B3b).
 *
 * EntityEmbeddingRepository is the sole canonical write path for
 * `vec_entities` (enforced by
 * tests/unit/architecture/vec-entities-write-discipline.test.ts). These
 * tests validate that every embedding write — single (updateEmbeddingSync,
 * updateEmbeddingFull) and batch (batchUpdateEmbeddings) — upserts
 * vec_entities, that writes are idempotent, that malformed/soft-deleted rows
 * are excluded (S13), and that backfillVecEntities() catches up pre-existing
 * entities.embedding BLOBs without erroring on repeated calls.
 *
 * Companion to tests/integration/vector/vec-entities-sync.integration.test.ts,
 * which covers the KNN read path via SqliteVecRepository.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import * as sqliteVec from 'sqlite-vec';
import { getDatabaseConstructor } from '../../../src/database/sqliteLoader';
import type BetterSqlite3 from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { EntityEmbeddingRepository } from '../../../src/repositories/entity/EntityEmbeddingRepository';
import { KG_SCHEMA } from '../../setup/testSchema';

const DIM = 384;

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Run multi-statement DDL by splitting on `;` (avoids db.exec()). */
function runDDL(db: BetterSqlite3.Database, sql: string): void {
  sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .forEach((stmt) => db.prepare(stmt).run());
}

function makeEmbeddingBuffer(seed: number): Buffer {
  const v = new Float32Array(DIM);
  for (let i = 0; i < DIM; i++) v[i] = Math.sin(seed + i * 0.01);
  return Buffer.from(v.buffer);
}

function createVecEntitiesTable(db: BetterSqlite3.Database): void {
  db.prepare(
    'CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)'
  ).run();
}

function insertEntity(
  db: BetterSqlite3.Database,
  id: string,
  isCurrent: 0 | 1 = 1
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, is_current, created_at, updated_at)
     VALUES (?, 'Contact', 'Test Entity', ?, datetime('now'), datetime('now'))`
  ).run(id, isCurrent);
}

function makeDbAccess(db: BetterSqlite3.Database): IDatabaseAccess {
  return {
    db,
    prepare: (sql: string) => db.prepare(sql),
    all: async (sql: string, params?: any[]) =>
      db.prepare(sql).all(...(params ?? [])),
    get: async (sql: string, params?: any[]) =>
      db.prepare(sql).get(...(params ?? [])),
    run: async (sql: string, params?: any[]) =>
      db.prepare(sql).run(...(params ?? [])),
    exec: (sql: string) => {
      db.exec(sql);
    },
    withTransaction: <T>(fn: () => T) => (db.transaction(fn) as () => T)(),
    beginTransaction: () => db.prepare('BEGIN').run(),
    commit: () => db.prepare('COMMIT').run(),
    commitTransaction: () => db.prepare('COMMIT').run(),
    rollback: () => db.prepare('ROLLBACK').run(),
    rollbackTransaction: () => db.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as unknown as IDatabaseAccess;
}

function vecRow(
  db: BetterSqlite3.Database,
  id: string
): { entity_id: string; is_current: number } | undefined {
  const row = db
    .prepare('SELECT entity_id, is_current FROM vec_entities WHERE entity_id = ?')
    .get(id) as { entity_id: string; is_current: number | bigint } | undefined;
  if (!row) return undefined;
  // better-sqlite3 may return INTEGER columns as bigint depending on pragma
  // state; normalize to a plain number for straightforward assertions.
  return { entity_id: row.entity_id, is_current: Number(row.is_current) };
}

// ── Test suite ────────────────────────────────────────────────────────────────

describe('EntityEmbeddingRepository — vec_entities sync', () => {
  let db: BetterSqlite3.Database;
  let repo: EntityEmbeddingRepository;

  beforeEach(() => {
    const Database = getDatabaseConstructor();
    db = new Database(':memory:');
    sqliteVec.load(db);
    runDDL(db, KG_SCHEMA);
    createVecEntitiesTable(db);
    repo = new EntityEmbeddingRepository(makeDbAccess(db));
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  });

  describe('single writes', () => {
    it('updateEmbeddingSync upserts a row into vec_entities', () => {
      insertEntity(db, 'e1');
      const ok = repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1));

      expect(ok).toBe(true);
      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 1 });
    });

    it('updateEmbeddingSync is idempotent — re-running does not duplicate the row', () => {
      insertEntity(db, 'e1');
      repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1));
      repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(2));

      const count = (
        db
          .prepare('SELECT COUNT(*) as c FROM vec_entities WHERE entity_id = ?')
          .get('e1') as { c: number }
      ).c;
      expect(count).toBe(1);
    });

    it('updateEmbeddingSync with a wrong-length embedding does not insert into vec_entities', () => {
      insertEntity(db, 'e1');
      const badEmbedding = Buffer.from([1, 2, 3, 4]); // not 1536 bytes
      repo.updateEmbeddingSync('e1', badEmbedding);

      expect(vecRow(db, 'e1')).toBeUndefined();
    });

    it('updateEmbeddingSync against a soft-deleted entity updates nothing (WHERE is_current = 1 guard)', () => {
      insertEntity(db, 'e1', 0);
      const ok = repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1));

      expect(ok).toBe(false);
      expect(vecRow(db, 'e1')).toBeUndefined();
    });

    it('updateEmbeddingFull upserts a row into vec_entities', () => {
      db.exec(
        'ALTER TABLE entities ADD COLUMN embedding_model TEXT'
      );
      db.exec('ALTER TABLE entities ADD COLUMN embedding_version TEXT');
      db.exec('ALTER TABLE entities ADD COLUMN embedding_dimensions INTEGER');
      db.exec('ALTER TABLE entities ADD COLUMN embedding_generated_at INTEGER');
      insertEntity(db, 'e1');

      const ok = repo.updateEmbeddingFull('e1', {
        embedding: makeEmbeddingBuffer(1),
        embeddingModel: 'Xenova/all-MiniLM-L6-v2',
        embeddingVersion: '1',
        embeddingDimensions: DIM,
      });

      expect(ok).toBe(true);
      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 1 });
    });

    it('updateEmbeddingFull against a soft-deleted entity updates the BLOB but does NOT add it to vec_entities (S13)', () => {
      db.exec(
        'ALTER TABLE entities ADD COLUMN embedding_model TEXT'
      );
      db.exec('ALTER TABLE entities ADD COLUMN embedding_version TEXT');
      db.exec('ALTER TABLE entities ADD COLUMN embedding_dimensions INTEGER');
      db.exec('ALTER TABLE entities ADD COLUMN embedding_generated_at INTEGER');
      insertEntity(db, 'e1', 0); // soft-deleted

      // updateEmbeddingFull's UPDATE has no is_current guard, so the BLOB
      // write itself succeeds even against a soft-deleted row.
      const ok = repo.updateEmbeddingFull('e1', {
        embedding: makeEmbeddingBuffer(1),
        embeddingModel: 'Xenova/all-MiniLM-L6-v2',
        embeddingVersion: '1',
        embeddingDimensions: DIM,
      });

      expect(ok).toBe(true);
      // The S13 invariant: a soft-deleted entity must never appear in
      // vec_entities, even when its BLOB is (re)written.
      expect(vecRow(db, 'e1')).toBeUndefined();
    });
  });

  describe('batch writes', () => {
    it('batchUpdateEmbeddings upserts every entity into vec_entities', async () => {
      insertEntity(db, 'e1');
      insertEntity(db, 'e2');
      insertEntity(db, 'e3');

      const updated = await repo.batchUpdateEmbeddings([
        { id: 'e1', embedding: makeEmbeddingBuffer(1) },
        { id: 'e2', embedding: makeEmbeddingBuffer(2) },
        { id: 'e3', embedding: makeEmbeddingBuffer(3) },
      ]);

      expect(updated).toBe(3);
      expect(vecRow(db, 'e1')).toBeDefined();
      expect(vecRow(db, 'e2')).toBeDefined();
      expect(vecRow(db, 'e3')).toBeDefined();
    });
  });

  describe('graceful degradation when vec_entities is unavailable', () => {
    it('updateEmbeddingSync still succeeds when vec_entities does not exist', () => {
      db.exec('DROP TABLE vec_entities');
      insertEntity(db, 'e1');

      const ok = repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1));
      expect(ok).toBe(true); // the entities.embedding write is unaffected
    });

    it('backfillVecEntities no-ops when vec_entities does not exist', async () => {
      db.exec('DROP TABLE vec_entities');
      insertEntity(db, 'e1');
      repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1)); // no-op (table missing)

      const result = await repo.backfillVecEntities();
      expect(result).toEqual({ inserted: 0, skipped: 0 });
    });

    it('syncVecCurrentFlag no-ops when vec_entities does not exist', () => {
      db.exec('DROP TABLE vec_entities');
      insertEntity(db, 'e1');

      expect(() => repo.syncVecCurrentFlag('e1')).not.toThrow();
    });
  });

  describe('backfillVecEntities', () => {
    it('backfills entities that already have an embedding BLOB but no vec_entities row', async () => {
      // Simulate a pre-migration entity: embedding BLOB present, written by
      // direct SQL rather than through the repository (so vec_entities was
      // never synced).
      insertEntity(db, 'e1');
      db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
        makeEmbeddingBuffer(1),
        'e1'
      );
      expect(vecRow(db, 'e1')).toBeUndefined();

      const result = await repo.backfillVecEntities();

      expect(result.inserted).toBe(1);
      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 1 });
    });

    it('is idempotent — calling it twice does not error and does not duplicate rows', async () => {
      insertEntity(db, 'e1');
      db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
        makeEmbeddingBuffer(1),
        'e1'
      );

      const first = await repo.backfillVecEntities();
      expect(first.inserted).toBe(1);

      const second = await repo.backfillVecEntities();
      expect(second.inserted).toBe(0);

      const count = (
        db
          .prepare('SELECT COUNT(*) as c FROM vec_entities WHERE entity_id = ?')
          .get('e1') as { c: number }
      ).c;
      expect(count).toBe(1);
    });

    it('skips soft-deleted entities and dimension-mismatched BLOBs', async () => {
      insertEntity(db, 'active');
      insertEntity(db, 'deleted', 0);
      db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
        makeEmbeddingBuffer(1),
        'active'
      );
      db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
        makeEmbeddingBuffer(2),
        'deleted'
      );
      // Wrong-dimension legacy BLOB on an otherwise-eligible active entity.
      insertEntity(db, 'bad-dim');
      db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
        Buffer.from([1, 2, 3, 4]),
        'bad-dim'
      );

      const result = await repo.backfillVecEntities();

      expect(result.inserted).toBe(1);
      expect(vecRow(db, 'active')).toBeDefined();
      expect(vecRow(db, 'deleted')).toBeUndefined();
      expect(vecRow(db, 'bad-dim')).toBeUndefined();
    });

    it('chunks a large backfill across multiple INSERT batches', async () => {
      // BACKFILL_CHUNK_SIZE is 500 (implementation detail) — 1200 rows forces
      // three INSERT...SELECT passes (500 + 500 + 200), exercising the
      // chunking loop (and its setImmediate yield between batches).
      const TOTAL = 1200;
      for (let i = 0; i < TOTAL; i++) {
        const id = `bulk-${i}`;
        insertEntity(db, id);
        db.prepare('UPDATE entities SET embedding = ? WHERE id = ?').run(
          makeEmbeddingBuffer(i),
          id
        );
      }

      // Count how many times the chunked INSERT...SELECT statement actually
      // runs, by intercepting db.prepare() and wrapping the returned
      // statement's .run(). Spying on the module-level `setImmediate` import
      // isn't reliable here (it's a named import from 'node:timers', a
      // separate binding from the global), so this counts chunk executions
      // directly instead.
      const originalPrepare = db.prepare.bind(db);
      let insertRunCalls = 0;
      const prepareSpy = vi
        .spyOn(db, 'prepare')
        .mockImplementation((sql: string) => {
          const stmt = originalPrepare(sql);
          if (/INSERT INTO vec_entities/.test(sql)) {
            const originalRun = stmt.run.bind(stmt);
            stmt.run = ((...args: unknown[]) => {
              insertRunCalls++;
              return originalRun(...args);
            }) as typeof stmt.run;
          }
          return stmt;
        });

      const result = await repo.backfillVecEntities();

      expect(result.inserted).toBe(TOTAL);
      // 1200 rows at 500/chunk needs 3 batches (500 + 500 + 200).
      expect(insertRunCalls).toBeGreaterThan(1);

      const count = (
        db.prepare('SELECT COUNT(*) as c FROM vec_entities').get() as {
          c: number;
        }
      ).c;
      expect(count).toBe(TOTAL);

      prepareSpy.mockRestore();
    });
  });

  describe('syncVecCurrentFlag', () => {
    it('flips an existing vec_entities row to is_current = 0 after a soft-delete', () => {
      insertEntity(db, 'e1');
      repo.updateEmbeddingSync('e1', makeEmbeddingBuffer(1));
      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 1 });

      // Simulate the soft-delete writer flipping entities.is_current first
      // (as EntityCRUDRepository.softDelete / EntityLifecycleService.delete /
      // EntityBatchService.deleteSingleEntity do) then calling the sync hook.
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run('e1');
      repo.syncVecCurrentFlag('e1');

      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 0 });
    });

    it('flips an existing vec_entities row back to is_current = 1 after a restore', () => {
      insertEntity(db, 'e1', 0);
      // Directly seed a stale vec row (is_current = 0) as if the entity had
      // been embedded before being soft-deleted.
      db.prepare(
        'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
      ).run('e1', makeEmbeddingBuffer(1), BigInt(0));

      db.prepare('UPDATE entities SET is_current = 1 WHERE id = ?').run('e1');
      repo.syncVecCurrentFlag('e1');

      expect(vecRow(db, 'e1')).toMatchObject({ entity_id: 'e1', is_current: 1 });
    });

    it('is absence-tolerant: no-ops (does not insert) when the entity has no vec_entities row yet', () => {
      insertEntity(db, 'e1'); // never embedded/synced — no vec row exists

      expect(() => repo.syncVecCurrentFlag('e1')).not.toThrow();
      expect(vecRow(db, 'e1')).toBeUndefined();
    });

    it('is absence-tolerant: no-ops when the entity itself does not exist', () => {
      expect(() => repo.syncVecCurrentFlag('does-not-exist')).not.toThrow();
      expect(vecRow(db, 'does-not-exist')).toBeUndefined();
    });
  });
});
