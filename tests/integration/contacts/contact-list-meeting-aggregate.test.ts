// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: ContactListService meeting aggregate.
 *
 * Real SQLite (in-memory), real EntityCacheService — verifies that
 * `recalculateActivityFields(contactId)` correctly:
 *   1. Counts `participated_in` relations to Meeting entities
 *      (writes `meeting_count` to the contact_list_cache row)
 *   2. Sets `last_interaction_date` to the most recent Meeting's `created_at`
 *
 * No mocks of the SQL layer — this drives the real UPDATE.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityCacheService } from '../../../src/services/kg/cache/EntityCacheService';
import { KG_SCHEMA } from '../../setup/testSchema';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Minimal IDatabaseAccess adapter wrapping a better-sqlite3 Database.
 * BaseDatabaseService only reaches into `db.db.prepare(...)` for the
 * synchronous executeQuery/executeStatement helpers EntityCacheService
 * uses, so we wire those plus stubs for the other interface members.
 */
function makeDbAdapter(db: Database.Database) {
  return {
    db,
    prepare: (sql: string) => db.prepare(sql),
    all: async <T = any>(sql: string, params: any[] = []) =>
      db.prepare(sql).all(...params) as T[],
    get: async (sql: string, params: any[] = []) =>
      db.prepare(sql).get(...params),
    run: async (sql: string, params: any[] = []) =>
      db.prepare(sql).run(...params),
    exec: (sql: string) => db.exec(sql),
    withTransaction: <T>(cb: () => T): T => db.transaction(cb)(),
    beginTransaction: () => {
      db.prepare('BEGIN').run();
    },
    commit: () => {
      db.prepare('COMMIT').run();
    },
    commitTransaction: () => {
      db.prepare('COMMIT').run();
    },
    rollback: () => {
      db.prepare('ROLLBACK').run();
    },
    rollbackTransaction: () => {
      db.prepare('ROLLBACK').run();
    },
    isConnected: () => true,
    initialize: async () => {},
  } as any;
}

/** Schema for contact_list_cache — copied verbatim from EntityCacheService. */
const CONTACT_LIST_CACHE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS contact_list_cache (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    primary_email TEXT,
    primary_phone TEXT,
    email_count INTEGER DEFAULT 0,
    phone_count INTEGER DEFAULT 0,
    current_company TEXT,
    current_company_id TEXT,
    current_position TEXT,
    tags TEXT,
    tag_count INTEGER DEFAULT 0,
    last_interaction_date TEXT,
    last_interaction_type TEXT,
    meeting_count INTEGER DEFAULT 0,
    note_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    cached_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE
  );
`;

function insertEntity(
  db: Database.Database,
  row: {
    id: string;
    type: string;
    name?: string | null;
    properties?: string;
    is_current?: number;
    created_at?: string;
    updated_at?: string;
  }
) {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.type,
    row.name ?? null,
    row.properties ?? '{}',
    row.is_current ?? 1,
    row.created_at ?? '2026-05-10T10:00:00Z',
    row.updated_at ?? '2026-05-10T10:00:00Z'
  );
}

function insertRelation(
  db: Database.Database,
  row: {
    id: string;
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
    is_current?: number;
    created_at?: string;
    updated_at?: string;
  }
) {
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    row.id,
    row.from_entity_id,
    row.to_entity_id,
    row.relation_type,
    '{}',
    row.is_current ?? 1,
    row.created_at ?? '2026-05-10T10:00:00Z',
    row.updated_at ?? '2026-05-10T10:00:00Z'
  );
}

function insertContactListCacheRow(db: Database.Database, contactId: string) {
  db.prepare(
    `INSERT INTO contact_list_cache
       (id, name, meeting_count, last_interaction_date, created_at, updated_at, cached_at)
     VALUES (?, ?, 0, NULL, ?, ?, ?)`
  ).run(
    contactId,
    'Test Contact',
    '2026-05-10T10:00:00Z',
    '2026-05-10T10:00:00Z',
    '2026-05-10T10:00:00Z'
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ContactListService meeting aggregate (recalculateActivityFields)', () => {
  let db: Database.Database;
  let cacheService: EntityCacheService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_LIST_CACHE_SCHEMA);

    const adapter = makeDbAdapter(db);
    cacheService = new EntityCacheService(adapter);
    await cacheService.initialize();

    // Seed Contact and a participated_in (contact -> meeting) relation
    // for `recalculateActivityFields` to count against contact-1.
    insertEntity(db, {
      id: 'contact-1',
      type: 'Contact',
      name: 'Alice',
      created_at: '2026-05-01T09:00:00Z',
      updated_at: '2026-05-01T09:00:00Z',
    });
    insertEntity(db, {
      id: 'meeting-1',
      type: 'Meeting',
      name: 'Kickoff',
      created_at: '2026-05-10T10:00:00Z',
      updated_at: '2026-05-10T10:00:00Z',
    });
    insertRelation(db, {
      id: 'rel-1',
      from_entity_id: 'contact-1',
      to_entity_id: 'meeting-1',
      relation_type: 'participated_in',
    });
    insertContactListCacheRow(db, 'contact-1');
  });

  afterEach(() => {
    db.close();
  });

  it('counts a single participated_in Meeting and sets last_interaction_date', async () => {
    // Sanity: starting state is meeting_count=0, last_interaction_date=NULL
    const before = db
      .prepare(
        'SELECT meeting_count, last_interaction_date FROM contact_list_cache WHERE id = ?'
      )
      .get('contact-1') as any;
    expect(before.meeting_count).toBe(0);
    expect(before.last_interaction_date).toBeNull();

    // recalculateActivityFields is private; invoke via index cast.
    (cacheService as any).recalculateActivityFields('contact-1');

    const after = db
      .prepare(
        'SELECT meeting_count, last_interaction_date, last_interaction_type FROM contact_list_cache WHERE id = ?'
      )
      .get('contact-1') as any;

    expect(after.meeting_count).toBe(1);
    expect(after.last_interaction_date).not.toBeNull();
    expect(after.last_interaction_type).toBe('Meeting');
  });

  it('increments meeting_count after a second Meeting + participated_in relation is added', async () => {
    (cacheService as any).recalculateActivityFields('contact-1');
    const afterFirst = db
      .prepare('SELECT meeting_count FROM contact_list_cache WHERE id = ?')
      .get('contact-1') as any;
    expect(afterFirst.meeting_count).toBe(1);

    // Add a second Meeting + its participated_in relation
    insertEntity(db, {
      id: 'meeting-2',
      type: 'Meeting',
      name: 'Follow-up',
      created_at: '2026-05-12T14:00:00Z',
      updated_at: '2026-05-12T14:00:00Z',
    });
    insertRelation(db, {
      id: 'rel-2',
      from_entity_id: 'contact-1',
      to_entity_id: 'meeting-2',
      relation_type: 'participated_in',
    });

    (cacheService as any).recalculateActivityFields('contact-1');
    const afterSecond = db
      .prepare('SELECT meeting_count FROM contact_list_cache WHERE id = ?')
      .get('contact-1') as any;

    expect(afterSecond.meeting_count).toBe(2);
  });
});
