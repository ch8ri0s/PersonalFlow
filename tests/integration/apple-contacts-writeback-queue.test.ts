// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Write-Back Queue Generation on Contact Update
 *
 * Exercises the path where a contact imported from Apple Contacts is updated
 * in PersonalFLOW, and the change is enqueued for write-back:
 *
 *   1. Import a contact via AppleContactsSyncService.mapAppleContact()
 *   2. Update the contact via EntityService.updateEntity()
 *   3. Enqueue the field change via WriteBackQueueService.enqueue()
 *   4. Verify the write_back_queue table contains a pending entry
 *      with correct contact_id, apple_identifier, field_name, old/new values
 *
 * Uses a real in-memory SQLite database for full repository integration.
 */
import {
  grantedMacContactsConsent,
  makeMacContactsSettingsFake,
} from '../helpers/consent-stub';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import { AppleContactsSyncService } from '../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { WriteBackQueueService } from '../../src/plugins/apple-contacts/services/WriteBackQueueService';
import { WriteBackQueueRepository } from '../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';
import { AppleSyncStateRepository } from '../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { AppleContact } from '../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';

// Mock external dependencies that aren't needed for this flow
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../src/plugins/apple-contacts/native/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: () => ({
      getStatus: vi.fn().mockResolvedValue({ authorized: true }),
      update: vi.fn(),
      getById: vi.fn(),
    }),
  },
}));

vi.mock('../../src/utils/PlatformChecker', () => ({
  PlatformChecker: class {
    isDarwin() {
      return true;
    }
  },
}));

