// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Full Write-Back Cycle (Story 9.3)
 *
 * Exercises the end-to-end path:
 *   1. WriteBackQueueService.enqueue()  — field change queued
 *   2. AppleContactsSyncService.processWriteBackQueue()  — queue processed
 *   3. Entry transitions pending → completed
 *   4. MacContactsBridge.update() called with the correct field values
 *
 * All external dependencies (MacContactsBridge, EntityService,
 * AppleSyncStateRepository, WriteBackQueueRepository) are mocked to keep the
 * test fast and deterministic.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WriteBackQueueService } from '../../../../src/plugins/apple-contacts/services/WriteBackQueueService';
import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type {
  WriteBackQueueRepository,
  WriteBackEntry,
} from '../../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';
import type { AppleSyncStateRepository } from '../../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import type { SyncState } from '../../../../src/types/sync';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CONTACT_ID = 'a0000000-0000-4000-a000-000000000001';
const APPLE_ID = 'APPLE-WB-CYCLE-1';
const SYNC_STATE_ID = 'a0000000-0000-4000-a000-000000000010';
const ENTRY_UUID = 'a0000000-0000-4000-a000-000000000020';

// ---------------------------------------------------------------------------
// Mocks — external modules
// ---------------------------------------------------------------------------

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('crypto', () => ({
  randomUUID: vi.fn(() => ENTRY_UUID),
}));

// MacContactsBridge — the mock we assert against
const mockBridge = {
  getById: vi.fn(),
  update: vi.fn(),
  getStatus: vi.fn().mockResolvedValue({ authorized: true }),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: () => mockBridge,
    },
  })
);

// PlatformChecker — always macOS
vi.mock('../../../../src/utils/PlatformChecker', () => ({
  PlatformChecker: class {
    isDarwin() {
      return true;
    }
  },
}));

// AppleSyncStateRepository — used internally by AppleContactsSyncService constructor
const mockInternalSyncStateRepo = {
  findByContactId: vi.fn(),
  findByAppleId: vi.fn(),
  findById: vi.fn(),
  findAll: vi.fn(),
  findPendingConflicts: vi.fn(),
  save: vi.fn(),
  updateStatus: vi.fn(),
  delete: vi.fn(),
  deleteByContactId: vi.fn(),
  getStats: vi.fn(),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository',
  () => ({
    AppleSyncStateRepository: class {
      findByContactId = mockInternalSyncStateRepo.findByContactId;
      findByAppleId = mockInternalSyncStateRepo.findByAppleId;
      findById = mockInternalSyncStateRepo.findById;
      findAll = mockInternalSyncStateRepo.findAll;
      findPendingConflicts = mockInternalSyncStateRepo.findPendingConflicts;
      save = mockInternalSyncStateRepo.save;
      updateStatus = mockInternalSyncStateRepo.updateStatus;
      delete = mockInternalSyncStateRepo.delete;
      deleteByContactId = mockInternalSyncStateRepo.deleteByContactId;
      getStats = mockInternalSyncStateRepo.getStats;
    },
  })
);

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

function makeSyncState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    id: SYNC_STATE_ID,
    contact_id: CONTACT_ID,
    apple_identifier: APPLE_ID,
    change_token: null,
    last_synced: new Date('2026-03-01T00:00:00Z'),
    sync_status: 'synced',
    sync_direction: 'from_apple',
    conflict_data: null,
    metadata: {},
    ...overrides,
  };
}

function createMockDb(): any {
  return {
    prepare: vi.fn().mockReturnValue({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn().mockReturnValue([]),
    }),
  };
}

function createMockEntityService(): any {
  return {
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn().mockResolvedValue({ success: true }),
    createEntity: vi.fn(),
    updateEntity: vi.fn(),
    getEntity: vi.fn(),
  };
}

function createMockRelationshipService(): any {
  return { create: vi.fn(), createRelation: vi.fn() };
}

function createMockSearchService(): any {
  return { search: vi.fn(), searchByName: vi.fn() };
}

function createMockTransactionManager(): any {
  return {
    runInTransaction: vi.fn().mockImplementation(async (fn: any) => fn()),
    executeWithRetry: vi.fn().mockImplementation(async (fn: any) => fn()),
  };
}

