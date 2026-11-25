// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — the Cut 1 suggestion-table migration, run by the production
 * runner (createMigrator: per-migration BEGIN/COMMIT, foreign_keys = ON) over a
 * database that already holds suggestion history.
 *
 * Pins what a plain drop-and-copy rebuild silently destroyed in 20260713020000:
 *  - every `ai_suggestion_audit` row survives (CASCADE child), ids intact
 *  - every `job_change_hint_suppressions.suggestion_id` survives (SET NULL child)
 *  - a `dismissed_email_blocklist` in its original 20260211 shape (SET NULL FK —
 *    20260214 later rebuilt it without one) keeps its links too, proving the
 *    referencing tables are read from the live schema, not a fixed list
 *  - indexes and triggers on `ai_suggestions` are carried over
 *  - `PRAGMA foreign_key_check` is clean; the widened CHECK accepts the agent
 *    kinds and still rejects unknown ones; re-running is a no-op
 *  - `contact_interactions` accepts an `agent:<host_id>` source unchanged
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

import { createMigrator } from '../../../src/database/migrationConfig';
import { up as rerunUp } from '../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

const MIGRATIONS_DIR = join(__dirname, '../../../src/database/migrations');
const TARGET = '20261125000000-widen-suggestion-kinds-and-audit-before-json.ts';

/** The migration immediately before the one under test. */
function previousMigration(): string {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}-.*\.ts$/.test(f))
    .sort();
  const index = files.indexOf(TARGET);
  if (index < 1) throw new Error(`${TARGET} not found`);
  return files[index - 1];
}

let db: BetterSqlite3.Database | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

function openDb(): BetterSqlite3.Database {
  const handle = new Database(':memory:');
  handle.pragma('foreign_keys = ON');
  return handle;
}

function seedHistory(handle: BetterSqlite3.Database): void {
  handle.exec(`
    INSERT INTO entities (id, type, name, properties)
      VALUES ('c1', 'Contact', 'Ada', '{}');
    INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context)
      VALUES ('s1', 'contact', '{"email":"a@x.test"}', 0.8, 'approved', 'gmail_scan'),
             ('s2', 'job_change', '{"contact_id":"c1"}', 0.6, 'dismissed', 'gmail_scan'),
             ('s3', 'relationship', '{"kind":"tag_link"}', 0.7, 'pending', 'email_metadata_v1');
    INSERT INTO ai_suggestion_audit (id, suggestion_id, action, user_id, entity_id, original_payload)
      VALUES ('a1', 's1', 'created', 'u1', NULL, NULL),
             ('a2', 's1', 'approved', 'u1', NULL, '{}'),
             ('a3', 's1', 'entity_created', 'u1', 'c1', NULL),
             ('a4', 's2', 'dismissed', 'u1', NULL, '{}');
    INSERT INTO job_change_hint_suppressions (id, contact_id, sender_domain, dismissed_by, suggestion_id)
      VALUES ('j1', 'c1', 'newco.test', 'u1', 's2');
    CREATE TRIGGER trg_test_suggestion_touch AFTER UPDATE ON ai_suggestions
      BEGIN SELECT 1; END;
  `);
}

/** Recreate the blocklist in its 20260211 shape (SET NULL FK) with a link. */
function seedLegacyBlocklist(handle: BetterSqlite3.Database): void {
  handle.exec(`
    DROP TABLE dismissed_email_blocklist;
    CREATE TABLE dismissed_email_blocklist (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
      dismissed_by TEXT,
      suggestion_id TEXT,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE SET NULL
    );
    INSERT INTO dismissed_email_blocklist (id, email, suggestion_id)
      VALUES ('b1', 'a@x.test', 's1'), ('b2', 'z@x.test', NULL);
  `);
}

async function migrateWithHistory(
  legacyBlocklist: boolean
): Promise<BetterSqlite3.Database> {
  const handle = openDb();
  const migrator = createMigrator(handle);
  await migrator.up({ to: previousMigration() });
  seedHistory(handle);
  if (legacyBlocklist) seedLegacyBlocklist(handle);
  await migrator.up();
  return handle;
}

function insertKind(
  handle: BetterSqlite3.Database,
  id: string,
  kind: string
): void {
  handle
    .prepare(
      `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence)
       VALUES (?, ?, '{}', 0.5)`
    )
    .run(id, kind);
}

