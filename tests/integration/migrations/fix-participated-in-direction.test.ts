// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: data migration flipping wrong-direction `participated_in`
 * relations (#589).
 *
 * CalendarSyncService used to write Meeting -> Contact while every
 * contact-list cache consumer expects the canonical Contact -> Meeting
 * direction. The migration must:
 *   1. Flip active Meeting-from-side rows in place.
 *   2. Tombstone (not flip) rows whose flipped counterpart already exists,
 *      so the UNIQUE index on (from, to, type) WHERE deleted_at IS NULL is
 *      never violated.
 *   3. Recompute meeting_count / last_interaction_date /
 *      last_interaction_type on contact_list_cache for affected contacts.
 *   4. Leave already-canonical and already-tombstoned rows untouched.
 *
 * Real in-memory SQLite, real migration SQL — no mocks.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { up } from '../../../src/database/migrations/20260706000000-fix-participated-in-direction';
import { KG_SCHEMA } from '../../setup/testSchema';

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

/** Mirrors idx_relations_unique_active (20251108000000) so the flip is
 *  exercised against the real UNIQUE constraint it must not violate. */
const UNIQUE_ACTIVE_INDEX = `
  CREATE UNIQUE INDEX IF NOT EXISTS idx_relations_unique_active
  ON relations(from_entity_id, to_entity_id, relation_type)
  WHERE deleted_at IS NULL;
`;

function insertEntity(
  db: Database.Database,
  id: string,
  type: string,
  createdAt = '2026-05-10T10:00:00Z'
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, '{}', 1, ?, ?)`
  ).run(id, type, id, createdAt, createdAt);
}

function insertRelation(
  db: Database.Database,
  row: {
    id: string;
    from: string;
    to: string;
    type?: string;
    is_current?: number;
    deleted_at?: string | null;
    created_at?: string;
  }
): void {
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, '{}', ?, ?, ?, ?)`
  ).run(
    row.id,
    row.from,
    row.to,
    row.type ?? 'participated_in',
    row.is_current ?? 1,
    row.created_at ?? '2026-05-10T10:00:00Z',
    row.created_at ?? '2026-05-10T10:00:00Z',
    row.deleted_at ?? null
  );
}

function insertCacheRow(db: Database.Database, contactId: string): void {
  db.prepare(
    `INSERT INTO contact_list_cache
       (id, name, meeting_count, last_interaction_date, last_interaction_type, created_at, updated_at, cached_at)
     VALUES (?, ?, 0, NULL, NULL, ?, ?, ?)`
  ).run(
    contactId,
    contactId,
    '2026-05-10T10:00:00Z',
    '2026-05-10T10:00:00Z',
    '2026-05-10T10:00:00Z'
  );
}

function getRelation(db: Database.Database, id: string) {
  return db.prepare('SELECT * FROM relations WHERE id = ?').get(id) as {
    from_entity_id: string;
    to_entity_id: string;
    is_current: number;
    deleted_at: string | null;
  };
}

function getCacheRow(db: Database.Database, contactId: string) {
  return db
    .prepare(
      'SELECT meeting_count, last_interaction_date, last_interaction_type FROM contact_list_cache WHERE id = ?'
    )
    .get(contactId) as {
    meeting_count: number;
    last_interaction_date: string | null;
    last_interaction_type: string | null;
  };
}

