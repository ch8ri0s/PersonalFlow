// SPDX-License-Identifier: EUPL-1.2
/**
 * AC7 guardrail (Story 56.1 / ADR-015): "no column, no code writes".
 *
 * Builds the canonical `entities` / `relations` schema by running the real
 * migration chain against a fresh in-memory DB, then asserts that EVERY column
 * either (a) has a production writer in `src/`, or (b) is on an explicit,
 * commented allow-list of DB-defaulted / read-only / generated columns.
 *
 * A new column with no writer and no allow-list entry fails this test — catching
 * the next accidental dead temporal column (the exact class of bug Story 56.1
 * fixed) at CI time.
 *
 * This test is intentionally a UNIT test (real SQLite, no Electron ABI) so it
 * runs in the default gate. It only READS the schema those migrations produce;
 * the writer scan targets `src/`.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

type Migration = { up: (db: BetterSqlite3.Database) => Promise<void> | void };

/**
 * Build the migration chain from the FULL directory (Story 56.1 guardrail
 * hardening) instead of a hand-picked subset — a hand-picked list silently
 * drops migrations that add columns (the exact gap the old list had), so the
 * in-memory schema would miss real prod columns and the guardrail would never
 * see them. `import.meta.glob({ eager: true })` enumerates every migration
 * module at build time; we sort by filename (== the timestamp order Umzug
 * applies in prod) and run each `up()`.
 */
const MIGRATION_MODULES = import.meta.glob<Migration>(
  '../../../src/database/migrations/*.ts',
  { eager: true }
);

/**
 * Migrations that CANNOT run against a bare in-memory `better-sqlite3` (no
 * loaded extensions, no Electron ABI). Each is excluded WITH a reason; they do
 * not add columns to `entities`/`relations`, so excluding them does not weaken
 * the "no dead column" guarantee. Keyed by filename fragment (unique per file).
 */
const HARNESS_INCOMPATIBLE: Record<string, string> = {
  '20260520000000-create-vec-entities-table':
    'requires the sqlite-vec (vec0) loadable extension, absent from bare better-sqlite3; creates a satellite vec table, not entities/relations columns',
};

const CHAIN: Array<{ name: string; up: Migration['up'] }> = Object.entries(
  MIGRATION_MODULES
)
  .map(([path, mod]) => ({ name: path.split('/').pop() ?? path, mod }))
  .sort((a, b) => a.name.localeCompare(b.name))
  .filter(
    ({ name }) =>
      !Object.keys(HARNESS_INCOMPATIBLE).some((frag) => name.includes(frag))
  )
  .map(({ name, mod }) => ({ name, up: mod.up }));

/**
 * Allow-list: columns that legitimately have no `INSERT`/`SET` writer in `src/`.
 * Each entry documents WHY it needs no writer. Anything not here MUST have a
 * writer or the guardrail fails.
 */
const READ_ONLY_OR_DEFAULTED: Record<string, Record<string, string>> = {
  entities: {
    id: 'PK, written positionally in INSERT column lists (uuid)',
    created_at: 'DB default CURRENT_TIMESTAMP',
    valid_to:
      'LIVE: written by EntityLifecycleService.softDelete/restore, EntityBatchService (soft-delete tombstone)',
    // VIRTUAL generated columns — self-populating from properties JSON:
    email_extracted: 'generated column (json_extract properties.address)',
    phone_extracted: 'generated column (json_extract properties.number)',
    category_extracted: 'generated column (json_extract properties.category)',
    company_id_extracted:
      'generated column (json_extract properties.company_id)',
  },
  relations: {
    id: 'PK, written positionally in INSERT column lists (uuid)',
    created_at: 'DB default CURRENT_TIMESTAMP',
    // VIRTUAL generated columns added by Story 56.1 — derived from properties
    // JSON (VIRTUAL, not STORED: SQLite rejects STORED generated columns via
    // ALTER TABLE ADD COLUMN; VIRTUAL + an index seeks identically):
    works_at_start_date:
      'generated column (json_extract properties.start_date)',
    works_at_end_date: 'generated column (json_extract properties.end_date)',
  },
};

function getColumns(db: BetterSqlite3.Database, table: string): string[] {
  // table_xinfo also surfaces STORED/VIRTUAL generated columns.
  const xcols = db.pragma(`table_xinfo(${table})`) as Array<{ name: string }>;
  return [...new Set(xcols.map((c) => c.name))];
}

