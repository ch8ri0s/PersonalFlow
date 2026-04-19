// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { ChangeQueueRepository } from '../../../src/plugins/apple-contacts/repositories/ChangeQueueRepository';
import type { DetectedChange } from '../../../src/types/sync';

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('ChangeQueueRepository', () => {
  let db: Database.Database;
  let repo: ChangeQueueRepository;

  beforeEach(() => {
    db = new Database(':memory:');

    // Create required parent tables
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        name TEXT,
        type TEXT,
        is_current INTEGER DEFAULT 1
      )
    `);

    db.exec(`
      CREATE TABLE apple_sync_state (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        apple_identifier TEXT UNIQUE NOT NULL,
        change_token TEXT,
        last_synced DATETIME NOT NULL,
        sync_status TEXT,
        sync_direction TEXT,
        conflict_data TEXT,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db.exec(`
      CREATE TABLE detected_changes (
        id TEXT PRIMARY KEY,
        sync_state_id TEXT NOT NULL,
        contact_id TEXT,
        change_type TEXT NOT NULL CHECK(change_type IN ('field_update','company_change','new_fields','deleted')),
        field_diffs TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','ignored','applied')),
        detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME,
        FOREIGN KEY (sync_state_id) REFERENCES apple_sync_state(id) ON DELETE CASCADE,
        FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    db.exec(
      `CREATE INDEX idx_detected_changes_status ON detected_changes(status)`
    );
    db.exec(
      `CREATE INDEX idx_detected_changes_contact ON detected_changes(contact_id)`
    );

    // Insert test data
    db.prepare(`INSERT INTO entities (id, name, type) VALUES (?, ?, ?)`).run(
      'entity-1',
      'John Doe',
      'Person'
    );
    db.prepare(`INSERT INTO entities (id, name, type) VALUES (?, ?, ?)`).run(
      'entity-2',
      'Jane Smith',
      'Person'
    );

    db.prepare(
      `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'sync-1',
      'entity-1',
      'apple-1',
      new Date().toISOString(),
      'synced',
      'from_apple',
      '{}'
    );

    // Create the DB wrapper that matches DatabaseService interface
    const dbService = {
      prepare: (sql: string) => db.prepare(sql),
    } as any;

    repo = new ChangeQueueRepository(dbService);
  });

  afterEach(() => {
    db.close();
  });

  const createTestChange = (
    overrides: Partial<DetectedChange> = {}
  ): DetectedChange => ({
    id: 'change-1',
    sync_state_id: 'sync-1',
    contact_id: 'entity-1',
    contact_name: 'John Doe',
    change_type: 'field_update',
    field_diffs: [
      {
        field_name: 'family_name',
        old_value: 'Doe',
        new_value: 'Smith',
        is_company_change: false,
      },
    ],
    status: 'pending',
    detected_at: new Date().toISOString(),
    ...overrides,
  });

  describe('save', () => {
    it('should save a detected change', async () => {
      const change = createTestChange();
      await repo.save(change);

      const row = db
        .prepare('SELECT * FROM detected_changes WHERE id = ?')
        .get('change-1') as any;
      expect(row).toBeTruthy();
      expect(row.id).toBe('change-1');
      expect(row.sync_state_id).toBe('sync-1');
      expect(row.contact_id).toBe('entity-1');
      expect(row.change_type).toBe('field_update');
      expect(row.status).toBe('pending');

      const diffs = JSON.parse(row.field_diffs);
      expect(diffs).toHaveLength(1);
      expect(diffs[0].field_name).toBe('family_name');
    });

    it('should replace existing change on save', async () => {
      const change = createTestChange();
      await repo.save(change);

      const updated = createTestChange({ status: 'accepted' });
      await repo.save(updated);

      const rows = db
        .prepare('SELECT * FROM detected_changes WHERE id = ?')
        .all('change-1');
      expect(rows).toHaveLength(1);
      expect((rows[0] as any).status).toBe('accepted');
    });
  });

  describe('findById', () => {
    it('should return a change by ID with contact name', async () => {
      await repo.save(createTestChange({ id: 'change-1' }));

      const result = await repo.findById('change-1');

      expect(result).toBeTruthy();
      expect(result!.id).toBe('change-1');
      expect(result!.contact_name).toBe('John Doe');
      expect(result!.change_type).toBe('field_update');
      expect(result!.field_diffs).toHaveLength(1);
    });

    it('should return null for non-existent ID', async () => {
      const result = await repo.findById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('findPending', () => {
    it('should return only pending changes', async () => {
      await repo.save(createTestChange({ id: 'c1', status: 'pending' }));
      await repo.save(createTestChange({ id: 'c2', status: 'accepted' }));
      await repo.save(createTestChange({ id: 'c3', status: 'pending' }));

      const pending = await repo.findPending();
      expect(pending).toHaveLength(2);
      expect(pending.every((c) => c.status === 'pending')).toBe(true);
    });

    it('should return empty array when no pending changes', async () => {
      const pending = await repo.findPending();
      expect(pending).toHaveLength(0);
    });
  });

  describe('findByContactId', () => {
    it('should return changes for a specific contact', async () => {
      await repo.save(createTestChange({ id: 'c1', contact_id: 'entity-1' }));
      await repo.save(
        createTestChange({
          id: 'c2',
          contact_id: 'entity-2',
          sync_state_id: 'sync-1',
        })
      );
      await repo.save(createTestChange({ id: 'c3', contact_id: 'entity-1' }));

      const changes = await repo.findByContactId('entity-1');
      expect(changes).toHaveLength(2);
      expect(changes.every((c) => c.contact_id === 'entity-1')).toBe(true);
    });
  });

  describe('updateStatus', () => {
    it('should update status and set resolved_at', async () => {
      await repo.save(createTestChange());
      await repo.updateStatus('change-1', 'accepted');

      const row = db
        .prepare('SELECT * FROM detected_changes WHERE id = ?')
        .get('change-1') as any;
      expect(row.status).toBe('accepted');
      expect(row.resolved_at).toBeTruthy();
    });

    it('should not set resolved_at for pending status', async () => {
      await repo.save(createTestChange({ status: 'accepted' }));
      await repo.updateStatus('change-1', 'pending');

      const row = db
        .prepare('SELECT * FROM detected_changes WHERE id = ?')
        .get('change-1') as any;
      expect(row.status).toBe('pending');
      expect(row.resolved_at).toBeNull();
    });
  });

  describe('getStats', () => {
    it('should return correct counts by status', async () => {
      await repo.save(createTestChange({ id: 'c1', status: 'pending' }));
      await repo.save(createTestChange({ id: 'c2', status: 'pending' }));
      await repo.save(createTestChange({ id: 'c3', status: 'accepted' }));
      await repo.save(createTestChange({ id: 'c4', status: 'ignored' }));

      const stats = await repo.getStats();
      expect(stats).toEqual({
        pending: 2,
        accepted: 1,
        ignored: 1,
        applied: 0,
      });
    });

    it('should return zeros when no changes exist', async () => {
      const stats = await repo.getStats();
      expect(stats).toEqual({
        pending: 0,
        accepted: 0,
        ignored: 0,
        applied: 0,
      });
    });
  });

  describe('deleteByContactId', () => {
    it('should delete all changes for a contact', async () => {
      await repo.save(createTestChange({ id: 'c1', contact_id: 'entity-1' }));
      await repo.save(createTestChange({ id: 'c2', contact_id: 'entity-1' }));
      await repo.save(
        createTestChange({
          id: 'c3',
          contact_id: 'entity-2',
          sync_state_id: 'sync-1',
        })
      );

      await repo.deleteByContactId('entity-1');

      const remaining = db.prepare('SELECT * FROM detected_changes').all();
      expect(remaining).toHaveLength(1);
      expect((remaining[0] as any).contact_id).toBe('entity-2');
    });
  });
});