describe('fix-participated-in-direction migration (#589)', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_LIST_CACHE_SCHEMA);
    db.exec(UNIQUE_ACTIVE_INDEX);
  });

  afterEach(() => {
    db?.close();
  });

  it('flips a wrong-direction Meeting -> Contact row to Contact -> Meeting', async () => {
    insertEntity(db, 'contact-1', 'Contact');
    insertEntity(db, 'meeting-1', 'Meeting');
    insertRelation(db, { id: 'rel-wrong', from: 'meeting-1', to: 'contact-1' });
    insertCacheRow(db, 'contact-1');

    await up(db);

    const rel = getRelation(db, 'rel-wrong');
    expect(rel.from_entity_id).toBe('contact-1');
    expect(rel.to_entity_id).toBe('meeting-1');
    expect(rel.is_current).toBe(1);
    expect(rel.deleted_at).toBeNull();
  });

  it('refreshes contact_list_cache aggregates for affected contacts', async () => {
    insertEntity(db, 'contact-1', 'Contact');
    insertEntity(db, 'meeting-1', 'Meeting');
    insertRelation(db, { id: 'rel-wrong', from: 'meeting-1', to: 'contact-1' });
    insertCacheRow(db, 'contact-1');

    // Sanity: the wrong direction left the cache starved.
    const before = getCacheRow(db, 'contact-1');
    expect(before.meeting_count).toBe(0);
    expect(before.last_interaction_date).toBeNull();

    await up(db);

    const after = getCacheRow(db, 'contact-1');
    expect(after.meeting_count).toBe(1);
    expect(after.last_interaction_date).not.toBeNull();
    expect(after.last_interaction_type).toBe('Meeting');
  });

  it('tombstones the wrong-direction row when the canonical counterpart already exists', async () => {
    insertEntity(db, 'contact-2', 'Contact');
    insertEntity(db, 'meeting-2', 'Meeting');
    // Canonical row (e.g. from addParticipantToMeeting) …
    insertRelation(db, {
      id: 'rel-canonical',
      from: 'contact-2',
      to: 'meeting-2',
    });
    // … plus the calendar-sync duplicate in the wrong direction.
    insertRelation(db, {
      id: 'rel-duplicate',
      from: 'meeting-2',
      to: 'contact-2',
    });
    insertCacheRow(db, 'contact-2');

    // Would throw SQLITE_CONSTRAINT_UNIQUE if the migration flipped blindly.
    await up(db);

    const canonical = getRelation(db, 'rel-canonical');
    expect(canonical.from_entity_id).toBe('contact-2');
    expect(canonical.to_entity_id).toBe('meeting-2');
    expect(canonical.is_current).toBe(1);
    expect(canonical.deleted_at).toBeNull();

    const duplicate = getRelation(db, 'rel-duplicate');
    expect(duplicate.is_current).toBe(0);
    expect(duplicate.deleted_at).not.toBeNull();

    // Exactly one active link remains and the cache counts it once.
    const cache = getCacheRow(db, 'contact-2');
    expect(cache.meeting_count).toBe(1);
    expect(cache.last_interaction_date).not.toBeNull();
  });

  it('leaves already-canonical and already-tombstoned rows untouched', async () => {
    insertEntity(db, 'contact-3', 'Contact');
    insertEntity(db, 'meeting-3', 'Meeting');
    insertRelation(db, {
      id: 'rel-ok',
      from: 'contact-3',
      to: 'meeting-3',
    });
    insertEntity(db, 'contact-4', 'Contact');
    insertEntity(db, 'meeting-4', 'Meeting');
    insertRelation(db, {
      id: 'rel-dead',
      from: 'meeting-4',
      to: 'contact-4',
      is_current: 0,
      deleted_at: '2026-05-11T10:00:00Z',
    });

    await up(db);

    const ok = getRelation(db, 'rel-ok');
    expect(ok.from_entity_id).toBe('contact-3');
    expect(ok.to_entity_id).toBe('meeting-3');
    expect(ok.is_current).toBe(1);

    // Tombstoned rows stay as-is (wrong direction, but invisible to readers).
    const dead = getRelation(db, 'rel-dead');
    expect(dead.from_entity_id).toBe('meeting-4');
    expect(dead.to_entity_id).toBe('contact-4');
    expect(dead.is_current).toBe(0);
  });

  it('does not touch other relation types with an entity of type Meeting on the from side', async () => {
    insertEntity(db, 'meeting-5', 'Meeting');
    insertEntity(db, 'tag-1', 'Tag');
    insertRelation(db, {
      id: 'rel-tagged',
      from: 'meeting-5',
      to: 'tag-1',
      type: 'tagged_with',
    });

    await up(db);

    const rel = getRelation(db, 'rel-tagged');
    expect(rel.from_entity_id).toBe('meeting-5');
    expect(rel.to_entity_id).toBe('tag-1');
  });
});
