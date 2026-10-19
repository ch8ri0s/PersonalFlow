// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedViewRepository — named views (AC-004, AC-052).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { SavedViewRepository } from '../../../src/repositories/SavedViewRepository';
import {
  createRecordsDb,
  type RecordsDb,
} from '../services/kg/records/helpers/recordsDb';

describe('SavedViewRepository', () => {
  let db: RecordsDb;
  let repo: SavedViewRepository;

  const view = (id: string, position: number) => ({
    id,
    entity_type: 'Contact',
    name: `View ${id}`,
    config: { filter: null },
    position,
    created_at: 5,
  });

  beforeEach(() => {
    db = createRecordsDb();
    repo = new SavedViewRepository(db.access);
  });

  afterEach(() => db.close());

  it('inserts a Contact table view and reads it back with parsed config', () => {
    repo.insert(view('v1', 0));
    expect(repo.findById('v1')).toEqual({
      id: 'v1',
      scope_kind: 'entity',
      entity_type: 'Contact',
      list_id: null,
      name: 'View v1',
      view_type: 'table',
      config: { filter: null },
      position: 0,
      is_default: 0,
      created_at: 5,
      updated_at: 5,
    });
    expect(repo.findById('nope')).toBeNull();
  });

  it('lists views of an entity type by position', () => {
    repo.insert(view('v2', 2));
    repo.insert(view('v1', 1));
    expect(repo.listByEntityType('Contact').map((v) => v.id)).toEqual([
      'v1',
      'v2',
    ]);
    expect(repo.listByEntityType('Company')).toEqual([]);
  });

  it('updates name and config and bumps updated_at', () => {
    repo.insert(view('v1', 0));
    repo.update('v1', {
      name: 'Tier A',
      config: { filter: { op: 'and', children: [] } },
      updated_at: 9,
    });
    expect(repo.findById('v1')).toMatchObject({
      name: 'Tier A',
      config: { filter: { op: 'and', children: [] } },
      updated_at: 9,
    });
    repo.update('v1', { updated_at: 10 });
    expect(repo.findById('v1')).toMatchObject({
      name: 'Tier A',
      updated_at: 10,
    });
  });

  it('next position follows the max for the entity type', () => {
    expect(repo.nextPosition('Contact')).toBe(0);
    repo.insert(view('v1', 7));
    expect(repo.nextPosition('Contact')).toBe(8);
  });
});
