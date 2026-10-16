// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  reassignDuplicateInteractions,
  restoreDuplicateInteractions,
} from '../../../../../../src/services/kg/workflows/merge/reassignInteractions';
import { logger } from '../../../../../../src/utils/logger';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

/**
 * Real SQLite: the move/restore semantics (UNIQUE collisions, exact moved-id
 * sets, recompute from rows) cannot be proven against a mocked handle.
 */
function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return { prepare: (sql: string) => rawDb.prepare(sql) } as IDatabaseAccess;
}

describe('reassignInteractions', () => {
  let rawDb: Database.Database;
  let db: IDatabaseAccess;

  const seed = (
    id: string,
    contactId: string,
    row: { source?: string; type?: string; at: string; ref: string }
  ) =>
    rawDb
      .prepare(
        `INSERT INTO contact_interactions
           (id, contact_id, source, interaction_type, occurred_at, source_ref)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        contactId,
        row.source ?? 'gmail',
        row.type ?? 'email',
        row.at,
        row.ref
      );

  const owner = (id: string) =>
    (
      rawDb
        .prepare('SELECT contact_id FROM contact_interactions WHERE id = ?')
        .get(id) as { contact_id: string }
    ).contact_id;

  const lastInteraction = (id: string) =>
    rawDb
      .prepare(
        'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
      )
      .get(id);

  beforeEach(() => {
    rawDb = new Database(':memory:');
    // Mirrors 20260713010000-add-contact-interactions +
    // 20260713050000-add-entities-last-interaction (columns only).
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        is_current INTEGER NOT NULL DEFAULT 1,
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
      INSERT INTO entities (id) VALUES ('survivor'), ('loser1'), ('loser2');
    `);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  describe('reassignDuplicateInteractions', () => {
    it('is a no-op without a prepare-capable handle (unit-test doubles)', () => {
      expect(
        reassignDuplicateInteractions(undefined, ['loser1'], 'survivor').size
      ).toBe(0);
      expect(
        reassignDuplicateInteractions({} as never, ['loser1'], 'survivor').size
      ).toBe(0);
    });

    it('moves each loser onto the survivor, keyed by loser, and recomputes the survivor', () => {
      seed('s1', 'survivor', { at: '2026-01-01T00:00:00.000Z', ref: 'm-s1' });
      seed('a1', 'loser1', { at: '2026-02-01T00:00:00.000Z', ref: 'm-a1' });
      seed('b1', 'loser2', {
        source: 'calendar',
        type: 'meeting',
        at: '2026-03-01T00:00:00.000Z',
        ref: 'evt-b1',
      });

      const moved = reassignDuplicateInteractions(
        db,
        ['loser1', 'loser2'],
        'survivor'
      );

      expect(Object.fromEntries(moved)).toEqual({
        loser1: ['a1'],
        loser2: ['b1'],
      });
      expect(owner('a1')).toBe('survivor');
      expect(owner('b1')).toBe('survivor');
      expect(lastInteraction('survivor')).toEqual({
        last_interaction_at: '2026-03-01T00:00:00.000Z',
        last_interaction_type: 'meeting',
      });
    });

    it('omits losers that moved nothing and leaves the survivor untouched then', () => {
      // Survivor's stored value deliberately disagrees with its rows: a
      // no-move merge must not rewrite it.
      rawDb
        .prepare(
          `UPDATE entities SET last_interaction_at = 'stale', last_interaction_type = 'x'
           WHERE id = 'survivor'`
        )
        .run();
      seed('s1', 'survivor', { at: '2026-01-01T00:00:00.000Z', ref: 'shared' });
      seed('a1', 'loser1', { at: '2026-01-01T00:00:00.000Z', ref: 'shared' });

      const moved = reassignDuplicateInteractions(db, ['loser1'], 'survivor');

      expect(moved.size).toBe(0);
      expect(owner('a1')).toBe('loser1');
      expect(lastInteraction('survivor')).toEqual({
        last_interaction_at: 'stale',
        last_interaction_type: 'x',
      });
    });
  });

  describe('restoreDuplicateInteractions', () => {
    it('is a no-op without a prepare-capable handle', () => {
      expect(
        restoreDuplicateInteractions({
          db: undefined,
          targetEntityId: 'survivor',
          sourceEntityIds: ['loser1'],
          snapshots: [{ entity_id: 'loser1', moved_interaction_ids: ['a1'] }],
        })
      ).toBe(0);
    });

    it('moves the recorded ids back and recomputes both sides', () => {
      seed('s1', 'survivor', { at: '2026-01-01T00:00:00.000Z', ref: 'm-s1' });
      seed('a1', 'loser1', { at: '2026-05-01T00:00:00.000Z', ref: 'm-a1' });
      reassignDuplicateInteractions(db, ['loser1'], 'survivor');
      // Arrived on the survivor after the merge: not the loser's, stays put.
      seed('s2', 'survivor', { at: '2026-04-01T00:00:00.000Z', ref: 'm-s2' });

      const restored = restoreDuplicateInteractions({
        db,
        targetEntityId: 'survivor',
        sourceEntityIds: ['loser1'],
        snapshots: [
          { entity_id: 'survivor' },
          { entity_id: 'loser1', moved_interaction_ids: ['a1'] },
        ],
      });

      expect(restored).toBe(1);
      expect(owner('a1')).toBe('loser1');
      expect(owner('s2')).toBe('survivor');
      expect(lastInteraction('survivor')).toEqual({
        last_interaction_at: '2026-04-01T00:00:00.000Z',
        last_interaction_type: 'email',
      });
      expect(lastInteraction('loser1')).toEqual({
        last_interaction_at: '2026-05-01T00:00:00.000Z',
        last_interaction_type: 'email',
      });
    });

    it('treats a snapshot without moved_interaction_ids (pre-DW-55) as nothing to move back', () => {
      seed('a1', 'survivor', { at: '2026-05-01T00:00:00.000Z', ref: 'm-a1' });
      rawDb
        .prepare(
          `UPDATE entities SET last_interaction_at = 'kept', last_interaction_type = 'x'`
        )
        .run();

      const restored = restoreDuplicateInteractions({
        db,
        targetEntityId: 'survivor',
        sourceEntityIds: ['loser1', 'loser2'],
        // loser2 has no snapshot at all.
        snapshots: [{ entity_id: 'loser1' }],
      });

      expect(restored).toBe(0);
      expect(owner('a1')).toBe('survivor');
      // No recompute when nothing was recorded.
      expect(lastInteraction('survivor')).toEqual({
        last_interaction_at: 'kept',
        last_interaction_type: 'x',
      });
    });

    it('logs when fewer rows come back than were recorded', () => {
      const debug = vi.spyOn(logger, 'debug').mockImplementation(() => {});
      seed('a1', 'survivor', { at: '2026-05-01T00:00:00.000Z', ref: 'm-a1' });

      const restored = restoreDuplicateInteractions({
        db,
        targetEntityId: 'survivor',
        sourceEntityIds: ['loser1'],
        snapshots: [
          { entity_id: 'loser1', moved_interaction_ids: ['a1', 'gone'] },
        ],
      });

      expect(restored).toBe(1);
      expect(debug).toHaveBeenCalledWith(
        'Merge undo moved back fewer interactions than recorded',
        expect.objectContaining({
          sourceEntityId: 'loser1',
          recorded: 2,
          restored: 1,
        })
      );
    });
  });
});
