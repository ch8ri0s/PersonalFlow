// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordQueryRepository — the read side of `kg:records:query` (AC-050).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { RecordQueryRepository } from '../../../src/repositories/RecordQueryRepository';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from '../services/kg/records/helpers/recordsDb';

describe('RecordQueryRepository', () => {
  let db: RecordsDb;
  let repo: RecordQueryRepository;

  beforeEach(() => {
    db = createRecordsDb();
    seedContact(db, 'c1', 'bob');
    seedContact(db, 'c2', 'Ada');
    seedContact(db, 'c3', 'Cy', { is_current: 0 });
    seedContact(db, 'co', 'Acme', { type: 'Company' });
    repo = new RecordQueryRepository(db.access);
  });

  afterEach(() => db.close());

  it('reports the current type of an entity, or null', () => {
    expect(repo.currentEntityType('c1')).toBe('Contact');
    expect(repo.currentEntityType('co')).toBe('Company');
    expect(repo.currentEntityType('c3')).toBeNull();
    expect(repo.currentEntityType('missing')).toBeNull();
  });

  it('pages current entities of a type under a compiled filter', () => {
    const page = repo.page({
      entity_type: 'Contact',
      where: { sql: '1', params: [] },
      order: { sql: 'e.name COLLATE NOCASE ASC', params: [] },
      limit: 1,
      offset: 0,
    });
    expect(page.total).toBe(2);
    expect(page.rows.map((r) => r.id)).toEqual(['c2']);
    expect(page.rows[0]).toMatchObject({
      name: 'Ada',
      last_interaction_at: null,
    });
    expect(
      repo
        .page({
          entity_type: 'Contact',
          where: { sql: 'e.name = ?', params: ['bob'] },
          order: { sql: 'e.id', params: [] },
          limit: 10,
          offset: 0,
        })
        .rows.map((r) => r.id)
    ).toEqual(['c1']);
  });
});
