// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityRepository Tag Methods Unit Tests
 *
 * Tests for:
 * - getTagsWithUsageCount
 * - getAvailableTags
 * - getAvailableTagCount
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../src/types/services';

describe('EntityRepository - Tag Methods', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: EntityRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create entities table with KG schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata TEXT DEFAULT '{}',
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT DEFAULT '',
        embedding BLOB,
        is_current INTEGER DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as DatabaseService;

    repository = new EntityRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // Database might already be closed
    }
  });

  // Helper to insert a tag entity
  function insertTag(id: string, name: string): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
       VALUES (?, 'Tag', ?, '{}', 1, datetime('now'), datetime('now'))`
    ).run(id, name);
  }

  // Helper to insert a contact entity with tags in properties
  function insertContact(id: string, name: string, tags: string[]): void {
    const props = JSON.stringify({ tags });
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
       VALUES (?, 'Contact', ?, ?, 1, datetime('now'), datetime('now'))`
    ).run(id, name, props);
  }

  // Helper to insert a company entity with tags in properties
  function insertCompany(id: string, name: string, tags: string[]): void {
    const props = JSON.stringify({ tags });
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
       VALUES (?, 'Company', ?, ?, 1, datetime('now'), datetime('now'))`
    ).run(id, name, props);
  }

  // Helper to insert a tagged_with relation
  function insertTaggedWith(
    id: string,
    fromEntityId: string,
    toTagId: string,
    isCurrent: number = 1
  ): void {
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current, created_at, updated_at)
       VALUES (?, ?, ?, 'tagged_with', ?, datetime('now'), datetime('now'))`
    ).run(id, fromEntityId, toTagId, isCurrent);
  }

  describe('getTagsWithUsageCount', () => {
    it('returns empty array when no tags exist', () => {
      const result = repository.getTagsWithUsageCount();
      expect(result).toEqual([]);
    });

    it('returns tags with zero usage count when no relations exist', () => {
      insertTag('tag-1', 'VIP');
      insertTag('tag-2', 'Partner');

      const result = repository.getTagsWithUsageCount();
      expect(result).toHaveLength(2);
      expect(result[0].usage_count).toBe(0);
      expect(result[1].usage_count).toBe(0);
    });

    it('counts active tagged_with relations correctly', () => {
      insertTag('tag-1', 'VIP');
      insertTag('tag-2', 'Partner');
      insertContact('c-1', 'Alice', []);
      insertContact('c-2', 'Bob', []);

      insertTaggedWith('r-1', 'c-1', 'tag-1');
      insertTaggedWith('r-2', 'c-2', 'tag-1');
      insertTaggedWith('r-3', 'c-1', 'tag-2');
      // Soft-deleted relation should NOT be counted
      insertTaggedWith('r-4', 'c-2', 'tag-2', 0);

      const result = repository.getTagsWithUsageCount();
      expect(result).toHaveLength(2);

      const vip = result.find((t) => t.name === 'VIP');
      const partner = result.find((t) => t.name === 'Partner');
      expect(vip?.usage_count).toBe(2);
      expect(partner?.usage_count).toBe(1);
    });

    it('sorts by usage_count DESC by default', () => {
      insertTag('tag-1', 'VIP');
      insertTag('tag-2', 'Partner');
      insertContact('c-1', 'Alice', []);

      insertTaggedWith('r-1', 'c-1', 'tag-2');

      const result = repository.getTagsWithUsageCount();
      expect(result[0].name).toBe('Partner');
      expect(result[0].usage_count).toBe(1);
      expect(result[1].name).toBe('VIP');
      expect(result[1].usage_count).toBe(0);
    });

    it('sorts by name ASC when requested', () => {
      insertTag('tag-1', 'Zebra');
      insertTag('tag-2', 'Alpha');

      const result = repository.getTagsWithUsageCount({
        sortBy: 'name',
        order: 'ASC',
      });
      expect(result[0].name).toBe('Alpha');
      expect(result[1].name).toBe('Zebra');
    });

    it('respects limit parameter', () => {
      insertTag('tag-1', 'A');
      insertTag('tag-2', 'B');
      insertTag('tag-3', 'C');

      const result = repository.getTagsWithUsageCount({ limit: 2 });
      expect(result).toHaveLength(2);
    });

    it('excludes soft-deleted tag entities', () => {
      insertTag('tag-1', 'Active');
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('tag-2', 'Tag', 'Deleted', '{}', 0, datetime('now'), datetime('now'))`
      ).run();

      const result = repository.getTagsWithUsageCount();
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Active');
    });

    it('returns properly mapped Entity objects with usage_count', () => {
      insertTag('tag-1', 'VIP');

      const result = repository.getTagsWithUsageCount();
      // Canonical Entity: is_current is 0|1, timestamps are ISO strings.
      expect(result[0]).toMatchObject({
        id: 'tag-1',
        type: 'Tag',
        name: 'VIP',
        is_current: 1,
        usage_count: 0,
      });
      expect(typeof result[0].created_at).toBe('string');
      expect(typeof result[0].updated_at).toBe('string');
    });
  });

  describe('getAvailableTags', () => {
    it('returns empty array when no entities have tags', () => {
      const result = repository.getAvailableTags();
      expect(result).toEqual([]);
    });

    it('returns unique tags from contacts', () => {
      insertContact('c-1', 'Alice', ['VIP', 'Partner']);
      insertContact('c-2', 'Bob', ['VIP', 'Lead']);

      const result = repository.getAvailableTags();
      expect(result).toEqual(['Lead', 'Partner', 'VIP']);
    });

    it('includes tags from Company entities', () => {
      insertContact('c-1', 'Alice', ['VIP']);
      insertCompany('co-1', 'Acme', ['Enterprise']);

      const result = repository.getAvailableTags();
      expect(result).toEqual(['Enterprise', 'VIP']);
    });

    it('filters by search term (case-insensitive)', () => {
      insertContact('c-1', 'Alice', ['VIP', 'Partner', 'Lead']);

      const result = repository.getAvailableTags({ search: 'par' });
      expect(result).toEqual(['Partner']);
    });

    it('respects limit parameter', () => {
      insertContact('c-1', 'Alice', ['Alpha', 'Beta', 'Gamma']);

      const result = repository.getAvailableTags({ limit: 2 });
      expect(result).toHaveLength(2);
      expect(result).toEqual(['Alpha', 'Beta']);
    });

    it('excludes soft-deleted entities', () => {
      insertContact('c-1', 'Alice', ['VIP']);
      const deletedProps = JSON.stringify({ tags: ['Hidden'] });
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('c-2', 'Contact', 'Deleted', ?, 0, datetime('now'), datetime('now'))`
      ).run(deletedProps);

      const result = repository.getAvailableTags();
      expect(result).toEqual(['VIP']);
    });

    it('handles entities with no tags property gracefully', () => {
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('c-1', 'Contact', 'NoTags', '{"first_name": "John"}', 1, datetime('now'), datetime('now'))`
      ).run();

      const result = repository.getAvailableTags();
      expect(result).toEqual([]);
    });
  });

  describe('getAvailableTagCount', () => {
    it('returns 0 when no entities have tags', () => {
      const result = repository.getAvailableTagCount();
      expect(result).toBe(0);
    });

    it('counts unique tags across contacts', () => {
      insertContact('c-1', 'Alice', ['VIP', 'Partner']);
      insertContact('c-2', 'Bob', ['VIP', 'Lead']);

      const result = repository.getAvailableTagCount();
      expect(result).toBe(3); // VIP, Partner, Lead
    });

    it('filters count by search term', () => {
      insertContact('c-1', 'Alice', ['VIP', 'Partner', 'Lead']);

      const result = repository.getAvailableTagCount('v');
      expect(result).toBe(1); // VIP
    });

    it('includes tags from both Contact and Company entities', () => {
      insertContact('c-1', 'Alice', ['VIP']);
      insertCompany('co-1', 'Acme', ['Enterprise', 'VIP']);

      const result = repository.getAvailableTagCount();
      expect(result).toBe(2); // VIP (deduped), Enterprise
    });
  });

  describe('searchTagsByName', () => {
    it('matches a tag by exact name', () => {
      insertTag('tag-1', 'VIP');
      insertTag('tag-2', 'Partner');

      const result = repository.searchTagsByName({ query: 'VIP' });

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('tag-1');
      expect(result[0].name).toBe('VIP');
    });

    it('matches case-insensitively', () => {
      insertTag('tag-1', 'VIP');

      expect(repository.searchTagsByName({ query: 'vip' })[0]?.id).toBe(
        'tag-1'
      );
      expect(repository.searchTagsByName({ query: 'ViP' })[0]?.id).toBe(
        'tag-1'
      );
    });

    it('matches on substrings', () => {
      insertTag('tag-1', 'Enterprise Client');

      const result = repository.searchTagsByName({ query: 'client' });
      expect(result.map((t) => t.id)).toEqual(['tag-1']);
    });

    it('orders an exact match ahead of more-used partial matches', () => {
      // 'Client' is the exact match but the least used; without the exact-match
      // ordering the caller would resolve the wrong tag.
      insertTag('tag-exact', 'Client');
      insertTag('tag-popular', 'Client Prospect');
      insertContact('c-1', 'Alice', []);
      insertContact('c-2', 'Bob', []);
      insertTaggedWith('r-1', 'c-1', 'tag-popular');
      insertTaggedWith('r-2', 'c-2', 'tag-popular');

      const result = repository.searchTagsByName({ query: 'Client' });

      expect(result[0].id).toBe('tag-exact');
      expect(result.map((t) => t.id)).toContain('tag-popular');
    });

    it('reports usage_count for matched tags', () => {
      insertTag('tag-1', 'VIP');
      insertContact('c-1', 'Alice', []);
      insertContact('c-2', 'Bob', []);
      insertTaggedWith('r-1', 'c-1', 'tag-1');
      insertTaggedWith('r-2', 'c-2', 'tag-1');

      const result = repository.searchTagsByName({ query: 'VIP' });
      expect(result[0].usage_count).toBe(2);
    });

    it('ignores soft-deleted (is_current = 0) relations in usage_count', () => {
      insertTag('tag-1', 'VIP');
      insertContact('c-1', 'Alice', []);
      insertContact('c-2', 'Bob', []);
      insertTaggedWith('r-1', 'c-1', 'tag-1');
      insertTaggedWith('r-2', 'c-2', 'tag-1', 0);

      const result = repository.searchTagsByName({ query: 'VIP' });
      expect(result[0].usage_count).toBe(1);
    });

    it('returns an empty array when nothing matches', () => {
      insertTag('tag-1', 'VIP');

      expect(repository.searchTagsByName({ query: 'nope' })).toEqual([]);
    });

    it('finds a rarely-used tag that a usage-ranked page would miss', () => {
      // The regression this method exists for: resolving a name through
      // getTagsWithUsageCount's ranked page silently fails for tags outside
      // the window, which is how a tag click opened an uncentred graph (#743).
      for (let i = 0; i < 10; i += 1) {
        insertTag(`popular-${i}`, `Popular ${i}`);
        insertContact(`c-${i}`, `Contact ${i}`, []);
        insertTaggedWith(`rel-${i}`, `c-${i}`, `popular-${i}`);
      }
      insertTag('tag-rare', 'Rare');

      const ranked = repository.getTagsWithUsageCount({ limit: 5 });
      expect(ranked.map((t) => t.id)).not.toContain('tag-rare');

      const searched = repository.searchTagsByName({ query: 'Rare' });
      expect(searched[0].id).toBe('tag-rare');
    });

    it('honours the limit', () => {
      insertTag('tag-1', 'Client A');
      insertTag('tag-2', 'Client B');
      insertTag('tag-3', 'Client C');

      expect(
        repository.searchTagsByName({ query: 'Client', limit: 2 })
      ).toHaveLength(2);
    });

    it('excludes non-Tag entities whose name matches', () => {
      insertTag('tag-1', 'Acme');
      insertCompany('co-1', 'Acme', []);

      const result = repository.searchTagsByName({ query: 'Acme' });
      expect(result.map((t) => t.id)).toEqual(['tag-1']);
    });
  });
});
