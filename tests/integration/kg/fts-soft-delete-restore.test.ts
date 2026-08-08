/**
 * entities_fts consistency across soft delete → restore (undo)
 *
 * Regression test for the contact-delete Undo bug: the external-content FTS5
 * trigger pair was asymmetric — only rows with is_current = 1 were inserted
 * into entities_fts, but the 'delete' command legs of the UPDATE/DELETE
 * triggers fired unconditionally. Soft delete removed the FTS row; restore's
 * UPDATE then issued an FTS 'delete' for the already-absent row, corrupting
 * the index (SQLITE_CORRUPT_VTAB) and rolling the restore transaction back —
 * the entity stayed deleted despite the Undo click.
 *
 * The fix (FullTextSearchService.initializeFTS) installs the canonical
 * symmetric trigger pair: entities_fts mirrors the entities table exactly
 * (soft-deleted rows included; query-time `is_current = 1` filtering keeps
 * them out of results), and triggers are drop-recreated on startup so legacy
 * databases self-heal.
 *
 * @module tests/integration/kg/fts-soft-delete-restore
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { FullTextSearchService } from '../../../src/services/kg/search/FullTextSearchService';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
} from '../../helpers/test-database';
import {
  createEntityServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';

describe('entities_fts across soft delete → restore (undo)', () => {
  let db: TestDatabase;
  let entityService: EntityServiceFacade;
  let fts: FullTextSearchService;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    entityService = createEntityServiceFacade(db.instance);
    // Creates the entities_fts virtual table + the symmetric sync triggers
    fts = new FullTextSearchService(createDatabaseWrapper(db.instance));
    await fts.initialize();
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  /**
   * Count index rows matching a token by querying entities_fts DIRECTLY.
   * fullTextSearch() silently falls back to LIKE on FTS errors, which would
   * mask a corrupt index — a raw MATCH throws on corruption and counts only
   * true index hits.
   */
  function ftsMatchCount(token: string): number {
    const row = db.instance
      .prepare(
        `SELECT COUNT(*) AS c FROM entities_fts WHERE entities_fts MATCH ?`
      )
      .get(`"${token}"`) as { c: number };
    return row.c;
  }

  async function searchIds(token: string): Promise<string[]> {
    const result = await fts.fullTextSearch(token);
    expect(result.success).toBe(true);
    return (result.data ?? []).map((r) => r.entity.id);
  }

  async function createContact(): Promise<string> {
    const created = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: 'FtsUndo', last_name: 'Target' },
    });
    expect(created.success).toBe(true);
    expect(created.data).toBeDefined();
    return created.data!.id;
  }

  it('restores the entity and keeps the FTS index consistent across two delete→restore cycles', async () => {
    const id = await createContact();

    // Freshly created entity is indexed and findable
    expect(ftsMatchCount('FtsUndo')).toBe(1);
    expect(await searchIds('FtsUndo')).toContain(id);

    // Drift accumulated per cycle with the old asymmetric triggers — run the
    // full delete → restore cycle twice to prove the index stays consistent.
    for (let cycle = 1; cycle <= 2; cycle++) {
      const deleted = await entityService.deleteEntity(id);
      expect(deleted.success).toBe(true);
      expect(deleted.data).toBeDefined();
      const deletedAt = deleted.data!.deletedAt;

      // Mirror invariant: the soft-deleted row STAYS in the index (exactly
      // once — the update trigger replaced it, no dupes, no absence) ...
      expect(ftsMatchCount('FtsUndo')).toBe(1);
      // ... but search filters it out via is_current = 1
      expect(await searchIds('FtsUndo')).not.toContain(id);

      // THE pinned regression: restore used to roll back with
      // SQLITE_CORRUPT_VTAB from the unguarded FTS 'delete' trigger leg
      // firing against an index the soft delete had already emptied.
      const restored = await entityService.restoreEntity(id, deletedAt);
      expect(restored.success).toBe(true);
      expect(restored.data).toBe(true);

      // Entity is current again
      const row = db.instance
        .prepare(
          `SELECT is_current, deleted_at, valid_to FROM entities WHERE id = ?`
        )
        .get(id) as {
        is_current: number;
        deleted_at: string | null;
        valid_to: string | null;
      };
      expect(row.is_current).toBe(1);
      expect(row.deleted_at).toBeNull();
      expect(row.valid_to).toBeNull();

      // ... and searchable again, still exactly once in the index
      expect(ftsMatchCount('FtsUndo')).toBe(1);
      expect(await searchIds('FtsUndo')).toContain(id);
    }
  });

  it('hard DELETE of a soft-deleted entity does not corrupt the FTS index', async () => {
    const id = await createContact();
    const deleted = await entityService.deleteEntity(id);
    expect(deleted.success).toBe(true);

    // The AFTER DELETE trigger removes the mirrored index row — previously
    // this second unconditional 'delete' against an already-absent row was
    // the other corruption vector of the asymmetric trigger pair.
    expect(() =>
      db.instance.prepare(`DELETE FROM entities WHERE id = ?`).run(id)
    ).not.toThrow();
    expect(ftsMatchCount('FtsUndo')).toBe(0);

    // Index still healthy and writable: a new entity is indexed and matchable
    const otherId = await createContact();
    expect(ftsMatchCount('FtsUndo')).toBe(1);
    expect(await searchIds('FtsUndo')).toContain(otherId);
  });

  it('self-heals a database that still carries the legacy asymmetric triggers', async () => {
    // Simulate a legacy install: replace the symmetric triggers with the old
    // asymmetric set (the exact SQL shipped before the fix).
    db.instance.exec(`DROP TRIGGER IF EXISTS entities_fts_insert`);
    db.instance.exec(`DROP TRIGGER IF EXISTS entities_fts_update`);
    db.instance.exec(`DROP TRIGGER IF EXISTS entities_fts_delete`);
    db.instance.exec(`
      CREATE TRIGGER entities_fts_insert AFTER INSERT ON entities
      WHEN new.is_current = 1
      BEGIN
        INSERT INTO entities_fts(rowid, id, name, properties)
        VALUES (new.rowid, new.id, new.name, new.properties);
      END
    `);
    db.instance.exec(`
      CREATE TRIGGER entities_fts_delete AFTER DELETE ON entities BEGIN
        INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
        VALUES ('delete', old.rowid, old.id, old.name, old.properties);
      END
    `);
    db.instance.exec(`
      CREATE TRIGGER entities_fts_update AFTER UPDATE ON entities BEGIN
        INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
        VALUES ('delete', old.rowid, old.id, old.name, old.properties);
        INSERT INTO entities_fts(rowid, id, name, properties)
        SELECT new.rowid, new.id, new.name, new.properties
        WHERE new.is_current = 1;
      END
    `);

    // Reproduce the drift: soft delete under the legacy triggers removes the
    // FTS row without reinserting it.
    const id = await createContact();
    const deleted = await entityService.deleteEntity(id);
    expect(deleted.success).toBe(true);
    const deletedAt = deleted.data!.deletedAt;
    expect(ftsMatchCount('FtsUndo')).toBe(0);

    // App restart: a fresh FullTextSearchService init drops the legacy
    // triggers, installs the symmetric ones, and rebuilds the index.
    const healed = new FullTextSearchService(
      createDatabaseWrapper(db.instance)
    );
    await healed.initialize();

    // Restore (undo) now succeeds and the entity is searchable again.
    const restored = await entityService.restoreEntity(id, deletedAt);
    expect(restored.success).toBe(true);
    expect(ftsMatchCount('FtsUndo')).toBe(1);
    expect(await searchIds('FtsUndo')).toContain(id);
  });
});
