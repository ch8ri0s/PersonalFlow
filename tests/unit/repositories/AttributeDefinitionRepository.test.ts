// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeDefinitionRepository — definitions + options (AC-001, AC-002, AC-021).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { AttributeDefinitionRepository } from '../../../src/repositories/AttributeDefinitionRepository';
import {
  createRecordsDb,
  type RecordsDb,
} from '../services/kg/records/helpers/recordsDb';

describe('AttributeDefinitionRepository', () => {
  let db: RecordsDb;
  let repo: AttributeDefinitionRepository;

  const def = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    entity_type: 'Contact',
    api_slug: id,
    title: `Title ${id}`,
    description: null,
    field_type: 'select' as const,
    config: { decimals: 2 },
    position: 0,
    created_at: 10,
    ...extra,
  });

  beforeEach(() => {
    db = createRecordsDb();
    repo = new AttributeDefinitionRepository(db.access);
  });

  afterEach(() => db.close());

  it('inserts an entity definition and reads it back with parsed config', () => {
    repo.insertDefinition(def('a1'));
    expect(repo.findById('a1')).toMatchObject({
      id: 'a1',
      target_kind: 'entity',
      entity_type: 'Contact',
      list_id: null,
      api_slug: 'a1',
      field_type: 'select',
      is_archived: 0,
      config: { decimals: 2 },
      created_at: 10,
      updated_at: 10,
      options: [],
    });
  });

  it('returns null for an unknown id', () => {
    expect(repo.findById('nope')).toBeNull();
  });

  it('reports slug existence per entity type', () => {
    repo.insertDefinition(def('a1', { api_slug: 'tier' }));
    expect(repo.slugExists('Contact', 'tier')).toBe(true);
    expect(repo.slugExists('Contact', 'other')).toBe(false);
    expect(repo.slugExists('Company', 'tier')).toBe(false);
  });

  it('lists by entity type ordered by position, archived only on request', () => {
    repo.insertDefinition(def('a2', { position: 2 }));
    repo.insertDefinition(def('a1', { position: 1 }));
    repo.insertDefinition(def('a3', { position: 3 }));
    db.raw
      .prepare(`UPDATE attribute_definitions SET is_archived = 1 WHERE id='a3'`)
      .run();
    expect(repo.listByEntityType('Contact', false).map((d) => d.id)).toEqual([
      'a1',
      'a2',
    ]);
    expect(repo.listByEntityType('Contact', true).map((d) => d.id)).toEqual([
      'a1',
      'a2',
      'a3',
    ]);
    expect(repo.listByEntityType('Company', true)).toEqual([]);
  });

  it('returns the next position for an entity type', () => {
    expect(repo.nextPosition('Contact')).toBe(0);
    repo.insertDefinition(def('a1', { position: 4 }));
    expect(repo.nextPosition('Contact')).toBe(5);
  });

  it('inserts, updates and orders options under their definition', () => {
    repo.insertDefinition(def('a1'));
    repo.insertOption({
      id: 'o2',
      attribute_id: 'a1',
      title: 'B',
      color: 'blue',
      position: 1,
      created_at: 1,
    });
    repo.insertOption({
      id: 'o1',
      attribute_id: 'a1',
      title: 'A',
      color: 'gray',
      position: 0,
      created_at: 1,
    });
    repo.updateOption('o2', { title: 'B2', color: 'red', position: 5 });
    expect(repo.findOption('o2')).toMatchObject({
      title: 'B2',
      color: 'red',
      position: 5,
    });
    expect(repo.findById('a1')?.options.map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(repo.listByEntityType('Contact', false)[0].options).toHaveLength(2);
    expect(repo.findOption('missing')).toBeNull();
  });

  it('next option position follows the max', () => {
    repo.insertDefinition(def('a1'));
    expect(repo.nextOptionPosition('a1')).toBe(0);
    repo.insertOption({
      id: 'o1',
      attribute_id: 'a1',
      title: 'A',
      color: 'gray',
      position: 3,
      created_at: 1,
    });
    expect(repo.nextOptionPosition('a1')).toBe(4);
  });

  it('degrades a malformed config to an empty object', () => {
    repo.insertDefinition(def('a1'));
    db.raw
      .prepare(
        `UPDATE attribute_definitions SET config = 'not json' WHERE id='a1'`
      )
      .run();
    expect(repo.findById('a1')?.config).toEqual({});
  });
});
