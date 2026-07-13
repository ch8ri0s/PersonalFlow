/**
 * Architecture guardrail: "no temporal column that nothing writes" (Story 56.1,
 * AC7 / ADR-015).
 *
 * Every column on `entities` and `relations` must have a documented disposition
 * in the manifest below — either a production writer (with a file:line citation
 * in ADR-015's audit table), a DB-managed/read-only role, or a generated-column
 * derivation. The test builds the REAL schema by running the full migration
 * chain (the same `createMigrator` the app uses — NOT the drifted `KG_SCHEMA`
 * test fixture) and fails if:
 *   - a live column is missing from the manifest (someone added a column without
 *     classifying its writer → the exact failure this guard exists to catch), or
 *   - a manifest column is absent from the live schema (drift / stale manifest).
 *
 * Re-audit cadence (ADR-015): update this manifest AND ADR-015's audit table
 * whenever a migration adds, drops, or repurposes an `entities`/`relations`
 * column. A column can only be added here by honestly classifying it — a truly
 * dead column has no `written` writer to cite, which is the signal to not ship
 * it (or to remove it).
 *
 * It also pins Story 56.1's specific outcome: the two dead columns
 * (`entities.valid_from`, `relations.valid_from`) are gone, and the indexed
 * employment representation exists.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';

type DatabaseInstance = BetterSqlite3.Database;

/** Disposition of a column — every column must be one of these, none "dead". */
type Disposition =
  | 'written' // a production code path writes a non-default value (see ADR-015 audit)
  | 'db-managed' // primary key / DB-defaulted timestamp; not written by app code
  | 'generated'; // VIRTUAL/STORED generated column derived from `properties` JSON

// Manifest — authoritative post-migration column dispositions. Citations for
// `written` columns live in ADR-015's per-column audit table.
const ENTITIES_MANIFEST: Record<string, Disposition> = {
  id: 'db-managed',
  type: 'written',
  name: 'written',
  properties: 'written',
  embedding: 'written',
  confidence: 'written',
  source: 'written',
  is_current: 'written',
  valid_to: 'written', // EntityLifecycleService.softDelete — LIVE (audit correction)
  created_at: 'db-managed',
  updated_at: 'written',
  deleted_at: 'written',
  created_by: 'written',
  updated_by: 'written',
  embedding_status: 'written',
  embedding_model: 'written',
  embedding_version: 'written',
  embedding_dimensions: 'written',
  embedding_generated_at: 'written',
  email_extracted: 'generated',
  phone_extracted: 'generated',
  company_id_extracted: 'generated',
  category_extracted: 'generated',
};

const RELATIONS_MANIFEST: Record<string, Disposition> = {
  id: 'db-managed',
  from_entity_id: 'written',
  to_entity_id: 'written',
  relation_type: 'written',
  properties: 'written',
  confidence: 'written',
  source: 'written',
  created_at: 'db-managed',
  updated_at: 'written',
  deleted_at: 'written',
  created_by: 'written',
  updated_by: 'written',
  is_current: 'written',
  valid_to: 'written',
  employment_start_date: 'generated', // Story 56.1 — derived from properties JSON
  employment_end_date: 'generated',
};

interface XInfoRow {
  name: string;
  hidden: number; // 2 = VIRTUAL/STORED generated column
}

let db: DatabaseInstance;

function liveColumns(table: string): XInfoRow[] {
  return db.pragma(`table_xinfo(${table})`) as XInfoRow[];
}

function indexExists(name: string): boolean {
  return !!db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name);
}

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  // Run the real migration chain — authoritative schema, incl. this story's
  // migration. createMigrator loads src/database/migrations/*.ts in order.
  await createMigrator(db as never).up();
});

afterAll(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('Guardrail: no dead columns on entities / relations (ADR-015 AC7)', () => {
  it.each([
    ['entities', ENTITIES_MANIFEST],
    ['relations', RELATIONS_MANIFEST],
  ])(
    'every live %s column is classified in the manifest (no undocumented column)',
    (table, manifest) => {
      const live = liveColumns(table).map((c) => c.name);
      const undocumented = live.filter((c) => !(c in manifest));
      expect(
        undocumented,
        `Undocumented ${table} column(s): ${undocumented.join(', ')}. ` +
          `Add each to the manifest with an honest disposition and cite its ` +
          `writer in ADR-015 — a column with no writer is a dead column.`
      ).toEqual([]);
    }
  );

  it.each([
    ['entities', ENTITIES_MANIFEST],
    ['relations', RELATIONS_MANIFEST],
  ])(
    'every manifest %s column still exists in the live schema (no stale manifest)',
    (table, manifest) => {
      const live = new Set(liveColumns(table).map((c) => c.name));
      const missing = Object.keys(manifest).filter((c) => !live.has(c));
      expect(
        missing,
        `Stale manifest entries for ${table}: ${missing.join(', ')}`
      ).toEqual([]);
    }
  );

  it('generated-classified columns are actually generated columns in SQLite', () => {
    for (const [table, manifest] of [
      ['entities', ENTITIES_MANIFEST],
      ['relations', RELATIONS_MANIFEST],
    ] as const) {
      const genLive = new Set(
        liveColumns(table)
          .filter((c) => c.hidden === 2)
          .map((c) => c.name)
      );
      const genManifest = Object.entries(manifest)
        .filter(([, d]) => d === 'generated')
        .map(([n]) => n);
      for (const col of genManifest) {
        expect(
          genLive.has(col),
          `${table}.${col} should be a generated column`
        ).toBe(true);
      }
    }
  });

  describe('Story 56.1 outcome pinned', () => {
    it('the two dead temporal columns are dropped', () => {
      const entityCols = liveColumns('entities').map((c) => c.name);
      const relationCols = liveColumns('relations').map((c) => c.name);
      expect(entityCols).not.toContain('valid_from');
      expect(relationCols).not.toContain('valid_from');
      // idx_entities_temporal keyed on the dropped column — must be gone.
      expect(indexExists('idx_entities_temporal')).toBe(false);
    });

    it('the indexed employment representation exists', () => {
      const relationCols = liveColumns('relations').map((c) => c.name);
      expect(relationCols).toContain('employment_start_date');
      expect(relationCols).toContain('employment_end_date');
      expect(indexExists('idx_relations_employment_dates')).toBe(true);
    });
  });
});
