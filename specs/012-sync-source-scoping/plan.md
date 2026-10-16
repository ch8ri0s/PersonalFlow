# Sync Source Scoping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scope the shared sync engine by sync **source** rather than by **connector**, so a provider with several accounts and several delta streams can plug into the frozen `SyncEngine` without forking it.

**Architecture:** `contact_source_records` gains a `source` column and keys its identity on `UNIQUE (source, remote_id)` instead of `UNIQUE (connector, remote_id)` — `connector` stays untouched as the provenance key that feeds dedup survivorship. A new `sync_cursors` table, keyed by source, replaces the fixed Apple settings keys, with the live cursor carried over by migration. `LocalStore` becomes constructor-bound to exactly one source and exposes `readonly source`, which `SyncEngine.run()` asserts against the connector's source at run start.

**Tech Stack:** TypeScript, Electron main process, better-sqlite3(-multiple-ciphers), Zod for DB-bound shape validation, Vitest (`node` and `node-db` projects).

**Spec:** [`specs/012-sync-source-scoping/spec.md`](./spec.md) — read it first. This plan states _how_; the spec states _why_, including the alternatives rejected.

**BMAD:** Story 54.0 (`_bmad-output/implementation-artifacts/54-0-shared-sync-core-source-scoping.md`) · **Issue:** `PersonalFlow-bv4`

## Global Constraints

- **Backend is `snake_case`**: SQL columns, service/handler properties, Zod DB schemas. Frontend is `camelCase`. Conversion happens only at the typed IPC bridge, never inside services (AD-5).
- **Migrations must be self-contained**: node builtins and type-only imports only. They run standalone under `ELECTRON_RUN_AS_NODE=1` with `TS_NODE_TRANSPILE_ONLY=1`, where cross-tree value imports do not resolve — a fresh install crashes at startup. Inline any constant you need.
- **Migration filenames** are `YYYYMMDD000000-name.ts`, zero-padded to midnight. A second migration on the same day uses `010000` (precedent: `20260713000000-sync-conflicts.ts` and `20260713010000-cutover-…`).
- **Never edit a shipped migration** — fix forward with a new one.
- **`IDatabaseAccess` has no `.get()`** on the handle itself; `this.db.prepare(sql).get(...)` is correct and is what existing repositories do. `prepare` already LRU-caches. Multi-statement DDL needs `exec`.
- **Every repository class needs a test** — `npm run check:repo-coverage` fails CI without one, in the same PR.
- **Transaction-participating repos must not swallow errors** in try/catch — let them propagate so the transaction rolls back.
- **`ON CONFLICT(cols)` requires a UNIQUE on exactly that column set.**
- **CI gates:** typecheck, lint, ≥80% diff coverage on changed lines, `check:repo-coverage`, `check:components`, `check:circular`, blocking `Integration (related)`. `mutation:diff` does **not** apply — the Stryker allowlist is seven dedup/transform files, none in sync or migrations.
- **Naming collision to keep straight:** the `entities` table already has its own `source TEXT` column (entity-level provenance, unrelated). This plan's `source` is on `contact_source_records` and means sync scope. Do not conflate them.

---

## File Structure

**PR1 — schema**

| File                                                                                                 | Responsibility                                                                 |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Create: `src/database/migrations/20260920000000-add-source-to-contact-source-records.ts`             | Table rebuild: add `source`, swap the UNIQUE, backfill `source = connector`    |
| Create: `tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts` | up/down, backfill correctness, the no-violation property, constraint behaviour |
| Create: `src/database/migrations/20260920010000-add-sync-cursors.ts`                                 | `sync_cursors` table + Apple cursor carry-over from Setting entities           |
| Create: `tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts`                     | up/down, carry-over with and without a token                                   |

**PR2 — contract**

| File                                                                        | Responsibility                                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Create: `src/repositories/SyncCursorStore.ts`                               | Per-source cursor persistence over `sync_cursors`                                                |
| Create: `tests/unit/repositories/SyncCursorStore.test.ts`                   | Round-trip, per-source isolation (required by `check:repo-coverage`)                             |
| Modify: `src/repositories/ContactSourceRecordRepository.ts`                 | `source` on input/record, `getBySource`, `getBySourceRemoteId`, `ON CONFLICT(source, remote_id)` |
| Modify: `tests/unit/repositories/ContactSourceRecordRepository.test.ts`     | Source-scoped reads, cross-source non-collision                                                  |
| Modify: `src/services/kg/sync/SyncConnector.types.ts`                       | `readonly source: string` on `LocalStore`                                                        |
| Modify: `src/plugins/apple-contacts/sync/AppleLocalStore.ts`                | Constructor-bound source; source-scoped reads and writes                                         |
| Modify: `src/services/kg/sync/SyncEngine.ts:117-119`                        | Run-start source assertion                                                                       |
| Modify: `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts:362-363` | Wire `'apple'` into the store; construct `SyncCursorStore`                                       |
| Modify: `src/plugins/apple-contacts/sync/AppleSyncTokenStore.ts`            | Shrink to the cutover flag only                                                                  |
| Modify: 4 other `upsert` call sites (Task 4)                                | Pass `source`                                                                                    |

---

## Task 1: Migration — `source` column and constraint swap

**Files:**

- Create: `src/database/migrations/20260920000000-add-source-to-contact-source-records.ts`
- Test: `tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts`

**Interfaces:**

- Consumes: the existing `contact_source_records` table from `20260707000000-add-contact-source-records.ts`
- Produces: `contact_source_records` with `source TEXT NOT NULL` and `UNIQUE (source, remote_id)`. Task 4 relies on that exact constraint for its `ON CONFLICT(source, remote_id)`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260920000000-add-source-to-contact-source-records
 *
 * Story 54.0 AC1/AC2: verifies the table rebuild adds `source`, swaps the
 * uniqueness constraint to (source, remote_id), backfills source = connector,
 * and that the backfill provably cannot violate the new constraint.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1
    );
    CREATE TABLE contact_source_records (
      id           TEXT PRIMARY KEY,
      entity_id    TEXT NOT NULL,
      connector    TEXT NOT NULL,
      remote_id    TEXT,
      payload      TEXT NOT NULL,
      provenance   TEXT NOT NULL,
      observed_at  INTEGER NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      UNIQUE (connector, remote_id)
    );
    CREATE INDEX idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `);
  return db;
}

function seedEntity(db: DatabaseInstance, id: string): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, 'Contact', ?, '{}', 1)`
  ).run(id, id);
}

function seedRecord(
  db: DatabaseInstance,
  opts: {
    id: string;
    entityId: string;
    connector: string;
    remoteId: string | null;
  }
): void {
  db.prepare(
    `INSERT INTO contact_source_records
       (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, '{"a":1}', '{}', 1, 1, 1)`
  ).run(opts.id, opts.entityId, opts.connector, opts.remoteId);
}

function columnNames(db: DatabaseInstance, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return rows.map((r) => r.name);
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!row;
}