/**
 * In-memory write-back queue that tracks status transitions.
 * This lets us verify the full pending -> processing -> completed lifecycle.
 */
function createTrackingWriteBackRepo(): WriteBackQueueRepository & {
  _entries: Map<string, WriteBackEntry>;
} {
  const entries = new Map<string, WriteBackEntry>();

  return {
    _entries: entries,

    enqueue: vi.fn(async (entry: WriteBackEntry) => {
      entries.set(entry.id, { ...entry });
    }),

    dequeue: vi.fn(async (batchSize: number) => {
      const pending: WriteBackEntry[] = [];
      for (const entry of entries.values()) {
        if (entry.status === 'pending' && pending.length < batchSize) {
          entry.status = 'processing';
          pending.push({ ...entry });
        }
      }
      return pending;
    }),

    markCompleted: vi.fn(async (id: string) => {
      const entry = entries.get(id);
      if (entry) {
        entry.status = 'completed';
        entry.processed_at = new Date().toISOString();
      }
    }),

    markFailed: vi.fn(async (id: string, errorMessage: string) => {
      const entry = entries.get(id);
      if (entry) {
        entry.status = 'failed';
        entry.error_message = errorMessage;
      }
    }),

    getQueueStats: vi.fn(async () => {
      let pending = 0;
      let processing = 0;
      let completed = 0;
      let failed = 0;
      for (const entry of entries.values()) {
        if (entry.status === 'pending') pending++;
        else if (entry.status === 'processing') processing++;
        else if (entry.status === 'completed') completed++;
        else if (entry.status === 'failed') failed++;
      }
      return { pending, processing, completed, failed, total: entries.size };
    }),

    retryFailed: vi.fn(async () => 0),
    findByContactId: vi.fn(async () => []),
  } as unknown as WriteBackQueueRepository & {
    _entries: Map<string, WriteBackEntry>;
  };
}

