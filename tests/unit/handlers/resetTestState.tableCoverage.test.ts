// SPDX-License-Identifier: EUPL-1.2
/**
 * Reset guard — every table a migration creates must be classified.
 *
 * The e2e worker fixture resets the database between tests via
 * `kg:system:resetTestState` (src/electron/handlers/migrated/resetTestState.ts).
 * That handler wipes DYNAMICALLY: it enumerates sqlite_master and deletes from
 * every base table except an explicit PRESERVE_TABLES set, preserves User rows
 * in entities/observations, and skips virtual tables (vec0 DML corrupts the
 * vtab). Because the wipe is dynamic, a NEW migration table is wiped
 * automatically — but nobody consciously decided whether it SHOULD be.
 *
 * This test is that conscious decision, made explicit. It statically parses
 * src/database/migrations/ for every CREATE TABLE name and requires each one
 * to appear in exactly one of the classification lists below. Adding a
 * migration with a new table fails this test until the author classifies the
 * table (wiped / preserved / virtual / migration-internal) — and putting a
 * table in PRESERVE_TABLES without updating this test fails too.
 *
 * Pure static analysis of source + migration files — no database needed, so
 * this runs in the parallel `node` vitest project.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO_ROOT = join(__dirname, '../../..');
const MIGRATIONS_DIR = join(REPO_ROOT, 'src/database/migrations');
const HANDLER_PATH = join(
  REPO_ROOT,
  'src/electron/handlers/migrated/resetTestState.ts'
);

// ── Classification lists ─────────────────────────────────────────────────────
//
// Every persistent table created anywhere in src/database/migrations/ must be
// in exactly one of these lists. When this test fails after you add a
// migration, decide which bucket the new table belongs in — do not just append
// it to WIPED_TABLES without thinking about whether e2e state in it may leak
// between tests (wiped) or must survive a reset (preserved).

/**
 * User-data tables wiped by resetTestState — either by the entity-specific
 * deletes (entities/observations keep their User rows) or by the generic
 * DELETE pass over sqlite_master.
 *
 * Notes:
 * - There is no `users` table: the admin user is a `User` row in `entities`,
 *   preserved at ROW level (its `onboarding_completed` flag lives in entity
 *   properties precisely because the settings table is wiped).
 * - `secure_config` and `apple_sync_state` are dropped again by later
 *   migrations (deprecate-secure-config-table, cutover to sync_status); if
 *   present at all they are plain wiped user-data tables.
 * - `_cutover_53_6_migration_sync_status` is the cutover migration's
 *   provenance table (created via the PROVENANCE_TABLE const); it persists
 *   after `up()` and is safely wiped in an e2e database.
 */
const WIPED_TABLES = [
  '_cutover_53_6_migration_sync_status',
  'agent_host_grants',
  'aggregation_rules',
  'ai_suggestion_audit',
  'ai_suggestions',
  'apple_sync_state',
  'attribute_definitions',
  'attribute_options',
  'calendar_account_calendars',
  'calendar_sync_state',
  'chat_messages',
  'connector_analytics',
  'contact_blocking_key_values',
  'contact_blocking_keys',
  'contact_field_pins',
  'contact_interactions',
  'contact_list_cache',
  'contact_snapshots',
  'contact_source_records',
  'data_source_scan_history',
  'data_source_scan_state',
  'detected_changes',
  'dismissed_email_blocklist',
  'duplicate_group_members',
  'duplicate_groups',
  'duplicate_suggestions',
  'embeddings_errors',
  'entities',
  'entity_attribute_values',
  'entity_field_provenance',
  'entity_sensitivity',
  'gmail_scan_history',
  'gmail_scan_state',
  'integrations',
  'job_change_hint_suppressions',
  'linkedin_dma_lifecycle_events',
  'linkedin_dma_snapshots',
  'merge_history',
  'navigation_history',
  'observations',
  'offline_queue',
  'relations',
  'relationship_scores',
  'saved_views',
  'secure_config',
  'sync_conflicts',
  'sync_cursors',
  'sync_status',
  'workflow_activities',
  'write_back_queue',
];

/**
 * Infrastructure tables the handler intentionally preserves. Must mirror
 * PRESERVE_TABLES in resetTestState.ts exactly (asserted below): the
 * migration ledger (clearing it would re-run all migrations) and SQLite's
 * autoincrement bookkeeping. Neither is created by a migration file, so they
 * must never show up in the parsed CREATE TABLE set.
 */
const PRESERVED_TABLES = ['migrations', 'sqlite_sequence'];