describe('20260920000000-add-source-to-contact-source-records', () => {
  let db: DatabaseInstance;

  beforeEach(() => {
    db = createTestDatabase();
    seedEntity(db, 'e1');
    seedEntity(db, 'e2');
  });

  afterEach(() => {
    db.close();
  });

  it('adds source and backfills it from connector for every row', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'a1',
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'linkedin',
      remoteId: 'l1',
    });
    seedRecord(db, {
      id: 'r3',
      entityId: 'e1',
      connector: 'unknown',
      remoteId: null,
    });

    await up(db);

    expect(columnNames(db, 'contact_source_records')).toContain('source');
    const rows = db
      .prepare(
        `SELECT id, connector, source FROM contact_source_records ORDER BY id`
      )
      .all() as Array<{ id: string; connector: string; source: string }>;
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.source).toBe(row.connector);
    }
  });

  it('cannot violate the new constraint on a database at the old constraint limit', async () => {
    // Same remote_id under two different connectors — legal before, and must
    // stay legal after, because (source, remote_id) is byte-identical to the
    // old (connector, remote_id) once source = connector.
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'shared',
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'gmail',
      remoteId: 'shared',
    });

    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM contact_source_records`)
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it('keys uniqueness on (source, remote_id) after migrating', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'x',
    });
    await up(db);

    // Same remote_id under a DIFFERENT source is now allowed.
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r2','e2','outlook','outlook:acct-b','x','{}','{}',1,1,1)`
        )
        .run()
    ).not.toThrow();

    // A duplicate within one source is rejected.
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r3','e1','apple','apple','x','{}','{}',1,1,1)`
        )
        .run()
    ).toThrow(/UNIQUE/i);
  });

  it('preserves NULL remote_id rows as mutually non-colliding', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: null,
    });
    seedRecord(db, {
      id: 'r2',
      entityId: 'e2',
      connector: 'apple',
      remoteId: null,
    });
    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM contact_source_records`)
      .get() as { n: number };
    expect(count.n).toBe(2);
  });

  it('recreates both supporting indexes', async () => {
    await up(db);
    expect(indexExists(db, 'idx_contact_source_records_entity')).toBe(true);
    expect(indexExists(db, 'idx_contact_source_records_conn_remote')).toBe(
      true
    );
  });

  it('down() drops source and restores the connector-keyed constraint', async () => {
    seedRecord(db, {
      id: 'r1',
      entityId: 'e1',
      connector: 'apple',
      remoteId: 'x',
    });
    await up(db);
    await down(db);

    expect(columnNames(db, 'contact_source_records')).not.toContain('source');
    expect(() =>
      db
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('r9','e2','apple','x','{}','{}',1,1,1)`
        )
        .run()
    ).toThrow(/UNIQUE/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts --project node-db`

Expected: FAIL — cannot resolve the migration module (it does not exist yet).

- [ ] **Step 3: Write the migration**

Create `src/database/migrations/20260920000000-add-source-to-contact-source-records.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 54.0 AC1/AC2 — source scoping, phase 1 of 2.
 *
 * Adds `source` to `contact_source_records` and moves identity from
 * `UNIQUE(connector, remote_id)` to `UNIQUE(source, remote_id)`. SQLite cannot
 * drop a UNIQUE constraint, so this is a table rebuild.
 *
 * `connector` is deliberately KEPT and untouched: it is the provenance key
 * that feeds `connectorToSource` -> `MergeSource` -> survivorship priority in
 * `candidateOrdering.ts`, plus `FellegiSunterMatcher.sameSource`. Widening it
 * to an account-qualified value would fail the connector-shaped lookup in the
 * priority table and SILENTLY DEMOTE the candidate rather than erroring.
 * `source` is a separate concept: which delta stream owns this ident.
 *
 * Safety: the backfill sets `source = connector`, so `(source, remote_id)` is
 * byte-identical to the old `(connector, remote_id)`. The new constraint
 * therefore admits exactly the rows the old one did and cannot fail against a
 * live database. Asserted by test, not left as reasoning.
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Adding source to contact_source_records (table rebuild)...');

  // PRAGMA foreign_keys is a NO-OP inside a transaction — it must be set
  // before BEGIN and restored after COMMIT.
  db.pragma('foreign_keys = OFF');
  try {
    const rebuild = db.transaction(() => {
      db.exec(`
        CREATE TABLE contact_source_records_new (
          id           TEXT PRIMARY KEY,
          entity_id    TEXT NOT NULL,
          connector    TEXT NOT NULL,
          source       TEXT NOT NULL,
          remote_id    TEXT,
          payload      TEXT NOT NULL,
          provenance   TEXT NOT NULL,
          observed_at  INTEGER NOT NULL,
          created_at   INTEGER NOT NULL,
          updated_at   INTEGER NOT NULL,
          FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
          UNIQUE (source, remote_id)
        );

        INSERT INTO contact_source_records_new
          (id, entity_id, connector, source, remote_id, payload, provenance,
           observed_at, created_at, updated_at)
        SELECT
           id, entity_id, connector, connector, remote_id, payload, provenance,
           observed_at, created_at, updated_at
        FROM contact_source_records;

        DROP TABLE contact_source_records;
        ALTER TABLE contact_source_records_new RENAME TO contact_source_records;

        CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
          ON contact_source_records(entity_id);
        CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
          ON contact_source_records(connector, remote_id);
      `);
    });
    rebuild();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  console.log('contact_source_records now keyed on (source, remote_id)');
}

/**
 * Reverses the rebuild. Rows whose `source` diverged from `connector` (i.e.
 * multi-account rows written after this migration) collapse back onto the
 * connector key and MAY collide — that is inherent to reverting a widening,
 * and is why `down()` is a development affordance, not a production path.
 */
export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting contact_source_records to (connector, remote_id)...');

  db.pragma('foreign_keys = OFF');
  try {
    const rebuild = db.transaction(() => {
      db.exec(`
        CREATE TABLE contact_source_records_old (
          id           TEXT PRIMARY KEY,
          entity_id    TEXT NOT NULL,
          connector    TEXT NOT NULL,
          remote_id    TEXT,
          payload      TEXT NOT NULL,
          provenance   TEXT NOT NULL,
          observed_at  INTEGER NOT NULL,
          created_at   INTEGER NOT NULL,
          updated_at   INTEGER NOT NULL,
          FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
          UNIQUE (connector, remote_id)
        );

        INSERT INTO contact_source_records_old
          (id, entity_id, connector, remote_id, payload, provenance,
           observed_at, created_at, updated_at)
        SELECT
           id, entity_id, connector, remote_id, payload, provenance,
           observed_at, created_at, updated_at
        FROM contact_source_records;

        DROP TABLE contact_source_records;
        ALTER TABLE contact_source_records_old RENAME TO contact_source_records;

        CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
          ON contact_source_records(entity_id);
        CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
          ON contact_source_records(connector, remote_id);
      `);
    });
    rebuild();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  console.log('contact_source_records reverted');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts --project node-db`

Expected: PASS, 6 tests.

- [ ] **Step 5: Verify typecheck and lint**

Run: `npm run typecheck && npx eslint src/database/migrations/20260920000000-add-source-to-contact-source-records.ts`

Expected: both clean.

- [ ] **Step 6: Commit**

```bash
git add src/database/migrations/20260920000000-add-source-to-contact-source-records.ts tests/unit/database/migrations/20260920000000-add-source-to-contact-source-records.test.ts
git commit -m "feat(sync): key contact_source_records on (source, remote_id)

Adds a source column and swaps the uniqueness constraint via table
rebuild. connector is kept untouched as the provenance key feeding
survivorship priority. Backfill source = connector, which is provably
incapable of violating the new constraint.

Story 54.0 AC1/AC2. Refs PersonalFlow-bv4."
```

---

## Task 2: Migration — `sync_cursors` and the Apple cursor carry-over

**Files:**

- Create: `src/database/migrations/20260920010000-add-sync-cursors.ts`
- Test: `tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts`

**Interfaces:**

- Consumes: the `entities` table (Setting entities hold the current Apple cursor)
- Produces: `sync_cursors(source TEXT PRIMARY KEY, token TEXT, last_completed_at TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`. Task 3's `SyncCursorStore` reads and writes exactly these columns.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260920010000-add-sync-cursors
 *
 * Story 54.0 AC3/AC4/AC5: the per-source cursor table, the carry-over of the
 * live Apple cursor out of Setting entities, and an honest down().
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260920010000-add-sync-cursors';

type DatabaseInstance = BetterSqlite3.Database;

const TOKEN_KEY = 'appleSync.engine.historyToken';
const LAST_COMPLETED_KEY = 'appleSync.engine.lastSyncCompletedAt';
const CUTOVER_FLAG_KEY = 'appleSync.engine.cutoverResyncDone';

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1
    );
  `);
  return db;
}

function seedSetting(
  db: DatabaseInstance,
  key: string,
  value: unknown,
  isCurrent = 1
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, 'Setting', ?, ?, ?)`
  ).run(key, key, JSON.stringify({ key, value }), isCurrent);
}

function settingExists(db: DatabaseInstance, key: string): boolean {
  const row = db
    .prepare(
      `SELECT id FROM entities WHERE type='Setting' AND json_extract(properties,'$.key') = ?`
    )
    .get(key) as { id: string } | undefined;
  return !!row;
}

describe('20260920010000-add-sync-cursors', () => {
  let db: DatabaseInstance;

  beforeEach(() => {
    db = createTestDatabase();
  });

  afterEach(() => {
    db.close();
  });

  it('creates sync_cursors keyed by source', async () => {
    await up(db);
    const row = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='sync_cursors'`
      )
      .get() as { name: string } | undefined;
    expect(row).toBeDefined();

    db.prepare(
      `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
       VALUES ('outlook:a', 't1', NULL, 1, 1)`
    ).run();
    expect(() =>
      db
        .prepare(
          `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
           VALUES ('outlook:a', 't2', NULL, 1, 1)`
        )
        .run()
    ).toThrow(/UNIQUE|PRIMARY/i);
  });

  it('carries the live Apple cursor over and removes the old settings', async () => {
    seedSetting(db, TOKEN_KEY, 'BASE64TOKEN==');
    seedSetting(db, LAST_COMPLETED_KEY, '2026-09-01T10:00:00.000Z');
    seedSetting(db, CUTOVER_FLAG_KEY, true);

    await up(db);

    const cursor = db
      .prepare(
        `SELECT source, token, last_completed_at FROM sync_cursors WHERE source='apple'`
      )
      .get() as
      | { source: string; token: string; last_completed_at: string | null }
      | undefined;
    expect(cursor).toBeDefined();
    expect(cursor!.token).toBe('BASE64TOKEN==');
    expect(cursor!.last_completed_at).toBe('2026-09-01T10:00:00.000Z');

    expect(settingExists(db, TOKEN_KEY)).toBe(false);
    expect(settingExists(db, LAST_COMPLETED_KEY)).toBe(false);
    // The cutover flag is NOT cursor state and must survive untouched.
    expect(settingExists(db, CUTOVER_FLAG_KEY)).toBe(true);
  });

  it('seeds no row and does not throw when there is no token', async () => {
    await expect(up(db)).resolves.not.toThrow();
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM sync_cursors`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });

  it('ignores a null-valued or soft-deleted token setting', async () => {
    seedSetting(db, TOKEN_KEY, null);
    await up(db);
    const count = db
      .prepare(`SELECT COUNT(*) AS n FROM sync_cursors`)
      .get() as { n: number };
    expect(count.n).toBe(0);
  });

  it('down() writes the token back to a Setting before dropping the table', async () => {
    seedSetting(db, TOKEN_KEY, 'BASE64TOKEN==');
    await up(db);
    await down(db);

    const table = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='sync_cursors'`
      )
      .get() as { name: string } | undefined;
    expect(table).toBeUndefined();

    const restored = db
      .prepare(
        `SELECT json_extract(properties,'$.value') AS value FROM entities
         WHERE type='Setting' AND json_extract(properties,'$.key') = ?`
      )
      .get(TOKEN_KEY) as { value: string } | undefined;
    expect(restored?.value).toBe('BASE64TOKEN==');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts --project node-db`

Expected: FAIL — module not found.

- [ ] **Step 3: Write the migration**

Create `src/database/migrations/20260920010000-add-sync-cursors.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 54.0 AC3/AC4/AC5 — source scoping, phase 2 of 2.
 *
 * Introduces `sync_cursors`, a per-source cursor store replacing the fixed
 * Apple settings keys, and carries the LIVE Apple cursor over rather than
 * dropping it.
 *
 * Why carry over: dropping the cursor forces a full resync, which runs
 * `isFullResync()` — the path `deferred-work.md` flags as a mass-tombstone
 * data-loss vector with no secondary guard. That guard is a sibling story
 * (`PersonalFlow-icx`) and does not exist yet. Do not exercise an unguarded
 * data-loss path on live address-book data for convenience.
 *
 * Settings are KG entities, not a table. Keys are inlined verbatim per the
 * self-contained-migration rule — they are frozen persisted strings, mirroring
 * how `20260713010000-cutover-…` inlines the same constants.
 */

// Frozen persisted keys — inlined from AppleSyncTokenStore.ts.
const APPLE_SYNC_ENGINE_TOKEN_KEY = 'appleSync.engine.historyToken';
const APPLE_SYNC_LAST_COMPLETED_AT_KEY = 'appleSync.engine.lastSyncCompletedAt';

/** The source key the Apple connector runs under (single address book). */
const APPLE_SOURCE = 'apple';

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!row;
}