function createMockQueueSyncStateRepo(): AppleSyncStateRepository {
  return {
    findByContactId: vi.fn().mockResolvedValue(makeSyncState()),
    findByAppleId: vi.fn(),
    findById: vi.fn(),
    findAll: vi.fn(),
    findPendingConflicts: vi.fn(),
    save: vi.fn(),
    updateStatus: vi.fn(),
    delete: vi.fn(),
    deleteByContactId: vi.fn(),
    getStats: vi.fn(),
  } as unknown as AppleSyncStateRepository;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Write-Back Full Cycle Integration (Story 9.3)', () => {
  let writeBackQueueService: WriteBackQueueService;
  let syncService: AppleContactsSyncService;
  let trackingRepo: ReturnType<typeof createTrackingWriteBackRepo>;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let queueSyncStateRepo: AppleSyncStateRepository;

  beforeEach(() => {
    vi.clearAllMocks();

    trackingRepo = createTrackingWriteBackRepo();
    queueSyncStateRepo = createMockQueueSyncStateRepo();
    mockEntityService = createMockEntityService();

    // WriteBackQueueService uses the tracking repo + sync state repo for enqueue lookups
    writeBackQueueService = new WriteBackQueueService(
      trackingRepo as unknown as WriteBackQueueRepository,
      queueSyncStateRepo
    );

    // AppleContactsSyncService processes the queue
    syncService = new AppleContactsSyncService(
      createMockDb(),
      mockEntityService,
      createMockRelationshipService(),
      createMockSearchService(),
      createMockTransactionManager()
    );
    syncService.setWriteBackRepo(
      trackingRepo as unknown as WriteBackQueueRepository
    );
    // Grant write-back consent: the gate is now re-checked inside the service
    // (fail-closed without a settings service). These cycle tests exercise
    // the queue mechanics; the gate's refusal paths have their own coverage
    // in tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts.
    syncService.setSettingsService({
      getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
    } as any);
  });

  // -----------------------------------------------------------------------
  // Happy path: single field change
  // -----------------------------------------------------------------------

  it('should complete the full cycle: enqueue -> process -> completed with bridge.update()', async () => {
    // Step 1: Enqueue a field change
    const entryId = await writeBackQueueService.enqueue(
      CONTACT_ID,
      'first_name',
      'John',
      'Jonathan'
    );
    expect(entryId).toBe(ENTRY_UUID);

    // Verify the entry is pending
    const statsBeforeProcess = await trackingRepo.getQueueStats();
    expect(statsBeforeProcess.pending).toBe(1);

    // Step 2: Set up mocks for syncContactToApple (called by processWriteBackQueue)
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: {
        id: CONTACT_ID,
        properties: { first_name: 'Jonathan', last_name: 'Doe' },
      },
    });

    mockInternalSyncStateRepo.findByContactId.mockResolvedValue(
      makeSyncState()
    );

    mockBridge.getById.mockResolvedValue({
      id: APPLE_ID,
      first_name: 'John',
      last_name: 'Doe',
    });
    mockBridge.update.mockResolvedValue({
      id: APPLE_ID,
      first_name: 'Jonathan',
    });

    // Step 3: Process the queue
    const processResult = await syncService.processWriteBackQueue();

    expect(processResult.success).toBe(true);
    expect(processResult.data).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
    });

    // Step 4: Verify entry moved to completed
    const entry = trackingRepo._entries.get(ENTRY_UUID);
    expect(entry).toBeDefined();
    expect(entry!.status).toBe('completed');
    expect(entry!.processed_at).toBeTruthy();

    // Step 5: Verify MacContactsBridge.update() was called with correct fields
    expect(mockBridge.update).toHaveBeenCalledWith(
      APPLE_ID,
      expect.objectContaining({ first_name: 'Jonathan' })
    );
  });

  // -----------------------------------------------------------------------
  // Multiple field changes
  // -----------------------------------------------------------------------

  it('should process multiple enqueued changes in one batch', async () => {
    // Enqueue two changes for the same contact
    // Second enqueue needs a different UUID
    const { randomUUID } = await import('crypto');
    vi.mocked(randomUUID)
      .mockReturnValueOnce('a0000000-0000-4000-a000-000000000021' as any)
      .mockReturnValueOnce('a0000000-0000-4000-a000-000000000022' as any);

    await writeBackQueueService.enqueue(
      CONTACT_ID,
      'first_name',
      'John',
      'Jonathan'
    );
    await writeBackQueueService.enqueue(
      CONTACT_ID,
      'last_name',
      'Doe',
      'Smith'
    );

    const stats = await trackingRepo.getQueueStats();
    expect(stats.pending).toBe(2);

    // Set up mocks for processing
    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: {
        id: CONTACT_ID,
        properties: { first_name: 'Jonathan', last_name: 'Smith' },
      },
    });

    mockInternalSyncStateRepo.findByContactId.mockResolvedValue(
      makeSyncState()
    );

    mockBridge.getById.mockResolvedValue({
      id: APPLE_ID,
      first_name: 'John',
      last_name: 'Doe',
    });
    mockBridge.update.mockResolvedValue({ id: APPLE_ID });

    const processResult = await syncService.processWriteBackQueue();

    expect(processResult.success).toBe(true);
    expect(processResult.data!.processed).toBe(2);
    expect(processResult.data!.succeeded).toBe(2);
    expect(processResult.data!.failed).toBe(0);

    // Both entries completed
    for (const entry of trackingRepo._entries.values()) {
      expect(entry.status).toBe('completed');
    }
  });

  // -----------------------------------------------------------------------
  // Failure path: entry moves to failed
  // -----------------------------------------------------------------------

  it('should mark entry as failed when syncContactToApple fails', async () => {
    const entryId = await writeBackQueueService.enqueue(
      CONTACT_ID,
      'first_name',
      'John',
      'Jonathan'
    );

    // Entity not found causes syncContactToApple to return success: false
    mockEntityService.getEntity.mockResolvedValue({
      success: false,
      error: 'Contact not found',
    });

    const processResult = await syncService.processWriteBackQueue();

    expect(processResult.success).toBe(true);
    expect(processResult.data!.processed).toBe(1);
    expect(processResult.data!.succeeded).toBe(0);
    expect(processResult.data!.failed).toBe(1);

    const entry = trackingRepo._entries.get(entryId);
    expect(entry!.status).toBe('failed');
    expect(entry!.error_message).toBeTruthy();
  });

  // -----------------------------------------------------------------------
  // Empty queue
  // -----------------------------------------------------------------------

  it('should handle empty queue gracefully', async () => {
    const processResult = await syncService.processWriteBackQueue();

    expect(processResult.success).toBe(true);
    expect(processResult.data).toEqual({
      processed: 0,
      succeeded: 0,
      failed: 0,
    });

    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // Enqueue validation
  // -----------------------------------------------------------------------

  it('should reject enqueue when contact has no sync state', async () => {
    vi.mocked(queueSyncStateRepo.findByContactId).mockResolvedValue(null);

    await expect(
      writeBackQueueService.enqueue(
        'a0000000-0000-4000-a000-000000000099',
        'first_name',
        'A',
        'B'
      )
    ).rejects.toThrow('No sync state found');
  });

  // -----------------------------------------------------------------------
  // Bridge receives correct apple_identifier
  // -----------------------------------------------------------------------

  it('should call bridge.update with the apple_identifier from sync state', async () => {
    const customAppleId = 'APPLE-CUSTOM-789';
    vi.mocked(queueSyncStateRepo.findByContactId).mockResolvedValue(
      makeSyncState({ apple_identifier: customAppleId })
    );

    await writeBackQueueService.enqueue(
      CONTACT_ID,
      'company',
      'OldCorp',
      'NewCorp'
    );

    mockEntityService.getEntity.mockResolvedValue({
      success: true,
      data: {
        id: CONTACT_ID,
        properties: { first_name: 'John', company: 'NewCorp' },
      },
    });

    mockInternalSyncStateRepo.findByContactId.mockResolvedValue(
      makeSyncState({ apple_identifier: customAppleId })
    );

    mockBridge.getById.mockResolvedValue({
      id: customAppleId,
      first_name: 'John',
      organization: 'OldCorp',
    });
    mockBridge.update.mockResolvedValue({ id: customAppleId });

    await syncService.processWriteBackQueue();

    expect(mockBridge.update).toHaveBeenCalledWith(
      customAppleId,
      expect.objectContaining({ organization: 'NewCorp' })
    );
  });

  // -----------------------------------------------------------------------
  // Partial failure: one succeeds, one fails
  // -----------------------------------------------------------------------

  it('should handle mixed success/failure in a batch', async () => {
    const { randomUUID } = await import('crypto');
    vi.mocked(randomUUID)
      .mockReturnValueOnce('a0000000-0000-4000-a000-000000000030' as any)
      .mockReturnValueOnce('a0000000-0000-4000-a000-000000000031' as any);

    // Two different contacts
    const contact2 = 'a0000000-0000-4000-a000-000000000002';

    // First contact has sync state
    vi.mocked(queueSyncStateRepo.findByContactId)
      .mockResolvedValueOnce(makeSyncState())
      .mockResolvedValueOnce(
        makeSyncState({
          contact_id: contact2,
          apple_identifier: 'APPLE-2',
        })
      );

    await writeBackQueueService.enqueue(CONTACT_ID, 'first_name', 'A', 'B');
    await writeBackQueueService.enqueue(contact2, 'first_name', 'C', 'D');

    // First succeeds
    mockEntityService.getEntity
      .mockResolvedValueOnce({
        success: true,
        data: { id: CONTACT_ID, properties: { first_name: 'B' } },
      })
      // Second fails — entity not found
      .mockResolvedValueOnce({
        success: false,
        error: 'Not found',
      });

    mockInternalSyncStateRepo.findByContactId.mockResolvedValue(
      makeSyncState()
    );

    mockBridge.getById.mockResolvedValue({
      id: APPLE_ID,
      first_name: 'A',
    });
    mockBridge.update.mockResolvedValue({ id: APPLE_ID });

    const result = await syncService.processWriteBackQueue();

    expect(result.success).toBe(true);
    expect(result.data!.succeeded).toBe(1);
    expect(result.data!.failed).toBe(1);

    const entry1 = trackingRepo._entries.get(
      'a0000000-0000-4000-a000-000000000030'
    );
    const entry2 = trackingRepo._entries.get(
      'a0000000-0000-4000-a000-000000000031'
    );
    expect(entry1!.status).toBe('completed');
    expect(entry2!.status).toBe('failed');
  });
});
