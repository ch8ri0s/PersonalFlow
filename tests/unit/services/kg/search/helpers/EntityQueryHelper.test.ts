// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryHelper Unit Tests
 *
 * Exercises the four entity-lookup queries (findByEmail / findByPhone /
 * searchByName / getEntityById) against real SQLite (:memory:), driving them
 * through the canonical IDatabaseAccess `all()` / `get()` API rather than the
 * raw better-sqlite3 handle. This locks in the harmonized read path that
 * DuplicateSearchService relies on for duplicate detection.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { EntityQueryHelper } from '../../../../../../src/services/kg/search/helpers/EntityQueryHelper';
import { createDatabaseWrapper } from '../../../../../helpers/facade-factory';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

const MINIMAL_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON DEFAULT '{}',
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT
  );
`;

// Mirrors DuplicateSearchService.rowToEntity (the bound callback the service
// passes in). Kept local so the helper test does not depend on service internals.
function rowToEntity(row: any): Entity {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    properties: JSON.parse(row.properties || '{}'),
    confidence: row.confidence,
    source: row.source,
    valid_from: row.valid_from,
    valid_to: row.valid_to,
    is_current: row.is_current,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null,
    created_by: row.created_by,
    updated_by: row.updated_by,
  };
}

describe('EntityQueryHelper', () => {
  let db: Database.Database;
  let idb: IDatabaseAccess;
  let helper: EntityQueryHelper;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(MINIMAL_SCHEMA);
    idb = createDatabaseWrapper(db) as IDatabaseAccess;
    helper = new EntityQueryHelper();
  });

  afterEach(() => {
    if (db.open) db.close();
  });

  function insertEntity(
    id: string,
    type: string,
    name: string,
    properties: Record<string, unknown> = {},
    isCurrent = 1
  ): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      type,
      name,
      JSON.stringify(properties),
      isCurrent,
      new Date().toISOString()
    );
  }

  // ── findByEmail ──────────────────────────────────────────────────────────────

  describe('findByEmail', () => {
    it('returns the Email entity whose $.address matches', async () => {
      insertEntity('email-1', 'Email', 'john@example.com', {
        address: 'john@example.com',
      });

      const results = await helper.findByEmail(
        idb,
        'john@example.com',
        rowToEntity
      );

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('email-1');
      expect(results[0].type).toBe('Email');
    });

    it('ignores non-Email entity types with the same property', async () => {
      // A Contact whose properties happen to contain an address must not match.
      insertEntity('contact-1', 'Contact', 'John', {
        address: 'john@example.com',
      });

      const results = await helper.findByEmail(
        idb,
        'john@example.com',
        rowToEntity
      );

      expect(results).toHaveLength(0);
    });

    it('excludes soft-deleted Email entities (is_current = 0)', async () => {
      insertEntity(
        'email-deleted',
        'Email',
        'gone@example.com',
        { address: 'gone@example.com' },
        0
      );

      const results = await helper.findByEmail(
        idb,
        'gone@example.com',
        rowToEntity
      );

      expect(results).toHaveLength(0);
    });
  });

  // ── findByPhone ──────────────────────────────────────────────────────────────

  describe('findByPhone', () => {
    it('matches a Phone entity by its exact stored number', async () => {
      insertEntity('phone-1', 'Phone', '+44 20 7946 0958', {
        number: '+44 20 7946 0958',
      });

      const results = await helper.findByPhone(
        idb,
        '+44 20 7946 0958',
        rowToEntity
      );

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('phone-1');
    });

    it('matches when the stored number is the digits-only normalized form', async () => {
      // Helper searches for both the raw input AND its \D-stripped variant.
      insertEntity('phone-norm', 'Phone', '442079460958', {
        number: '442079460958',
      });

      const results = await helper.findByPhone(
        idb,
        '+44 20 7946 0958',
        rowToEntity
      );

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('phone-norm');
    });

    it('excludes soft-deleted Phone entities', async () => {
      insertEntity(
        'phone-deleted',
        'Phone',
        '442079460958',
        { number: '442079460958' },
        0
      );

      const results = await helper.findByPhone(
        idb,
        '442079460958',
        rowToEntity
      );

      expect(results).toHaveLength(0);
    });
  });

  // ── searchByName ─────────────────────────────────────────────────────────────

  describe('searchByName', () => {
    it('LIKE-matches entities of the requested type by name', async () => {
      insertEntity('c-1', 'Contact', 'Alice Smith');
      insertEntity('c-2', 'Contact', 'Alice Jones');
      insertEntity('c-3', 'Contact', 'Bob Brown');

      const results = await helper.searchByName(
        idb,
        'Alice',
        'Contact',
        rowToEntity
      );

      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(['c-1', 'c-2']);
    });

    it('does not match entities of a different type', async () => {
      insertEntity('comp-1', 'Company', 'Alice Holdings');

      const results = await helper.searchByName(
        idb,
        'Alice',
        'Contact',
        rowToEntity
      );

      expect(results).toHaveLength(0);
    });

    it('excludes soft-deleted entities', async () => {
      insertEntity('c-del', 'Contact', 'Alice Deleted', {}, 0);

      const results = await helper.searchByName(
        idb,
        'Alice',
        'Contact',
        rowToEntity
      );

      expect(results).toHaveLength(0);
    });
  });

  // ── getEntityById ────────────────────────────────────────────────────────────

  describe('getEntityById', () => {
    it('returns the entity for an existing, current id', async () => {
      insertEntity('get-1', 'Company', 'Acme Corp', { name: 'Acme Corp' });

      const entity = await helper.getEntityById(idb, 'get-1', rowToEntity);

      expect(entity).not.toBeNull();
      expect(entity!.id).toBe('get-1');
      expect(entity!.properties.name).toBe('Acme Corp');
    });

    it('returns null for an unknown id', async () => {
      const entity = await helper.getEntityById(idb, 'missing', rowToEntity);
      expect(entity).toBeNull();
    });

    it('returns null for a soft-deleted entity', async () => {
      insertEntity('get-del', 'Contact', 'Removed', {}, 0);

      const entity = await helper.getEntityById(idb, 'get-del', rowToEntity);
      expect(entity).toBeNull();
    });
  });
});