/** Reads a Setting entity's value, or null when absent/soft-deleted/null. */
function readSetting(db: Database.Database, key: string): string | null {
  if (!tableExists(db, 'entities')) return null;
  const row = db
    .prepare(
      `SELECT json_extract(properties, '$.value') AS value FROM entities
       WHERE type = 'Setting' AND is_current = 1
         AND json_extract(properties, '$.key') = ?`
    )
    .get(key) as { value: unknown } | undefined;
  if (!row || typeof row.value !== 'string' || !row.value) return null;
  return row.value;
}

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating sync_cursors table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_cursors (
      source            TEXT PRIMARY KEY,
      token             TEXT,
      last_completed_at TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL
    )
  `);

  const token = readSetting(db, APPLE_SYNC_ENGINE_TOKEN_KEY);
  if (token === null) {
    console.log('No Apple engine cursor to carry over — next run resyncs.');
    return;
  }

  const lastCompletedAt = readSetting(db, APPLE_SYNC_LAST_COMPLETED_AT_KEY);
  const now = Date.now();

  const carryOver = db.transaction(() => {
    db.prepare(
      `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(source) DO UPDATE SET
         token = excluded.token,
         last_completed_at = excluded.last_completed_at,
         updated_at = excluded.updated_at`
    ).run(APPLE_SOURCE, token, lastCompletedAt, now, now);

    // Remove ONLY the two cursor-state keys. `cutoverResyncDone` is a one-time
    // Apple migration flag and `identMap` is deleted by PersonalFlow-tc4 —
    // neither is cursor state and neither belongs to this migration.
    db.prepare(
      `DELETE FROM entities WHERE type='Setting'
         AND json_extract(properties,'$.key') IN (?, ?)`
    ).run(APPLE_SYNC_ENGINE_TOKEN_KEY, APPLE_SYNC_LAST_COMPLETED_AT_KEY);
  });
  carryOver();

  console.log('Apple engine cursor carried over into sync_cursors.');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping sync_cursors (restoring the Apple cursor first)...');

  if (tableExists(db, 'sync_cursors') && tableExists(db, 'entities')) {
    const row = db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(APPLE_SOURCE) as
      { token: string | null; last_completed_at: string | null } | undefined;

    // Write the cursor back so a rollback does not silently force a resync.
    if (row?.token) {
      const restore = db.transaction(() => {
        db.prepare(
          `INSERT INTO entities (id, type, name, properties, is_current)
           VALUES (?, 'Setting', ?, ?, 1)
           ON CONFLICT(id) DO UPDATE SET properties = excluded.properties, is_current = 1`
        ).run(
          APPLE_SYNC_ENGINE_TOKEN_KEY,
          APPLE_SYNC_ENGINE_TOKEN_KEY,
          JSON.stringify({
            key: APPLE_SYNC_ENGINE_TOKEN_KEY,
            value: row.token,
          })
        );
        if (row.last_completed_at) {
          db.prepare(
            `INSERT INTO entities (id, type, name, properties, is_current)
             VALUES (?, 'Setting', ?, ?, 1)
             ON CONFLICT(id) DO UPDATE SET properties = excluded.properties, is_current = 1`
          ).run(
            APPLE_SYNC_LAST_COMPLETED_AT_KEY,
            APPLE_SYNC_LAST_COMPLETED_AT_KEY,
            JSON.stringify({
              key: APPLE_SYNC_LAST_COMPLETED_AT_KEY,
              value: row.last_completed_at,
            })
          );
        }
      });
      restore();
    }
  }

  db.exec(`DROP TABLE IF EXISTS sync_cursors;`);
  console.log('sync_cursors dropped');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts --project node-db`