/**
 * Virtual tables — deliberately never touched by the generic pass. Any DML
 * against the vec0 index corrupts it; e2e runs with AI disabled so it stays
 * empty. (entities_fts is created at runtime by the search layer, not by a
 * migration, and is resynced via FTS5 'rebuild' inside the handler.)
 */
const VIRTUAL_TABLES = ['vec_entities'];

/**
 * Transient tables that exist only INSIDE a single migration (rebuild /
 * backup patterns: create, copy, drop-or-rename within the same file). They
 * are never part of the final schema, so the reset never sees them. Each
 * entry's transience is verified below (same file must drop or rename it).
 */
const MIGRATION_INTERNAL_TABLES = [
  'ai_suggestions_new',
  'ai_suggestions_rebuild',
  'ai_suggestions_rebuild_77_6',
  'chat_messages__new',
  'contact_source_records_new',
  'contact_source_records_old',
  'observations_canonical',
  'workflow_activities_backup',
];

// ── Migration parsing ────────────────────────────────────────────────────────

interface CreatedTable {
  name: string;
  virtual: boolean;
  file: string;
}

/** Strip `-- sql` / `// ts` line-comment remainders and JSDoc block-comment
 * lines (`* ...` / `/* ...`) so prose mentioning "CREATE TABLE" (e.g.
 * "without CREATE TABLE prefix", "idempotent via CREATE TABLE IF NOT
 * EXISTS`") cannot produce phantom table names. */
function stripComments(content: string): string {
  return content
    .split('\n')
    .filter((line) => !/^\s*(\*|\/\*)/.test(line))
    .map((line) => line.replace(/--.*$/, '').replace(/\/\/.*$/, ''))
    .join('\n');
}

/** Resolve `${CONST}` table names via same-file `const CONST = '...'`. */
function buildConstMap(content: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of content.matchAll(
    /const\s+([A-Za-z0-9_$]+)\s*=\s*'([^']+)'/g
  )) {
    map.set(m[1], m[2]);
  }
  return map;
}

// The dynamic alternative matches ANY `${...}` interpolation so a name the
// static class can't express never backtracks into capturing "IF" from an
// unconsumed "IF NOT EXISTS".
const CREATE_TABLE_RE =
  /\bCREATE\s+(VIRTUAL\s+)?(TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`[]?\s*(\$\{[^}]+\}|[A-Za-z0-9_]+)/gi;

function parseMigrations(): {
  created: CreatedTable[];
  files: string[];
  problems: string[];
} {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort();
  const created: CreatedTable[] = [];
  const problems: string[] = [];
  for (const file of files) {
    const raw = readFileSync(join(MIGRATIONS_DIR, file), 'utf-8');
    const consts = buildConstMap(raw);
    const content = stripComments(raw);
    for (const m of content.matchAll(CREATE_TABLE_RE)) {
      const [, virtualKw, tempKw, rawName] = m;
      // TEMP tables live in the connection-scoped temp schema, never in
      // sqlite_master — the reset can never see them.
      if (tempKw) continue;
      let name = rawName;
      const dynamic = /^\$\{([^}]+)\}$/.exec(rawName);
      if (dynamic) {
        const resolved = consts.get(dynamic[1]);
        if (resolved === undefined) {
          // Not a same-file string const. The only other blessed pattern is
          // the rebuild-in-place helper (`const tempName = \`\${table}_new\``:
          // create temp copy, then RENAME it back over the original in the
          // SAME file) — provably transient, never in the final schema.
          const renamedAway = raw.includes(
            `ALTER TABLE "\${${dynamic[1]}}" RENAME TO`
          );
          if (!renamedAway) {
            problems.push(
              `${file}: CREATE TABLE uses \${${dynamic[1]}} which is neither ` +
                `a same-file string const nor a rebuild-temp renamed away in ` +
                `the same file — resolve it or teach this parser the pattern`
            );
          }
          continue;
        }
        name = resolved;
      }
      if (name.startsWith('sqlite_')) continue;
      created.push({ name, virtual: Boolean(virtualKw), file });
    }
  }
  return { created, files, problems };
}

// ── Handler parsing ──────────────────────────────────────────────────────────

