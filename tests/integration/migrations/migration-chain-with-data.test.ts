// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: full migration chain over LIVE data (upgrade path).
 *
 * Closes GAP #9 of the 2026-08-07 coverage-gap review (deferred-work.md,
 * 2026-08-08 MED section): every existing migration test exercises ONE
 * migration against a hand-built base schema; nothing proved that the WHOLE
 * chain, run by the production runner (createMigrator/umzug, per-migration
 * BEGIN/COMMIT, foreign_keys=ON — mirroring MainDatabaseService), survives a
 * database that already CONTAINS user data written at an early schema
 * version. No committed binary fixture: the "old" database is built by
 * running the real chain up to an early cut point and seeding rows via raw
 * SQL, exactly like a long-lived user install.
 *
 * Behavior classes pinned:
 *  - the remaining ~60 migrations run over live rows without error
 *  - row counts for entities/relations/observations are preserved
 *  - data transformations land: phone normalization rewrites
 *    properties.number to E.164 (20260424120000), the works_at_* VIRTUAL
 *    generated columns derive from seeded JSON (20260712000000)
 *  - a hydrated read through the real Entity/Relationship service facades
 *    returns the seeded values at head
 *  - PRAGMA integrity_check passes and PRAGMA foreign_key_check is empty
 *  - the entities_fts external-content table (created pre-upgrade by
 *    FullTextSearchService, the way a real install has it) is still
 *    queryable after the chain, and the startup FTS re-init
 *    (drop/recreate triggers + rebuild) restores exact search behavior on
 *    the migrated schema — the FTS-trigger area that just changed.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

// Real SQLite and real migration files on disk — the global setup mocks both.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

import { createMigrator } from '../../../src/database/migrationConfig';
import { FullTextSearchService } from '../../../src/services/kg/search/FullTextSearchService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

const MIGRATIONS_DIR = join(__dirname, '../../../src/database/migrations');

/**
 * Earliest cut point at which entities/relations/observations all exist
 * with the is_current column — i.e. the oldest schema a real install could
 * have written Contact data at. Everything after this runs over live rows.
 */
const CUT_MIGRATION = '20251004000000-add-missing-is-current-column.ts';

// ---------------------------------------------------------------------------
// Seed fixture (asserted verbatim after the chain)
// ---------------------------------------------------------------------------

const CONTACT_ID = 'mig-contact-1';
const COMPANY_ID = 'mig-company-1';
const EMAIL_ID = 'mig-email-1';
const PHONE_ID = 'mig-phone-1';
const WORKS_AT_ID = 'mig-rel-works-at';
const HAS_EMAIL_ID = 'mig-rel-has-email';
const HAS_PHONE_ID = 'mig-rel-has-phone';
const OBSERVATION_ID = 'mig-obs-1';

const CONTACT_PROPS = {
  first_name: 'Miga',
  last_name: 'Tester',
  bio: 'Survived the whole chain',
};
const EMAIL_ADDRESS = 'miga@chainworks.test';
/** Pre-E.164 Swiss mobile; 20260424120000 must rewrite it to +41791234567. */
const RAW_PHONE = '079 123 45 67';
const E164_PHONE = '+41791234567';
const WORKS_AT_PROPS = {
  title: 'Chain Engineer',
  start_date: '2024-01-01',
  is_current: true,
};

/** Minimal IDatabaseAccess over a raw handle for FullTextSearchService —
 *  deliberately NOT facade-factory's wrapper, whose contact_list_cache
 *  fixture would pre-create a table the chain must create itself
 *  (test-setup-masks-migration-gap trap). */
function makeIdb(db: BetterSqlite3.Database): IDatabaseAccess {
  return {
    db,
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    get: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).get(...(params as never[])),
    all: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...(params as never[])),
    run: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).run(...(params as never[])),
    prepare: (sql: string) => db.prepare(sql),
  } as unknown as IDatabaseAccess;
}

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

function count(db: BetterSqlite3.Database, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {
    n: number;
  };
  return row.n;
}