Expected: PASS, 5 tests.

- [ ] **Step 5: Run both migrations against a real dev database**

```bash
rm -f ~/Library/Application\ Support/PersonalFlow/database-dev.db
npm run migration:up
npm run migration:pending
```

Expected: both migrations apply cleanly; `migration:pending` lists nothing.

- [ ] **Step 6: Commit and open PR1**

```bash
git add src/database/migrations/20260920010000-add-sync-cursors.ts tests/unit/database/migrations/20260920010000-add-sync-cursors.test.ts
git commit -m "feat(sync): add sync_cursors and carry the Apple cursor over

Per-source cursor table replacing the fixed Apple settings keys. The live
cursor is migrated rather than dropped, because dropping it would force a
resync through isFullResync() — the unguarded mass-tombstone path
deferred-work.md flags. down() writes the cursor back.

Story 54.0 AC3/AC4/AC5. Refs PersonalFlow-bv4."
```

**PR1 ends here.** It is schema-only: nothing reads `source` or `sync_cursors` yet. Open it, get it merged, then start Task 3.

---

## Task 3: `SyncCursorStore`

**Files:**

- Create: `src/repositories/SyncCursorStore.ts`
- Test: `tests/unit/repositories/SyncCursorStore.test.ts`

**Interfaces:**

- Consumes: `sync_cursors` from Task 2; `IDatabaseAccess` from `src/types/IDatabaseAccess`
- Produces: `class SyncCursorStore` with `load(source: string): string | null`, `save(source: string, token: string): void`, `clear(source: string): void`, `loadLastCompletedAt(source: string): string | null`. Task 7 constructs it and calls exactly these.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/repositories/SyncCursorStore.test.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.0 AC8 — per-source cursor persistence. The isolation test is the
 * point: two sources must never see each other's cursor.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { SyncCursorStore } from '../../../src/repositories/SyncCursorStore';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

type DatabaseInstance = BetterSqlite3.Database;

