// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordsQueryService, SavedViewService and FieldHistoryService
 * (contract AC-036, AC-050..AC-052) — the "Tier = A" walk-through of the
 * build-order Done-when, minus the UI and the restart (AC-053 is node-db).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { RecordsQueryService } from '../../../../../src/services/kg/records/RecordsQueryService';
import { SavedViewService } from '../../../../../src/services/kg/records/SavedViewService';
import { FieldHistoryService } from '../../../../../src/services/kg/records/FieldHistoryService';
import { AttributeValueService } from '../../../../../src/services/kg/records/AttributeValueService';
import { AttributeDefinitionService } from '../../../../../src/services/kg/records/AttributeDefinitionService';
import { AttributeDefinitionRepository } from '../../../../../src/repositories/AttributeDefinitionRepository';
import { EntityAttributeValueRepository } from '../../../../../src/repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../../../../src/repositories/ObservationRepository';
import { RecordQueryRepository } from '../../../../../src/repositories/RecordQueryRepository';
import { SavedViewRepository } from '../../../../../src/repositories/SavedViewRepository';
import type { AttributeDefinition } from '../../../../../src/services/kg/records/records.types';
import { ValidationError } from '../../../../../src/utils/errors';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from './helpers/recordsDb';

describe('records query, saved views and history', () => {
  let db: RecordsDb;
  let records: RecordsQueryService;
  let views: SavedViewService;
  let history: FieldHistoryService;
  let values: AttributeValueService;
  let tier: AttributeDefinition;
  let score: AttributeDefinition;
  let clock: number;
  let optA: string;
  let optB: string;

  beforeEach(() => {
    db = createRecordsDb();
    let seq = 0;
    clock = 1_700_000_000_000;
    const newId = () => `id-${++seq}`;
    const now = () => clock;
    const definitions = new AttributeDefinitionRepository(db.access);
    const valueRepo = new EntityAttributeValueRepository(db.access);
    const observations = new ObservationRepository(db.access);
    const recordRepo = new RecordQueryRepository(db.access);
    const defs = new AttributeDefinitionService({
      db: db.access,
      definitions,
      now,
      newId,
    });
    tier = defs.create({
      entity_type: 'Contact',
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A' }, { title: 'B' }],
    });
    score = defs.create({
      entity_type: 'Contact',
      title: 'Score',
      field_type: 'number',
    });
    [optA, optB] = tier.options.map((o) => o.id);
    values = new AttributeValueService({
      db: db.access,
      definitions,
      values: valueRepo,
      observations,
      records: recordRepo,
      now,
      newId,
    });
    records = new RecordsQueryService({
      definitions,
      values: valueRepo,
      records: recordRepo,
    });
    views = new SavedViewService({
      definitions,
      views: new SavedViewRepository(db.access),
      now,
      newId,
    });
    history = new FieldHistoryService({ observations });

    seedContact(db, 'c1', 'Ada');
    seedContact(db, 'c2', 'Bob');
    seedContact(db, 'c3', 'Cy');
    seedContact(db, 'gone', 'Zed', { is_current: 0 });
    values.setValues({
      entity_id: 'c1',
      values: { [tier.id]: optA, [score.id]: 9 },
      set_by: 'user',
    });
    values.setValues({
      entity_id: 'c2',
      values: { [tier.id]: optB },
      set_by: 'user',
    });
  });

  afterEach(() => db.close());

  const tierIsA = {
    op: 'and',
    children: [
      { field: { kind: 'attr', attribute_id: '' }, operator: 'eq', value: '' },
    ],
  };
  const tierFilter = () => ({
    ...tierIsA,
    children: [
      {
        field: { kind: 'attr', attribute_id: tier.id },
        operator: 'eq',
        value: optA,
      },
    ],
  });

  describe('RecordsQueryService (AC-050)', () => {
    it('returns current contacts with decoded values and a total', () => {
      const page = records.query({
        entity_type: 'Contact',
        view_config: {},
        limit: 50,
        offset: 0,
      });
      expect(page.total).toBe(3);
      expect(page.rows.map((r) => r.id)).toEqual(['c1', 'c2', 'c3']);
      expect(page.rows[0].values).toEqual({ [tier.id]: optA, [score.id]: 9 });
      expect(page.rows[2].values).toEqual({});
    });

    it('filters on Tier = A', () => {
      const page = records.query({
        entity_type: 'Contact',
        view_config: { filter: tierFilter() },
        limit: 50,
        offset: 0,
      });
      expect(page.rows.map((r) => r.id)).toEqual(['c1']);
      expect(page.total).toBe(1);
    });

    it('sorts by an attribute and by a builtin, and pages', () => {
      const byScore = records.query({
        entity_type: 'Contact',
        view_config: {
          sorts: [
            {
              field: { kind: 'attr', attribute_id: score.id },
              direction: 'desc',
            },
          ],
        },
        limit: 2,
        offset: 0,
      });
      expect(byScore.rows.map((r) => r.id)).toEqual(['c1', 'c2']);
      const byName = records.query({
        entity_type: 'Contact',
        view_config: {
          sorts: [
            { field: { kind: 'builtin', name: 'name' }, direction: 'desc' },
          ],
        },
        limit: 1,
        offset: 1,
      });
      expect(byName.rows.map((r) => r.id)).toEqual(['c2']);
      expect(byName.total).toBe(3);
    });

    it('fails closed on a bad sort or filter', () => {
      expect(() =>
        records.query({
          entity_type: 'Contact',
          view_config: {
            sorts: [{ field: { kind: 'builtin', name: 'properties' } }],
          },
          limit: 10,
          offset: 0,
        })
      ).toThrow(ValidationError);
      expect(() =>
        records.query({
          entity_type: 'Contact',
          view_config: {
            sorts: [{ field: { kind: 'attr', attribute_id: 'nope' } }],
          },
          limit: 10,
          offset: 0,
        })
      ).toThrow(ValidationError);
      expect(() =>
        records.query({
          entity_type: 'Contact',
          view_config: { filter: { op: 'nand', children: [] } },
          limit: 10,
          offset: 0,
        })
      ).toThrow(ValidationError);
    });
  });

  describe('SavedViewService (AC-051, AC-052)', () => {
    it('creates, lists and updates a Contact view', () => {
      const view = views.create({
        entity_type: 'Contact',
        name: ' Tier A ',
        config: { filter: tierFilter() },
      });
      expect(view).toMatchObject({
        entity_type: 'Contact',
        name: 'Tier A',
        view_type: 'table',
        position: 0,
        config: { filter: tierFilter(), sorts: [], columns: [] },
      });
      views.create({ entity_type: 'Contact', name: 'All', config: {} });
      expect(views.list({ entity_type: 'Contact' }).map((v) => v.name)).toEqual(
        ['Tier A', 'All']
      );
      clock += 10;
      const updated = views.update({
        id: view.id,
        patch: { name: 'Tier A only', config: { filter: null } },
      });
      expect(updated).toMatchObject({
        name: 'Tier A only',
        updated_at: clock,
        config: { filter: null },
      });
    });

    it('validates the filter before saving (fail closed)', () => {
      const bad = {
        op: 'and',
        children: [
          {
            field: { kind: 'attr', attribute_id: 'missing' },
            operator: 'eq',
            value: 'x',
          },
        ],
      };
      expect(() =>
        views.create({
          entity_type: 'Contact',
          name: 'Bad',
          config: { filter: bad },
        })
      ).toThrow(ValidationError);
      expect(views.list({ entity_type: 'Contact' })).toEqual([]);
      const view = views.create({
        entity_type: 'Contact',
        name: 'Ok',
        config: {},
      });
      expect(() =>
        views.update({ id: view.id, patch: { config: { filter: bad } } })
      ).toThrow(ValidationError);
    });

    it('rejects an empty name, a non-Contact scope and an unknown view id', () => {
      expect(() =>
        views.create({ entity_type: 'Contact', name: '  ', config: {} })
      ).toThrow(ValidationError);
      expect(() =>
        views.create({ entity_type: 'Company', name: 'X', config: {} })
      ).toThrow(ValidationError);
      expect(() => views.update({ id: 'nope', patch: { name: 'X' } })).toThrow(
        ValidationError
      );
      expect(() => views.update({ id: 'nope', patch: { name: '  ' } })).toThrow(
        ValidationError
      );
    });
  });

  describe('FieldHistoryService (AC-036)', () => {
    it('returns one custom field history newest first', () => {
      clock += 60_000;
      values.setValues({
        entity_id: 'c1',
        values: { [tier.id]: optB },
        set_by: 'user',
      });
      const changes = history.forField({
        entity_id: 'c1',
        field: `attr:${tier.id}`,
      });
      expect(changes.map((c) => [c.old_value, c.new_value, c.source])).toEqual([
        [optA, optB, 'user'],
        [null, optA, 'user'],
      ]);
      expect(changes[0]).toMatchObject({
        entity_id: 'c1',
        field: `attr:${tier.id}`,
        list_id: null,
        observed_at: new Date(clock).toISOString(),
      });
    });

    it('is empty for a field never set', () => {
      expect(
        history.forField({ entity_id: 'c3', field: `attr:${tier.id}` })
      ).toEqual([]);
    });

    it('rejects a builtin field name in this slice', () => {
      expect(() =>
        history.forField({ entity_id: 'c1', field: 'name' })
      ).toThrow(ValidationError);
    });
  });
});
