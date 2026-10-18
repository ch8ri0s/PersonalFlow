// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261018300000-add-relationship-scores
 *
 * Story 11.2 AC-006: satellite table, FK cascade (GDPR erase), reversible.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261018300000-add-relationship-scores';

function createDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL);`);
  db.prepare(`INSERT INTO entities (id, type) VALUES ('c1', 'Contact')`).run();
  return db;
}

const insertScore = (db: Database.Database, id = 'c1', score = 50) =>
  db
    .prepare(
      `INSERT INTO relationship_scores
        (contact_id, score, band, recency, frequency, mix, coattend,
         interactions_12m, formula_version, computed_at)
       VALUES (?, ?, 'good', 1, 0, 0, 0, 0, 1, 1)`
    )
    .run(id, score);

describe('20261018300000-add-relationship-scores', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = createDb();
  });
  afterEach(() => db.close());

  it('creates relationship_scores with every explainability column', async () => {
    await up(db);
    const cols = (
      db.prepare(`PRAGMA table_info(relationship_scores)`).all() as {
        name: string;
      }[]
    ).map((c) => c.name);
    expect(cols).toEqual(
      expect.arrayContaining([
        'contact_id',
        'score',
        'band',
        'recency',
        'frequency',
        'mix',
        'coattend',
        'days_since_last',
        'interactions_12m',
        'last_interaction_at',
        'has_email_12m',
        'has_calendar_12m',
        'meeting_count',
        'formula_version',
        'computed_at',
      ])
    );
  });

  it('is idempotent', async () => {
    await up(db);
    await expect(up(db)).resolves.not.toThrow();
  });

  it('cascades the score away when the contact is deleted (GDPR)', async () => {
    await up(db);
    insertScore(db);
    db.prepare(`DELETE FROM entities WHERE id = 'c1'`).run();
    expect(
      db.prepare(`SELECT COUNT(*) n FROM relationship_scores`).get()
    ).toEqual({ n: 0 });
  });

  it('rejects an out-of-range score or unknown band', async () => {
    await up(db);
    expect(() => insertScore(db, 'c1', 101)).toThrow();
    expect(() =>
      db
        .prepare(
          `INSERT INTO relationship_scores
            (contact_id, score, band, recency, frequency, mix, coattend,
             interactions_12m, formula_version, computed_at)
           VALUES ('c1', 5, 'bogus', 0, 0, 0, 0, 0, 1, 1)`
        )
        .run()
    ).toThrow();
  });

  it('indexes score for the strength sort', async () => {
    await up(db);
    const idx = db.prepare(`PRAGMA index_list(relationship_scores)`).all() as {
      name: string;
    }[];
    expect(idx.map((i) => i.name)).toContain('idx_relationship_scores_score');
  });

  it('down() drops the table', async () => {
    await up(db);
    await down(db);
    const row = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='relationship_scores'`
      )
      .get();
    expect(row).toBeUndefined();
  });
});
