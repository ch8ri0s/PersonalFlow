// SPDX-License-Identifier: EUPL-1.2
/**
 * Fail-closed filter compiler (contract AC-040..AC-046).
 *
 * Compiled SQL is executed against real SQLite so the semantics (NOT EXISTS
 * for neq/is_empty, parameter binding) are proven, not just the text.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  compileFilter,
  MAX_FILTER_DEPTH,
  MAX_FILTER_LEAVES,
} from '../../../../../src/services/kg/records/FilterCompiler';
import { FilterNodeSchema } from '../../../../../src/services/kg/records/filterAst';
import type { AttributeDefinition } from '../../../../../src/services/kg/records/records.types';
import { ValidationError } from '../../../../../src/utils/errors';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from './helpers/recordsDb';

const def = (
  id: string,
  field_type: AttributeDefinition['field_type'],
  extra: Partial<AttributeDefinition> = {}
): AttributeDefinition => ({
  id,
  target_kind: 'entity',
  entity_type: 'Contact',
  list_id: null,
  api_slug: id,
  title: id,
  description: null,
  field_type,
  is_required: 0,
  is_archived: 0,
  config: {},
  position: 0,
  created_at: 1,
  updated_at: 1,
  options: [],
  ...extra,
});

const tier = def('tier', 'select', {
  options: [
    {
      id: 'optA',
      attribute_id: 'tier',
      title: 'A',
      color: 'gray',
      position: 0,
      is_archived: 0,
      created_at: 1,
    },
    {
      id: 'optB',
      attribute_id: 'tier',
      title: 'B',
      color: 'gray',
      position: 1,
      is_archived: 1,
      created_at: 1,
    },
  ],
});
const score = def('score', 'number');
const notes = def('notes', 'text');
const since = def('since', 'date');
const archived = def('old', 'text', { is_archived: 1 });
const companyAttr = def('co', 'text', { entity_type: 'Company' });
const ATTRS = [tier, score, notes, since, archived, companyAttr];
const ctx = { entity_type: 'Contact', attributes: ATTRS };

const leaf = (
  field: Record<string, unknown>,
  operator: string,
  value?: unknown
) => ({ field, operator, value });
const attrLeaf = (attribute_id: string, operator: string, value?: unknown) =>
  leaf({ kind: 'attr', attribute_id }, operator, value);
const builtin = (name: string, operator: string, value?: unknown) =>
  leaf({ kind: 'builtin', name }, operator, value);
const and = (...children: unknown[]) => ({ op: 'and', children });
const or = (...children: unknown[]) => ({ op: 'or', children });

describe('FilterNodeSchema (AC-040)', () => {
  it('accepts nested groups and leaves', () => {
    expect(
      FilterNodeSchema.safeParse(
        and(
          attrLeaf('tier', 'eq', 'optA'),
          or(builtin('name', 'contains', 'a'))
        )
      ).success
    ).toBe(true);
  });

  it.each([
    { op: 'xor', children: [] },
    { field: { kind: 'tag' }, operator: 'eq', value: 'x' },
    { field: { kind: 'attr', attribute_id: 'tier' }, operator: 'between' },
    { field: { kind: 'builtin' }, operator: 'eq', value: 'x' },
  ])('rejects %j', (node) => {
    expect(FilterNodeSchema.safeParse(node).success).toBe(false);
  });
});

describe('compileFilter', () => {
  let db: RecordsDb;

  const ids = (node: unknown): string[] => {
    const { sql, params } = compileFilter(node, ctx);
    return (
      db.raw
        .prepare(`SELECT e.id FROM entities e WHERE ${sql} ORDER BY e.id`)
        .all(...params) as { id: string }[]
    ).map((r) => r.id);
  };

  const setVal = (
    entity: string,
    attribute: string,
    text: string | null,
    num: number | null = null
  ) =>
    db.raw
      .prepare(
        `INSERT INTO entity_attribute_values (entity_id, attribute_id, value_text, value_number, value_json, value_set_at, set_by)
         VALUES (?, ?, ?, ?, NULL, 1, 'user')`
      )
      .run(entity, attribute, text, num);

  beforeEach(() => {
    db = createRecordsDb();
    const insertDef = db.raw.prepare(
      `INSERT INTO attribute_definitions (id, target_kind, entity_type, api_slug, title, field_type, created_at, updated_at)
       VALUES (?, 'entity', 'Contact', ?, ?, ?, 1, 1)`
    );
    for (const a of [tier, score, notes, since]) {
      insertDef.run(a.id, a.id, a.id, a.field_type);
    }
    seedContact(db, 'c1', 'Ada Lovelace', {
      created_at: '2024-01-01 10:00:00',
    });
    seedContact(db, 'c2', 'Bob', { created_at: '2025-06-01 10:00:00' });
    seedContact(db, 'c3', 'Cy', { created_at: '2026-01-01 10:00:00' });
    setVal('c1', 'tier', 'optA');
    setVal('c2', 'tier', 'optB');
    setVal('c1', 'score', null, 10);
    setVal('c2', 'score', null, 3);
    setVal('c1', 'notes', 'Met at PyCon');
    setVal('c2', 'since', '2020-05-01');
    setVal('c3', 'since', '2023-01-01');
  });

  afterEach(() => db.close());

  it('null filter matches everything', () => {
    expect(compileFilter(null, ctx)).toEqual({ sql: '1', params: [] });
  });

  describe('operators on attributes (AC-041, AC-046)', () => {
    it('eq on a select option', () => {
      expect(ids(attrLeaf('tier', 'eq', 'optA'))).toEqual(['c1']);
    });

    it('filters on an archived option still resolves', () => {
      expect(ids(attrLeaf('tier', 'eq', 'optB'))).toEqual(['c2']);
    });

    it('neq includes records with no value (NOT EXISTS)', () => {
      expect(ids(attrLeaf('tier', 'neq', 'optA'))).toEqual(['c2', 'c3']);
    });

    it('in', () => {
      expect(ids(attrLeaf('tier', 'in', ['optA', 'optB']))).toEqual([
        'c1',
        'c2',
      ]);
    });

    it('contains is case-insensitive on text', () => {
      expect(ids(attrLeaf('notes', 'contains', 'pycon'))).toEqual(['c1']);
    });

    it('lt / gt on number and date', () => {
      expect(ids(attrLeaf('score', 'gt', 5))).toEqual(['c1']);
      expect(ids(attrLeaf('score', 'lt', 5))).toEqual(['c2']);
      expect(ids(attrLeaf('since', 'lt', '2021-01-01'))).toEqual(['c2']);
      expect(ids(attrLeaf('since', 'gt', '2021-01-01'))).toEqual(['c3']);
    });

    it('is_empty / not_empty', () => {
      expect(ids(attrLeaf('notes', 'is_empty'))).toEqual(['c2', 'c3']);
      expect(ids(attrLeaf('notes', 'not_empty'))).toEqual(['c1']);
    });
  });

  describe('builtin columns (AC-041, AC-042)', () => {
    it('name operators', () => {
      expect(ids(builtin('name', 'eq', 'Bob'))).toEqual(['c2']);
      expect(ids(builtin('name', 'neq', 'Bob'))).toEqual(['c1', 'c3']);
      expect(ids(builtin('name', 'contains', 'LOVE'))).toEqual(['c1']);
      expect(ids(builtin('name', 'in', ['Bob', 'Cy']))).toEqual(['c2', 'c3']);
      expect(ids(builtin('name', 'not_empty'))).toEqual(['c1', 'c2', 'c3']);
      expect(ids(builtin('name', 'is_empty'))).toEqual([]);
    });

    it('id accepts eq and in only (slice 1b: values for the visible page)', () => {
      expect(ids(builtin('id', 'in', ['c1', 'c3']))).toEqual(['c1', 'c3']);
      expect(ids(builtin('id', 'eq', 'c2'))).toEqual(['c2']);
      for (const operator of ['neq', 'contains', 'is_empty', 'lt']) {
        expect(() => compileFilter(builtin('id', operator, 'c1'), ctx)).toThrow(
          ValidationError
        );
      }
    });

    it('date columns compare by julianday', () => {
      expect(ids(builtin('created_at', 'lt', '2025-01-01'))).toEqual(['c1']);
      expect(
        ids(builtin('created_at', 'gt', '2025-01-01T00:00:00.000Z'))
      ).toEqual(['c2', 'c3']);
      expect(ids(builtin('last_interaction_at', 'is_empty'))).toEqual([
        'c1',
        'c2',
        'c3',
      ]);
    });

    it.each([
      'properties',
      'type',
      'is_current',
      'first_name; DROP TABLE entities',
    ])('rejects non-allowlisted builtin %s', (name) => {
      expect(() => compileFilter(builtin(name, 'eq', 'x'), ctx)).toThrow(
        ValidationError
      );
    });
  });

  describe('groups', () => {
    it('AND / OR combine', () => {
      expect(
        ids(
          or(attrLeaf('tier', 'eq', 'optA'), and(builtin('name', 'eq', 'Cy')))
        )
      ).toEqual(['c1', 'c3']);
      expect(
        ids(and(attrLeaf('score', 'gt', 1), attrLeaf('tier', 'neq', 'optA')))
      ).toEqual(['c2']);
    });

    it('empty and/or groups', () => {
      expect(ids(and())).toEqual(['c1', 'c2', 'c3']);
      expect(ids(or())).toEqual([]);
    });
  });

  describe('fail closed', () => {
    const rejects = (node: unknown) =>
      expect(() => compileFilter(node, ctx)).toThrow(ValidationError);

    it('unknown, archived and other-type attributes (AC-043)', () => {
      rejects(attrLeaf('nope', 'eq', 'x'));
      rejects(attrLeaf('old', 'eq', 'x'));
      rejects(attrLeaf('co', 'eq', 'x'));
    });

    it('operator/type incompatibility and bad values (AC-044)', () => {
      rejects(attrLeaf('tier', 'contains', 'opt'));
      rejects(attrLeaf('tier', 'lt', 'optA'));
      rejects(attrLeaf('notes', 'gt', 'a'));
      rejects(attrLeaf('tier', 'eq', 'not-an-option'));
      rejects(attrLeaf('score', 'eq', '10'));
      rejects(attrLeaf('since', 'lt', '2021-13-40'));
      rejects(attrLeaf('tier', 'in', []));
      rejects(attrLeaf('tier', 'in', 'optA'));
      rejects(attrLeaf('tier', 'eq'));
      rejects(attrLeaf('notes', 'contains', '  '));
      rejects(builtin('created_at', 'contains', '2024'));
      rejects(builtin('created_at', 'eq', '2024-01-01'));
      rejects(builtin('created_at', 'lt', 'yesterday'));
      rejects(builtin('name', 'lt', 'B'));
      rejects(builtin('name', 'eq', 42));
    });

    it('accepts exactly the ISO-8601 date and instant forms on builtin dates', () => {
      const accepted = [
        '2025-01-01',
        '2025-01-01T10:00',
        '2025-01-01T10:00:00',
        '2025-01-01T10:00:00.1',
        '2025-01-01T10:00:00.123',
        '2025-01-01T10:00Z',
        '2025-01-01T10:00:00Z',
        '2025-01-01T10:00:00.5+02:00',
        '2025-01-01T10:00-05:00',
      ];
      for (const value of accepted) {
        expect(() =>
          compileFilter(builtin('created_at', 'lt', value), ctx)
        ).not.toThrow();
      }
      const rejected = [
        '2025-1-01',
        '25-01-01',
        '2025-01-01Z',
        '2025-01-01T10',
        '2025-01-01 10:00',
        '2025-01-01T10:00:00.1234',
        '2025-01-01T10:00:00+0200',
        '2025-01-01T10:00:00+02',
        '2025-01-01T10:00:00.Z',
        'x2025-01-01',
        '2025-01-01x',
        '2025-13-45',
        '',
      ];
      for (const value of rejected) {
        rejects(builtin('created_at', 'lt', value));
      }
    });

    it('depth and leaf limits (AC-045)', () => {
      expect(MAX_FILTER_DEPTH).toBe(3);
      expect(MAX_FILTER_LEAVES).toBe(30);
      expect(() =>
        compileFilter(and(and(and(attrLeaf('tier', 'eq', 'optA')))), ctx)
      ).not.toThrow();
      rejects(and(and(and(and(attrLeaf('tier', 'eq', 'optA'))))));
      rejects(
        and(...Array.from({ length: 31 }, () => attrLeaf('tier', 'eq', 'optA')))
      );
    });

    it('malformed AST', () => {
      rejects({ op: 'and' });
      rejects('tier = A');
    });

    it('never interpolates values into SQL text (AC-041)', () => {
      const { sql, params } = compileFilter(
        builtin('name', 'eq', "x' OR 1=1 --"),
        ctx
      );
      expect(sql).not.toContain('OR 1=1');
      expect(params).toContain("x' OR 1=1 --");
    });
  });
});