function createDb(): DatabaseInstance {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE sync_cursors (
      source            TEXT PRIMARY KEY,
      token             TEXT,
      last_completed_at TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL
    )
  `);
  return db;
}

describe('SyncCursorStore', () => {
  let db: DatabaseInstance;
  let store: SyncCursorStore;

  beforeEach(() => {
    db = createDb();
    store = new SyncCursorStore(db as unknown as IDatabaseAccess);
  });

  afterEach(() => {
    db.close();
  });

  it('returns null for a source that has never synced', () => {
    expect(store.load('apple')).toBeNull();
    expect(store.loadLastCompletedAt('apple')).toBeNull();
  });

  it('round-trips a cursor and stamps a completion time', () => {
    store.save('apple', 'TOKEN-1');
    expect(store.load('apple')).toBe('TOKEN-1');
    expect(store.loadLastCompletedAt('apple')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('overwrites the cursor for the same source', () => {
    store.save('apple', 'TOKEN-1');
    store.save('apple', 'TOKEN-2');
    expect(store.load('apple')).toBe('TOKEN-2');
  });

  it('keeps two sources completely isolated', () => {
    store.save('outlook:acct-a', 'A-TOKEN');
    store.save('outlook:acct-b', 'B-TOKEN');

    expect(store.load('outlook:acct-a')).toBe('A-TOKEN');
    expect(store.load('outlook:acct-b')).toBe('B-TOKEN');

    store.clear('outlook:acct-a');
    expect(store.load('outlook:acct-a')).toBeNull();
    expect(store.load('outlook:acct-b')).toBe('B-TOKEN');
  });

  it('clear() on an unknown source is a no-op, not an error', () => {
    expect(() => store.clear('never-synced')).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/repositories/SyncCursorStore.test.ts --project node-db`

Expected: FAIL — `SyncCursorStore` module not found.

- [ ] **Step 3: Write the implementation**

Create `src/repositories/SyncCursorStore.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncCursorStore — per-source cursor persistence over `sync_cursors`
 * (Story 54.0 AC8).
 *
 * VOCABULARY: the core speaks *cursor*, not *token*. `token` is overloaded
 * against `oauth_tokens`/`OAuthTokenStore`, and the Outlook connector will
 * hold both an OAuth token and a delta cursor in one class — they must not
 * share a noun there. The COLUMN stays `token` because that is what the value
 * is: a provider-issued opaque string. `PersonalFlow-4i6` completes the rename
 * across the `SyncConnector` surface.
 *
 * Conventions mirror `SyncStatusRepository`: synchronous
 * `this.db.prepare(sql).get/all/run`, snake_case columns, camelCase methods.
 * Errors propagate — this store participates in caller transactions and must
 * not swallow failures.
 *
 * @module repositories/SyncCursorStore
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

interface SyncCursorRow {
  token: string | null;
  last_completed_at: string | null;
}

export class SyncCursorStore {
  constructor(private readonly db: IDatabaseAccess) {}

  /** The persisted cursor for `source`, or null when none has been stored. */
  load(source: string): string | null {
    const row = this.db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(source) as SyncCursorRow | undefined;
    return row?.token ?? null;
  }

  /**
   * Persist the cursor after a fully successful, non-aborted run, stamping
   * the completion time alongside it. Callers MUST NOT call this when the run
   * aborted or had per-item failures — an undefined new cursor means "keep the
   * current one".
   */
  save(source: string, token: string): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sync_cursors (source, token, last_completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(source) DO UPDATE SET
           token = excluded.token,
           last_completed_at = excluded.last_completed_at,
           updated_at = excluded.updated_at`
      )
      .run(source, token, new Date(now).toISOString(), now, now);
  }

  /** Clear the cursor for `source`, driving the resync-first path. */
  clear(source: string): void {
    this.db.prepare(`DELETE FROM sync_cursors WHERE source = ?`).run(source);
  }

  /** ISO timestamp of the last fully successful run, or null if never. */
  loadLastCompletedAt(source: string): string | null {
    const row = this.db
      .prepare(
        `SELECT token, last_completed_at FROM sync_cursors WHERE source = ?`
      )
      .get(source) as SyncCursorRow | undefined;
    return row?.last_completed_at ?? null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/repositories/SyncCursorStore.test.ts --project node-db`

Expected: PASS, 5 tests.

- [ ] **Step 5: Verify the repo-coverage gate accepts it**

Run: `npm run check:repo-coverage`

Expected: pass — `SyncCursorStore` has a test in the same commit.

- [ ] **Step 6: Commit**

```bash
git add src/repositories/SyncCursorStore.ts tests/unit/repositories/SyncCursorStore.test.ts
git commit -m "feat(sync): add SyncCursorStore for per-source cursors

Story 54.0 AC8. Refs PersonalFlow-bv4."
```

---

## Task 4: Source-aware `ContactSourceRecordRepository`

**Files:**

- Modify: `src/repositories/ContactSourceRecordRepository.ts`
- Modify: `tests/unit/repositories/ContactSourceRecordRepository.test.ts`
- Modify: `src/plugins/apple-contacts/sync/AppleLocalStore.ts:149,174` (compile fix only; Task 5 does the real work)
- Modify: `src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts:476`
- Modify: `src/electron/handlers/migrated/entityHandlers.ts:104`
- Modify: `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:155`
- Modify: `src/services/kg/sync/ConflictResolutionService.ts:344`

**Interfaces:**

- Consumes: `UNIQUE (source, remote_id)` from Task 1
- Produces: `ContactSourceRecordInput` and `ContactSourceRecord` both gain `source: string`. New methods `getBySource(source: string): ContactSourceRecord[]` and `getBySourceRemoteId(source: string, remoteId: string): ContactSourceRecord | null`. `getBySourceConnector(connector: SourceConnector)` and `getByConnectorRemoteId(connector, remoteId)` are **unchanged and retained**. Task 5 calls `getBySource` and `getBySourceRemoteId`.

Making `source` required is deliberate: each of the five call sites below becomes a compile error until it supplies one. That is the property the spec wants — a writer that forgets a source cannot compile, rather than silently colliding across accounts.

- [ ] **Step 1: Write the failing test**

Append to `tests/unit/repositories/ContactSourceRecordRepository.test.ts` (inside the existing top-level `describe`; reuse that file's existing DB fixture, adding the `source` column to its `contact_source_records` DDL and `UNIQUE (source, remote_id)`):

```typescript
describe('source scoping (Story 54.0 AC7)', () => {
  it('getBySource returns only that source, across entities', () => {
    repo.upsert(
      {
        entityId: 'e1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'a1',
        payload: { n: 1 },
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );
    repo.upsert(
      {
        entityId: 'e2',
        connector: 'apple',
        source: 'apple',
        remoteId: 'a2',
        payload: { n: 2 },
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );

    const rows = repo.getBySource('apple');
    expect(rows.map((r) => r.remoteId).sort()).toEqual(['a1', 'a2']);
    expect(repo.getBySource('outlook:acct-a')).toEqual([]);
  });

  it('does not collide when two sources share a remote id', () => {
    repo.upsert(
      {
        entityId: 'e1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'shared',
        payload: { side: 'apple' },
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );
    repo.upsert(
      {
        entityId: 'e2',
        connector: 'apple',
        source: 'apple-secondary',
        remoteId: 'shared',
        payload: { side: 'secondary' },
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );

    expect(repo.getBySourceRemoteId('apple', 'shared')?.payload).toEqual({
      side: 'apple',
    });
    expect(
      repo.getBySourceRemoteId('apple-secondary', 'shared')?.payload
    ).toEqual({ side: 'secondary' });
  });

  it('getBySourceRemoteId returns null for an unknown source', () => {
    expect(repo.getBySourceRemoteId('never-synced', 'x')).toBeNull();
  });

  it('getBySourceConnector still answers by provenance, spanning sources', () => {
    repo.upsert(
      {
        entityId: 'e1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'a1',
        payload: {},
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );
    repo.upsert(
      {
        entityId: 'e2',
        connector: 'apple',
        source: 'apple-secondary',
        remoteId: 'a2',
        payload: {},
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );

    // Provenance view spans both sources; the sync view does not.
    expect(repo.getBySourceConnector('apple')).toHaveLength(2);
    expect(repo.getBySource('apple')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/repositories/ContactSourceRecordRepository.test.ts --project node-db`

Expected: FAIL — `source` is not a known property of `ContactSourceRecordInput`, and `getBySource`/`getBySourceRemoteId` do not exist.

- [ ] **Step 3: Add `source` to the types and the two new methods**

In `src/repositories/ContactSourceRecordRepository.ts`, add `source` to both shapes:

```typescript
export interface ContactSourceRecordInput {
  entityId: string;
  connector: SourceConnector;
  /**
   * Sync scope — which delta stream owns this ident. Distinct from
   * `connector`, which is provenance and feeds survivorship priority.
   * Single-account providers use a bare name (`'apple'`); multi-account ones
   * qualify it (`'outlook:<accountId>'`).
   */
  source: string;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
}

export interface ContactSourceRecord {
  id: string;
  entityId: string;
  connector: SourceConnector;
  source: string;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
  createdAt: number;
  updatedAt: number;
}
```

Update `upsert` — the ownership guard and the insert both move to `source`:

```typescript
if (record.remoteId !== null) {
  const existingOwner = this.db
    .prepare(
      `SELECT entity_id FROM contact_source_records WHERE source = ? AND remote_id = ?`
    )
    .get(record.source, record.remoteId) as { entity_id: string } | undefined;
  if (existingOwner && existingOwner.entity_id !== record.entityId) {
    throw new SourceRecordEntityConflictError(
      record.connector,
      record.remoteId,
      existingOwner.entity_id,
      record.entityId
    );
  }
}

const now = Date.now();
const id = randomUUID();

const stmt = this.db.prepare(`
      INSERT INTO contact_source_records
        (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, remote_id) DO UPDATE SET
        entity_id = excluded.entity_id,
        connector = excluded.connector,
        payload = excluded.payload,
        provenance = excluded.provenance,
        observed_at = excluded.observed_at,
        updated_at = excluded.updated_at
    `);

stmt.run(
  id,
  record.entityId,
  record.connector,
  record.source,
  record.remoteId,
  JSON.stringify(record.payload),
  JSON.stringify(record.provenance),
  record.observedAt,
  now,
  now
);
```

Add `source` to every `SELECT` column list in the file (`getByEntity`, `getBySourceConnector`, `getByConnectorRemoteId`) and to `toRecord`'s mapping, then add the two new methods next to `getBySourceConnector`:

```typescript
  /**
   * All raw records for one SYNC SOURCE (Story 54.0 AC7). This is the sync
   * view — `LocalStore.list()` reconciles against exactly this set. Distinct
   * from `getBySourceConnector`, which is the PROVENANCE view and deliberately
   * spans every source belonging to a connector.
   */
  getBySource(source: string): ContactSourceRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE source = ?
    `);
    const rows = stmt.all(source) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  /** One raw record by (source, remoteId) — the sync-scoped identity key. */
  getBySourceRemoteId(
    source: string,
    remoteId: string
  ): ContactSourceRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE source = ? AND remote_id = ?
    `);
    const row = stmt.get(source, remoteId) as
      | ContactSourceRecordRow
      | undefined;
    return row ? this.toRecord(row) : null;
  }
```

Also add `source: string;` to the internal `ContactSourceRecordRow` interface and `source: row.source,` to `toRecord`.

- [ ] **Step 4: Fix the five broken call sites**

Each now fails to compile. Supply the source:

```typescript
// src/plugins/apple-contacts/sync/AppleLocalStore.ts:149 and :174
// Add to both ContactSourceRecordInput literals (Task 5 replaces the constant
// with this.source):
      source: APPLE_SOURCE_CONNECTOR,

// src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts:476
      source: 'linkedin_api',

// src/electron/handlers/migrated/entityHandlers.ts:104
// sourceRecord is built above this line — add to that object literal:
      source: 'manual',

// src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:155
// built.input is a ContactSourceRecordInput — set source where it is built:
      source: built.connector,

// src/services/kg/sync/ConflictResolutionService.ts:344
// `input` is built just above; source tracks the connector, preserving today's
// single-account behaviour. Account-aware routing is PersonalFlow-b1f's job.
      source: target.connector,
```

- [ ] **Step 5: Run the repository tests and typecheck**

Run: `npx vitest run tests/unit/repositories/ContactSourceRecordRepository.test.ts --project node-db && npm run typecheck`

Expected: tests PASS; typecheck clean with no remaining call-site errors.

- [ ] **Step 6: Run the broader affected suites**

Run: `npx vitest related run src/repositories/ContactSourceRecordRepository.ts src/services/kg/sync/ConflictResolutionService.ts`

Expected: PASS. If a test constructs a `ContactSourceRecordInput` literal, add `source` matching its connector.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(sync): source-scope ContactSourceRecordRepository

Adds source to the record shapes, moves upsert identity to
ON CONFLICT(source, remote_id), and adds getBySource/getBySourceRemoteId
for the sync view. getBySourceConnector is retained unchanged as the
provenance view feeding survivorship priority.

Story 54.0 AC7. Refs PersonalFlow-bv4."
```

---

## Task 5: Bind `LocalStore` to one source

**Files:**

- Modify: `src/services/kg/sync/SyncConnector.types.ts:119-133`
- Modify: `src/plugins/apple-contacts/sync/AppleLocalStore.ts`
- Test: `tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts`

**Interfaces:**

- Consumes: `getBySource`/`getBySourceRemoteId` from Task 4
- Produces: `LocalStore` gains `readonly source: string`. `AppleLocalStore`'s constructor becomes `(sourceRecordRepo, entityResolver, source = 'apple')`. Task 6 reads `localStore.source`; Task 7 passes the source explicitly.

- [ ] **Step 1: Write the failing test**

Add to `tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts`:

```typescript
describe('source binding (Story 54.0 AC6)', () => {
  it('exposes the source it was constructed with', () => {
    const store = new AppleLocalStore(repo, resolver, 'apple');
    expect(store.source).toBe('apple');
  });

  it('defaults to the apple source when none is supplied', () => {
    const store = new AppleLocalStore(repo, resolver);
    expect(store.source).toBe('apple');
  });

  it('does not see records belonging to another source', async () => {
    const store = new AppleLocalStore(repo, resolver, 'apple');
    repo.upsert(
      {
        entityId: 'e1',
        connector: 'apple',
        source: 'apple-secondary',
        remoteId: 'other',
        payload: { first_name: 'Hidden' },
        provenance: {},
        observedAt: 1,
      },
      'apple'
    );

    expect(store.list()).toEqual([]);
    expect(store.read('other')).toBeUndefined();
  });

  it('writes carry its own source', async () => {
    const store = new AppleLocalStore(repo, resolver, 'apple');
    await store.write({ ident: 'a1', payload: { first_name: 'Ada' } });

    expect(repo.getBySourceRemoteId('apple', 'a1')).not.toBeNull();
    expect(repo.getBySourceRemoteId('apple-secondary', 'a1')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts --project node-db`

Expected: FAIL — the constructor takes two arguments; `store.source` is not a property.

- [ ] **Step 3: Add `source` to the `LocalStore` interface**

In `src/services/kg/sync/SyncConnector.types.ts`, add the member to `LocalStore`:

```typescript
export interface LocalStore {
  /**
   * The sync source this store is scoped to — exactly one delta stream's
   * scope of authority (Story 54.0 AC6). `SyncEngine.run()` asserts this
   * matches the connector's source, so a mis-scoped composition fails loudly
   * on the first run rather than corrupting data quietly.
   */
  readonly source: string;
  /** Full current local listing (used for presence + StorageEmpty rail). */
  list(): Promise<LocalRecord[]> | LocalRecord[];
  // read / write / tombstone unchanged
```

- [ ] **Step 4: Bind `AppleLocalStore` to its source**

In `src/plugins/apple-contacts/sync/AppleLocalStore.ts`, change the constructor and every query:

```typescript
export class AppleLocalStore implements LocalStore {
  constructor(
    private readonly sourceRecordRepo: ContactSourceRecordRepository,
    private readonly entityResolver: AppleEntityResolver,
    /**
     * Apple has a single address book, so the source is the bare connector
     * name. A multi-account provider qualifies it (`outlook:<accountId>`).
     */
    public readonly source: string = APPLE_SOURCE_CONNECTOR
  ) {}

  list(): LocalRecord[] {
    return this.sourceRecordRepo
      .getBySource(this.source)
      .filter((record) => !isAppleSourceRecordTombstoned(record))
      .map(toLocalRecord)
      .filter((record): record is LocalRecord => record !== null);
  }

  read(ident: string): LocalRecord | undefined {
    const record = this.sourceRecordRepo.getBySourceRemoteId(
      this.source,
      ident
    );
    if (!record || isAppleSourceRecordTombstoned(record)) return undefined;
    return toLocalRecord(record) ?? undefined;
  }
```

In `write`, replace the lookup and add the source to the input:

```typescript
const existing = this.sourceRecordRepo.getBySourceRemoteId(
  this.source,
  input.ident
);
```

```typescript
    const record: ContactSourceRecordInput = {
      entityId,
      connector: APPLE_SOURCE_CONNECTOR,
      source: this.source,
      remoteId: input.ident,
```

In `tombstone`, the same two changes:

```typescript
const existing = this.sourceRecordRepo.getBySourceRemoteId(this.source, ident);
```

```typescript
      {
        entityId: existing.entityId,
        connector: APPLE_SOURCE_CONNECTOR,
        source: this.source,
        remoteId: ident,
```

`connector` stays `APPLE_SOURCE_CONNECTOR` in both — provenance is still Apple regardless of which address book the record came from.

- [ ] **Step 5: Give `FakeLocalStore` a source**

`tests/unit/services/kg/sync/fakes/FakeLocalStore.ts:15` declares `implements LocalStore`, so it stops compiling the moment the interface gains `source`. Add a configurable one — Task 6 needs to vary it:

```typescript
export class FakeLocalStore implements LocalStore {
  /** Sync source this fake is scoped to (Story 54.0 AC6). */
  readonly source: string;

  constructor(source: string = 'apple') {
    this.source = source;
  }

  private readonly records = new Map<string, LocalRecord>();
  // ...rest unchanged
```

Existing `new FakeLocalStore()` call sites keep working via the default.

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts --project node-db && npm run typecheck`

Expected: tests PASS; typecheck clean (no remaining `LocalStore` implementers missing `source`). If another fake or stub implements `LocalStore`, give it `readonly source = 'apple'` too.

- [ ] **Step 7: Commit**

```bash
git add src/services/kg/sync/SyncConnector.types.ts src/plugins/apple-contacts/sync/AppleLocalStore.ts tests/unit/plugins/apple-contacts/sync/AppleLocalStore.test.ts tests/unit/services/kg/sync/fakes/FakeLocalStore.ts
git commit -m "feat(sync): bind LocalStore to exactly one source

Story 54.0 AC6. Refs PersonalFlow-bv4."
```

---

## Task 6: `SyncEngine` run-start source assertion

**Files:**

- Modify: `src/services/kg/sync/SyncEngine.ts:117-119`
- Test: `tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts` (add a describe block; it already builds engines with fakes)

**Interfaces:**

- Consumes: `LocalStore.source` from Task 5
- Produces: `SyncEngine.run()` throws `Error` with message `Sync source mismatch: localStore is scoped to "<a>" but connector reports "<b>"` when they disagree. No signature change.

**Note:** the engine has **no `this.source`** — it derives the source per run from `connector.source` (`SyncEngine.ts:118`). The assertion therefore compares `localStore.source` against `connector.source`. (The spec's prose said `this.source`; this is the corrected form.)

- [ ] **Step 1: Write the failing test**

Add to `tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts`:

This file constructs directly (`new SyncEngine({ statusRepo: status, localStore: local })` at line 53) rather than through a factory helper, so the test does the same. `FakeLocalStore` gained its optional source constructor in Task 5 Step 5. Use whatever connector fake this file already builds — below it is referred to as `makeConnector`; substitute the file's actual helper name and give it the shown `source`.

```typescript
describe('source binding assertion (Story 54.0 AC6)', () => {
  it('throws when the local store is scoped to a different source', async () => {
    const mismatched = new SyncEngine({
      statusRepo: new FakeStatusStore(),
      localStore: new FakeLocalStore('apple'),
    });
    const connector = makeConnector({ source: 'outlook:acct-a', events: [] });

    await expect(mismatched.run(connector)).rejects.toThrow(
      /Sync source mismatch/
    );
  });

  it('runs normally when the sources agree', async () => {
    const matched = new SyncEngine({
      statusRepo: new FakeStatusStore(),
      localStore: new FakeLocalStore('apple'),
    });
    const connector = makeConnector({ source: 'apple', events: [] });

    await expect(matched.run(connector)).resolves.toMatchObject({
      applied: 0,
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/services/kg/sync/SyncEngine.decision-table.test.ts --project node`

Expected: FAIL — the mismatched run resolves instead of rejecting.

- [ ] **Step 3: Add the assertion**

In `src/services/kg/sync/SyncEngine.ts`, at the top of `run()`:

```typescript
  /** Run one full two-way reconciliation for a connector's source. */
  async run(connector: SyncConnector): Promise<SyncRunSummary> {
    const source = connector.source;

    // Story 54.0 AC6: a LocalStore is scoped to exactly one source. A
    // mismatch is a composition bug — fail loudly on the first run rather
    // than reconciling one source's remote against another's local set,
    // which would present every local record as remote-deleted.
    if (this.localStore.source !== source) {
      throw new Error(
        `Sync source mismatch: localStore is scoped to "${this.localStore.source}" but connector reports "${source}"`
      );
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/services/kg/sync/ --project node`

Expected: PASS across the sync suites. Any pre-existing test whose fake `LocalStore` lacks `source` now fails to typecheck — give those fakes `source: 'apple'` (or the source their connector uses).

- [ ] **Step 5: Commit**

```bash
git add src/services/kg/sync/SyncEngine.ts tests/unit/services/kg/sync/
git commit -m "feat(sync): assert local store and connector agree on source

Story 54.0 AC6. Refs PersonalFlow-bv4."
```

---

## Task 7: Wire the composition and shrink `AppleSyncTokenStore`

**Files:**

- Modify: `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts:362-363`
- Modify: `src/plugins/apple-contacts/sync/AppleSyncTokenStore.ts`
- Test: `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts`

**Interfaces:**

- Consumes: `SyncCursorStore` (Task 3), `AppleLocalStore(repo, resolver, source)` (Task 5)
- Produces: the Apple composition runs on `SyncCursorStore` with source `'apple'`. `AppleSyncTokenStore` retains only `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY` and its accessor.

- [ ] **Step 1: Write the failing test**

Add to `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts`:

```typescript
describe('cursor store wiring (Story 54.0 AC8)', () => {
  it('persists the cursor into sync_cursors under the apple source', async () => {
    const composed = await composeAppleSyncEngine(deps);
    await composed.runOnce();

    const row = rawDb
      .prepare(`SELECT source, token FROM sync_cursors WHERE source = 'apple'`)
      .get() as { source: string; token: string } | undefined;
    expect(row?.token).toBeDefined();
  });

  it('exposes a cursor store scoped to the apple source', async () => {
    const composed = await composeAppleSyncEngine(deps);
    composed.cursorStore.save('apple', 'PROBE');
    expect(composed.cursorStore.load('apple')).toBe('PROBE');
    expect(composed.cursorStore.load('outlook:acct-a')).toBeNull();
  });
});
```

`AppleSyncEngineComposition` does not expose `localStore`, so the binding is verified indirectly: if the store were bound to the wrong source, the first test's `sync_cursors` row would not appear under `'apple'` and the engine would throw the Task 6 mismatch error.

The existing suite's `createTestDatabase` must also run the two Task 1/2 migrations — add `upSource` and `upSyncCursors` imports alongside the migrations it already applies.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts --project node-db`

Expected: FAIL — no `sync_cursors` row; the cursor still lands in a Setting entity.

- [ ] **Step 3: Wire the composition**

In `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts`, replace the store construction at lines 362-363:

```typescript
const localStore = new AppleLocalStore(
  sourceRecordRepo,
  entityResolver,
  APPLE_SOURCE_CONNECTOR
);
const cursorStore = new SyncCursorStore(deps.db);
```

Add the import:

```typescript
import { SyncCursorStore } from '../../../repositories/SyncCursorStore';
```

Then replace every remaining `tokenStore.load()` / `tokenStore.save(t)` / `tokenStore.clear()` / `tokenStore.loadLastSyncCompletedAt()` call in this file with the source-scoped equivalents:

```typescript
cursorStore.load(APPLE_SOURCE_CONNECTOR);
cursorStore.save(APPLE_SOURCE_CONNECTOR, t);
cursorStore.clear(APPLE_SOURCE_CONNECTOR);
cursorStore.loadLastCompletedAt(APPLE_SOURCE_CONNECTOR);
```

`ensureCutoverForcesFreshResync` (line 294) calls `tokenStore.clear()`, which Task 7 Step 4 deletes. It reads the cutover flag straight from `settings`, not from the store, so only the clear call moves. Change the signature and that one line:

```typescript
async function ensureCutoverForcesFreshResync(
  settings: AppleSyncTokenSettingsPort,
  cursorStore: SyncCursorStore
): Promise<void> {
  const flag = await settings.getSetting(APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY);
  if (flag.success && flag.data === true) return; // already done -- never repeat
  cursorStore.clear(APPLE_SOURCE_CONNECTOR);
  await settings.setSetting({
    key: APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
    value: true,
    category: CUTOVER_RESYNC_FLAG_CATEGORY,
  });
}
```

Update its one call site (line 368) to `await ensureCutoverForcesFreshResync(deps.settings, cursorStore);`.

Add `cursorStore` to the `AppleSyncEngineComposition` interface (line 115) so callers and tests can reach it:

```typescript
export interface AppleSyncEngineComposition {
  engine: SyncEngine;
  connector: AppleSyncConnector;
  tokenStore: AppleSyncTokenStore;
  cursorStore: SyncCursorStore;
```

and include it in the returned object.

- [ ] **Step 4: Shrink `AppleSyncTokenStore`**

In `src/plugins/apple-contacts/sync/AppleSyncTokenStore.ts`, delete `load`, `save`, `clear`, `loadLastSyncCompletedAt`, and the `APPLE_SYNC_ENGINE_TOKEN_KEY` / `APPLE_SYNC_LAST_COMPLETED_AT_KEY` constants. Keep `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY`, `TOKEN_SETTING_CATEGORY`, `AppleSyncTokenSettingsPort`, and a cutover-flag accessor:

```typescript
export class AppleSyncTokenStore {
  constructor(private readonly settings: AppleSyncTokenSettingsPort) {}

  /** Whether the one-time cutover resync has already run. */
  async loadCutoverResyncDone(): Promise<boolean> {
    const result = await this.settings.getSetting(
      APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY
    );
    return result.success && result.data === true;
  }

  /** Mark the one-time cutover resync as done. */
  async saveCutoverResyncDone(): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
      value: true,
      category: TOKEN_SETTING_CATEGORY,
    });
  }
}
```

Keep the file: the cutover migration's `down()` and its test suite import `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY` from here precisely because this module is lightweight and dependency-free.

- [ ] **Step 5: Run the full Apple sync suites**

Run: `npx vitest run tests/unit/plugins/apple-contacts/ tests/integration/apple-sync-full-loop.test.ts --project node-db`

Expected: PASS. Tests asserting the cursor landed in a Setting entity must be updated to read `sync_cursors` — that is the behaviour change, not a regression.

- [ ] **Step 6: Run the whole gate locally**

```bash
npm run typecheck
npm run lint
npm run check:repo-coverage
npm run check:circular
npm run test:integration
```

Expected: all clean.

- [ ] **Step 7: Commit and open PR2**

```bash
git add -A
git commit -m "feat(sync): run the Apple composition on SyncCursorStore

Binds the local store to the 'apple' source and moves cursor ownership
into the core. AppleSyncTokenStore shrinks to the cutover flag, which the
cutover migration's down() still imports.

Story 54.0 AC8. Closes PersonalFlow-bv4."
```

---

## Done criteria

- Mark `PersonalFlow-bv4` done in `_bmad-output/implementation-artifacts/beads-archive.md` (Beads was removed on 2026-10-15)
- Set `54-0-shared-sync-core-source-scoping: done` in `_bmad-output/implementation-artifacts/sprint-status.yaml`
- `PersonalFlow-tc4`, `4i6`, `icx`, `d67`, `b1f`, `567`, `4rq` are unblocked (they depend on `bv4`); move the ones you pick up from `beads-archive.md` into `deferred-work.md` or a story
