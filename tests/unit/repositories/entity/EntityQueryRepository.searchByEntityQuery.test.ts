// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryRepository.searchByEntityQuery — real in-memory SQLite.
 *
 * Highest-value test: pins the documented better-sqlite3 type-filter
 * workaround (JS-side type filter + JS pagination AFTER filtering) that the
 * migration from EntitySearchService.buildEntityQuerySQL / applyManualFilters
 * MUST preserve, plus name/confidence/source/observations filters and the
 * order-by allowlist with silent created_at DESC fallback.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityQueryRepository } from '../../../../src/repositories/entity/EntityQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('EntityQueryRepository.searchByEntityQuery', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repo: EntityQueryRepository;

  const seedEntity = (e: {
    id: string;
    type?: string;
    name?: string;
    confidence?: number;
    source?: string;
    created_at?: string;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, deleted_at, created_by, updated_by)
       VALUES (?, ?, ?, '{}', ?, ?, 1, ?, ?, NULL, '', '')`
    ).run(
      e.id,
      e.type ?? 'Contact',
      e.name ?? '',
      e.confidence ?? 1.0,
      e.source ?? 'manual',
      e.created_at ?? now,
      now
    );
  };

  const seedObservation = (entityId: string): void => {
    db.prepare(
      `INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data, confidence, created_at)
       VALUES (?, ?, ?, 'system', 'note', '{}', 1.0, ?)`
    ).run(
      `obs-${entityId}`,
      entityId,
      new Date().toISOString(),
      new Date().toISOString()
    );
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at DATETIME,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observed_at DATETIME NOT NULL,
        observer_type TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        data JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(cb: () => T): T => db.transaction(() => cb())(),
    } as DatabaseService;

    repo = new EntityQueryRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  it('filters by name_contains (LIKE)', () => {
    seedEntity({ id: 'a', name: 'John Doe' });
    seedEntity({ id: 'b', name: 'Jane Smith' });

    const result = repo.searchByEntityQuery({ name_contains: 'John' });

    expect(result.map((e) => e.id)).toEqual(['a']);
  });

  it('filters by confidence_min', () => {
    seedEntity({ id: 'low', name: 'Low', confidence: 0.3 });
    seedEntity({ id: 'high', name: 'High', confidence: 0.95 });

    const result = repo.searchByEntityQuery({ confidence_min: 0.5 });

    expect(result.map((e) => e.id)).toEqual(['high']);
  });

  it('filters by source (scalar and array)', () => {
    seedEntity({ id: 'g', name: 'G', source: 'gmail' });
    seedEntity({ id: 'l', name: 'L', source: 'linkedin' });
    seedEntity({ id: 'm', name: 'M', source: 'manual' });

    const scalar = repo.searchByEntityQuery({ source: 'gmail' });
    expect(scalar.map((e) => e.id)).toEqual(['g']);

    const array = repo
      .searchByEntityQuery({ source: ['gmail', 'linkedin'] })
      .map((e) => e.id)
      .sort();
    expect(array).toEqual(['g', 'l']);
  });

  it('filters by has_observations (EXISTS / NOT EXISTS)', () => {
    seedEntity({ id: 'with', name: 'With' });
    seedEntity({ id: 'without', name: 'Without' });
    seedObservation('with');

    const withObs = repo.searchByEntityQuery({ has_observations: true });
    expect(withObs.map((e) => e.id)).toEqual(['with']);

    const withoutObs = repo.searchByEntityQuery({ has_observations: false });
    expect(withoutObs.map((e) => e.id)).toEqual(['without']);
  });

  it('honors the order_by allowlist and falls back to created_at DESC for invalid columns', () => {
    seedEntity({
      id: 'first',
      name: 'Bravo',
      created_at: '2020-01-01T00:00:00.000Z',
    });
    seedEntity({
      id: 'second',
      name: 'Alpha',
      created_at: '2021-01-01T00:00:00.000Z',
    });

    const valid = repo.searchByEntityQuery({
      order_by: 'name',
      order_direction: 'ASC',
    });
    expect(valid.map((e) => e.id)).toEqual(['second', 'first']); // Alpha, Bravo

    // Invalid column -> silent fallback to created_at DESC (newest first)
    const invalid = repo.searchByEntityQuery({
      order_by: 'definitely_not_a_column' as any,
    });
    expect(invalid.map((e) => e.id)).toEqual(['second', 'first']);
  });

  it('WORKAROUND: type filter returns ONLY the requested type', () => {
    seedEntity({ id: 'c1', type: 'Contact', name: 'C1' });
    seedEntity({ id: 'c2', type: 'Contact', name: 'C2' });
    seedEntity({ id: 'co', type: 'Company', name: 'CO' });

    const contacts = repo.searchByEntityQuery({ type: 'Contact' });

    expect(contacts.every((e) => e.type === 'Contact')).toBe(true);
    expect(contacts.map((e) => e.id).sort()).toEqual(['c1', 'c2']);
  });

  it('applies JS pagination AFTER the JS type filter', () => {
    // Interleave types so SQL-side LIMIT would slice the wrong rows.
    seedEntity({
      id: 'co1',
      type: 'Company',
      name: 'Co1',
      created_at: '2020-01-01T00:00:00.000Z',
    });
    seedEntity({
      id: 'ct1',
      type: 'Contact',
      name: 'Ct1',
      created_at: '2020-02-01T00:00:00.000Z',
    });
    seedEntity({
      id: 'co2',
      type: 'Company',
      name: 'Co2',
      created_at: '2020-03-01T00:00:00.000Z',
    });
    seedEntity({
      id: 'ct2',
      type: 'Contact',
      name: 'Ct2',
      created_at: '2020-04-01T00:00:00.000Z',
    });
    seedEntity({
      id: 'ct3',
      type: 'Contact',
      name: 'Ct3',
      created_at: '2020-05-01T00:00:00.000Z',
    });

    // created_at DESC default -> Contacts: ct3, ct2, ct1 ; limit 2 offset 1 -> ct2, ct1
    const page = repo.searchByEntityQuery({
      type: 'Contact',
      limit: 2,
      offset: 1,
    });

    expect(page.every((e) => e.type === 'Contact')).toBe(true);
    expect(page.map((e) => e.id)).toEqual(['ct2', 'ct1']);
  });
});