const APPLE_SYNC_STATE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS apple_sync_state (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    apple_identifier TEXT UNIQUE NOT NULL,
    change_token TEXT,
    last_synced DATETIME NOT NULL,
    sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
    sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
    conflict_data JSON,
    metadata JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_sync_state_apple_id ON apple_sync_state(apple_identifier);
  CREATE INDEX IF NOT EXISTS idx_sync_state_contact ON apple_sync_state(contact_id);
`;

const WRITE_BACK_QUEUE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS write_back_queue (
    id TEXT PRIMARY KEY,
    contact_id TEXT NOT NULL,
    apple_identifier TEXT NOT NULL,
    field_name TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    queued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
    retry_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_write_back_queue_status ON write_back_queue(status);
  CREATE INDEX IF NOT EXISTS idx_write_back_queue_contact ON write_back_queue(contact_id);
`;

describe('Write-Back Queue Generation on Contact Update', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: Awaited<ReturnType<typeof createEntityServiceFacade>>;
  let syncService: AppleContactsSyncService;
  let writeBackQueueService: WriteBackQueueService;
  let writeBackRepo: WriteBackQueueRepository;
  let syncStateRepo: AppleSyncStateRepository;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(KG_SCHEMA);
    db.exec(APPLE_SYNC_STATE_SCHEMA);
    db.exec(WRITE_BACK_QUEUE_SCHEMA);

    const baseWrapper = createDatabaseWrapper(db);
    dbService = {
      ...baseWrapper,
      prepare: (sql: string) => db.prepare(sql),
      // WriteBackQueueRepository uses *Transaction() naming
      beginTransaction: baseWrapper.beginTransaction,
      commitTransaction: baseWrapper.commit,
      rollbackTransaction: baseWrapper.rollback,
    };

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    const relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    const searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    const transactionManager = new TransactionManager(dbService);

    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      undefined,
      grantedMacContactsConsent
    );
    // Story 62.4: every gated Apple entrypoint now needs a consent
    // verdict AND a readable seal. An absent settings port is
    // CONSENT_UNAVAILABLE, not "unsealed, therefore allowed", so wire a
    // key-switching fake alongside the granted consent port.
    syncService.setSettingsService(
      makeMacContactsSettingsFake({ defaultValue: true }) as any
    );
    (syncService as any).generateId = () => randomUUID();
    await syncService.initialize();

    syncStateRepo = new AppleSyncStateRepository(dbService);
    writeBackRepo = new WriteBackQueueRepository(dbService);
    writeBackQueueService = new WriteBackQueueService(
      writeBackRepo,
      syncStateRepo
    );
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  const importContact = async (appleContact: AppleContact): Promise<string> => {
    const result = await syncService.mapAppleContact(appleContact);
    expect(result.success).toBe(true);
    return result.data!.id;
  };

  it('should enqueue a pending write-back entry when a synced contact field is updated', async () => {
    // 1. Import contact from Apple
    const contactId = await importContact({
      identifier: 'apple-wb-test-1',
      givenName: 'Marie',
      familyName: 'Dupont',
      organizationName: 'EPFL',
      jobTitle: 'Researcher',
    });

    // 2. Verify sync state was created
    const syncState = await syncStateRepo.findByContactId(contactId);
    expect(syncState).not.toBeNull();
    expect(syncState!.apple_identifier).toBe('apple-wb-test-1');

    // 3. Update the contact in PersonalFLOW
    const updateResult = await entityService.updateEntity(contactId, {
      first_name: 'Marie-Claire',
    });
    expect(updateResult.success).toBe(true);

    // 4. Enqueue the change for write-back
    const entryId = await writeBackQueueService.enqueue(
      contactId,
      'first_name',
      'Marie',
      'Marie-Claire'
    );
    expect(entryId).toBeTruthy();

    // 5. Verify write_back_queue has a pending entry with correct data
    const rows = db
      .prepare('SELECT * FROM write_back_queue WHERE contact_id = ?')
      .all(contactId) as any[];

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      contact_id: contactId,
      apple_identifier: 'apple-wb-test-1',
      field_name: 'first_name',
      old_value: 'Marie',
      new_value: 'Marie-Claire',
      status: 'pending',
      retry_count: 0,
    });
  });

  it('should enqueue multiple field changes for the same contact', async () => {
    const contactId = await importContact({
      identifier: 'apple-wb-test-2',
      givenName: 'Jean',
      familyName: 'Favre',
      organizationName: 'CERN',
      jobTitle: 'Engineer',
    });

    // Update two fields
    await entityService.updateEntity(contactId, {
      first_name: 'Jean-Pierre',
      company: 'CERN Geneva',
    });

    // Enqueue both changes
    await writeBackQueueService.enqueue(
      contactId,
      'first_name',
      'Jean',
      'Jean-Pierre'
    );
    await writeBackQueueService.enqueue(
      contactId,
      'company',
      'CERN',
      'CERN Geneva'
    );

    // Verify both entries queued
    const rows = db
      .prepare(
        'SELECT * FROM write_back_queue WHERE contact_id = ? ORDER BY field_name'
      )
      .all(contactId) as any[];

    expect(rows).toHaveLength(2);
    expect(rows[0].field_name).toBe('company');
    expect(rows[0].new_value).toBe('CERN Geneva');
    expect(rows[1].field_name).toBe('first_name');
    expect(rows[1].new_value).toBe('Jean-Pierre');

    // Verify queue stats
    const stats = await writeBackRepo.getQueueStats();
    expect(stats.pending).toBe(2);
    expect(stats.total).toBe(2);
  });

  it('should reject enqueue for a contact without sync state', async () => {
    // Create a contact directly (not via Apple import)
    const createResult = await entityService.createEntity('Contact', {
      first_name: 'Local',
      last_name: 'Only',
    });
    expect(createResult.success).toBe(true);

    // Enqueue should fail — no apple sync state
    await expect(
      writeBackQueueService.enqueue(
        createResult.data!.id,
        'first_name',
        'Local',
        'Updated'
      )
    ).rejects.toThrow('No sync state found');

    // Verify nothing was queued
    const stats = await writeBackRepo.getQueueStats();
    expect(stats.total).toBe(0);
  });

  it('should preserve apple_identifier across re-imports when enqueueing', async () => {
    // Import contact
    const contactId = await importContact({
      identifier: 'apple-wb-reimport',
      givenName: 'Sophie',
      familyName: 'Martin',
    });

    // Re-import the same contact (simulates sync update)
    const reimportResult = await syncService.mapAppleContact({
      identifier: 'apple-wb-reimport',
      givenName: 'Sophie',
      familyName: 'Martin-Blanc',
    });
    expect(reimportResult.success).toBe(true);
    // Should be the same contact ID (updated, not duplicated)
    expect(reimportResult.data!.id).toBe(contactId);

    // Update in PersonalFLOW
    await entityService.updateEntity(contactId, {
      last_name: 'Martin-Blanc-Favre',
    });

    // Enqueue should still resolve to the same apple_identifier
    const entryId = await writeBackQueueService.enqueue(
      contactId,
      'last_name',
      'Martin-Blanc',
      'Martin-Blanc-Favre'
    );
    expect(entryId).toBeTruthy();

    const row = db
      .prepare('SELECT * FROM write_back_queue WHERE id = ?')
      .get(entryId) as any;
    expect(row.apple_identifier).toBe('apple-wb-reimport');
  });

  it('should support dequeue and status transitions from pending to processing', async () => {
    const contactId = await importContact({
      identifier: 'apple-wb-dequeue',
      givenName: 'Luc',
      familyName: 'Bonvin',
    });

    await writeBackQueueService.enqueue(
      contactId,
      'first_name',
      'Luc',
      'Lucas'
    );

    // Dequeue returns the selected rows (snapshot before status update)
    // and transitions them to 'processing' in the database
    const batch = await writeBackQueueService.dequeue(10);
    expect(batch).toHaveLength(1);
    expect(batch[0].contact_id).toBe(contactId);
    expect(batch[0].apple_identifier).toBe('apple-wb-dequeue');

    // Verify DB reflects processing status after dequeue
    const row = db
      .prepare('SELECT status FROM write_back_queue WHERE contact_id = ?')
      .get(contactId) as any;
    expect(row.status).toBe('processing');

    // Mark completed
    await writeBackQueueService.markCompleted(batch[0].id);
    const completed = db
      .prepare('SELECT status, processed_at FROM write_back_queue WHERE id = ?')
      .get(batch[0].id) as any;
    expect(completed.status).toBe('completed');
    expect(completed.processed_at).toBeTruthy();
  });

  it('should track failed entries with error messages and support retry', async () => {
    const contactId = await importContact({
      identifier: 'apple-wb-fail',
      givenName: 'Pierre',
      familyName: 'Rochat',
    });

    await writeBackQueueService.enqueue(
      contactId,
      'first_name',
      'Pierre',
      'Pietro'
    );

    // Dequeue and fail
    const batch = await writeBackQueueService.dequeue(10);
    await writeBackQueueService.markFailed(
      batch[0].id,
      'Bridge connection refused'
    );

    const failed = db
      .prepare('SELECT * FROM write_back_queue WHERE id = ?')
      .get(batch[0].id) as any;
    expect(failed.status).toBe('failed');
    expect(failed.error_message).toBe('Bridge connection refused');
    expect(failed.retry_count).toBe(1);

    // Retry should reset to pending
    const retried = await writeBackQueueService.retryFailed(3);
    expect(retried).toBe(1);

    const retriedRow = db
      .prepare(
        'SELECT status, error_message FROM write_back_queue WHERE id = ?'
      )
      .get(batch[0].id) as any;
    expect(retriedRow.status).toBe('pending');
    expect(retriedRow.error_message).toBeNull();
  });

  it('should cascade-delete queue entries when contact entity is deleted', async () => {
    const contactId = await importContact({
      identifier: 'apple-wb-cascade',
      givenName: 'Marc',
      familyName: 'Blanc',
    });

    await writeBackQueueService.enqueue(
      contactId,
      'first_name',
      'Marc',
      'Marco'
    );

    // Verify entry exists
    const before = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM write_back_queue WHERE contact_id = ?'
      )
      .get(contactId) as any;
    expect(before.cnt).toBe(1);

    // Delete the contact entity (hard delete to trigger FK cascade)
    db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

    // Queue entry should be cascade-deleted
    const after = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM write_back_queue WHERE contact_id = ?'
      )
      .get(contactId) as any;
    expect(after.cnt).toBe(0);
  });
});
