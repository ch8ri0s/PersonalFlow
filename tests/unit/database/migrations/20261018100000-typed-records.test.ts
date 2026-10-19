// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration tests: typed-records satellites (ADR-0047, slice 1a).
 *
 *   20261018100000-add-attribute-definitions   (AC-001, AC-002)
 *   20261018110000-add-entity-attribute-values (AC-003)
 *   20261018120000-add-saved-views             (AC-004)
 *
 * AC-005: each down() drops only its own tables; up → down → up succeeds.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import * as defs from '../../../../src/database/migrations/20261018100000-add-attribute-definitions';
import * as values from '../../../../src/database/migrations/20261018110000-add-entity-attribute-values';
import * as views from '../../../../src/database/migrations/20261018120000-add-saved-views';

type Db = BetterSqlite3.Database;

function createDb(): Db {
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
    INSERT INTO entities (id, type, name) VALUES ('c1', 'Contact', 'Ada');
    INSERT INTO entities (id, type, name) VALUES ('l1', 'List', 'Pipeline');
  `);
  return db;
}

function tableNames(db: Db): string[] {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`
      )
      .all() as { name: string }[]
  ).map((r) => r.name);
}

function indexNames(db: Db, table: string): string[] {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='index' AND tbl_name = ? AND name NOT LIKE 'sqlite_%'`
      )
      .all(table) as { name: string }[]
  ).map((r) => r.name);
}

const insertDef = (
  db: Db,
  row: Partial<Record<string, unknown>> & { id: string }
): void => {
  const full = {
    target_kind: 'entity',
    entity_type: 'Contact',
    list_id: null,
    api_slug: row.id,
    title: 'T',
    field_type: 'text',
    created_at: 1,
    updated_at: 1,
    ...row,
  };
  db.prepare(
    `INSERT INTO attribute_definitions
       (id, target_kind, entity_type, list_id, api_slug, title, field_type, created_at, updated_at)
     VALUES (@id, @target_kind, @entity_type, @list_id, @api_slug, @title, @field_type, @created_at, @updated_at)`
  ).run(full);
};

describe('typed-records migrations', () => {
  let db: Db;

  beforeEach(() => {
    db = createDb();
    defs.up(db);
    values.up(db);
    views.up(db);
  });

  afterEach(() => db.close());

  describe('attribute_definitions (AC-001)', () => {
    it('accepts an entity-scoped Contact attribute', () => {
      insertDef(db, { id: 'a1', api_slug: 'tier', field_type: 'select' });
      const row = db
        .prepare('SELECT * FROM attribute_definitions WHERE id = ?')
        .get('a1') as Record<string, unknown>;
      expect(row).toMatchObject({
        is_required: 0,
        is_archived: 0,
        config: '{}',
        position: 0,
      });
    });

    it('rejects a duplicate api_slug for the same entity type', () => {
      insertDef(db, { id: 'a1', api_slug: 'tier' });
      expect(() => insertDef(db, { id: 'a2', api_slug: 'tier' })).toThrow(
        /UNIQUE/
      );
    });

    it('allows the same api_slug on a different entity type', () => {
      insertDef(db, { id: 'a1', api_slug: 'tier' });
      expect(() =>
        insertDef(db, { id: 'a2', api_slug: 'tier', entity_type: 'Company' })
      ).not.toThrow();
    });

    it('rejects an unknown field_type', () => {
      expect(() => insertDef(db, { id: 'a1', field_type: 'blob' })).toThrow(
        /CHECK/
      );
    });

    it('rejects an entity target without entity_type', () => {
      expect(() => insertDef(db, { id: 'a1', entity_type: null })).toThrow(
        /CHECK/
      );
    });

    it('rejects a status attribute on an entity target', () => {
      expect(() => insertDef(db, { id: 'a1', field_type: 'status' })).toThrow(
        /CHECK/
      );
    });

    it('accepts a list-scoped attribute and allows one live status per list', () => {
      insertDef(db, {
        id: 'a1',
        target_kind: 'list',
        entity_type: null,
        list_id: 'l1',
        field_type: 'status',
      });
      expect(() =>
        insertDef(db, {
          id: 'a2',
          target_kind: 'list',
          entity_type: null,
          list_id: 'l1',
          field_type: 'status',
        })
      ).toThrow(/UNIQUE/);
    });
  });

  describe('attribute_options (AC-002)', () => {
    const insertOpt = (id: string, title: string): void => {
      db.prepare(
        `INSERT INTO attribute_options (id, attribute_id, title, created_at) VALUES (?, 'a1', ?, 1)`
      ).run(id, title);
    };

    beforeEach(() => insertDef(db, { id: 'a1', field_type: 'select' }));

    it('defaults color to gray and is unique per (attribute_id, title)', () => {
      insertOpt('o1', 'A');
      const row = db
        .prepare('SELECT color, position FROM attribute_options WHERE id=?')
        .get('o1');
      expect(row).toEqual({ color: 'gray', position: 0 });
      expect(() => insertOpt('o2', 'A')).toThrow(/UNIQUE/);
    });

    it('cascades with its attribute', () => {
      insertOpt('o1', 'A');
      db.prepare('DELETE FROM attribute_definitions WHERE id = ?').run('a1');
      expect(
        db.prepare('SELECT COUNT(*) AS n FROM attribute_options').get()
      ).toEqual({ n: 0 });
    });
  });

  describe('entity_attribute_values (AC-003)', () => {
    const insertVal = (
      entity: string,
      attr: string,
      text: string | null,
      num: number | null = null
    ): void => {
      db.prepare(
        `INSERT INTO entity_attribute_values
           (entity_id, attribute_id, value_text, value_number, value_json, value_set_at, set_by)
         VALUES (?, ?, ?, ?, NULL, 1, 'user')`
      ).run(entity, attr, text, num);
    };

    beforeEach(() => insertDef(db, { id: 'a1' }));

    it('is keyed by (entity_id, attribute_id)', () => {
      insertVal('c1', 'a1', 'x');
      expect(() => insertVal('c1', 'a1', 'y')).toThrow(/UNIQUE|PRIMARY/);
    });

    it('requires at least one non-null value column', () => {
      expect(() => insertVal('c1', 'a1', null, null)).toThrow(/CHECK/);
    });

    it('cascades with the entity and with the attribute', () => {
      insertDef(db, { id: 'a2', api_slug: 'b' });
      insertVal('c1', 'a1', 'x');
      insertVal('c1', 'a2', null, 3);
      db.prepare('DELETE FROM attribute_definitions WHERE id = ?').run('a1');
      expect(
        db.prepare('SELECT attribute_id FROM entity_attribute_values').all()
      ).toEqual([{ attribute_id: 'a2' }]);
      db.prepare('DELETE FROM entities WHERE id = ?').run('c1');
      expect(
        db.prepare('SELECT COUNT(*) AS n FROM entity_attribute_values').get()
      ).toEqual({ n: 0 });
    });

    it('creates the filter/sort indexes', () => {
      expect(indexNames(db, 'entity_attribute_values').sort()).toEqual([
        'idx_eav_attr_number',
        'idx_eav_attr_text',
      ]);
    });
  });

  describe('saved_views (AC-004)', () => {
    const insertView = (
      id: string,
      extra: Partial<Record<string, unknown>> = {}
    ): void => {
      db.prepare(
        `INSERT INTO saved_views
           (id, scope_kind, entity_type, list_id, name, view_type, config, is_default, created_at, updated_at)
         VALUES (@id, @scope_kind, @entity_type, @list_id, @name, @view_type, '{}', @is_default, 1, 1)`
      ).run({
        id,
        scope_kind: 'entity',
        entity_type: 'Contact',
        list_id: null,
        name: id,
        view_type: 'table',
        is_default: 0,
        ...extra,
      });
    };

    it('accepts a Contact table view', () => {
      insertView('v1');
      expect(
        db.prepare('SELECT position FROM saved_views WHERE id=?').get('v1')
      ).toEqual({ position: 0 });
    });

    it('rejects kanban on an entity scope', () => {
      expect(() => insertView('v1', { view_type: 'kanban' })).toThrow(/CHECK/);
    });

    it('rejects an entity scope that also sets list_id', () => {
      expect(() => insertView('v1', { list_id: 'l1' })).toThrow(/CHECK/);
    });

    it('allows only one default view per entity type', () => {
      insertView('v1', { is_default: 1 });
      expect(() => insertView('v2', { is_default: 1 })).toThrow(/UNIQUE/);
    });
  });

  describe('down() (AC-005)', () => {
    it('drops only its own tables, in reverse order', () => {
      views.down(db);
      expect(tableNames(db)).not.toContain('saved_views');
      expect(tableNames(db)).toContain('entity_attribute_values');
      values.down(db);
      expect(tableNames(db)).not.toContain('entity_attribute_values');
      expect(tableNames(db)).toContain('attribute_definitions');
      defs.down(db);
      expect(tableNames(db)).toEqual(['entities']);
    });

    it('survives up → down → up', () => {
      views.down(db);
      values.down(db);
      defs.down(db);
      defs.up(db);
      values.up(db);
      views.up(db);
      expect(tableNames(db)).toEqual([
        'attribute_definitions',
        'attribute_options',
        'entities',
        'entity_attribute_values',
        'saved_views',
      ]);
    });

    it('up() is idempotent', () => {
      expect(() => {
        defs.up(db);
        values.up(db);
        views.up(db);
      }).not.toThrow();
    });
  });
});
