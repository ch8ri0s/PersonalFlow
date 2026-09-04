// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityCacheService Unit Tests
 *
 * Uses real SQLite (:memory:) because the service calls db.exec() for DDL
 * and relies on prepare/run/get/all from better-sqlite3.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { EntityCacheService } from '../../../../../src/services/kg/cache/EntityCacheService';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';

// Minimal schema needed by EntityCacheService (including relations so subqueries don't fail)
const MINIMAL_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON DEFAULT '{}',
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON DEFAULT '{}',
    is_current INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

function buildEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'entity-1',
    type: 'Contact',
    name: 'Alice Smith',
    properties: { first_name: 'Alice', last_name: 'Smith' },
    confidence: 1.0,
    source: undefined,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    deleted_at: null,
    created_by: undefined,
    ...overrides,
  };
}

describe('EntityCacheService', () => {
  let db: Database.Database;
  let dbWrapper: any;
  let service: EntityCacheService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.exec(MINIMAL_SCHEMA);

    dbWrapper = createTransactionEnabledDatabaseWrapper(db);
    service = new EntityCacheService(dbWrapper);

    // Mark initialized to skip the full BaseService init path (which calls
    // isConnected / verifyDatabaseConnection over the async interface)
    (service as any).initialized = true;

    // Run DDL that initializeService would run
    await (service as any).ensureCacheTableExists();
  });

  afterEach(() => {
    if (db.open) db.close();
    vi.clearAllMocks();
  });

  // In-memory LRU entity cache

  describe('getFromCache', () => {
    it('returns undefined for an unknown id', () => {
      expect(service.getFromCache('nonexistent')).toBeUndefined();
    });

    it('returns the entity after setInCache', () => {
      const entity = buildEntity();
      service.setInCache(entity.id, entity);
      expect(service.getFromCache(entity.id)).toEqual(entity);
    });
  });

  describe('setInCache', () => {
    it('stores multiple distinct entries', () => {
      const e1 = buildEntity({ id: 'e1' });
      const e2 = buildEntity({ id: 'e2', name: 'Bob Jones' });
      service.setInCache(e1.id, e1);
      service.setInCache(e2.id, e2);

      expect(service.getFromCache('e1')).toEqual(e1);
      expect(service.getFromCache('e2')).toEqual(e2);
    });
  });

  describe('deleteFromCache', () => {
    it('removes the entry so getFromCache returns undefined', () => {
      const entity = buildEntity();
      service.setInCache(entity.id, entity);
      service.deleteFromCache(entity.id);
      expect(service.getFromCache(entity.id)).toBeUndefined();
    });

    it('does not throw when deleting a non-existent key', () => {
      expect(() => service.deleteFromCache('does-not-exist')).not.toThrow();
    });
  });

  describe('clearCache', () => {
    it('empties all entity cache entries', () => {
      service.setInCache('a', buildEntity({ id: 'a' }));
      service.setInCache('b', buildEntity({ id: 'b' }));
      service.clearCache();

      expect(service.getFromCache('a')).toBeUndefined();
      expect(service.getFromCache('b')).toBeUndefined();
    });
  });

  // getCacheStats

  describe('getCacheStats', () => {
    it('returns an object with the required keys', () => {
      const stats = service.getCacheStats();
      expect(stats).toHaveProperty('size');
      expect(stats).toHaveProperty('maxSize');
      expect(stats).toHaveProperty('hits');
      expect(stats).toHaveProperty('misses');
      expect(stats).toHaveProperty('hitRate');
    });

    it('reflects current cache size', () => {
      expect(service.getCacheStats().size).toBe(0);

      service.setInCache('x', buildEntity({ id: 'x' }));
      expect(service.getCacheStats().size).toBe(1);
    });

    it('reports the configured maxSize (1000)', () => {
      expect(service.getCacheStats().maxSize).toBe(1000);
    });
  });

  // getContactListStats

  describe('getContactListStats', () => {
    it('returns zeroed stats when cache table is empty', async () => {
      const result = await service.getContactListStats();
      expect(result.success).toBe(true);
      const stats = result.data!;
      expect(stats.cached_contacts).toBe(0);
      expect(stats.oldest_cache_entry).toBeNull();
      expect(stats.newest_cache_entry).toBeNull();
      expect(stats.avg_email_count).toBe(0);
      expect(stats.avg_phone_count).toBe(0);
      expect(stats.contacts_with_company).toBe(0);
      expect(stats.contacts_with_interactions).toBe(0);
    });
  });

  // warmCache

  describe('warmCache', () => {
    it('resolves immediately when given an empty array', async () => {
      await expect(service.warmCache([])).resolves.toBeUndefined();
    });

    it('queries the DB and populates the LRU cache for found ids', async () => {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`
      ).run(
        'warm-1',
        'Contact',
        'Warm Person',
        JSON.stringify({ first_name: 'Warm' }),
        now,
        now
      );

      await service.warmCache(['warm-1', 'missing-id']);

      const cached = service.getFromCache('warm-1');
      expect(cached).toBeDefined();
      expect(cached!.id).toBe('warm-1');
    });

    it('does not throw when none of the ids exist in DB', async () => {
      await expect(
        service.warmCache(['ghost-1', 'ghost-2'])
      ).resolves.toBeUndefined();
    });
  });

  // refreshContactCache

  describe('refreshContactCache', () => {
    it('returns success even when the contact does not exist (no-op insert)', async () => {
      // ensureCacheEntryExists does INSERT OR IGNORE ... SELECT ... WHERE id=?
      // which selects nothing, so no row is inserted. safeExecute wraps it so
      // the result is still success:true.
      const result = await service.refreshContactCache('nonexistent-id');
      expect(result.success).toBe(true);
    });

    it('upserts cache entry and returns success when contact exists in entities table', async () => {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, 'Contact', ?, '{}', 1, ?, ?)`
      ).run('contact-1', 'Jane Doe', now, now);

      const result = await service.refreshContactCache('contact-1');
      expect(result.success).toBe(true);

      const row = db
        .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
        .get('contact-1') as any;
      expect(row).not.toBeNull();
      expect(row.id).toBe('contact-1');
    });

    it('current_position reads the canonical works_at title key with legacy fallbacks', async () => {
      const now = new Date().toISOString();
      const insertEntity = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`
      );
      const insertRelation = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, 'works_at', ?, 1, ?, ?)`
      );

      // Canonical writer shape: title wins over a stale legacy job_title.
      insertEntity.run('contact-t', 'Contact', 'Ada', '{}', now, now);
      insertEntity.run('company-t', 'Company', 'Rocket Co', '{}', now, now);
      insertRelation.run(
        'rel-t',
        'contact-t',
        'company-t',
        JSON.stringify({
          is_current: true,
          title: 'Chief Rocketeer',
          job_title: 'Stale Legacy Title',
        }),
        now,
        now
      );
      const titleResult = await service.refreshContactCache('contact-t');
      expect(titleResult.success).toBe(true);
      const titleRow = db
        .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
        .get('contact-t') as any;
      expect(titleRow.current_position).toBe('Chief Rocketeer');
      expect(titleRow.current_company).toBe('Rocket Co');

      // Canonical empty-string title falls through to the legacy position.
      insertEntity.run('contact-l', 'Contact', 'Lin', '{}', now, now);
      insertEntity.run('company-l', 'Company', 'Legacy Co', '{}', now, now);
      insertRelation.run(
        'rel-l',
        'contact-l',
        'company-l',
        JSON.stringify({ is_current: true, title: '', position: 'CTO' }),
        now,
        now
      );
      const legacyResult = await service.refreshContactCache('contact-l');
      expect(legacyResult.success).toBe(true);
      const legacyRow = db
        .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
        .get('contact-l') as any;
      expect(legacyRow.current_position).toBe('CTO');
    });

    it('counts tagged_with relations for tags (and leftover has_tag)', async () => {
      const now = new Date().toISOString();
      const insertEntity = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, '{}', 1, ?, ?)`
      );
      const insertRelation = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, '{}', 1, ?, ?)`
      );

      insertEntity.run('contact-tag', 'Contact', 'Tagged', now, now);
      insertEntity.run('tag-vip', 'Tag', 'VIP', now, now);
      insertRelation.run(
        'rel-tw',
        'contact-tag',
        'tag-vip',
        'tagged_with',
        now,
        now
      );

      const result = await service.refreshContactCache('contact-tag');
      expect(result.success).toBe(true);
      const row = db
        .prepare('SELECT tags, tag_count FROM contact_list_cache WHERE id = ?')
        .get('contact-tag') as { tags: string; tag_count: number };
      expect(JSON.parse(row.tags)).toEqual(['VIP']);
      expect(row.tag_count).toBe(1);
    });
  });
});
