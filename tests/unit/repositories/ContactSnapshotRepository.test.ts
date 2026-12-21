/**
 * ContactSnapshotRepository Unit Tests
 *
 * Tests the ContactSnapshotRepository with real SQLite database
 * Following patterns from DuplicateGroupRepository and MergeHistoryRepository tests
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import {
  ContactSnapshotRepository,
  MOVED_INTERACTION_IDS_KEY,
  parseSnapshotRelationships,
  serializeSnapshotRelationships,
  SENSITIVE_KEY,
} from '../../../src/repositories/ContactSnapshotRepository';
import type {
  CreateContactSnapshotData,
  ContactSnapshotFilter,
} from '../../../src/repositories/ContactSnapshotRepository';
import type { DatabaseService } from '../../../src/types/services';
import Database from 'better-sqlite3';

describe('ContactSnapshotRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: ContactSnapshotRepository;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');

    // Create contact_snapshots table
    db.exec(`
      CREATE TABLE contact_snapshots (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('Contact', 'Company')),

        snapshot_data TEXT NOT NULL,
        snapshot_relationships TEXT,

        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        snapshot_reason TEXT NOT NULL DEFAULT 'pre_merge' CHECK (snapshot_reason IN ('pre_merge', 'pre_update', 'manual')),

        merge_history_id TEXT,
        expires_at TEXT
      );

      CREATE INDEX idx_contact_snapshots_entity_id ON contact_snapshots(entity_id);
      CREATE INDEX idx_contact_snapshots_merge_history ON contact_snapshots(merge_history_id);
      CREATE INDEX idx_contact_snapshots_expires_at ON contact_snapshots(expires_at);
    `);

    // Create DatabaseService mock
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      executeQuery: <T>(sql: string, params: any[] = []): T[] => {
        const stmt = db.prepare(sql);
        return stmt.all(...params) as T[];
      },
      executeQueryOne: <T>(sql: string, params: any[] = []): T | null => {
        const stmt = db.prepare(sql);
        return (stmt.get(...params) as T) || null;
      },
      executeStatement: (
        sql: string,
        params: any[] = []
      ): Database.RunResult => {
        const stmt = db.prepare(sql);
        return stmt.run(...params);
      },
      // Transaction method required by BaseRepository
      withTransaction: <T>(callback: () => T): T => {
        // Execute synchronous callback within better-sqlite3 transaction
        const transaction = db.transaction(() => {
          return callback();
        });
        return transaction();
      },
    } as DatabaseService;

    // Create repository
    repository = new ContactSnapshotRepository(dbService);
  });

  afterEach(() => {
    db.close();
  });

  describe('create', () => {
    it('should create snapshot with required fields', async () => {
      const data: CreateContactSnapshotData = {
        id: 'snap_1',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      };

      const snapshot = await repository.create(data);

      expect(snapshot.id).toBe('snap_1');
      expect(snapshot.entity_id).toBe('contact_1');
      expect(snapshot.entity_type).toBe('Contact');
      expect(snapshot.snapshot_data).toEqual({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });
      expect(snapshot.snapshot_reason).toBe('pre_merge'); // default
      expect(snapshot.merge_history_id).toBeNull();
      expect(snapshot.expires_at).toBeNull();
      expect(snapshot.created_at).toBeTruthy();
    });

    it('should create snapshot with all optional fields', async () => {
      const data: CreateContactSnapshotData = {
        id: 'snap_2',
        entity_id: 'company_1',
        entity_type: 'Company',
        snapshot_data: { name: 'Acme Corp', industry: 'Tech' },
        snapshot_relationships: {
          employees: [{ id: 'contact_1', name: 'John Doe' }],
        },
        snapshot_reason: 'pre_update',
        merge_history_id: 'merge_1',
        expires_at: '2025-02-19 00:00:00',
      };

      const snapshot = await repository.create(data);

      expect(snapshot.id).toBe('snap_2');
      expect(snapshot.entity_type).toBe('Company');
      expect(snapshot.snapshot_relationships).toEqual({
        employees: [{ id: 'contact_1', name: 'John Doe' }],
      });
      expect(snapshot.snapshot_reason).toBe('pre_update');
      expect(snapshot.merge_history_id).toBe('merge_1');
      expect(snapshot.expires_at).toBe('2025-02-19 00:00:00');
    });

    it('should handle empty snapshot_data as empty object', async () => {
      const data: CreateContactSnapshotData = {
        id: 'snap_3',
        entity_id: 'contact_2',
        entity_type: 'Contact',
        snapshot_data: {},
      };

      const snapshot = await repository.create(data);

      expect(snapshot.snapshot_data).toEqual({});
    });

    it('should handle complex nested snapshot_data', async () => {
      const data: CreateContactSnapshotData = {
        id: 'snap_4',
        entity_id: 'contact_3',
        entity_type: 'Contact',
        snapshot_data: {
          personal: {
            first_name: 'Jane',
            last_name: 'Smith',
            addresses: [
              { type: 'home', street: '123 Main St' },
              { type: 'work', street: '456 Office Blvd' },
            ],
          },
          professional: {
            title: 'Engineer',
            skills: ['TypeScript', 'React', 'Node.js'],
          },
        },
      };

      const snapshot = await repository.create(data);

      expect(snapshot.snapshot_data).toEqual(data.snapshot_data);
      expect(snapshot.snapshot_data.personal.addresses).toHaveLength(2);
      expect(snapshot.snapshot_data.professional.skills).toContain(
        'TypeScript'
      );
    });
  });

  describe('createMany', () => {
    it('should create multiple snapshots in transaction', async () => {
      const snapshots: CreateContactSnapshotData[] = [
        {
          id: 'snap_batch_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 1' },
        },
        {
          id: 'snap_batch_2',
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 2' },
        },
        {
          id: 'snap_batch_3',
          entity_id: 'company_1',
          entity_type: 'Company',
          snapshot_data: { name: 'Company 1' },
        },
      ];

      const created = await repository.createMany(snapshots);

      expect(created).toHaveLength(3);
      expect(created[0].id).toBe('snap_batch_1');
      expect(created[1].id).toBe('snap_batch_2');
      expect(created[2].id).toBe('snap_batch_3');
      expect(created[2].entity_type).toBe('Company');
    });

    it('should rollback all on error in transaction', async () => {
      const snapshots: CreateContactSnapshotData[] = [
        {
          id: 'snap_tx_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Valid' },
        },
        {
          id: 'snap_tx_1', // Duplicate ID - will fail
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Duplicate' },
        },
      ];

      await expect(repository.createMany(snapshots)).rejects.toThrow();

      // Verify no snapshots were created
      const all = await repository.find();
      expect(all.find((s) => s.id === 'snap_tx_1')).toBeUndefined();
    });
  });

  // DW-55/DW-59: merge records which contact_interactions rows it re-homed
  // off a loser; the ids ride in the snapshot_relationships JSON under a
  // reserved key and must never surface as a relation group.
  describe('moved_interaction_ids', () => {
    const rawRelationships = (id: string) =>
      (
        db
          .prepare(
            'SELECT snapshot_relationships FROM contact_snapshots WHERE id = ?'
          )
          .get(id) as { snapshot_relationships: string | null }
      ).snapshot_relationships;

    it('round-trips through create and is stripped from snapshot_relationships', async () => {
      const snapshot = await repository.create({
        id: 'snap_moved',
        entity_id: 'contact_loser',
        entity_type: 'Contact',
        snapshot_data: { first_name: 'Ada' },
        snapshot_relationships: {
          has_email: [{ id: 'rel-1', relation_type: 'has_email' }],
        },
        merge_history_id: 'merge_1',
        moved_interaction_ids: ['ci-1', 'ci-2'],
      });

      expect(snapshot.moved_interaction_ids).toEqual(['ci-1', 'ci-2']);
      expect(snapshot.snapshot_relationships).toEqual({
        has_email: [{ id: 'rel-1', relation_type: 'has_email' }],
      });
      expect(JSON.parse(rawRelationships('snap_moved')!)).toEqual({
        has_email: [{ id: 'rel-1', relation_type: 'has_email' }],
        [MOVED_INTERACTION_IDS_KEY]: ['ci-1', 'ci-2'],
      });

      const [byMerge] = await repository.findByMergeHistory('merge_1');
      expect(byMerge.moved_interaction_ids).toEqual(['ci-1', 'ci-2']);
      expect(byMerge.snapshot_relationships).not.toHaveProperty(
        MOVED_INTERACTION_IDS_KEY
      );
    });

    it('stores the ids even when the loser had no relationships', async () => {
      const snapshot = await repository.create({
        id: 'snap_moved_norel',
        entity_id: 'contact_loser',
        entity_type: 'Contact',
        snapshot_data: {},
        moved_interaction_ids: ['ci-1'],
      });

      expect(snapshot.moved_interaction_ids).toEqual(['ci-1']);
      expect(snapshot.snapshot_relationships).toEqual({});
    });

    it('leaves storage unchanged and the field absent when nothing moved', async () => {
      const withEmpty = await repository.create({
        id: 'snap_empty_moved',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: {},
        moved_interaction_ids: [],
      });
      const legacy = await repository.create({
        id: 'snap_legacy',
        entity_id: 'contact_2',
        entity_type: 'Contact',
        snapshot_data: {},
        snapshot_relationships: { works_at: [] },
      });

      expect(rawRelationships('snap_empty_moved')).toBeNull();
      expect(withEmpty.snapshot_relationships).toBeNull();
      expect(withEmpty).not.toHaveProperty('moved_interaction_ids');
      expect(JSON.parse(rawRelationships('snap_legacy')!)).toEqual({
        works_at: [],
      });
      expect(legacy).not.toHaveProperty('moved_interaction_ids');
    });

    it('serializes the ids through createMany too', async () => {
      const [created] = await repository.createMany([
        {
          id: 'snap_many_moved',
          entity_id: 'contact_loser',
          entity_type: 'Contact',
          snapshot_data: {},
          moved_interaction_ids: ['ci-9'],
        },
      ]);

      expect(created.moved_interaction_ids).toEqual(['ci-9']);
    });
  });

  describe('sensitive (Story 72.1)', () => {
    const rawRelationships = (id: string) =>
      (
        db
          .prepare(
            'SELECT snapshot_relationships FROM contact_snapshots WHERE id = ?'
          )
          .get(id) as { snapshot_relationships: string | null }
      ).snapshot_relationships;

    it.each([true, false])(
      'round-trips sensitive=%s under the reserved key, stripped on read',
      async (sensitive) => {
        const snapshot = await repository.create({
          id: `snap_sensitive_${sensitive}`,
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: {},
          snapshot_relationships: { works_at: [] },
          merge_history_id: 'merge_s',
          sensitive,
        });

        expect(snapshot.sensitive).toBe(sensitive);
        expect(snapshot.snapshot_relationships).toEqual({ works_at: [] });
        expect(JSON.parse(rawRelationships(snapshot.id)!)).toEqual({
          works_at: [],
          [SENSITIVE_KEY]: sensitive,
        });
      }
    );

    it('stores the flag alongside moved interaction ids without relationships', async () => {
      const snapshot = await repository.create({
        id: 'snap_sensitive_moved',
        entity_id: 'contact_loser',
        entity_type: 'Contact',
        snapshot_data: {},
        moved_interaction_ids: ['ci-1'],
        sensitive: true,
      });
      expect(snapshot).toMatchObject({
        sensitive: true,
        moved_interaction_ids: ['ci-1'],
        snapshot_relationships: {},
      });
    });

    it('leaves the field absent on a snapshot without it (pre-72.1)', async () => {
      const legacy = await repository.create({
        id: 'snap_no_flag',
        entity_id: 'contact_2',
        entity_type: 'Contact',
        snapshot_data: {},
      });
      expect(rawRelationships('snap_no_flag')).toBeNull();
      expect(legacy).not.toHaveProperty('sensitive');
    });

    it('drops a malformed reserved value', () => {
      expect(
        parseSnapshotRelationships(JSON.stringify({ [SENSITIVE_KEY]: 'yes' }))
      ).toEqual({ snapshot_relationships: {} });
    });
  });

  describe('parseSnapshotRelationships', () => {
    it('returns null relationships for an absent column', () => {
      expect(parseSnapshotRelationships(null)).toEqual({
        snapshot_relationships: null,
      });
      expect(parseSnapshotRelationships(undefined)).toEqual({
        snapshot_relationships: null,
      });
    });

    it('passes a pre-DW-55 row through untouched, with no moved ids', () => {
      const parsed = parseSnapshotRelationships(
        JSON.stringify({ has_email: [{ id: 'r1' }] })
      );
      expect(parsed).toEqual({
        snapshot_relationships: { has_email: [{ id: 'r1' }] },
      });
      expect(parsed).not.toHaveProperty('moved_interaction_ids');
    });

    it('keeps only string ids and drops a malformed reserved value', () => {
      expect(
        parseSnapshotRelationships(
          JSON.stringify({ [MOVED_INTERACTION_IDS_KEY]: ['ok', 7, null] })
        )
      ).toEqual({
        snapshot_relationships: {},
        moved_interaction_ids: ['ok'],
      });
      expect(
        parseSnapshotRelationships(
          JSON.stringify({ [MOVED_INTERACTION_IDS_KEY]: 'not-an-array' })
        )
      ).toEqual({ snapshot_relationships: {} });
    });

    it('is the inverse of serializeSnapshotRelationships', () => {
      const relationships = { works_at: [{ id: 'w1' }] };
      expect(
        parseSnapshotRelationships(
          serializeSnapshotRelationships({
            snapshot_relationships: relationships,
            moved_interaction_ids: ['a', 'b'],
          })
        )
      ).toEqual({
        snapshot_relationships: relationships,
        moved_interaction_ids: ['a', 'b'],
      });
    });
  });

  describe('findById', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'snap_find_1',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: { name: 'Test' },
      });
    });

    it('should find snapshot by ID', async () => {
      const snapshot = await repository.findById('snap_find_1');

      expect(snapshot).not.toBeNull();
      expect(snapshot!.id).toBe('snap_find_1');
      expect(snapshot!.snapshot_data.name).toBe('Test');
    });

    it('should return null for non-existent ID', async () => {
      const snapshot = await repository.findById('non_existent');

      expect(snapshot).toBeNull();
    });

    it('should parse JSON fields correctly', async () => {
      const snapshot = await repository.findById('snap_find_1');

      expect(snapshot!.snapshot_data).toBeInstanceOf(Object);
      expect(typeof snapshot!.snapshot_data.name).toBe('string');
    });
  });

  describe('findByIds', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_ids_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Snap 1' },
        },
        {
          id: 'snap_ids_2',
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Snap 2' },
        },
        {
          id: 'snap_ids_3',
          entity_id: 'contact_3',
          entity_type: 'Contact',
          snapshot_data: { name: 'Snap 3' },
        },
      ]);
    });

    it('should find multiple snapshots by IDs', async () => {
      const snapshots = await repository.findByIds([
        'snap_ids_1',
        'snap_ids_3',
      ]);

      expect(snapshots).toHaveLength(2);
      expect(snapshots.map((s) => s.id)).toContain('snap_ids_1');
      expect(snapshots.map((s) => s.id)).toContain('snap_ids_3');
    });

    it('should return empty array for empty IDs array', async () => {
      const snapshots = await repository.findByIds([]);

      expect(snapshots).toEqual([]);
    });

    it('should return only found snapshots for partial matches', async () => {
      const snapshots = await repository.findByIds([
        'snap_ids_1',
        'non_existent',
      ]);

      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].id).toBe('snap_ids_1');
    });

    it('should order by created_at DESC', async () => {
      // Ensure different timestamps
      await new Promise((resolve) => setTimeout(resolve, 1100));
      await repository.create({
        id: 'snap_ids_4',
        entity_id: 'contact_4',
        entity_type: 'Contact',
        snapshot_data: { name: 'Latest' },
      });

      const snapshots = await repository.findByIds([
        'snap_ids_1',
        'snap_ids_2',
        'snap_ids_4',
      ]);

      expect(snapshots[0].id).toBe('snap_ids_4'); // Most recent first
    });
  });

  describe('find (with filters)', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_filter_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 1' },
          snapshot_reason: 'pre_merge',
          merge_history_id: 'merge_1',
        },
        {
          id: 'snap_filter_2',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 1 Update' },
          snapshot_reason: 'pre_update',
        },
        {
          id: 'snap_filter_3',
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 2' },
          snapshot_reason: 'manual',
        },
        {
          id: 'snap_filter_4',
          entity_id: 'company_1',
          entity_type: 'Company',
          snapshot_data: { name: 'Company 1' },
          snapshot_reason: 'pre_merge',
          merge_history_id: 'merge_1',
        },
      ]);
    });

    it('should find all snapshots without filters', async () => {
      const snapshots = await repository.find();

      expect(snapshots.length).toBeGreaterThanOrEqual(4);
    });

    it('should filter by entity_id', async () => {
      const snapshots = await repository.find({ entity_id: 'contact_1' });

      expect(snapshots).toHaveLength(2);
      expect(snapshots.every((s) => s.entity_id === 'contact_1')).toBe(true);
    });

    it('should filter by entity_type', async () => {
      const snapshots = await repository.find({ entity_type: 'Company' });

      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].entity_type).toBe('Company');
    });

    it('should filter by snapshot_reason', async () => {
      const snapshots = await repository.find({ snapshot_reason: 'pre_merge' });

      expect(snapshots).toHaveLength(2);
      expect(snapshots.every((s) => s.snapshot_reason === 'pre_merge')).toBe(
        true
      );
    });

    it('should filter by merge_history_id', async () => {
      const snapshots = await repository.find({ merge_history_id: 'merge_1' });

      expect(snapshots).toHaveLength(2);
      expect(snapshots.every((s) => s.merge_history_id === 'merge_1')).toBe(
        true
      );
    });

    it('should combine multiple filters', async () => {
      const filter: ContactSnapshotFilter = {
        entity_type: 'Contact',
        snapshot_reason: 'pre_merge',
      };

      const snapshots = await repository.find(filter);

      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].id).toBe('snap_filter_1');
    });

    it('should order by created_at DESC', async () => {
      const snapshots = await repository.find({ entity_id: 'contact_1' });

      // Verify ordering (most recent first)
      const timestamps = snapshots.map((s) => new Date(s.created_at).getTime());
      for (let i = 1; i < timestamps.length; i++) {
        expect(timestamps[i - 1]).toBeGreaterThanOrEqual(timestamps[i]);
      }
    });
  });

  describe('findByEntity', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_entity_1',
          entity_id: 'contact_x',
          entity_type: 'Contact',
          snapshot_data: { name: 'First' },
        },
        {
          id: 'snap_entity_2',
          entity_id: 'contact_x',
          entity_type: 'Contact',
          snapshot_data: { name: 'Second' },
        },
      ]);
    });

    it('should find all snapshots for entity', async () => {
      const snapshots = await repository.findByEntity('contact_x');

      expect(snapshots).toHaveLength(2);
      expect(snapshots.every((s) => s.entity_id === 'contact_x')).toBe(true);
    });

    it('should return empty array for entity with no snapshots', async () => {
      const snapshots = await repository.findByEntity('non_existent');

      expect(snapshots).toEqual([]);
    });
  });

  describe('findByMergeHistory', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_merge_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 1' },
          merge_history_id: 'merge_x',
        },
        {
          id: 'snap_merge_2',
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Contact 2' },
          merge_history_id: 'merge_x',
        },
      ]);
    });

    it('should find all snapshots for merge history', async () => {
      const snapshots = await repository.findByMergeHistory('merge_x');

      expect(snapshots).toHaveLength(2);
      expect(snapshots.every((s) => s.merge_history_id === 'merge_x')).toBe(
        true
      );
    });

    it('should return empty array for merge with no snapshots', async () => {
      const snapshots = await repository.findByMergeHistory('non_existent');

      expect(snapshots).toEqual([]);
    });
  });

  describe('findLatestForEntity', () => {
    beforeEach(async () => {
      // Create snapshots with staggered timestamps
      await repository.create({
        id: 'snap_latest_1',
        entity_id: 'contact_latest',
        entity_type: 'Contact',
        snapshot_data: { version: 1 },
      });

      await new Promise((resolve) => setTimeout(resolve, 1100));

      await repository.create({
        id: 'snap_latest_2',
        entity_id: 'contact_latest',
        entity_type: 'Contact',
        snapshot_data: { version: 2 },
      });

      await new Promise((resolve) => setTimeout(resolve, 1100));

      await repository.create({
        id: 'snap_latest_3',
        entity_id: 'contact_latest',
        entity_type: 'Contact',
        snapshot_data: { version: 3 },
      });
    });

    it('should return most recent snapshot for entity', async () => {
      const snapshot = await repository.findLatestForEntity('contact_latest');

      expect(snapshot).not.toBeNull();
      expect(snapshot!.id).toBe('snap_latest_3');
      expect(snapshot!.snapshot_data.version).toBe(3);
    });

    it('should return null for entity with no snapshots', async () => {
      const snapshot = await repository.findLatestForEntity('non_existent');

      expect(snapshot).toBeNull();
    });

    it('should exclude expired snapshots', async () => {
      // Create expired snapshot
      await repository.create({
        id: 'snap_expired',
        entity_id: 'contact_expired',
        entity_type: 'Contact',
        snapshot_data: { version: 1 },
        expires_at: '2020-01-01 00:00:00', // Past date
      });

      const snapshot = await repository.findLatestForEntity('contact_expired');

      expect(snapshot).toBeNull();
    });
  });

  describe('findRestorable', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_restore_1',
          entity_id: 'contact_restore',
          entity_type: 'Contact',
          snapshot_data: { version: 1 },
          expires_at: null, // Never expires
        },
        {
          id: 'snap_restore_2',
          entity_id: 'contact_restore',
          entity_type: 'Contact',
          snapshot_data: { version: 2 },
          expires_at: '2030-01-01 00:00:00', // Future date
        },
        {
          id: 'snap_restore_3',
          entity_id: 'contact_restore',
          entity_type: 'Contact',
          snapshot_data: { version: 3 },
          expires_at: '2020-01-01 00:00:00', // Past date (expired)
        },
      ]);
    });

    it('should return only non-expired snapshots', async () => {
      const snapshots = await repository.findRestorable('contact_restore');

      expect(snapshots).toHaveLength(2);
      expect(snapshots.map((s) => s.id)).toContain('snap_restore_1');
      expect(snapshots.map((s) => s.id)).toContain('snap_restore_2');
      expect(snapshots.map((s) => s.id)).not.toContain('snap_restore_3');
    });
  });

  describe('date range filtering', () => {
    beforeEach(async () => {
      // Create snapshots at specific timestamps (manually insert for precise dates)
      db.prepare(
        `
        INSERT INTO contact_snapshots (id, entity_id, entity_type, snapshot_data, created_at)
        VALUES (?, ?, ?, ?, ?)
      `
      ).run(
        'snap_date_1',
        'contact_1',
        'Contact',
        JSON.stringify({ name: 'Old' }),
        '2025-01-01 00:00:00'
      );

      db.prepare(
        `
        INSERT INTO contact_snapshots (id, entity_id, entity_type, snapshot_data, created_at)
        VALUES (?, ?, ?, ?, ?)
      `
      ).run(
        'snap_date_2',
        'contact_2',
        'Contact',
        JSON.stringify({ name: 'Recent' }),
        '2025-11-15 00:00:00'
      );

      db.prepare(
        `
        INSERT INTO contact_snapshots (id, entity_id, entity_type, snapshot_data, created_at)
        VALUES (?, ?, ?, ?, ?)
      `
      ).run(
        'snap_date_3',
        'contact_3',
        'Contact',
        JSON.stringify({ name: 'Latest' }),
        '2025-11-20 00:00:00'
      );
    });

    it('should filter by date_from', async () => {
      const snapshots = await repository.find({
        date_from: '2025-11-10 00:00:00',
      });

      expect(snapshots.length).toBeGreaterThanOrEqual(2);
      expect(
        snapshots.every((s) => s.created_at >= '2025-11-10 00:00:00')
      ).toBe(true);
    });

    it('should filter by date_to', async () => {
      const snapshots = await repository.find({
        date_to: '2025-11-16 00:00:00',
      });

      expect(snapshots.map((s) => s.id)).toContain('snap_date_1');
      expect(snapshots.map((s) => s.id)).toContain('snap_date_2');
      expect(
        snapshots.every((s) => s.created_at <= '2025-11-16 00:00:00')
      ).toBe(true);
    });

    it('should filter by date range', async () => {
      const snapshots = await repository.find({
        date_from: '2025-11-14 00:00:00',
        date_to: '2025-11-16 00:00:00',
      });

      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].id).toBe('snap_date_2');
    });
  });

  describe('expired snapshots', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_exp_1',
          entity_id: 'contact_1',
          entity_type: 'Contact',
          snapshot_data: { name: 'Expired 1' },
          expires_at: '2020-01-01 00:00:00',
        },
        {
          id: 'snap_exp_2',
          entity_id: 'contact_2',
          entity_type: 'Contact',
          snapshot_data: { name: 'Expired 2' },
          expires_at: '2020-06-01 00:00:00',
        },
        {
          id: 'snap_exp_3',
          entity_id: 'contact_3',
          entity_type: 'Contact',
          snapshot_data: { name: 'Valid' },
          expires_at: '2030-01-01 00:00:00',
        },
        {
          id: 'snap_exp_4',
          entity_id: 'contact_4',
          entity_type: 'Contact',
          snapshot_data: { name: 'Never Expires' },
          expires_at: null,
        },
      ]);
    });

    it('should exclude expired snapshots by default', async () => {
      const snapshots = await repository.find();

      expect(snapshots.map((s) => s.id)).toContain('snap_exp_3');
      expect(snapshots.map((s) => s.id)).toContain('snap_exp_4');
      expect(snapshots.map((s) => s.id)).not.toContain('snap_exp_1');
      expect(snapshots.map((s) => s.id)).not.toContain('snap_exp_2');
    });

    it('should include expired when include_expired is true', async () => {
      const snapshots = await repository.find({ include_expired: true });

      expect(snapshots.length).toBeGreaterThanOrEqual(4);
      expect(snapshots.map((s) => s.id)).toContain('snap_exp_1');
      expect(snapshots.map((s) => s.id)).toContain('snap_exp_2');
    });

    it('should count expired snapshots', async () => {
      const count = await repository.countExpired();

      expect(count).toBe(2);
    });

    it('should delete expired snapshots', async () => {
      const deleted = await repository.deleteExpired();

      expect(deleted).toBe(2);

      const remaining = await repository.find({ include_expired: true });
      expect(remaining.map((s) => s.id)).not.toContain('snap_exp_1');
      expect(remaining.map((s) => s.id)).not.toContain('snap_exp_2');
      expect(remaining.map((s) => s.id)).toContain('snap_exp_3');
      expect(remaining.map((s) => s.id)).toContain('snap_exp_4');
    });
  });

  describe('setExpiration', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'snap_expiry_1',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: { name: 'Test' },
      });
    });

    it('should set expiration with default 90 days', async () => {
      const updated = await repository.setExpiration('snap_expiry_1');

      expect(updated.expires_at).not.toBeNull();
      // Verify it's approximately 90 days in future
      const expiryDate = new Date(updated.expires_at!);
      const now = new Date();
      const daysDiff = Math.round(
        (expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );
      expect(daysDiff).toBeGreaterThanOrEqual(89);
      expect(daysDiff).toBeLessThanOrEqual(91);
    });

    it('should set expiration with custom days', async () => {
      const updated = await repository.setExpiration('snap_expiry_1', 30);

      expect(updated.expires_at).not.toBeNull();
      const expiryDate = new Date(updated.expires_at!);
      const now = new Date();
      const daysDiff = Math.round(
        (expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );
      expect(daysDiff).toBeGreaterThanOrEqual(29);
      expect(daysDiff).toBeLessThanOrEqual(31);
    });
  });

  describe('update', () => {
    it('should throw error - snapshots are immutable', async () => {
      await repository.create({
        id: 'snap_immutable',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: { name: 'Original' },
      });

      await expect(
        repository.update('snap_immutable', {} as never)
      ).rejects.toThrow(
        'Contact snapshots are immutable and cannot be updated'
      );
    });
  });

  describe('delete', () => {
    beforeEach(async () => {
      await repository.create({
        id: 'snap_delete_1',
        entity_id: 'contact_1',
        entity_type: 'Contact',
        snapshot_data: { name: 'To Delete' },
      });
    });

    it('should delete snapshot by ID', async () => {
      const deleted = await repository.delete('snap_delete_1');

      expect(deleted).toBe(true);

      const snapshot = await repository.findById('snap_delete_1');
      expect(snapshot).toBeNull();
    });

    it('should return false for non-existent snapshot', async () => {
      const deleted = await repository.delete('non_existent');

      expect(deleted).toBe(false);
    });
  });

  describe('deleteByEntity', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_entity_del_1',
          entity_id: 'contact_delete',
          entity_type: 'Contact',
          snapshot_data: { version: 1 },
        },
        {
          id: 'snap_entity_del_2',
          entity_id: 'contact_delete',
          entity_type: 'Contact',
          snapshot_data: { version: 2 },
        },
        {
          id: 'snap_entity_del_3',
          entity_id: 'contact_keep',
          entity_type: 'Contact',
          snapshot_data: { version: 1 },
        },
      ]);
    });

    it('should delete all snapshots for entity', async () => {
      const deleted = await repository.deleteByEntity('contact_delete');

      expect(deleted).toBe(2);

      const remaining = await repository.findByEntity('contact_delete');
      expect(remaining).toEqual([]);

      const kept = await repository.findByEntity('contact_keep');
      expect(kept).toHaveLength(1);
    });

    it('should return 0 for entity with no snapshots', async () => {
      const deleted = await repository.deleteByEntity('non_existent');

      expect(deleted).toBe(0);
    });
  });

  describe('countByEntity', () => {
    beforeEach(async () => {
      await repository.createMany([
        {
          id: 'snap_count_1',
          entity_id: 'contact_count',
          entity_type: 'Contact',
          snapshot_data: { version: 1 },
        },
        {
          id: 'snap_count_2',
          entity_id: 'contact_count',
          entity_type: 'Contact',
          snapshot_data: { version: 2 },
        },
        {
          id: 'snap_count_3',
          entity_id: 'contact_count',
          entity_type: 'Contact',
          snapshot_data: { version: 3 },
          expires_at: '2020-01-01 00:00:00', // Expired
        },
      ]);
    });

    it('should count non-expired snapshots for entity', async () => {
      const count = await repository.countByEntity('contact_count');

      expect(count).toBe(2); // Excludes expired
    });

    it('should return 0 for entity with no snapshots', async () => {
      const count = await repository.countByEntity('non_existent');

      expect(count).toBe(0);
    });
  });
});
