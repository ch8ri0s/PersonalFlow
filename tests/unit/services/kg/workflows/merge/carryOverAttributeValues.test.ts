// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge carry-over helper guards (ADR-0047). The end-to-end behaviour is the
 * node-db test `tests/integration/kg/merge-attribute-carry-over.test.ts`;
 * these pin the degraded paths that test cannot reach.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import {
  carryOverAttributeValues,
  restoreCarriedAttributeValues,
} from '../../../../../../src/services/kg/workflows/merge/carryOverAttributeValues';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from '../../records/helpers/recordsDb';

describe('carryOverAttributeValues', () => {
  let db: RecordsDb;

  beforeEach(() => {
    db = createRecordsDb();
    seedContact(db, 'win', 'Winner');
    seedContact(db, 'l1', 'Loser 1');
    seedContact(db, 'l2', 'Loser 2');
    const def = db.raw.prepare(
      `INSERT INTO attribute_definitions (id, target_kind, entity_type, api_slug, title, field_type, created_at, updated_at)
       VALUES (?, 'entity', 'Contact', ?, ?, 'text', 1, 1)`
    );
    def.run('a1', 'a1', 'a1');
    def.run('a2', 'a2', 'a2');
  });

  afterEach(() => db.close());

  const put = (entity: string, attr: string, text: string) =>
    db.raw
      .prepare(
        `INSERT INTO entity_attribute_values (entity_id, attribute_id, value_text, value_set_at, set_by)
         VALUES (?, ?, ?, 1, 'user')`
      )
      .run(entity, attr, text);

  const survivorRows = () =>
    db.raw
      .prepare(
        `SELECT attribute_id, value_text, set_by FROM entity_attribute_values
         WHERE entity_id = 'win' ORDER BY attribute_id`
      )
      .all();

  it('the first loser in order wins among losers; returns the copied attribute ids', () => {
    put('l1', 'a1', 'from-l1');
    put('l2', 'a1', 'from-l2');
    put('l2', 'a2', 'only-l2');
    const copied = carryOverAttributeValues({
      db: db.access,
      duplicateIds: ['l1', 'l2'],
      primaryId: 'win',
      mergeHistoryId: 'm1',
      now: () => 42,
    });
    expect(copied.sort()).toEqual(['a1', 'a2']);
    expect(
      db.raw
        .prepare(
          `SELECT attribute_id, value_text, value_set_at, set_by FROM entity_attribute_values WHERE entity_id = 'win' ORDER BY attribute_id`
        )
        .all()
    ).toEqual([
      {
        attribute_id: 'a1',
        value_text: 'from-l1',
        value_set_at: 42,
        set_by: 'merge:m1',
      },
      {
        attribute_id: 'a2',
        value_text: 'only-l2',
        value_set_at: 42,
        set_by: 'merge:m1',
      },
    ]);
  });

  it('is a no-op when the handle has no prepare (unit-test doubles)', () => {
    expect(
      carryOverAttributeValues({
        db: {} as IDatabaseAccess,
        duplicateIds: ['l1'],
        primaryId: 'win',
        mergeHistoryId: 'm1',
      })
    ).toEqual([]);
  });

  it('undo removes only rows this merge copied and records a clearing history row', () => {
    put('win', 'a1', 'already-on-survivor');
    put('l1', 'a1', 'loser-conflict');
    put('l1', 'a2', 'only-l1');
    expect(
      carryOverAttributeValues({
        db: db.access,
        duplicateIds: ['l1'],
        primaryId: 'win',
        mergeHistoryId: 'm1',
        now: () => 42,
      })
    ).toEqual(['a2']);

    expect(
      restoreCarriedAttributeValues({
        db: db.access,
        primaryId: 'win',
        mergeHistoryId: 'm1',
        now: () => 100,
      })
    ).toEqual(['a2']);

    expect(survivorRows()).toEqual([
      { attribute_id: 'a1', value_text: 'already-on-survivor', set_by: 'user' },
    ]);
    expect(
      db.raw
        .prepare(
          `SELECT attribute_id, value_text FROM entity_attribute_values
           WHERE entity_id = 'l1' ORDER BY attribute_id`
        )
        .all()
    ).toEqual([
      { attribute_id: 'a1', value_text: 'loser-conflict' },
      { attribute_id: 'a2', value_text: 'only-l1' },
    ]);

    const undoHistory = db.raw
      .prepare(
        `SELECT data FROM observations
         WHERE entity_id = 'win' AND observation_type = 'field_update'
         ORDER BY rowid DESC LIMIT 1`
      )
      .all() as Array<{ data: string }>;
    expect(JSON.parse(undoHistory[0].data)).toEqual({
      field: 'attr:a2',
      list_id: null,
      old_value: 'only-l1',
      new_value: null,
      source: 'undo:m1',
    });
  });

  it('undo leaves a copied value the user restamped after the merge', () => {
    put('l1', 'a2', 'only-l1');
    carryOverAttributeValues({
      db: db.access,
      duplicateIds: ['l1'],
      primaryId: 'win',
      mergeHistoryId: 'm1',
      now: () => 42,
    });
    db.raw
      .prepare(
        `UPDATE entity_attribute_values SET value_text = 'user-kept', set_by = 'user'
         WHERE entity_id = 'win' AND attribute_id = 'a2'`
      )
      .run();

    expect(
      restoreCarriedAttributeValues({
        db: db.access,
        primaryId: 'win',
        mergeHistoryId: 'm1',
      })
    ).toEqual([]);
    expect(survivorRows()).toEqual([
      { attribute_id: 'a2', value_text: 'user-kept', set_by: 'user' },
    ]);
  });

  it('undo is a no-op when the handle has no prepare', () => {
    expect(
      restoreCarriedAttributeValues({
        db: {} as IDatabaseAccess,
        primaryId: 'win',
        mergeHistoryId: 'm1',
      })
    ).toEqual([]);
  });

  it('is a no-op on a schema without the satellite (older harnesses)', () => {
    const bare = new Database(':memory:');
    try {
      expect(
        carryOverAttributeValues({
          db: { prepare: (s: string) => bare.prepare(s) } as IDatabaseAccess,
          duplicateIds: ['l1'],
          primaryId: 'win',
          mergeHistoryId: 'm1',
        })
      ).toEqual([]);
    } finally {
      bare.close();
    }
  });
});
