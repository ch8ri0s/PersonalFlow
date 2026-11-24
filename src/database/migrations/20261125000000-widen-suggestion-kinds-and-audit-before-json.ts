// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (Epic 77, AR-20): the single Cut 1 migration for the suggestion
 * tables.
 *
 *  1. `ai_suggestion_audit` gains `before_json` (plain ADD COLUMN; the table
 *     has no CHECK to widen).
 *  2. `ai_suggestions.suggestion_type` CHECK widens to the agent kinds
 *     `end_relation` and `interaction` (the other agent kinds are already
 *     listed). SQLite cannot ALTER a CHECK, so the table is rebuilt.
 *  3. `contact_interactions` needs nothing: its `source` column has no CHECK,
 *     so `agent:<host_id>` is already accepted (owner decision 2026-11-24).
 *
 * The rebuild must not lose child rows. The runner keeps `foreign_keys = ON`
 * and wraps this call in BEGIN/COMMIT, where `PRAGMA foreign_keys = OFF` is a
 * no-op — so `DROP TABLE ai_suggestions` runs an implicit DELETE that fires
 * every inbound ON DELETE action (the 20260713020000 rebuild cascade-deleted
 * all audit rows that way). This migration therefore reads the referencing
 * tables from the LIVE schema (`PRAGMA foreign_key_list`), saves CASCADE
 * children whole and SET NULL / SET DEFAULT children's links in TEMP tables,
 * rebuilds, restores, and verifies counts, links and `foreign_key_check`
 * before returning. Any mismatch throws, and the runner rolls back.
 *
 * Idempotent: a no-op once the CHECK lists `'end_relation'` and the audit
 * table has `before_json`. Forward-only (no-op `down`).
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20261125000000-widen-suggestion-kinds-and-audit-before-json';

const TARGET = 'ai_suggestions';
/** Backup aliases for a child's key columns; cannot collide with a column. */
const KEY_PREFIX = '__bk77_k_';

/** Every value the widened CHECK accepts (the 12 shipped + 2 agent kinds). */
export const SUGGESTION_TYPE_VALUES = [
  'contact',
  'company',
  'relationship',
  'email',
  'phone',
  'new_contact',
  'update_contact',
  'new_relation',
  'merge_duplicate',
  'enrich_data',
  'add_observation',
  'job_change',
  'end_relation',
  'interaction',
] as const;

const COLUMNS = [
  'id',
  'suggestion_type',
  'payload',
  'confidence',
  'status',
  'source_context',
  'parent_operation_id',
  'reviewed_at',
  'reviewed_by',
  'archived_at',
  'archive_reason',
  'created_at',
  'updated_at',
] as const;

const WIDENED_SCHEMA = `
  id TEXT PRIMARY KEY,
  suggestion_type TEXT NOT NULL CHECK(suggestion_type IN (
    ${SUGGESTION_TYPE_VALUES.map((v) => `'${v}'`).join(', ')}
  )),
  payload TEXT NOT NULL,
  confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending', 'approved', 'dismissed', 'deferred', 'archived'
  )),
  source_context TEXT,
  parent_operation_id TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT,
  archived_at TEXT,
  archive_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

interface InboundForeignKey {
  child: string;
  column: string;
  onDelete: string;
  backup: string;
}

interface ColumnInfo {
  name: string;
  pk: number;
  hidden?: number;
}

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function tableExists(db: Database.Database, name: string): boolean {
  return !!db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(name);
}

function columnInfo(db: Database.Database, table: string): ColumnInfo[] {
  return db
    .prepare(`PRAGMA table_xinfo(${quote(table)})`)
    .all() as ColumnInfo[];
}

/** Stored (non-generated) column names — generated ones cannot be inserted. */
function storedColumns(db: Database.Database, table: string): string[] {
  return columnInfo(db, table)
    .filter((c) => !c.hidden)
    .map((c) => c.name);
}

/** Primary-key columns, or `rowid` when the table declares none. */
function rowKey(db: Database.Database, table: string): string[] {
  const pk = columnInfo(db, table)
    .filter((c) => c.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((c) => c.name);
  return pk.length > 0 ? pk : ['rowid'];
}

function count(db: Database.Database, sql: string): number {
  return (db.prepare(sql).get() as { n: number }).n;
}

function alreadyWidened(db: Database.Database): boolean {
  const row = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(TARGET) as { sql?: string } | undefined;
  return !!row?.sql?.includes("'end_relation'");
}

function addBeforeJson(db: Database.Database): void {
  if (!tableExists(db, 'ai_suggestion_audit')) return;
  const has = columnInfo(db, 'ai_suggestion_audit').some(
    (c) => c.name === 'before_json'
  );
  if (!has) {
    db.exec(`ALTER TABLE ai_suggestion_audit ADD COLUMN before_json TEXT;`);
  }
}

/** Every (table, column) whose foreign key targets `table`, read live. */
function inboundForeignKeys(
  db: Database.Database,
  table: string
): InboundForeignKey[] {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> ?`
    )
    .all(table) as Array<{ name: string }>;
  const out: InboundForeignKey[] = [];
  for (const { name } of tables) {
    const fks = db
      .prepare(`PRAGMA foreign_key_list(${quote(name)})`)
      .all() as Array<{ table: string; from: string; on_delete: string }>;
    for (const fk of fks) {
      if (fk.table.toLowerCase() !== table.toLowerCase()) continue;
      out.push({
        child: name,
        column: fk.from,
        onDelete: fk.on_delete.toUpperCase(),
        backup: `temp.bk_77_6_${out.length}`,
      });
    }
  }
  return out;
}

