// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — EntitySensitivityRepository against real SQLite: the
 * `entity_sensitivity` satellite (row presence = Sensitive) and the
 * current-entity-type lookup the service validates against.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntitySensitivityRepository } from '../../../src/repositories/EntitySensitivityRepository';
import {
  up,
  down,
} from '../../../src/database/migrations/20261116000000-add-entity-sensitivity';

const NOW = '2026-11-16T10:00:00.000Z';

describe('EntitySensitivityRepository', () => {
  let raw: Database.Database;
  let repo: EntitySensitivityRepository;

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL,
        properties JSON, is_current INTEGER DEFAULT 1, deleted_at TEXT);
      INSERT INTO entities (id, type) VALUES
        ('c1', 'Contact'), ('c2', 'Contact'), ('co1', 'Company'), ('n1', 'Note');
      INSERT INTO entities (id, type, is_current) VALUES ('gone', 'Contact', 0);
    `);
    up(raw as never);
    repo = new EntitySensitivityRepository({
      db: raw,
      prepare: (s: string) => raw.prepare(s),
    } as never);
  });
  afterEach(() => raw.close());

  it('creates the table, and down drops it', () => {
    const tables = () =>
      raw
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entity_sensitivity'`
        )
        .all();
    expect(tables()).toHaveLength(1);
    down(raw as never);
    expect(tables()).toHaveLength(0);
  });

  it('mark makes an entity sensitive; unmark deletes the row', () => {
    expect(repo.isSensitive('c1')).toBe(false);
    repo.mark('c1', NOW);
    expect(repo.isSensitive('c1')).toBe(true);
    expect(raw.prepare(`SELECT * FROM entity_sensitivity`).all()).toEqual([
      { entity_id: 'c1', marked_at: NOW },
    ]);

    repo.unmark('c1');
    expect(repo.isSensitive('c1')).toBe(false);
    expect(raw.prepare(`SELECT * FROM entity_sensitivity`).all()).toEqual([]);
  });

  it('mark is idempotent and keeps the first marked_at', () => {
    repo.mark('c1', NOW);
    repo.mark('c1', '2030-01-01T00:00:00.000Z');
    expect(
      raw.prepare(`SELECT marked_at FROM entity_sensitivity`).all()
    ).toEqual([{ marked_at: NOW }]);
  });

  it('getSensitiveIds returns only the flagged subset of the ids asked for', () => {
    repo.mark('c1', NOW);
    repo.mark('co1', NOW);
    expect(repo.getSensitiveIds(['c1', 'c2', 'co1']).sort()).toEqual([
      'c1',
      'co1',
    ]);
    expect(repo.getSensitiveIds(['c2'])).toEqual([]);
    expect(repo.getSensitiveIds([])).toEqual([]);
  });

  it('the row cascades away with its entity', () => {
    repo.mark('c1', NOW);
    raw.prepare(`DELETE FROM entities WHERE id = 'c1'`).run();
    expect(repo.isSensitive('c1')).toBe(false);
  });

  it('getCurrentEntityType reports the type of current entities only', () => {
    expect(repo.getCurrentEntityType('c1')).toBe('Contact');
    expect(repo.getCurrentEntityType('co1')).toBe('Company');
    expect(repo.getCurrentEntityType('n1')).toBe('Note');
    expect(repo.getCurrentEntityType('gone')).toBeNull();
    expect(repo.getCurrentEntityType('missing')).toBeNull();
  });
});
