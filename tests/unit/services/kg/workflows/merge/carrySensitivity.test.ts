// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — merge carry-over and undo restore of the Sensitive flag,
 * against real SQLite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  carrySensitivity,
  readSensitivity,
  restoreSensitivityFromSnapshots,
} from '../../../../../../src/services/kg/workflows/merge/carrySensitivity';
import { up } from '../../../../../../src/database/migrations/20261116000000-add-entity-sensitivity';

describe('carrySensitivity', () => {
  let raw: Database.Database;
  let db: never;

  const flagged = () =>
    (
      raw
        .prepare(`SELECT entity_id FROM entity_sensitivity ORDER BY entity_id`)
        .all() as { entity_id: string }[]
    ).map((r) => r.entity_id);

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL,
        is_current INTEGER DEFAULT 1, deleted_at TEXT);
      INSERT INTO entities (id, type) VALUES
        ('p', 'Contact'), ('d1', 'Contact'), ('d2', 'Contact');
    `);
    up(raw as never);
    db = { db: raw, prepare: (s: string) => raw.prepare(s) } as never;
  });
  afterEach(() => raw.close());

  const mark = (id: string) =>
    raw
      .prepare(`INSERT INTO entity_sensitivity VALUES (?, '2026-01-01')`)
      .run(id);

  it('marks the winner when any duplicate is sensitive', () => {
    mark('d2');
    expect(
      carrySensitivity({ db, duplicateIds: ['d1', 'd2'], primaryId: 'p' })
    ).toBe(true);
    expect(flagged()).toEqual(['d2', 'p']);
  });

  it('leaves the winner alone when no duplicate is sensitive', () => {
    expect(carrySensitivity({ db, duplicateIds: ['d1'], primaryId: 'p' })).toBe(
      false
    );
    expect(flagged()).toEqual([]);
  });

  it('keeps an already sensitive winner sensitive', () => {
    mark('p');
    carrySensitivity({ db, duplicateIds: ['d1'], primaryId: 'p' });
    expect(flagged()).toEqual(['p']);
  });

  it('skips doubles without prepare and harnesses without the table', () => {
    expect(
      carrySensitivity({
        db: {} as never,
        duplicateIds: ['d1'],
        primaryId: 'p',
      })
    ).toBe(false);
    raw.exec(`DROP TABLE entity_sensitivity`);
    expect(carrySensitivity({ db, duplicateIds: ['d1'], primaryId: 'p' })).toBe(
      false
    );
    expect(readSensitivity(db, 'p')).toBeUndefined();
  });

  it('readSensitivity reports the flag when the satellite exists', () => {
    mark('d1');
    expect(readSensitivity(db, 'd1')).toBe(true);
    expect(readSensitivity(db, 'p')).toBe(false);
    expect(readSensitivity(undefined, 'p')).toBeUndefined();
  });

  it('undo never lowers privacy: a false snapshot never unmarks', () => {
    // Post-merge state: winner carried d1's flag; the user then marked d2.
    mark('d1');
    mark('p');
    mark('d2');

    restoreSensitivityFromSnapshots({
      db,
      snapshots: [
        { entity_id: 'p', sensitive: false },
        { entity_id: 'd1', sensitive: true },
        { entity_id: 'd2', sensitive: false },
      ],
    });

    expect(flagged()).toEqual(['d1', 'd2', 'p']);
  });

  it('undo re-marks an entity whose snapshot says sensitive', () => {
    restoreSensitivityFromSnapshots({
      db,
      snapshots: [{ entity_id: 'p', sensitive: true }],
    });
    expect(flagged()).toEqual(['p']);
  });

  it('undo leaves flags untouched for snapshots older than Story 72.1', () => {
    mark('p');
    restoreSensitivityFromSnapshots({
      db,
      snapshots: [{ entity_id: 'p' }, { entity_id: 'd1' }],
    });
    expect(flagged()).toEqual(['p']);
  });

  it('undo is a no-op without the satellite', () => {
    expect(() =>
      restoreSensitivityFromSnapshots({
        db: {} as never,
        snapshots: [{ entity_id: 'p', sensitive: true }],
      })
    ).not.toThrow();
  });
});
