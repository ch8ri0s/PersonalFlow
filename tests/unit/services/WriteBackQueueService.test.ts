// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WriteBackQueueService } from '../../../src/plugins/apple-contacts/services/WriteBackQueueService';
import type {
  WriteBackQueueRepository,
  WriteBackEntry,
  WriteBackQueueStats,
} from '../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';
import type { AppleSyncStateRepository } from '../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import type { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import type { SyncState } from '../../../src/types/sync';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock crypto.randomUUID
vi.mock('crypto', () => ({
  randomUUID: vi.fn(() => 'test-uuid-1234'),
}));

function createMockWriteBackRepo(): WriteBackQueueRepository {
  return {
    enqueue: vi.fn(),
    dequeue: vi.fn().mockResolvedValue([]),
    markCompleted: vi.fn(),
    markFailed: vi.fn(),
    getQueueStats: vi.fn().mockResolvedValue({
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      total: 0,
    }),
    retryFailed: vi.fn().mockResolvedValue(0),
    findByContactId: vi.fn().mockResolvedValue([]),
  } as unknown as WriteBackQueueRepository;
}

function createMockSyncStateRepo(): AppleSyncStateRepository {
  return {
    findByContactId: vi.fn().mockResolvedValue(null),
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

function makeSyncState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    id: 'sync-1',
    contact_id: 'contact-1',
    apple_identifier: 'APPLE-123',
    change_token: null,
    last_synced: new Date(),
    sync_status: 'synced',
    sync_direction: 'from_apple',
    conflict_data: null,
    metadata: {},
    ...overrides,
  };
}