describe('AC7 guardrail: no dead columns on entities/relations', () => {
  let db: BetterSqlite3.Database;
  let srcCorpus = '';

  beforeAll(async () => {
    db = new Database(':memory:');
    for (const migration of CHAIN) {
      try {
        await migration.up(db);
      } catch (error) {
        throw new Error(
          `Migration ${migration.name} failed in the in-memory harness. If it ` +
            `is harness-incompatible (loadable extension, Electron ABI) add it ` +
            `to HARNESS_INCOMPATIBLE with a reason; otherwise it is a real ` +
            `migration break. Cause: ${(error as Error).message}`
        );
      }
    }

    // Build the WRITER corpus from actual SQL write statements only — NOT the
    // whole tree (that would count read/transformer mentions of a dead column
    // as "written" and defeat the guardrail). We anchor on `INSERT INTO
    // entities|relations` and `UPDATE entities|relations` and capture the
    // following lines (column list / SET clause) with `-A`.
    //
    // Read via `grep -rh` (prints matching lines, delimiters intact) rather than
    // fs.readFileSync — this project globally mocks `node:fs` in unit tests, so
    // a mocked readFileSync would return stub content and make every column look
    // dead. Static command + fixed args (no shell, no user input).
    const repoRoot = join(__dirname, '../../..');
    const rawCorpus = execFileSync(
      'grep',
      [
        '-rhA',
        '18', // enough trailing lines to cover the longest INSERT column list / SET clause
        '-E',
        'INSERT INTO (entities|relations)\\b|UPDATE (entities|relations)\\b',
        'src',
        '--include=*.ts',
      ],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    );

    // A raw -A window around an UPDATE also captures its WHERE clause, and
    // `WHERE valid_to = ?` matches the `col =` writer pattern exactly like
    // `SET valid_to = ?` does — a read predicate masquerading as a writer,
    // which would let a genuinely dead column pass the guardrail. Truncate
    // each UPDATE-anchored grep block (blocks are separated by lone `--`
    // group-delimiter lines) at its first WHERE so only the SET clause is
    // scanned as writer evidence.
    srcCorpus = rawCorpus
      .split(/^--$/m)
      .map((block) => {
        if (!/UPDATE (entities|relations)\b/.test(block)) return block;
        const whereIndex = block.search(/\bWHERE\b/);
        return whereIndex === -1 ? block : block.slice(0, whereIndex);
      })
      .join('\n--\n');
  });

  afterAll(() => {
    db?.close();
  });

  /**
   * A column is "written" if the corpus contains it in an INSERT column list or
   * a `SET <col> = ` clause. Broad enough to avoid false failures, precise
   * enough to catch a column NOTHING references.
   */
  function hasWriter(column: string): boolean {
    // Anchor the column name with word boundaries (\b) on BOTH sides so a short
    // name like `name`/`type` can't match as a substring of a longer identifier
    // (`first_name`, `entity_type`). Match either a `SET <col> =` assignment or
    // the column appearing in an INSERT column list (delimited by `(`/`,`/ws).
    const patterns = [
      new RegExp(`\\b${column}\\b\\s*=`),
      new RegExp(`[(,\\s]\\b${column}\\b\\s*[,)\\n]`),
    ];
    return patterns.some((p) => p.test(srcCorpus));
  }

  for (const table of ['entities', 'relations'] as const) {
    it(`every ${table} column has a writer or is allow-listed`, () => {
      const columns = getColumns(db, table);
      expect(columns.length).toBeGreaterThan(0);

      const allow = READ_ONLY_OR_DEFAULTED[table];
      const offenders = columns.filter(
        (col) => !(col in allow) && !hasWriter(col)
      );

      expect(
        offenders,
        `Dead ${table} columns (no writer in src/, not allow-listed): ${offenders.join(', ')}. ` +
          `Either add a writer, drop the column, or add it to READ_ONLY_OR_DEFAULTED with a reason.`
      ).toEqual([]);
    });
  }

  it('the two dead temporal columns are gone; live valid_to remains', () => {
    const entityCols = getColumns(db, 'entities');
    const relationCols = getColumns(db, 'relations');

    // Dropped by Story 56.1
    expect(entityCols).not.toContain('valid_from');
    expect(relationCols).not.toContain('valid_from');

    // Kept — LIVE soft-delete lifecycle
    expect(entityCols).toContain('valid_to');
    expect(relationCols).toContain('valid_to');
    expect(relationCols).toContain('is_current');

    // Added by Story 56.1
    expect(relationCols).toContain('works_at_start_date');
    expect(relationCols).toContain('works_at_end_date');
  });
});
