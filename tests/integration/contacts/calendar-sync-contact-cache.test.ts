// SPDX-License-Identifier: EUPL-1.2
/**
 * Regression test for #589: calendar-synced meetings must populate the
 * contact-list cache.
 *
 * CalendarSyncService used to create `participated_in` relations as
 * Meeting -> Contact, while trigger 12b (`trg_contact_cache_interaction_insert`,
 * migration 20260609000000) keys its cache update on NEW.from_entity_id —
 * so calendar syncs NEVER populated `last_interaction_date` / `meeting_count`.
 *
 * This test drives the REAL CalendarSyncService against a REAL in-memory
 * SQLite database (real relations INSERTs, real cache triggers installed by
 * the real migration) through thin SQL-backed service shims. Before the fix
 * the cache row stayed at meeting_count=0 / last_interaction_date=NULL.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { CalendarSyncService } from '../../../src/plugins/calendar-core/CalendarSyncService';
import type {
  ICalendarConnector,
  CalendarEvent,
} from '../../../src/plugins/calendar-core/types';
import type { CalendarSyncStateStore } from '../../../src/plugins/calendar-core/calendarSyncStateStore';
import { up as installCacheTriggers } from '../../../src/database/migrations/20260609000000-fix-contact-list-cache-triggers';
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

// ---------------------------------------------------------------------------
// SQL-backed service shims (narrow slices the sync service actually calls)
// ---------------------------------------------------------------------------

function makeSqlEntityService(db: Database.Database) {
  let seq = 0;
  return {
    async createEntity(type: string, data: any) {
      const id = `ent-${type.toLowerCase()}-${++seq}`;
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, source, is_current)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(
        id,
        type,
        data.name ?? null,
        JSON.stringify(data.properties ?? {}),
        data.source ?? null
      );
      return { success: true, data: { id } };
    },
    async updateEntity(id: string, updates: any) {
      db.prepare(
        `UPDATE entities SET name = COALESCE(?, name),
           properties = COALESCE(?, properties),
           updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(
        updates.name ?? null,
        updates.properties ? JSON.stringify(updates.properties) : null,
        id
      );
      return { success: true, data: { id } };
    },
    async deleteEntity(id: string) {
      db.prepare(
        `UPDATE entities SET is_current = 0, deleted_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(id);
      return { success: true, data: { deleted: true } };
    },
    // Only the findExistingMeeting shape is supported:
    // { type, is_current, properties: { externalId, calendarAccountId } }
    async queryEntities(filter: any) {
      const rows = db
        .prepare(
          `SELECT id FROM entities
           WHERE type = ? AND is_current = 1
             AND json_extract(properties, '$.externalId') = ?
             AND json_extract(properties, '$.calendarAccountId') = ?`
        )
        .all(
          filter.type,
          filter.properties.externalId,
          filter.properties.calendarAccountId
        );
      return {
        success: true,
        data: { entities: rows, total: rows.length, limit: 1, offset: 0 },
      };
    },
  } as any;
}

function makeSqlRelationshipService(db: Database.Database) {
  let seq = 0;
  return {
    async createRelation(opts: any) {
      const id = `rel-${++seq}`;
      // Mirrors RelationBuilderHelper: from -> from_entity_id, to -> to_entity_id.
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      ).run(
        id,
        opts.from,
        opts.to,
        opts.type,
        JSON.stringify(opts.properties ?? {}),
        opts.source ?? 'manual'
      );
      return { success: true, data: { id } };
    },
    async queryRelations(q: any) {
      const where: string[] = [];
      const params: unknown[] = [];
      if (q.from_entity_id) {
        where.push('from_entity_id = ?');
        params.push(q.from_entity_id);
      }
      if (q.to_entity_id) {
        where.push('to_entity_id = ?');
        params.push(q.to_entity_id);
      }
      if (q.relation_type) {
        where.push('relation_type = ?');
        params.push(q.relation_type);
      }
      if (q.is_current === true) {
        where.push('is_current = 1');
      }
      const rows = db
        .prepare(`SELECT * FROM relations WHERE ${where.join(' AND ')}`)
        .all(...params);
      return { success: true, data: rows };
    },
  } as any;
}

function makeSqlSearchService(db: Database.Database) {
  return {
    async findByEmail(email: string) {
      const rows = db
        .prepare(
          `SELECT id FROM entities
           WHERE type = 'Email' AND is_current = 1
             AND json_extract(properties, '$.address') = ?`
        )
        .all(email.toLowerCase());
      return { success: true, data: rows };
    },
  } as any;
}

function makeStore(): CalendarSyncStateStore {
  return {
    async getCursor() {
      return null;
    },
    async saveCursor() {},
    async recordFailure() {},
  } as any;
}

function makeConnector(events: CalendarEvent[]): ICalendarConnector {
  return {
    providerId: 'google',
    listCalendars: vi.fn(async () => []),
    pullEvents: vi.fn(async () => ({
      events,
      nextCursor: { kind: 'google-sync-token', token: 't' },
      isFullResync: false,
    })),
    testConnection: vi.fn(async () => ({ ok: true })),
  } as any;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CalendarSyncService -> contact_list_cache regression (#589)', () => {
  let db: Database.Database;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_LIST_CACHE_SCHEMA);
    // Install the REAL cache triggers (incl. 12b, the interaction insert).
    await installCacheTriggers(db as any);

    // Seed: contact-alice owns alice@example.com, with an empty cache row.
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES ('contact-alice', 'Contact', 'Alice', '{}', 1)`
    ).run();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES ('email-alice', 'Email', 'alice@example.com', '{"address":"alice@example.com"}', 1)`
    ).run();
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
       VALUES ('rel-email', 'contact-alice', 'email-alice', 'has_email', '{}', 1)`
    ).run();
    db.prepare(
      `INSERT INTO contact_list_cache
         (id, name, meeting_count, last_interaction_date, last_interaction_type, created_at, updated_at, cached_at)
       VALUES ('contact-alice', 'Alice', 0, NULL, NULL, '2026-05-10T10:00:00Z', '2026-05-10T10:00:00Z', '2026-05-10T10:00:00Z')`
    ).run();
  });

  afterEach(() => {
    db?.close();
  });

  function makeService(connector: ICalendarConnector) {
    return new CalendarSyncService({
      entityService: makeSqlEntityService(db),
      relationshipService: makeSqlRelationshipService(db),
      searchService: makeSqlSearchService(db),
      syncStateStore: makeStore(),
      connector,
    });
  }

  const event: CalendarEvent = {
    externalId: 'evt-1',
    calendarExternalId: 'cal-primary',
    title: 'Design review',
    startAt: '2026-05-01T10:00:00Z',
    endAt: '2026-05-01T11:00:00Z',
    isAllDay: false,
    attendees: [{ email: 'alice@example.com', responseStatus: 'accepted' }],
    raw: {},
  };

  it('populates last_interaction_date and meeting_count after a calendar sync', async () => {
    const outcome = await makeService(makeConnector([event])).syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });
    expect(outcome.attendeesLinked).toBe(1);

    // The relation must be canonical Contact -> Meeting.
    const rel = db
      .prepare(
        `SELECT from_entity_id, to_entity_id FROM relations
         WHERE relation_type = 'participated_in' AND is_current = 1`
      )
      .get() as { from_entity_id: string; to_entity_id: string };
    expect(rel.from_entity_id).toBe('contact-alice');
    const meeting = db
      .prepare(`SELECT id FROM entities WHERE type = 'Meeting'`)
      .get() as { id: string };
    expect(rel.to_entity_id).toBe(meeting.id);

    // Trigger 12b must have refreshed the attendee's cache row.
    const cache = db
      .prepare(
        `SELECT meeting_count, last_interaction_date, last_interaction_type
         FROM contact_list_cache WHERE id = 'contact-alice'`
      )
      .get() as {
      meeting_count: number;
      last_interaction_date: string | null;
      last_interaction_type: string | null;
    };
    expect(cache.meeting_count).toBe(1);
    expect(cache.last_interaction_date).not.toBeNull();
    expect(cache.last_interaction_type).toBe('Meeting');
  });

  it('does not double-count on re-sync of the same event', async () => {
    const svc = makeService(makeConnector([event]));
    await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });
    await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });

    const relCount = db
      .prepare(
        `SELECT COUNT(*) AS n FROM relations
         WHERE relation_type = 'participated_in' AND is_current = 1`
      )
      .get() as { n: number };
    expect(relCount.n).toBe(1);

    const cache = db
      .prepare(
        `SELECT meeting_count FROM contact_list_cache WHERE id = 'contact-alice'`
      )
      .get() as { meeting_count: number };
    expect(cache.meeting_count).toBe(1);
  });
});