function seedLiveData(db: BetterSqlite3.Database): void {
  const insertEntity = db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, '2025-10-05 08:00:00', '2025-10-05 08:00:00')`
  );
  insertEntity.run(
    CONTACT_ID,
    'Contact',
    'Miga Tester',
    JSON.stringify(CONTACT_PROPS)
  );
  insertEntity.run(
    COMPANY_ID,
    'Company',
    'Chainworks AG',
    JSON.stringify({ name: 'Chainworks AG' })
  );
  insertEntity.run(
    EMAIL_ID,
    'Email',
    EMAIL_ADDRESS,
    JSON.stringify({ address: EMAIL_ADDRESS, type: 'work' })
  );
  insertEntity.run(
    PHONE_ID,
    'Phone',
    RAW_PHONE,
    JSON.stringify({ number: RAW_PHONE, type: 'mobile', country_code: 'CH' })
  );

  const insertRelation = db.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, ?, ?, 1)`
  );
  insertRelation.run(
    WORKS_AT_ID,
    CONTACT_ID,
    COMPANY_ID,
    'works_at',
    JSON.stringify(WORKS_AT_PROPS)
  );
  insertRelation.run(
    HAS_EMAIL_ID,
    CONTACT_ID,
    EMAIL_ID,
    'has_email',
    JSON.stringify({ is_primary: true, type: 'work' })
  );
  insertRelation.run(
    HAS_PHONE_ID,
    CONTACT_ID,
    PHONE_ID,
    'has_phone',
    JSON.stringify({ is_primary: true, type: 'mobile' })
  );

  db.prepare(
    `INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data, confidence)
     VALUES (?, ?, '2025-10-05 08:00:00', 'user', 'note_added', ?, 1.0)`
  ).run(OBSERVATION_ID, CONTACT_ID, JSON.stringify({ note: 'seed note' }));
}

