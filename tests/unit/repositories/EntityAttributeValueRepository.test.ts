// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityAttributeValueRepository — current-value rows (AC-003).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { EntityAttributeValueRepository } from '../../../src/repositories/EntityAttributeValueRepository';
import { AttributeDefinitionRepository } from '../../../src/repositories/AttributeDefinitionRepository';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from '../services/kg/records/helpers/recordsDb';

describe('EntityAttributeValueRepository', () => {
  let db: RecordsDb;
  let repo: EntityAttributeValueRepository;

  const row = (entity_id: string, attribute_id: string, text: string) => ({
    entity_id,
    attribute_id,
    value_text: text,
    value_number: null,
    value_json: null,
    value_set_at: 100,
    set_by: 'user',
  });

  beforeEach(() => {
    db = createRecordsDb();
    seedContact(db, 'c1', 'Ada');
    seedContact(db, 'c2', 'Bob');
    const defs = new AttributeDefinitionRepository(db.access);
    for (const id of ['a1', 'a2']) {
      defs.insertDefinition({
        id,
        entity_type: 'Contact',
        api_slug: id,
        title: id,
        description: null,
        field_type: 'text',
        config: {},
        position: 0,
        created_at: 1,
      });
    }
    repo = new EntityAttributeValueRepository(db.access);
  });

  afterEach(() => db.close());

  it('returns null when no value is stored', () => {
    expect(repo.get('c1', 'a1')).toBeNull();
  });

  it('upserts and replaces the current value', () => {
    repo.upsert(row('c1', 'a1', 'x'));
    repo.upsert({
      ...row('c1', 'a1', 'y'),
      value_set_at: 200,
      set_by: 'merge:m1',
    });
    expect(repo.get('c1', 'a1')).toEqual({
      ...row('c1', 'a1', 'y'),
      value_set_at: 200,
      set_by: 'merge:m1',
    });
  });

  it('deletes a value and reports whether a row was removed', () => {
    repo.upsert(row('c1', 'a1', 'x'));
    expect(repo.delete('c1', 'a1')).toBe(true);
    expect(repo.delete('c1', 'a1')).toBe(false);
    expect(repo.get('c1', 'a1')).toBeNull();
  });

  it('lists values for one entity and for a batch of entities', () => {
    repo.upsert(row('c1', 'a1', 'x'));
    repo.upsert(row('c1', 'a2', 'y'));
    repo.upsert(row('c2', 'a1', 'z'));
    expect(
      repo
        .listForEntity('c1')
        .map((v) => v.attribute_id)
        .sort()
    ).toEqual(['a1', 'a2']);
    expect(repo.listForEntities(['c1', 'c2'])).toHaveLength(3);
    expect(repo.listForEntities([])).toEqual([]);
  });
});
