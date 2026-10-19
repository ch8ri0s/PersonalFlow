// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeValueService — value writes + field_update history
 * (contract AC-030..AC-035; ADR-0047 decision 3, ADR-0048 decisions 2-3).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { AttributeValueService } from '../../../../../src/services/kg/records/AttributeValueService';
import { AttributeDefinitionService } from '../../../../../src/services/kg/records/AttributeDefinitionService';
import { AttributeDefinitionRepository } from '../../../../../src/repositories/AttributeDefinitionRepository';
import { EntityAttributeValueRepository } from '../../../../../src/repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../../../../src/repositories/ObservationRepository';
import { RecordQueryRepository } from '../../../../../src/repositories/RecordQueryRepository';
import type {
  AttributeDefinition,
  GraphChange,
} from '../../../../../src/services/kg/records/records.types';
import { ValidationError } from '../../../../../src/utils/errors';
import { logger } from '../../../../../src/utils/logger';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from './helpers/recordsDb';

describe('AttributeValueService', () => {
  let db: RecordsDb;
  let service: AttributeValueService;
  let changes: GraphChange[];
  let observations: ObservationRepository;
  let clock: number;
  let tier: AttributeDefinition;
  let score: AttributeDefinition;

  const history = () =>
    db.raw
      .prepare(
        `SELECT entity_id, observer_type, observation_type, observed_at, data FROM observations ORDER BY rowid`
      )
      .all()
      .map((r: any) => ({ ...r, data: JSON.parse(r.data) }));

  const valueRow = (entity: string, attr: string) =>
    db.raw
      .prepare(
        'SELECT * FROM entity_attribute_values WHERE entity_id = ? AND attribute_id = ?'
      )
      .get(entity, attr);

  beforeEach(() => {
    db = createRecordsDb();
    seedContact(db, 'c1', 'Ada');
    seedContact(db, 'gone', 'Old', { is_current: 0 });
    seedContact(db, 'co', 'Acme', { type: 'Company' });
    let seq = 0;
    clock = 1_700_000_000_000;
    const definitions = new AttributeDefinitionRepository(db.access);
    const defs = new AttributeDefinitionService({
      db: db.access,
      definitions,
      now: () => 1,
      newId: () => `def-${++seq}`,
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
    changes = [];
    observations = new ObservationRepository(db.access);
    service = new AttributeValueService({
      db: db.access,
      definitions,
      values: new EntityAttributeValueRepository(db.access),
      observations,
      records: new RecordQueryRepository(db.access),
      changes: { emit: (c) => changes.push(c) },
      now: () => clock,
      newId: () => `obs-${++seq}`,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  it('writes typed values and one field_update per change in one call (AC-030, AC-031)', () => {
    const optA = tier.options[0].id;
    const result = service.setValues({
      entity_id: 'c1',
      values: { [tier.id]: optA, [score.id]: 7 },
      set_by: 'user',
    });
    expect(result.changed.sort()).toEqual([score.id, tier.id].sort());
    expect(valueRow('c1', tier.id)).toMatchObject({
      value_text: optA,
      value_number: null,
      value_set_at: clock,
      set_by: 'user',
    });
    expect(valueRow('c1', score.id)).toMatchObject({ value_number: 7 });
    expect(history()).toEqual([
      {
        entity_id: 'c1',
        observer_type: 'system',
        observation_type: 'field_update',
        observed_at: new Date(clock).toISOString(),
        data: {
          field: `attr:${tier.id}`,
          list_id: null,
          old_value: null,
          new_value: optA,
          source: 'user',
        },
      },
      expect.objectContaining({
        data: {
          field: `attr:${score.id}`,
          list_id: null,
          old_value: null,
          new_value: 7,
          source: 'user',
        },
      }),
    ]);
  });

  it('records old and new values and restamps value_set_at on change', () => {
    const [optA, optB] = tier.options.map((o) => o.id);
    service.setValues({
      entity_id: 'c1',
      values: { [tier.id]: optA },
      set_by: 'user',
    });
    clock += 5000;
    service.setValues({
      entity_id: 'c1',
      values: { [tier.id]: optB },
      set_by: 'import:i1',
    });
    expect(history().at(-1)?.data).toEqual({
      field: `attr:${tier.id}`,
      list_id: null,
      old_value: optA,
      new_value: optB,
      source: 'import:i1',
    });
    expect(valueRow('c1', tier.id)).toMatchObject({
      value_set_at: clock,
      set_by: 'import:i1',
    });
  });

  it('a no-op write changes nothing and emits nothing (AC-032)', () => {
    service.setValues({
      entity_id: 'c1',
      values: { [score.id]: 7 },
      set_by: 'user',
    });
    changes = [];
    const before = history().length;
    clock += 1000;
    const result = service.setValues({
      entity_id: 'c1',
      values: { [score.id]: 7 },
      set_by: 'user',
    });
    expect(result.changed).toEqual([]);
    expect(history()).toHaveLength(before);
    expect(changes).toEqual([]);
    expect(valueRow('c1', score.id)).toMatchObject({
      value_set_at: clock - 1000,
    });
    expect(
      service.setValues({
        entity_id: 'c1',
        values: { [tier.id]: null },
        set_by: 'user',
      }).changed
    ).toEqual([]);
  });

  it('null clears the row and records new_value null (AC-033)', () => {
    service.setValues({
      entity_id: 'c1',
      values: { [score.id]: 7 },
      set_by: 'user',
    });
    service.setValues({
      entity_id: 'c1',
      values: { [score.id]: null },
      set_by: 'user',
    });
    expect(valueRow('c1', score.id)).toBeUndefined();
    expect(history().at(-1)?.data).toMatchObject({
      old_value: 7,
      new_value: null,
    });
  });

  it('rolls back every value when the history insert fails (AC-034)', () => {
    vi.spyOn(observations, 'appendFieldUpdate')
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw new Error('disk full');
      });
    expect(() =>
      service.setValues({
        entity_id: 'c1',
        values: { [tier.id]: tier.options[0].id, [score.id]: 7 },
        set_by: 'user',
      })
    ).toThrow('disk full');
    expect(valueRow('c1', tier.id)).toBeUndefined();
    expect(valueRow('c1', score.id)).toBeUndefined();
    expect(changes).toEqual([]);
  });

  it('emits one contact change after commit (AC-035)', () => {
    service.setValues({
      entity_id: 'c1',
      values: { [score.id]: 1, [tier.id]: tier.options[0].id },
      set_by: 'user',
    });
    expect(changes).toEqual([
      { entity_type: 'contact', operation: 'updated', entity_ids: ['c1'] },
    ]);
  });

  it('validates every value before writing any (codec, AC-030)', () => {
    expect(() =>
      service.setValues({
        entity_id: 'c1',
        values: { [score.id]: 3, [tier.id]: 'not-an-option' },
        set_by: 'user',
      })
    ).toThrow(ValidationError);
    expect(valueRow('c1', score.id)).toBeUndefined();
  });

  it.each([
    ['an unknown entity', 'missing'],
    ['a soft-deleted contact', 'gone'],
    ['a company', 'co'],
  ])('rejects %s', (_label, entity_id) => {
    expect(() =>
      service.setValues({
        entity_id,
        values: { [score.id]: 1 },
        set_by: 'user',
      })
    ).toThrow(ValidationError);
  });

  it('rejects an unknown or archived attribute and an empty values map', () => {
    expect(() =>
      service.setValues({
        entity_id: 'c1',
        values: { nope: 1 },
        set_by: 'user',
      })
    ).toThrow(ValidationError);
    db.raw
      .prepare('UPDATE attribute_definitions SET is_archived = 1 WHERE id = ?')
      .run(score.id);
    expect(() =>
      service.setValues({
        entity_id: 'c1',
        values: { [score.id]: 1 },
        set_by: 'user',
      })
    ).toThrow(ValidationError);
    expect(() =>
      service.setValues({ entity_id: 'c1', values: {}, set_by: 'user' })
    ).toThrow(ValidationError);
  });

  it('never logs the value itself (privacy no-go)', () => {
    const spy = vi.spyOn(logger, 'info');
    service.setValues({
      entity_id: 'c1',
      values: { [score.id]: 424242 },
      set_by: 'user',
    });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('424242');
  });

  it('works without a change sink', () => {
    const quiet = new AttributeValueService({
      db: db.access,
      definitions: new AttributeDefinitionRepository(db.access),
      values: new EntityAttributeValueRepository(db.access),
      observations,
      records: new RecordQueryRepository(db.access),
    });
    expect(
      quiet.setValues({
        entity_id: 'c1',
        values: { [score.id]: 2 },
        set_by: 'user',
      }).changed
    ).toEqual([score.id]);
  });
});
