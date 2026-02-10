/**
 * Unit tests for NavigationTrackingService
 * Story 3.8: Recent and Frequent Navigation
 * TDD: Tests for navigation tracking service
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { NavigationTrackingService } from '../../../../src/services/kg/NavigationTrackingService';
import { createTestDatabaseService } from '../../../helpers/test-database';
import type { DatabaseService } from '../../../../src/types/services';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('NavigationTrackingService', () => {
  let dbService: DatabaseService;
  let service: NavigationTrackingService;

  beforeEach(async () => {
    dbService = createTestDatabaseService();

    // Create the navigation_history table
    dbService.db.exec(`
      CREATE TABLE IF NOT EXISTS navigation_history (
        entity_id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_name TEXT,
        last_visited TEXT NOT NULL,
        visit_count INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_navigation_last_visited ON navigation_history(last_visited DESC);
      CREATE INDEX IF NOT EXISTS idx_navigation_visit_count ON navigation_history(visit_count DESC);
      CREATE INDEX IF NOT EXISTS idx_navigation_entity_type ON navigation_history(entity_type);
    `);

    service = new NavigationTrackingService(dbService);
    await service.initialize();
  });

  afterEach(async () => {
    await dbService.shutdown();
  });

  describe('trackVisit', () => {
    it('should track a new entity visit', async () => {
      const entityId = 'test-entity-1';
      const entityType = 'Contact';
      const entityName = 'John Doe';

      const result = await service.trackVisit(entityId, entityType, entityName);

      expect(result.success).toBe(true);

      // Verify the entry was created
      const entry = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get(entityId) as any;
      expect(entry).toBeDefined();
      expect(entry.entity_type).toBe('Contact');
      expect(entry.entity_name).toBe('John Doe');
      expect(entry.visit_count).toBe(1);
    });

    it('should increment visit count for existing entity', async () => {
      const entityId = 'test-entity-1';
      const entityType = 'Contact';
      const entityName = 'John Doe';

      // First visit
      await service.trackVisit(entityId, entityType, entityName);

      // Second visit
      await service.trackVisit(entityId, entityType, entityName);

      const entry = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get(entityId) as any;
      expect(entry.visit_count).toBe(2);
    });

    it('should update last_visited timestamp on revisit', async () => {
      const entityId = 'test-entity-1';
      const entityType = 'Contact';

      await service.trackVisit(entityId, entityType, 'John Doe');
      const firstVisit = dbService.db.prepare('SELECT last_visited FROM navigation_history WHERE entity_id = ?').get(entityId) as any;

      // Wait a small amount to ensure timestamp difference
      await new Promise(resolve => setTimeout(resolve, 10));

      await service.trackVisit(entityId, entityType, 'John Doe');
      const secondVisit = dbService.db.prepare('SELECT last_visited FROM navigation_history WHERE entity_id = ?').get(entityId) as any;

      expect(new Date(secondVisit.last_visited).getTime()).toBeGreaterThanOrEqual(
        new Date(firstVisit.last_visited).getTime()
      );
    });

    it('should handle Company entity type', async () => {
      const entityId = 'company-1';
      const entityType = 'Company';
      const entityName = 'Acme Corp';

      await service.trackVisit(entityId, entityType, entityName);

      const entry = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get(entityId) as any;
      expect(entry.entity_type).toBe('Company');
      expect(entry.entity_name).toBe('Acme Corp');
    });
  });

  describe('getRecent', () => {
    beforeEach(async () => {
      // Insert test data with different timestamps
      const now = new Date();
      const entries = [
        { id: 'contact-1', type: 'Contact', name: 'Alice', timestamp: new Date(now.getTime() - 1000).toISOString() },
        { id: 'contact-2', type: 'Contact', name: 'Bob', timestamp: new Date(now.getTime() - 2000).toISOString() },
        { id: 'company-1', type: 'Company', name: 'Acme', timestamp: new Date(now.getTime() - 3000).toISOString() },
        { id: 'contact-3', type: 'Contact', name: 'Charlie', timestamp: new Date(now.getTime() - 4000).toISOString() },
      ];

      const stmt = dbService.db.prepare(`
        INSERT INTO navigation_history (entity_id, entity_type, entity_name, last_visited, visit_count)
        VALUES (?, ?, ?, ?, 1)
      `);

      for (const entry of entries) {
        stmt.run(entry.id, entry.type, entry.name, entry.timestamp);
      }
    });

    it('should return recent entries sorted by last_visited descending', async () => {
      const result = await service.getRecent();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(4);
      expect(result.data![0].entityName).toBe('Alice');
      expect(result.data![1].entityName).toBe('Bob');
    });

    it('should respect limit parameter', async () => {
      const result = await service.getRecent(2);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(2);
    });

    it('should filter by entity type', async () => {
      const result = await service.getRecent(10, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(3);
      expect(result.data!.every(e => e.entityType === 'Contact')).toBe(true);
    });

    it('should default limit to 100', async () => {
      const result = await service.getRecent();

      expect(result.success).toBe(true);
      // Should return all 4 entries (less than 100)
      expect(result.data!.length).toBe(4);
    });
  });

  describe('getFrequent', () => {
    beforeEach(async () => {
      // Insert test data with different visit counts
      const now = new Date().toISOString();
      const entries = [
        { id: 'contact-1', type: 'Contact', name: 'Alice', visitCount: 10 },
        { id: 'contact-2', type: 'Contact', name: 'Bob', visitCount: 5 },
        { id: 'company-1', type: 'Company', name: 'Acme', visitCount: 20 },
        { id: 'contact-3', type: 'Contact', name: 'Charlie', visitCount: 3 },
      ];

      const stmt = dbService.db.prepare(`
        INSERT INTO navigation_history (entity_id, entity_type, entity_name, last_visited, visit_count)
        VALUES (?, ?, ?, ?, ?)
      `);

      for (const entry of entries) {
        stmt.run(entry.id, entry.type, entry.name, now, entry.visitCount);
      }
    });

    it('should return frequent entries sorted by visit_count descending', async () => {
      const result = await service.getFrequent();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(4);
      expect(result.data![0].entityName).toBe('Acme');
      expect(result.data![0].visitCount).toBe(20);
      expect(result.data![1].entityName).toBe('Alice');
      expect(result.data![1].visitCount).toBe(10);
    });

    it('should respect limit parameter', async () => {
      const result = await service.getFrequent(2);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(2);
    });

    it('should filter by entity type', async () => {
      const result = await service.getFrequent(10, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(3);
      expect(result.data!.every(e => e.entityType === 'Contact')).toBe(true);
    });

    it('should default limit to 50', async () => {
      const result = await service.getFrequent();

      expect(result.success).toBe(true);
      // Should return all 4 entries (less than 50)
      expect(result.data!.length).toBe(4);
    });
  });

  describe('storage limits', () => {
    it('should enforce maximum 100 recent entries', async () => {
      // Insert 105 entries
      for (let i = 0; i < 105; i++) {
        await service.trackVisit(`contact-${i}`, 'Contact', `Contact ${i}`);
      }

      const count = dbService.db.prepare('SELECT COUNT(*) as count FROM navigation_history').get() as any;
      expect(count.count).toBeLessThanOrEqual(100);
    });

    it('should prune oldest entries when limit exceeded', async () => {
      // Insert entries with specific timestamps to control order
      for (let i = 0; i < 105; i++) {
        // Insert directly to control timestamps
        const timestamp = new Date(Date.now() - (110 - i) * 1000).toISOString();
        dbService.db.prepare(`
          INSERT OR REPLACE INTO navigation_history (entity_id, entity_type, entity_name, last_visited, visit_count)
          VALUES (?, ?, ?, ?, 1)
        `).run(`contact-${i}`, 'Contact', `Contact ${i}`, timestamp);
      }

      // Trigger pruning by tracking a new visit
      await service.trackVisit('new-contact', 'Contact', 'New Contact');

      // Verify oldest entries were removed
      const oldest = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get('contact-0');
      const newest = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get('new-contact');

      expect(oldest).toBeUndefined(); // Should be pruned
      expect(newest).toBeDefined(); // Should exist
    });
  });

  describe('clearHistory', () => {
    it('should clear all navigation history', async () => {
      await service.trackVisit('contact-1', 'Contact', 'John');
      await service.trackVisit('contact-2', 'Contact', 'Jane');

      const result = await service.clearHistory();

      expect(result.success).toBe(true);
      const count = dbService.db.prepare('SELECT COUNT(*) as count FROM navigation_history').get() as any;
      expect(count.count).toBe(0);
    });
  });

  describe('removeEntry', () => {
    it('should remove a specific entry', async () => {
      await service.trackVisit('contact-1', 'Contact', 'John');
      await service.trackVisit('contact-2', 'Contact', 'Jane');

      const result = await service.removeEntry('contact-1');

      expect(result.success).toBe(true);
      const entry = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get('contact-1');
      expect(entry).toBeUndefined();

      // Other entry should still exist
      const otherEntry = dbService.db.prepare('SELECT * FROM navigation_history WHERE entity_id = ?').get('contact-2');
      expect(otherEntry).toBeDefined();
    });
  });
});