function isCascade(fk: InboundForeignKey): boolean {
  return fk.onDelete === 'CASCADE';
}

function isSetAction(fk: InboundForeignKey): boolean {
  return fk.onDelete === 'SET NULL' || fk.onDelete === 'SET DEFAULT';
}

/** `"id" AS "__bk77_k_id", …` — the row key under names that cannot collide. */
function keyAliases(key: string[]): string {
  return key
    .map((k) => `${quote(k)} AS ${quote(`${KEY_PREFIX}${k}`)}`)
    .join(', ');
}

function keyMatch(key: string[], left: string, right: string): string {
  return key
    .map((k) => `${left}.${quote(k)} = ${right}.${quote(`${KEY_PREFIX}${k}`)}`)
    .join(' AND ');
}

function linkedRows(fk: InboundForeignKey): string {
  return `FROM ${quote(fk.child)} WHERE ${quote(fk.column)} IS NOT NULL`;
}

/** Save what the implicit DELETE of the parent would destroy. */
function backupChildren(db: Database.Database, fks: InboundForeignKey[]): void {
  const children = fks.map((fk) => fk.child);
  const repeated = children.find((c, i) => children.indexOf(c) !== i);
  if (repeated) {
    // Two FK columns on one child would back up and restore its rows twice.
    throw new Error(
      `${id}: ${repeated} references ${TARGET} more than once; cannot rebuild`
    );
  }
  for (const fk of fks) {
    const key = rowKey(db, fk.child);
    if (isCascade(fk)) {
      if (
        inboundForeignKeys(db, fk.child).some(
          (grandchild) =>
            count(db, `SELECT COUNT(*) AS n ${linkedRows(grandchild)}`) > 0
        )
      ) {
        throw new Error(
          `${id}: ${fk.child} has its own referencing rows; a cascade would lose them`
        );
      }
      const cols = storedColumns(db, fk.child).map(quote).join(', ');
      db.exec(
        `CREATE TEMP TABLE ${fk.backup} AS
         SELECT ${keyAliases(key)}, ${cols} ${linkedRows(fk)};`
      );
    } else if (isSetAction(fk)) {
      const keyCols = keyAliases(key);
      db.exec(
        `CREATE TEMP TABLE ${fk.backup} AS
         SELECT ${keyCols}, ${quote(fk.column)} AS link ${linkedRows(fk)};`
      );
    } else if (count(db, `SELECT COUNT(*) AS n ${linkedRows(fk)}`) > 0) {
      throw new Error(
        `${id}: ${fk.child}.${fk.column} (ON DELETE ${fk.onDelete}) references ${TARGET}; cannot rebuild`
      );
    }
  }
}

function restoreChildren(
  db: Database.Database,
  fks: InboundForeignKey[]
): void {
  for (const fk of fks) {
    const key = rowKey(db, fk.child);
    if (isCascade(fk)) {
      const cols = storedColumns(db, fk.child).map(quote).join(', ');
      // A table without a declared key keeps its rowid explicitly.
      const [target, source] =
        key[0] === 'rowid'
          ? [`rowid, ${cols}`, `${quote(`${KEY_PREFIX}rowid`)}, ${cols}`]
          : [cols, cols];
      db.exec(
        `INSERT INTO ${quote(fk.child)} (${target}) SELECT ${source} FROM ${fk.backup};`
      );
    } else if (isSetAction(fk)) {
      const match = keyMatch(key, quote(fk.child), 'b');
      db.exec(
        `UPDATE ${quote(fk.child)}
         SET ${quote(fk.column)} = (SELECT b.link FROM ${fk.backup} b WHERE ${match})
         WHERE EXISTS (SELECT 1 FROM ${fk.backup} b WHERE ${match});`
      );
    }
  }
}