describe('Migration 20261125000000 — widen suggestion kinds, audit before_json', () => {
  it('keeps every audit row, suppression link and blocklist link', async () => {
    db = await migrateWithHistory(true);

    const audit = db
      .prepare(
        `SELECT id, suggestion_id, action, entity_id FROM ai_suggestion_audit ORDER BY id`
      )
      .all();
    expect(audit).toEqual([
      { id: 'a1', suggestion_id: 's1', action: 'created', entity_id: null },
      { id: 'a2', suggestion_id: 's1', action: 'approved', entity_id: null },
      {
        id: 'a3',
        suggestion_id: 's1',
        action: 'entity_created',
        entity_id: 'c1',
      },
      { id: 'a4', suggestion_id: 's2', action: 'dismissed', entity_id: null },
    ]);
    expect(
      db
        .prepare(
          `SELECT suggestion_id FROM job_change_hint_suppressions WHERE id = 'j1'`
        )
        .get()
    ).toEqual({ suggestion_id: 's2' });
    expect(
      db
        .prepare(
          `SELECT id, suggestion_id FROM dismissed_email_blocklist ORDER BY id`
        )
        .all()
    ).toEqual([
      { id: 'b1', suggestion_id: 's1' },
      { id: 'b2', suggestion_id: null },
    ]);
    expect(
      db.prepare(`SELECT id, status FROM ai_suggestions ORDER BY id`).all()
    ).toEqual([
      { id: 's1', status: 'approved' },
      { id: 's2', status: 'dismissed' },
      { id: 's3', status: 'pending' },
    ]);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare(`SELECT name FROM sqlite_temp_master`).all()).toEqual([]);
  });

  it('adds before_json and carries over indexes and triggers', async () => {
    db = await migrateWithHistory(false);

    const auditCols = (
      db.prepare(`PRAGMA table_info(ai_suggestion_audit)`).all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    expect(auditCols).toContain('before_json');

    const dependents = (
      db
        .prepare(
          `SELECT name FROM sqlite_master WHERE tbl_name = 'ai_suggestions'
           AND type IN ('index', 'trigger') AND sql IS NOT NULL ORDER BY name`
        )
        .all() as Array<{ name: string }>
    ).map((r) => r.name);
    expect(dependents).toEqual([
      'idx_ai_suggestions_status_source',
      'idx_suggestions_confidence',
      'idx_suggestions_source',
      'idx_suggestions_status',
      'idx_suggestions_type',
      'trg_test_suggestion_touch',
    ]);
  });

  it('accepts the agent kinds and still rejects unknown ones', async () => {
    db = await migrateWithHistory(false);
    const handle = db;

    for (const kind of [
      'new_contact',
      'update_contact',
      'add_observation',
      'new_relation',
      'end_relation',
      'interaction',
    ]) {
      expect(() => insertKind(handle, `k-${kind}`, kind)).not.toThrow();
    }
    expect(() => insertKind(handle, 'k-bad', 'tag_link')).toThrow(
      /CHECK constraint/
    );
  });

  it('is a no-op when run again', async () => {
    db = await migrateWithHistory(false);
    const before = db
      .prepare(`SELECT sql FROM sqlite_master WHERE name = 'ai_suggestions'`)
      .get();

    rerunUp(db as never);

    expect(
      db
        .prepare(`SELECT sql FROM sqlite_master WHERE name = 'ai_suggestions'`)
        .get()
    ).toEqual(before);
    expect(
      db.prepare(`SELECT COUNT(*) AS n FROM ai_suggestion_audit`).get()
    ).toEqual({ n: 4 });
  });

  it('lets contact_interactions take an agent:<host_id> source unchanged', async () => {
    db = await migrateWithHistory(false);
    const handle = db;
    const access = {
      prepare: (sql: string) => handle.prepare(sql),
    } as unknown as IDatabaseAccess;
    const repo = new ContactInteractionRepository(access);

    repo.recordInteraction({
      contact_id: 'c1',
      source: 'agent:claude-desktop',
      interaction_type: 'email',
      occurred_at: '2026-11-20T10:00:00Z',
      source_ref: 'obs-1',
    });

    expect(
      handle
        .prepare(
          `SELECT source, source_ref FROM contact_interactions WHERE contact_id = 'c1'`
        )
        .all()
    ).toEqual([{ source: 'agent:claude-desktop', source_ref: 'obs-1' }]);
    expect(repo.getLatestInteraction('c1')).toMatchObject({
      occurred_at: '2026-11-20T10:00:00.000Z',
    });
  });
});
