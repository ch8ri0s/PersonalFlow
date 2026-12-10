// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { vi } from 'vitest';
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { HIDDEN_SOURCES_JSON } from '../../../src/repositories/helpers/recordedSources';
import { onContactInteractionInserted } from '../../../src/repositories/contactInteractionEvents';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

/**
 * Story 89.5: the mechanics tests below use recorded (non-hidden) sources —
 * `agent` and a stand-in `manual` — because hidden-source rows (`gmail`,
 * `calendar`) no longer move "Last contacted". The hidden-source behaviour
 * has its own block at the end.
 *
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
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        is_current INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        last_interaction_at TEXT,
        last_interaction_type TEXT
      );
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
      source: 'manual',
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
      source: 'manual',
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
      source: 'manual',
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
      source: 'manual',
      interaction_type: 'email',
      occurred_at: '2026-06-01T00:00:00.000Z',
      source_ref: 'msg-1',
    });
    repo.recordInteraction({
      contact_id: 'c1',
      source: 'manual',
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
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-08-15T09:00:00.000Z',
        source_ref: 'evt-9',
      });

      const latest = repo.getLatestInteraction('c1');
      expect(latest).toEqual({
        occurred_at: '2026-08-15T09:00:00.000Z',
        interaction_type: 'meeting',
        source: 'agent',
      });
    });

    it('returns null when the contact has no interactions', () => {
      expect(repo.getLatestInteraction('c2')).toBeNull();
    });

    it('returns the newest interaction at or before notAfter, skipping later rows', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2099-01-01T00:00:00.000Z',
        source_ref: 'evt-far-future',
      });

      expect(
        repo.getLatestInteraction('c1', '2026-12-31T00:00:00.000Z')
      ).toEqual({
        occurred_at: '2026-06-01T00:00:00.000Z',
        interaction_type: 'email',
        source: 'manual',
      });
      expect(
        repo.getLatestInteraction('c1', '2026-06-01T00:00:00.000Z')?.source
      ).toBe('manual');
      expect(
        repo.getLatestInteraction('c1', '2026-05-31T23:59:59.999Z')
      ).toBeNull();
    });

    it('sorts correctly across MIXED timestamp formats (offset + date-only normalize to UTC)', () => {
      // Gmail writes canonical UTC …Z.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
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
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-05-01T10:00:00+02:00',
        source_ref: 'evt-1',
      });

      const latest = repo.getLatestInteraction('c1');
      // The gmail interaction (09:00Z) is genuinely the latest.
      expect(latest).toEqual({
        occurred_at: '2026-05-01T09:00:00.000Z',
        interaction_type: 'email',
        source: 'manual',
      });
    });

    it('normalizes an all-day date-only timestamp to canonical UTC midnight', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-05-01T09:00:00.000Z',
        source_ref: 'msg-1',
      });
      // All-day calendar event: date-only "2026-05-02" → 2026-05-02T00:00:00Z,
      // which is later than 2026-05-01T09:00:00Z.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-05-02',
        source_ref: 'evt-allday',
      });

      const latest = repo.getLatestInteraction('c1');
      expect(latest).toEqual({
        occurred_at: '2026-05-02T00:00:00.000Z',
        interaction_type: 'meeting',
        source: 'agent',
      });
    });

    it('does NOT record a row for an empty or unparseable occurred_at (deterministic rejection)', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '',
        source_ref: 'msg-empty',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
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
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(repo.getLatestInteraction('c1')).toBeNull();
      expect(repo.getLatestInteraction('c2')).not.toBeNull();
    });
  });

  /**
   * Story 55.5: the same choke point denormalizes the most-recent interaction
   * onto `entities.last_interaction_at`/`_type` (the LIVE contact-list sort
   * column) with a MAX-guarded UPDATE using the canonical-UTC `iso`.
   */
  describe('entities.last_interaction_* denormalization (Story 55.5)', () => {
    const readEntity = (id: string) =>
      rawDb
        .prepare(
          'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
        )
        .get(id) as {
        last_interaction_at: string | null;
        last_interaction_type: string | null;
      };

    it('sets last_interaction_at/_type on first record (canonical UTC)', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(readEntity('c1')).toEqual({
        last_interaction_at: '2026-06-01T00:00:00.000Z',
        last_interaction_type: 'email',
      });
    });

    it('a NEWER interaction bumps the denormalized value (and its type)', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-08-15T09:00:00.000Z',
        source_ref: 'evt-9',
      });
      expect(readEntity('c1')).toEqual({
        last_interaction_at: '2026-08-15T09:00:00.000Z',
        last_interaction_type: 'meeting',
      });
    });

    it('an OLDER interaction does NOT move the value backwards (MAX-guard)', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-08-15T09:00:00.000Z',
        source_ref: 'evt-9',
      });
      // Older email arrives after — must be ignored by the denormalized column.
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(readEntity('c1')).toEqual({
        last_interaction_at: '2026-08-15T09:00:00.000Z',
        last_interaction_type: 'meeting',
      });
    });

    it('re-processing an already-seen ref with a strictly-NEWER occurred_at does NOT bump entities (no divergence from contact_interactions)', () => {
      const input = {
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'meeting',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'evt-9',
      };
      repo.recordInteraction(input);
      // A calendar meeting rescheduled to a LATER date re-arrives under the SAME
      // (contact, source, source_ref). The INSERT is a no-op (DO NOTHING keeps
      // the FIRST-seen occurred_at in contact_interactions), so the entities
      // bump MUST also be a no-op — otherwise entities.last_interaction_at would
      // be pushed past the true MAX in contact_interactions and a backfill
      // re-run would reset it. entities must mirror contact_interactions exactly.
      repo.recordInteraction({
        ...input,
        occurred_at: '2026-09-09T00:00:00.000Z',
      });

      // The denormalized column stays at the first-seen value...
      expect(readEntity('c1')).toEqual({
        last_interaction_at: '2026-06-01T00:00:00.000Z',
        last_interaction_type: 'meeting',
      });
      // ...and equals what contact_interactions actually holds (no divergence).
      expect(repo.getLatestInteraction('c1')?.occurred_at).toBe(
        '2026-06-01T00:00:00.000Z'
      );
    });

    it('never bumps a soft-deleted / merged-away contact (is_current = 0 guard)', () => {
      rawDb.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'c1'`).run();
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      // The interaction row is still recorded (audit trail), but the dead
      // entities row is left untouched.
      expect(countRows(rawDb)).toBe(1);
      expect(readEntity('c1')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
    });

    it('leaves other contacts untouched', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(readEntity('c2')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
    });
  });

  // DW-55/DW-59: merge re-homes a loser's interactions onto the survivor and
  // undo moves exactly those rows back.
  describe('merge re-homing', () => {
    const seed = (
      id: string,
      contactId: string,
      row: { source: string; type: string; at: string; ref: string }
    ) =>
      rawDb
        .prepare(
          `INSERT INTO contact_interactions
             (id, contact_id, source, interaction_type, occurred_at, source_ref)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(id, contactId, row.source, row.type, row.at, row.ref);

    const owners = () =>
      Object.fromEntries(
        (
          rawDb
            .prepare(
              'SELECT id, contact_id FROM contact_interactions ORDER BY id'
            )
            .all() as Array<{ id: string; contact_id: string }>
        ).map((row) => [row.id, row.contact_id])
      );

    const readEntity = (id: string) =>
      rawDb
        .prepare(
          'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
        )
        .get(id);

    describe('reassignContact', () => {
      it('moves every non-colliding row and returns exactly the moved ids', () => {
        seed('i1', 'c2', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        seed('i2', 'c2', {
          source: 'agent',
          type: 'meeting',
          at: '2026-02-01T00:00:00.000Z',
          ref: 'evt-1',
        });
        // Both contacts attended evt-shared: the survivor already has it.
        seed('i3', 'c2', {
          source: 'agent',
          type: 'meeting',
          at: '2026-03-01T00:00:00.000Z',
          ref: 'evt-shared',
        });
        seed('s1', 'c1', {
          source: 'agent',
          type: 'meeting',
          at: '2026-03-01T00:00:00.000Z',
          ref: 'evt-shared',
        });

        const moved = repo.reassignContact('c2', 'c1');

        expect([...moved].sort()).toEqual(['i1', 'i2']);
        expect(owners()).toEqual({ i1: 'c1', i2: 'c1', i3: 'c2', s1: 'c1' });
      });

      it('collides per (source, source_ref): the same ref under another source still moves', () => {
        seed('i1', 'c2', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'ref-1',
        });
        seed('s1', 'c1', {
          source: 'agent',
          type: 'meeting',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'ref-1',
        });

        expect(repo.reassignContact('c2', 'c1')).toEqual(['i1']);
      });

      it('returns [] for a self-move or a contact without interactions', () => {
        seed('i1', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        expect(repo.reassignContact('c1', 'c1')).toEqual([]);
        expect(repo.reassignContact('c2', 'c1')).toEqual([]);
        expect(owners()).toEqual({ i1: 'c1' });
      });

      it('leaves entities.last_interaction_* to the caller', () => {
        seed('i1', 'c2', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        repo.reassignContact('c2', 'c1');
        expect(readEntity('c1')).toEqual({
          last_interaction_at: null,
          last_interaction_type: null,
        });
      });
    });

    describe('restoreReassignedContact', () => {
      it('moves back only the listed ids still owned by the current contact', () => {
        seed('i1', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        seed('i2', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-02T00:00:00.000Z',
          ref: 'msg-2',
        });
        // Recorded, but has since left the survivor: must not be claimed.
        rawDb.prepare(`INSERT INTO entities (id) VALUES ('c3')`).run();
        seed('i3', 'c3', {
          source: 'manual',
          type: 'email',
          at: '2026-01-03T00:00:00.000Z',
          ref: 'msg-3',
        });

        const restored = repo.restoreReassignedContact('c1', 'c2', [
          'i1',
          'i3',
          'missing',
        ]);

        expect(restored).toBe(1);
        expect(owners()).toEqual({ i1: 'c2', i2: 'c1', i3: 'c3' });
      });

      it('leaves a row on the survivor when the original contact regained the same ref (no UNIQUE abort)', () => {
        seed('i1', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        seed('late', 'c2', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });

        expect(repo.restoreReassignedContact('c1', 'c2', ['i1'])).toBe(0);
        expect(owners()).toEqual({ i1: 'c1', late: 'c2' });
      });

      it('is a no-op for an empty id list or a self-move', () => {
        seed('i1', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        expect(repo.restoreReassignedContact('c1', 'c2', [])).toBe(0);
        expect(repo.restoreReassignedContact('c1', 'c1', ['i1'])).toBe(0);
        expect(owners()).toEqual({ i1: 'c1' });
      });

      it('binds the ids as one JSON array, so a long history stays under the parameter limit', () => {
        const ids = Array.from({ length: 1500 }, (_, i) => `bulk-${i}`);
        const insert = rawDb.transaction(() => {
          for (const id of ids) {
            seed(id, 'c1', {
              source: 'manual',
              type: 'email',
              at: '2026-01-01T00:00:00.000Z',
              ref: id,
            });
          }
        });
        insert();

        expect(repo.restoreReassignedContact('c1', 'c2', ids)).toBe(1500);
      });
    });

    describe('recomputeLastInteraction', () => {
      it('picks the newest occurred_at row and its type, ignoring insertion order', () => {
        seed('a', 'c1', {
          source: 'agent',
          type: 'meeting',
          at: '2026-05-01T00:00:00.000Z',
          ref: 'evt-1',
        });
        seed('b', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });

        repo.recomputeLastInteraction('c1');

        expect(readEntity('c1')).toEqual({
          last_interaction_at: '2026-05-01T00:00:00.000Z',
          last_interaction_type: 'meeting',
        });
      });

      it('breaks occurred_at ties like the 55.5 backfill (source DESC, then id DESC)', () => {
        seed('a', 'c1', {
          source: 'agent',
          type: 'meeting',
          at: '2026-05-01T00:00:00.000Z',
          ref: 'evt-1',
        });
        seed('b', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-05-01T00:00:00.000Z',
          ref: 'msg-1',
        });

        repo.recomputeLastInteraction('c1');

        expect(readEntity('c1')).toEqual({
          last_interaction_at: '2026-05-01T00:00:00.000Z',
          last_interaction_type: 'email',
        });
      });

      it('can move the value backwards and clears it when no rows remain', () => {
        rawDb
          .prepare(
            `UPDATE entities
             SET last_interaction_at = '2026-09-01T00:00:00.000Z',
                 last_interaction_type = 'meeting'
             WHERE id = 'c1'`
          )
          .run();
        seed('a', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });

        repo.recomputeLastInteraction('c1');
        expect(readEntity('c1')).toEqual({
          last_interaction_at: '2026-01-01T00:00:00.000Z',
          last_interaction_type: 'email',
        });

        rawDb.prepare(`DELETE FROM contact_interactions`).run();
        repo.recomputeLastInteraction('c1');
        expect(readEntity('c1')).toEqual({
          last_interaction_at: null,
          last_interaction_type: null,
        });
      });

      it('skips a soft-deleted contact (is_current = 0), like recordInteraction', () => {
        rawDb
          .prepare(`UPDATE entities SET is_current = 0 WHERE id = 'c1'`)
          .run();
        seed('a', 'c1', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });

        repo.recomputeLastInteraction('c1');

        expect(readEntity('c1')).toEqual({
          last_interaction_at: null,
          last_interaction_type: null,
        });
      });

      it('touches only the requested contact', () => {
        seed('a', 'c2', {
          source: 'manual',
          type: 'email',
          at: '2026-01-01T00:00:00.000Z',
          ref: 'msg-1',
        });
        repo.recomputeLastInteraction('c1');
        expect(readEntity('c2')).toEqual({
          last_interaction_at: null,
          last_interaction_type: null,
        });
      });
    });
  });

  // DW-55: a soft-deleted / merged-away contact has no "latest interaction".
  describe('getLatestInteraction — current-contact guard (DW-55)', () => {
    beforeEach(() => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'manual',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
    });

    it('returns null for a contact with is_current = 0 (bounded and unbounded)', () => {
      rawDb.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'c1'`).run();
      expect(repo.getLatestInteraction('c1')).toBeNull();
      expect(
        repo.getLatestInteraction('c1', '2027-01-01T00:00:00.000Z')
      ).toBeNull();
    });

    it('returns null for a contact with deleted_at set (bounded and unbounded)', () => {
      rawDb
        .prepare(
          `UPDATE entities SET deleted_at = '2026-07-01T00:00:00Z' WHERE id = 'c1'`
        )
        .run();
      expect(repo.getLatestInteraction('c1')).toBeNull();
      expect(
        repo.getLatestInteraction('c1', '2027-01-01T00:00:00.000Z')
      ).toBeNull();
    });

    it('returns null for rows whose contact has no entities row', () => {
      rawDb.pragma('foreign_keys = OFF');
      rawDb
        .prepare(
          `INSERT INTO contact_interactions
             (id, contact_id, source, interaction_type, occurred_at, source_ref)
           VALUES ('x', 'ghost', 'manual', 'email', '2026-01-01T00:00:00.000Z', 'm')`
        )
        .run();
      expect(repo.getLatestInteraction('ghost')).toBeNull();
    });

    it('still answers for a live contact, as an index seek', () => {
      expect(repo.getLatestInteraction('c1')).toEqual({
        occurred_at: '2026-06-01T00:00:00.000Z',
        interaction_type: 'email',
        source: 'manual',
      });
      expect(
        repo.getLatestInteraction('c1', '2027-01-01T00:00:00.000Z')
      ).toMatchObject({ source: 'manual' });
      // Capture the repository's own SQL, then EXPLAIN exactly that.
      const seen: string[] = [];
      const access = makeDbAccess(rawDb);
      const spying = new ContactInteractionRepository({
        ...access,
        prepare: (sql: string) => {
          seen.push(sql);
          return access.prepare(sql);
        },
      } as IDatabaseAccess);
      spying.getLatestInteraction('c1');
      spying.getLatestInteraction('c1', '2027-01-01T00:00:00.000Z');
      expect(seen).toHaveLength(2);
      const plan = [
        ...(rawDb
          .prepare(`EXPLAIN QUERY PLAN ${seen[0]}`)
          .all('c1', HIDDEN_SOURCES_JSON, 'c1') as Array<{ detail: string }>),
        ...(rawDb
          .prepare(`EXPLAIN QUERY PLAN ${seen[1]}`)
          .all(
            'c1',
            '2027-01-01T00:00:00.000Z',
            HIDDEN_SOURCES_JSON,
            'c1'
          ) as Array<{
          detail: string;
        }>),
      ];
      const details = plan.map((step) => step.detail).join(' | ');
      expect(details).toContain('idx_contact_interactions_latest');
      expect(details).not.toContain('USE TEMP B-TREE');
    });
  });

  // DW-54: a cancelled calendar event drops its rows for every attendee.
  describe('removeBySourceRef (DW-54)', () => {
    const record = (
      contactId: string,
      source: string,
      ref: string,
      at = '2026-06-01T00:00:00.000Z'
    ) =>
      repo.recordInteraction({
        contact_id: contactId,
        source,
        interaction_type: source === 'agent' ? 'meeting' : 'email',
        occurred_at: at,
        source_ref: ref,
      });

    const remaining = () =>
      (
        rawDb
          .prepare(
            `SELECT contact_id || '|' || source || '|' || source_ref AS k
             FROM contact_interactions ORDER BY k`
          )
          .all() as Array<{ k: string }>
      ).map((row) => row.k);

    it('removes only rows matching both source and ref, returning distinct contact ids', () => {
      record('c1', 'agent', 'evt-1');
      record('c2', 'agent', 'evt-1');
      record('c1', 'manual', 'evt-1');
      record('c1', 'agent', 'evt-2');

      const emitted: string[] = [];
      const off = onContactInteractionInserted((id) => emitted.push(id));
      const ids = repo.removeBySourceRef('agent', 'evt-1');
      off();

      expect([...ids].sort()).toEqual(['c1', 'c2']);
      // Relationship-score signal: once per distinct contact that lost a row.
      expect(emitted.sort()).toEqual(['c1', 'c2']);
      expect(remaining()).toEqual(['c1|agent|evt-2', 'c1|manual|evt-1']);
    });

    it('returns [] and deletes nothing when no row carries the ref', () => {
      record('c1', 'agent', 'evt-1');
      const emitted: string[] = [];
      const off = onContactInteractionInserted((id) => emitted.push(id));
      expect(repo.removeBySourceRef('agent', 'evt-404')).toEqual([]);
      off();
      expect(emitted).toEqual([]);
      expect(countRows(rawDb)).toBe(1);
    });

    it('with recompute, falls back to the next-newest row or NULL', () => {
      record('c1', 'manual', 'msg-old', '2026-01-01T00:00:00.000Z');
      record('c1', 'agent', 'evt-1', '2026-06-01T00:00:00.000Z');
      record('c2', 'agent', 'evt-1', '2026-06-01T00:00:00.000Z');

      for (const id of repo.removeBySourceRef('agent', 'evt-1')) {
        repo.recomputeLastInteraction(id);
      }

      const read = (id: string) =>
        rawDb
          .prepare(
            'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
          )
          .get(id);
      expect(read('c1')).toEqual({
        last_interaction_at: '2026-01-01T00:00:00.000Z',
        last_interaction_type: 'email',
      });
      expect(read('c2')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
      expect(repo.getLatestInteraction('c1')?.source).toBe('manual');
      expect(repo.getLatestInteraction('c2')).toBeNull();
    });

    it('leaves a newer row from another source as the latest', () => {
      record('c1', 'agent', 'evt-1', '2026-06-01T00:00:00.000Z');
      record('c1', 'manual', 'msg-new', '2026-08-01T00:00:00.000Z');

      for (const id of repo.removeBySourceRef('agent', 'evt-1')) {
        repo.recomputeLastInteraction(id);
      }

      expect(
        rawDb
          .prepare('SELECT last_interaction_at FROM entities WHERE id = ?')
          .get('c1')
      ).toEqual({ last_interaction_at: '2026-08-01T00:00:00.000Z' });
    });
  });

  // Story 89.5 (FR-L11): hidden-source rows stay in history but never count.
  describe('recorded sources only (Story 89.5)', () => {
    const lastOf = (id: string) =>
      rawDb
        .prepare(
          'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
        )
        .get(id);

    it('inserts a hidden-source row but does not bump last_interaction_*', () => {
      const seen: string[] = [];
      const off = onContactInteractionInserted((id) => seen.push(id));
      try {
        repo.recordInteraction({
          contact_id: 'c1',
          source: 'calendar',
          interaction_type: 'meeting',
          occurred_at: '2026-06-01T00:00:00.000Z',
          source_ref: 'evt-1',
        });
        repo.recordInteraction({
          contact_id: 'c1',
          source: 'gmail',
          interaction_type: 'email',
          occurred_at: '2026-07-01T00:00:00.000Z',
          source_ref: 'msg-1',
        });
      } finally {
        off();
      }
      expect(countRows(rawDb)).toBe(2);
      expect(lastOf('c1')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
      // The relationship-score signal still fires for the new rows.
      expect(seen).toEqual(['c1', 'c1']);
    });

    it('an agent row bumps the column even when a newer gmail row exists', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-07-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'call',
        occurred_at: '2026-03-01T00:00:00.000Z',
        source_ref: 'a-1',
      });
      expect(lastOf('c1')).toEqual({
        last_interaction_at: '2026-03-01T00:00:00.000Z',
        last_interaction_type: 'call',
      });
    });

    it('getLatestInteraction skips hidden rows, bounded or not', () => {
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'agent',
        interaction_type: 'email',
        occurred_at: '2026-01-01T00:00:00.000Z',
        source_ref: 'a-1',
      });
      repo.recordInteraction({
        contact_id: 'c1',
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'evt-1',
      });
      repo.recordInteraction({
        contact_id: 'c2',
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'msg-1',
      });
      expect(repo.getLatestInteraction('c1')).toEqual({
        occurred_at: '2026-01-01T00:00:00.000Z',
        interaction_type: 'email',
        source: 'agent',
      });
      expect(
        repo.getLatestInteraction('c1', '2027-01-01T00:00:00.000Z')?.source
      ).toBe('agent');
      expect(repo.getLatestInteraction('c2')).toBeNull();
      expect(
        repo.getLatestInteraction('c2', '2027-01-01T00:00:00.000Z')
      ).toBeNull();
    });

    it('recomputeLastInteraction ignores hidden rows and clears to NULL when only hidden rows remain', () => {
      rawDb
        .prepare(
          `INSERT INTO contact_interactions
             (id, contact_id, source, interaction_type, occurred_at, source_ref)
           VALUES ('g', 'c1', 'gmail', 'email', '2026-09-01T00:00:00.000Z', 'm'),
                  ('a', 'c1', 'agent', 'call', '2026-02-01T00:00:00.000Z', 'x'),
                  ('k', 'c2', 'calendar', 'meeting', '2026-09-01T00:00:00.000Z', 'e')`
        )
        .run();
      rawDb
        .prepare(
          `UPDATE entities SET last_interaction_at = '2026-09-01T00:00:00.000Z',
             last_interaction_type = 'email'`
        )
        .run();

      repo.recomputeLastInteraction('c1');
      repo.recomputeLastInteraction('c2');

      expect(lastOf('c1')).toEqual({
        last_interaction_at: '2026-02-01T00:00:00.000Z',
        last_interaction_type: 'call',
      });
      expect(lastOf('c2')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
    });

    it('treats a mixed-case or padded hidden source as hidden, like isHiddenSource', () => {
      rawDb
        .prepare(
          `INSERT INTO contact_interactions
             (id, contact_id, source, interaction_type, occurred_at, source_ref)
           VALUES ('g', 'c1', ' Gmail ', 'email', '2026-09-01T00:00:00.000Z', 'm')`
        )
        .run();

      repo.recomputeLastInteraction('c1');

      expect(lastOf('c1')).toEqual({
        last_interaction_at: null,
        last_interaction_type: null,
      });
      expect(repo.getLatestInteraction('c1')).toBeNull();
    });
  });
});
