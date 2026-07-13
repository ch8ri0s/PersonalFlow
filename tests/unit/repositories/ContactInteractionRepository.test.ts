// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { vi } from 'vitest';
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

/**
 * These tests exercise real SQLite semantics (UNIQUE index + ON CONFLICT DO
 * NOTHING) on an in-memory database — the idempotency guarantee cannot be
 * proven against a mocked handle. Mirrors FieldPinRepository.test.ts.
 */
function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function countRows(rawDb: Database.Database): number {
  return (
    rawDb.prepare('SELECT COUNT(*) AS n FROM contact_interactions').get() as {
      n: number;
    }
  ).n;
}

describe('ContactInteractionRepository', () => {
  let rawDb: Database.Database;
  let repo: ContactInteractionRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    // Mirror migration 20260713010000-add-contact-interactions.
    rawDb.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY);
      CREATE TABLE contact_interactions (
        id               TEXT PRIMARY KEY,
        contact_id       TEXT NOT NULL,
        source           TEXT NOT NULL,
        interaction_type TEXT NOT NULL,
        occurred_at      TEXT NOT NULL,
        source_ref       TEXT NOT NULL,
        created_at       TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX idx_contact_interactions_dedup
        ON contact_interactions(contact_id, source, source_ref);
      CREATE INDEX idx_contact_interactions_latest
        ON contact_interactions(contact_id, occurred_at DESC);
    `);
    rawDb.prepare(`INSERT INTO entities (id) VALUES ('c1')`).run();
    rawDb.prepare(`INSERT INTO entities (id) VALUES ('c2')`).run();
    repo = new ContactInteractionRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  it('records a single interaction row with correct provenance', () => {
    repo.recordInteraction({
      contact_id: 'c1',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-06-01T00:00:00.000Z',
      source_ref: 'msg-1',
    });

    const rows = rawDb
      .prepare('SELECT * FROM contact_interactions')
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      contact_id: 'c1',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-06-01T00:00:00.000Z',
      source_ref: 'msg-1',
    });
    // Never persists subject/body/email — only the columns above + surrogate id.
    expect(Object.keys(rows[0]).sort()).toEqual(
      [
        'contact_id',
        'created_at',
        'id',
        'interaction_type',
        'occurred_at',
        'source',
        'source_ref',
      ].sort()
    );
  });

  it('is idempotent: re-recording the same (contact, source, ref) is a no-op and never moves the timestamp', () => {
    const first = {
      contact_id: 'c1',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-06-01T00:00:00.000Z',
      source_ref: 'msg-1',
    };
    repo.recordInteraction(first);
    // Same natural key, but a LATER timestamp — must be ignored (DO NOTHING).
    repo.recordInteraction({
      ...first,
      occurred_at: '2026-09-09T00:00:00.000Z',
    });

    expect(countRows(rawDb)).toBe(1);
    const latest = repo.getLatestInteraction('c1');
    expect(latest?.occurred_at).toBe('2026-06-01T00:00:00.000Z');
  });

  it('treats a different source_ref for the same contact/source as a distinct interaction', () => {
    repo.recordInteraction({
      contact_id: 'c1',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-06-01T00:00:00.000Z',
      source_ref: 'msg-1',
    });
    repo.recordInteraction({
      contact_id: 'c1',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-06-02T00:00:00.000Z',
      source_ref: 'msg-2',
    });
    expect(countRows(rawDb)).toBe(2);
  });

  describe('getLatestInteraction', () => {
    it('returns the max occurred_at with its type/source across sources', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-08-15T09:00:00.000Z',
        source_ref: 'evt-9',
      });

      const latest = repo.getLatestInteraction('c1');
      expect(latest).toEqual({
        occurred_at: '2026-08-15T09:00:00.000Z',
        interaction_type: 'meeting',
        source: 'calendar',
      });
    });

    it('returns null when the contact has no interactions', () => {
      expect(repo.getLatestInteraction('c2')).toBeNull();
    });

    it('sorts correctly across MIXED timestamp formats (offset + date-only normalize to UTC)', () => {
      // Gmail writes canonical UTC …Z.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-05-01T09:00:00.000Z',
        source_ref: 'msg-1',
      });
      // Calendar connector writes an OFFSET timestamp — 10:00+02:00 is 08:00Z,
      // which is EARLIER than the gmail 09:00Z. Lexicographically the raw
      // "2026-05-01T10:00:00+02:00" string would sort AFTER the …Z string and
      // wrongly win; normalization to 08:00Z fixes the order.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-05-01T10:00:00+02:00',
        source_ref: 'evt-1',
      });

      const latest = repo.getLatestInteraction('c1');
      // The gmail interaction (09:00Z) is genuinely the latest.
      expect(latest).toEqual({
        occurred_at: '2026-05-01T09:00:00.000Z',
        interaction_type: 'email',
        source: 'gmail',
      });
    });

    it('normalizes an all-day date-only timestamp to canonical UTC midnight', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-05-01T09:00:00.000Z',
        source_ref: 'msg-1',
      });
      // All-day calendar event: date-only "2026-05-02" → 2026-05-02T00:00:00Z,
      // which is later than 2026-05-01T09:00:00Z.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-05-02',
        source_ref: 'evt-allday',
      });

      const latest = repo.getLatestInteraction('c1');
      expect(latest).toEqual({
        occurred_at: '2026-05-02T00:00:00.000Z',
        interaction_type: 'meeting',
        source: 'calendar',
      });
    });

    it('does NOT record a row for an empty or unparseable occurred_at (deterministic rejection)', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '',
        source_ref: 'msg-empty',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: 'not-a-date',
        source_ref: 'msg-garbage',
      });
      expect(countRows(rawDb)).toBe(0);
      expect(repo.getLatestInteraction('c1')).toBeNull();
    });

    it('does not leak another contact’s interactions', () => {
      repo.recordInteraction({
        contact_id: 'c2',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(repo.getLatestInteraction('c1')).toBeNull();
      expect(repo.getLatestInteraction('c2')).not.toBeNull();
    });
  });
});