describe('WriteBackQueueService', () => {
  let service: WriteBackQueueService;
  let mockWriteBackRepo: WriteBackQueueRepository;
  let mockSyncStateRepo: AppleSyncStateRepository;

  beforeEach(() => {
    mockWriteBackRepo = createMockWriteBackRepo();
    mockSyncStateRepo = createMockSyncStateRepo();
    service = new WriteBackQueueService(mockWriteBackRepo, mockSyncStateRepo);
  });

  describe('enqueue', () => {
    it('should look up apple_identifier from sync state and enqueue', async () => {
      const syncState = makeSyncState();
      vi.mocked(mockSyncStateRepo.findByContactId).mockResolvedValue(syncState);

      const entryId = await service.enqueue(
        'contact-1',
        'first_name',
        'John',
        'Jonathan'
      );

      expect(entryId).toBe('test-uuid-1234');
      expect(mockSyncStateRepo.findByContactId).toHaveBeenCalledWith(
        'contact-1'
      );
      expect(mockWriteBackRepo.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'test-uuid-1234',
          contact_id: 'contact-1',
          apple_identifier: 'APPLE-123',
          field_name: 'first_name',
          old_value: 'John',
          new_value: 'Jonathan',
          status: 'pending',
          retry_count: 0,
        })
      );
    });

    it('should throw if no sync state exists for contact', async () => {
      vi.mocked(mockSyncStateRepo.findByContactId).mockResolvedValue(null);

      await expect(
        service.enqueue('no-sync-contact', 'first_name', 'A', 'B')
      ).rejects.toThrow('No sync state found for contact no-sync-contact');
    });
  });

  describe('dequeue', () => {
    it('should delegate to repository with default batch size', async () => {
      const entries: WriteBackEntry[] = [
        {
          id: 'entry-1',
          contact_id: 'contact-1',
          apple_identifier: 'APPLE-123',
          field_name: 'first_name',
          old_value: 'John',
          new_value: 'Jonathan',
          queued_at: '2026-03-08T00:00:00.000Z',
          processed_at: null,
          status: 'processing',
          retry_count: 0,
          error_message: null,
        },
      ];
      vi.mocked(mockWriteBackRepo.dequeue).mockResolvedValue(entries);

      const result = await service.dequeue();

      expect(mockWriteBackRepo.dequeue).toHaveBeenCalledWith(10);
      expect(result).toEqual(entries);
    });

    it('should use custom batch size', async () => {
      await service.dequeue(5);
      expect(mockWriteBackRepo.dequeue).toHaveBeenCalledWith(5);
    });
  });

  describe('markCompleted', () => {
    it('should delegate to repository', async () => {
      await service.markCompleted('entry-1');
      expect(mockWriteBackRepo.markCompleted).toHaveBeenCalledWith('entry-1');
    });
  });

  describe('markFailed', () => {
    it('should delegate to repository', async () => {
      await service.markFailed('entry-1', 'Permission denied');
      expect(mockWriteBackRepo.markFailed).toHaveBeenCalledWith(
        'entry-1',
        'Permission denied'
      );
    });
  });

  describe('getQueueStats', () => {
    it('should delegate to repository', async () => {
      const stats: WriteBackQueueStats = {
        pending: 2,
        processing: 1,
        completed: 5,
        failed: 0,
        total: 8,
      };
      vi.mocked(mockWriteBackRepo.getQueueStats).mockResolvedValue(stats);

      const result = await service.getQueueStats();
      expect(result).toEqual(stats);
    });
  });

  describe('retryFailed', () => {
    it('should delegate to repository with default maxRetries', async () => {
      vi.mocked(mockWriteBackRepo.retryFailed).mockResolvedValue(2);

      const count = await service.retryFailed();
      expect(mockWriteBackRepo.retryFailed).toHaveBeenCalledWith(3);
      expect(count).toBe(2);
    });

    it('should use custom maxRetries', async () => {
      await service.retryFailed(5);
      expect(mockWriteBackRepo.retryFailed).toHaveBeenCalledWith(5);
    });
  });

  describe('hasAppleSyncRecord', () => {
    it('returns true when a live engine source record exists for the apple connector', async () => {
      const sourceRecordRepo = {
        getByEntity: vi
          .fn()
          .mockReturnValue([
            { connector: 'apple', remoteId: 'APPLE-1', provenance: {} },
          ]),
      } as unknown as ContactSourceRecordRepository;
      const svc = new WriteBackQueueService(
        mockWriteBackRepo,
        mockSyncStateRepo,
        sourceRecordRepo
      );

      await expect(svc.hasAppleSyncRecord('contact-1')).resolves.toBe(true);
    });

    it('returns false when the only source record is tombstoned and no legacy sync state exists', async () => {
      const sourceRecordRepo = {
        getByEntity: vi.fn().mockReturnValue([
          {
            connector: 'apple',
            remoteId: 'APPLE-1',
            provenance: { deleted: true },
          },
        ]),
      } as unknown as ContactSourceRecordRepository;
      const svc = new WriteBackQueueService(
        mockWriteBackRepo,
        mockSyncStateRepo,
        sourceRecordRepo
      );

      await expect(svc.hasAppleSyncRecord('contact-1')).resolves.toBe(false);
    });

    it('falls back to the legacy sync state when no source record exists', async () => {
      vi.mocked(mockSyncStateRepo.findByContactId).mockResolvedValue(
        makeSyncState()
      );
      const svc = new WriteBackQueueService(
        mockWriteBackRepo,
        mockSyncStateRepo
      );

      await expect(svc.hasAppleSyncRecord('contact-1')).resolves.toBe(true);
    });

    it('returns false when neither a source record nor a legacy sync state exists', async () => {
      const svc = new WriteBackQueueService(
        mockWriteBackRepo,
        mockSyncStateRepo
      );

      await expect(svc.hasAppleSyncRecord('contact-1')).resolves.toBe(false);
    });
  });

  describe('getPendingForContact', () => {
    it('should filter to only pending entries', async () => {
      const entries: WriteBackEntry[] = [
        {
          id: 'entry-1',
          contact_id: 'contact-1',
          apple_identifier: 'APPLE-123',
          field_name: 'first_name',
          old_value: 'John',
          new_value: 'Jonathan',
          queued_at: '2026-03-08T00:00:00.000Z',
          processed_at: null,
          status: 'pending',
          retry_count: 0,
          error_message: null,
        },
        {
          id: 'entry-2',
          contact_id: 'contact-1',
          apple_identifier: 'APPLE-123',
          field_name: 'last_name',
          old_value: 'Doe',
          new_value: 'Smith',
          queued_at: '2026-03-08T00:00:00.000Z',
          processed_at: '2026-03-08T01:00:00.000Z',
          status: 'completed',
          retry_count: 0,
          error_message: null,
        },
      ];
      vi.mocked(mockWriteBackRepo.findByContactId).mockResolvedValue(entries);

      const result = await service.getPendingForContact('contact-1');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('entry-1');
    });
  });
});