/** Throws unless every saved row and link is back and no FK dangles. */
function verifyChildren(db: Database.Database, fks: InboundForeignKey[]): void {
  for (const fk of fks) {
    if (!isCascade(fk) && !isSetAction(fk)) continue;
    const saved = count(db, `SELECT COUNT(*) AS n FROM ${fk.backup}`);
    const match = keyMatch(rowKey(db, fk.child), 'c', 'b');
    const linkMatch = isCascade(fk)
      ? `c.${quote(fk.column)} = b.${quote(fk.column)}`
      : `c.${quote(fk.column)} = b.link`;
    const restored = count(
      db,
      `SELECT COUNT(*) AS n FROM ${quote(fk.child)} c
       JOIN ${fk.backup} b ON ${match} AND ${linkMatch}`
    );
    if (restored !== saved) {
      throw new Error(
        `${id}: ${fk.child}.${fk.column} restored ${restored} of ${saved} rows`
      );
    }
    const dangling = db
      .prepare(`PRAGMA foreign_key_check(${quote(fk.child)})`)
      .all();
    if (dangling.length > 0) {
      throw new Error(`${id}: foreign_key_check failed on ${fk.child}`);
    }
    db.exec(`DROP TABLE ${fk.backup};`);
  }
}

function rebuildSuggestions(db: Database.Database): void {
  const live = storedColumns(db, TARGET);
  const unknown = live.filter(
    (c) => !(COLUMNS as readonly string[]).includes(c)
  );
  if (unknown.length > 0) {
    throw new Error(
      `${id}: unexpected ${TARGET} columns ${unknown.join(', ')}`
    );
  }

  // Indexes and triggers vanish with the table; views would block the rename.
  const dependents = db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND (
         (tbl_name = ? AND type IN ('index', 'trigger')) OR
         (type = 'view' AND sql LIKE '%' || ? || '%'))`
    )
    .all(TARGET, TARGET) as Array<{ type: string; name: string; sql: string }>;
  const views = dependents.filter((d) => d.type === 'view');

  const cols = COLUMNS.filter((c) => live.includes(c))
    .map(quote)
    .join(', ');
  const before = count(db, `SELECT COUNT(*) AS n FROM ${TARGET}`);

  // Literal name: the e2e reset guard parses migrations for created tables.
  db.exec(`DROP TABLE IF EXISTS ai_suggestions_rebuild_77_6;`);
  db.exec(`CREATE TABLE ai_suggestions_rebuild_77_6 (${WIDENED_SCHEMA});`);
  db.exec(
    `INSERT INTO ai_suggestions_rebuild_77_6 (${cols}) SELECT ${cols} FROM ${TARGET};`
  );
  for (const view of views) db.exec(`DROP VIEW ${quote(view.name)};`);
  db.exec(`DROP TABLE ${TARGET};`);
  db.exec(`ALTER TABLE ai_suggestions_rebuild_77_6 RENAME TO ${TARGET};`);
  for (const dep of dependents.filter((d) => d.type !== 'view'))
    db.exec(dep.sql);
  for (const view of views) db.exec(view.sql);

  const after = count(db, `SELECT COUNT(*) AS n FROM ${TARGET}`);
  if (after !== before) {
    throw new Error(
      `${id}: ${TARGET} has ${after} rows after rebuild, expected ${before}`
    );
  }
}

export function up(db: Database.Database): void {
  // Fresh DB before the base suggestion migration ran: nothing to widen.
  if (!tableExists(db, TARGET)) return;

  addBeforeJson(db);
  if (alreadyWidened(db)) return;

  const fks = inboundForeignKeys(db, TARGET);
  backupChildren(db, fks);
  rebuildSuggestions(db);
  restoreChildren(db, fks);
  verifyChildren(db, fks);
}

export function down(): void {
  // Forward-only: narrowing the CHECK would reject stored agent kinds, and
  // dropping before_json would discard recorded before-values.
}