describe('migration chain with live data', () => {
  let db: BetterSqlite3.Database;

  afterEach(() => {
    db?.close();
  });

  it('fresh install: the production runner executes every migration file in order', async () => {
    db = new Database(':memory:');
    // Mirror MainDatabaseService.applyStandardPragmas (the production
    // context migrations actually run in).
    db.pragma('foreign_keys = ON');

    const migrator = createMigrator(db);
    await expect(migrator.up()).resolves.toBeDefined();

    const files = migrationFiles();
    expect(files.length).toBeGreaterThan(60); // guard: enumeration not vacuous
    // Umzug storage logs one row per executed migration.
    expect(count(db, 'migrations')).toBe(files.length);

    // Core KG tables exist and the DB is structurally sound.
    for (const table of ['entities', 'relations', 'observations']) {
      expect(
        db
          .prepare(
            `SELECT name FROM sqlite_master WHERE type='table' AND name=?`
          )
          .get(table)
      ).toBeDefined();
    }
    expect(db.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }]);
  });

  it('upgrade path: data seeded at the earliest post-core schema survives the rest of the chain', async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // --- Phase 1: old install — migrate to the cut point ------------------
    const migrator = createMigrator(db);
    await migrator.up({ to: CUT_MIGRATION });

    // Sanity: the cut point actually ran and left the early schema.
    expect(count(db, 'migrations')).toBe(3);
    expect(
      (db.pragma('table_info(relations)') as Array<{ name: string }>).map(
        (c) => c.name
      )
    ).toContain('is_current');

    // The pre-upgrade app had FTS running: create entities_fts + triggers
    // the exact way the runtime does (FullTextSearchService.initializeFTS),
    // BEFORE the user data lands — so the triggers index the inserts.
    const oldFts = new FullTextSearchService(makeIdb(db));
    await oldFts.initialize();
    expect(
      db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='entities_fts'`
        )
        .get()
    ).toBeDefined();

    // --- Phase 2: user writes data at the old schema ----------------------
    seedLiveData(db);

    // FTS triggers indexed the seeded contact (proves the fixture is live).
    const preUpgradeHit = db
      .prepare(
        `SELECT f.id FROM entities_fts f WHERE entities_fts MATCH 'Miga'`
      )
      .all() as Array<{ id: string }>;
    expect(preUpgradeHit.map((r) => r.id)).toContain(CONTACT_ID);

    const countsBefore = {
      entities: count(db, 'entities'),
      relations: count(db, 'relations'),
      observations: count(db, 'observations'),
    };
    expect(countsBefore).toEqual({
      entities: 4,
      relations: 3,
      observations: 1,
    });
    await oldFts.shutdown?.();

    // --- Phase 3: app update — run the REMAINING migrations to head -------
    await expect(migrator.up()).resolves.toBeDefined();
    expect(count(db, 'migrations')).toBe(migrationFiles().length);

    // --- No data loss ------------------------------------------------------
    expect({
      entities: count(db, 'entities'),
      relations: count(db, 'relations'),
      observations: count(db, 'observations'),
    }).toEqual(countsBefore);

    // --- Structural soundness ---------------------------------------------
    expect(db.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }]);
    expect(db.pragma('foreign_key_check')).toEqual([]);

    // --- Data migrations transformed the live rows ------------------------
    // 20260424120000-normalize-phone-entities: raw CH number -> E.164.
    const phoneProps = JSON.parse(
      (
        db
          .prepare(`SELECT properties FROM entities WHERE id = ?`)
          .get(PHONE_ID) as { properties: string }
      ).properties
    );
    expect(phoneProps.number).toBe(E164_PHONE);
    expect(phoneProps.country).toBe('CH');
    expect(phoneProps.original_number).toBe(RAW_PHONE);

    // 20260712000000-promote-employment-temporality: VIRTUAL generated
    // columns derive from the works_at properties JSON seeded BEFORE the
    // migration existed.
    const worksAtRow = db
      .prepare(
        `SELECT works_at_start_date AS s, works_at_end_date AS e, properties
         FROM relations WHERE id = ?`
      )
      .get(WORKS_AT_ID) as { s: string | null; e: string | null };
    expect(worksAtRow.s).toBe(WORKS_AT_PROPS.start_date);
    expect(worksAtRow.e).toBeNull();

    // The dead column is gone (the drop ran against the live table).
    const entityCols = (
      db.pragma('table_info(entities)') as Array<{ name: string }>
    ).map((c) => c.name);
    expect(entityCols).not.toContain('valid_from');

    // --- entities_fts is still queryable post-chain (pre-restart) ---------
    // The external-content table must not have been corrupted or dropped by
    // the chain, even before the app's startup re-init heals trigger drift.
    expect(count(db, 'entities_fts')).toBeGreaterThanOrEqual(4);

    // --- Startup at the new version: FTS re-init + exact search behavior --
    const newFts = new FullTextSearchService(makeIdb(db));
    await newFts.initialize();
    const searchResult = await newFts.fullTextSearch('Miga', ['Contact'], 10);
    expect(searchResult.success).toBe(true);
    expect(searchResult.data!.map((r) => r.entity.id)).toContain(CONTACT_ID);

    // Triggers were recreated against the MIGRATED entities table: a fresh
    // insert must be immediately searchable (the FTS-trigger regression
    // surface — feedback fts5 class).
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES ('post-chain-1', 'Contact', 'Zaphod Postchain', '{}', 1)`
    ).run();
    const postChainHit = await newFts.fullTextSearch('Zaphod', undefined, 10);
    expect(postChainHit.success).toBe(true);
    expect(postChainHit.data!.map((r) => r.entity.id)).toContain(
      'post-chain-1'
    );
    await newFts.shutdown?.();

    // --- Hydrated read through the REAL service facades at head -----------
    const entityService = createEntityServiceFacade(db);
    await entityService.initialize();
    const contactRead = await entityService.getEntity(CONTACT_ID);
    expect(contactRead.success).toBe(true);
    expect(contactRead.data?.properties?.first_name).toBe(
      CONTACT_PROPS.first_name
    );
    expect(contactRead.data?.properties?.last_name).toBe(
      CONTACT_PROPS.last_name
    );
    expect(contactRead.data?.properties?.bio).toBe(CONTACT_PROPS.bio);

    const relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();
    const relRead = await relationshipService.getBatchRelationships([
      CONTACT_ID,
    ]);
    expect(relRead.success).toBe(true);
    const rels = relRead.data![CONTACT_ID] ?? [];
    const byType = (t: string) => rels.filter((r) => r.relation_type === t);
    expect(byType('works_at')).toHaveLength(1);
    expect(byType('works_at')[0].to_entity_id).toBe(COMPANY_ID);
    expect(byType('works_at')[0].properties?.title).toBe(WORKS_AT_PROPS.title);
    expect(byType('has_email')).toHaveLength(1);
    expect(byType('has_email')[0].to_entity_id).toBe(EMAIL_ID);
    expect(byType('has_phone')).toHaveLength(1);

    const emailRead = await entityService.getEntity(EMAIL_ID);
    expect(emailRead.success).toBe(true);
    expect(emailRead.data?.properties?.address).toBe(EMAIL_ADDRESS);

    await entityService.shutdown?.();
    await relationshipService.shutdown?.();
  }, 60000);
});