function parseHandlerPreserveTables(handlerSource: string): string[] {
  const m = /const\s+PRESERVE_TABLES\s*=\s*new\s+Set\(\[([^\]]*)\]\)/.exec(
    handlerSource
  );
  expect(
    m,
    'resetTestState.ts no longer declares `const PRESERVE_TABLES = new Set([...])` — update this guard to parse the new shape'
  ).not.toBeNull();
  return [...(m as RegExpExecArray)[1].matchAll(/'([^']+)'/g)]
    .map((s) => s[1])
    .sort();
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('resetTestState table coverage guard', () => {
  const handlerSource = readFileSync(HANDLER_PATH, 'utf-8');
  const { created, files, problems } = parseMigrations();
  const createdNames = [...new Set(created.map((t) => t.name))].sort();

  it('sanity: the migration parser still sees the core KG tables', () => {
    // If the CREATE TABLE regex rots, set-equality below could "pass" on two
    // empty-ish sets. Anchor the parser on tables that will always exist.
    expect(problems).toEqual([]);
    expect(files.length).toBeGreaterThan(0);
    for (const core of ['entities', 'observations', 'relations']) {
      expect(createdNames, `parser lost core table ${core}`).toContain(core);
    }
  });

  it('handler wipes dynamically from sqlite_master and preserves User rows', () => {
    // The dynamic enumeration is the mechanism that guarantees a NEW table is
    // wiped at all — if it disappears, this whole guard's premise is void.
    expect(handlerSource).toMatch(/SELECT name, sql FROM sqlite_master/);
    // Row-level preservation of the auto-provisioned admin User.
    expect(handlerSource).toMatch(/DELETE FROM entities WHERE type != 'User'/);
  });

  it("handler's PRESERVE_TABLES matches this test's explicit allowlist", () => {
    expect(parseHandlerPreserveTables(handlerSource)).toEqual(
      [...PRESERVED_TABLES].sort()
    );
  });

  it('every migration-created table is classified in exactly one list', () => {
    const classified = [
      ...WIPED_TABLES,
      ...VIRTUAL_TABLES,
      ...MIGRATION_INTERNAL_TABLES,
    ];
    const classifiedSet = new Set(classified);
    expect(
      classified.length,
      'a table name appears in more than one classification list'
    ).toBe(classifiedSet.size);

    const unclassified = createdNames.filter((n) => !classifiedSet.has(n));
    expect(
      unclassified,
      'New migration table(s) not classified for the e2e reset. Decide: is ' +
        'it user data (WIPED_TABLES), preserved infrastructure (update ' +
        'PRESERVE_TABLES in resetTestState.ts AND PRESERVED_TABLES here), a ' +
        'virtual table (VIRTUAL_TABLES), or migration-internal ' +
        '(MIGRATION_INTERNAL_TABLES)?'
    ).toEqual([]);

    // Reverse direction: a classified table no migration creates any more is
    // list rot — remove it so the allowlists stay authoritative.
    const stale = classified.filter(
      (n) => !createdNames.includes(n) && !PRESERVED_TABLES.includes(n)
    );
    expect(
      stale,
      'Classified table(s) no longer created by any migration — prune them'
    ).toEqual([]);

    // Preserved infra tables are created by the runner / SQLite itself; a
    // migration minting a table with a preserved name would silently escape
    // the wipe.
    const preservedCreated = createdNames.filter((n) =>
      PRESERVED_TABLES.includes(n)
    );
    expect(
      preservedCreated,
      'Migration creates a table whose name is in PRESERVE_TABLES — it would never be wiped'
    ).toEqual([]);
  });

  it('virtual tables are exactly the declared ones', () => {
    const parsedVirtual = [
      ...new Set(created.filter((t) => t.virtual).map((t) => t.name)),
    ].sort();
    expect(parsedVirtual).toEqual([...VIRTUAL_TABLES].sort());
  });

  it('migration-internal tables really are transient in their own file', () => {
    for (const name of MIGRATION_INTERNAL_TABLES) {
      const creators = created.filter((t) => t.name === name);
      expect(
        creators.length,
        `${name} is classified migration-internal but no migration creates it`
      ).toBeGreaterThan(0);
      for (const { file } of creators) {
        const content = readFileSync(join(MIGRATIONS_DIR, file), 'utf-8');
        // Transient = the same file also drops it or renames it away.
        const disposed = new RegExp(
          `DROP\\s+TABLE\\s+(IF\\s+EXISTS\\s+)?["'\`]?${name}\\b` +
            `|["'\`]?${name}["'\`]?\\s+RENAME\\s+TO`,
          'i'
        ).test(content);
        expect(
          disposed,
          `${file} creates ${name} but never drops/renames it — it would ` +
            'persist in the schema and must be reclassified'
        ).toBe(true);
      }
    }
  });
});
