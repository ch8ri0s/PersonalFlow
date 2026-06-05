/**
 * Unit tests for OfflineQueueService
 * Story 6-8: Offline Operation
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('better-sqlite3');
vi.unmock('fs');

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import Database from 'better-sqlite3-multiple-ciphers';
import {
  OfflineQueueService,
  OperationExecutor,
} from '../../../src/services/OfflineQueueService';
import { NetworkStatusService } from '../../../src/services/NetworkStatusService';
import { OfflineQueueRepository } from '../../../src/repositories/OfflineQueueRepository';

// Create a minimal mock of NetworkStatusService
function createMockNetworkService(online = true) {
  const callbacks = new Set<(is_online: boolean) => void>();
  return {
    isOnline: vi.fn().mockReturnValue(online),
    onStatusChange: vi.fn((cb: (is_online: boolean) => void) => {
      callbacks.add(cb);
      return () => callbacks.delete(cb);
    }),
    start: vi.fn(),
    stop: vi.fn(),
    _simulateStatusChange(is_online: boolean) {
      for (const cb of callbacks) cb(is_online);
    },
    _callbacks: callbacks,
  } as unknown as NetworkStatusService & {
    _simulateStatusChange: (is_online: boolean) => void;
  };
}

describe('OfflineQueueService', () => {
  let service: OfflineQueueService;
  let networkService: ReturnType<typeof createMockNetworkService>;

  beforeEach(() => {
    vi.clearAllMocks();
    networkService = createMockNetworkService(false); // start offline
  });

  afterEach(() => {
    if (service) {
      service.stop();
    }
  });

  describe('enqueue()', () => {
    it('should add an operation to the queue', () => {
      service = new OfflineQueueService(networkService);
      const op = service.enqueue({
        type: 'gmail_sync',
        payload: { account_id: '123' },
      });

      expect(op.id).toBeDefined();
      expect(op.type).toBe('gmail_sync');
      expect(op.payload).toEqual({ account_id: '123' });
      expect(op.retry_count).toBe(0);
      expect(op.max_retries).toBe(3);
      expect(service.getQueuedCount()).toBe(1);
    });

    it('should respect custom max_retries', () => {
      service = new OfflineQueueService(networkService);
      const op = service.enqueue({
        type: 'gmail_sync',
        payload: {},
        max_retries: 5,
      });

      expect(op.max_retries).toBe(5);
    });

    it('should use default_max_retries from constructor', () => {
      service = new OfflineQueueService(networkService, {
        default_max_retries: 10,
      });
      const op = service.enqueue({
        type: 'gmail_sync',
        payload: {},
      });

      expect(op.max_retries).toBe(10);
    });
  });

  describe('processQueue()', () => {
    it('should not process if still offline', async () => {
      service = new OfflineQueueService(networkService);
      service.enqueue({ type: 'gmail_sync', payload: {} });

      const result = await service.processQueue();

      expect(result.processed).toBe(0);
      expect(result.remaining).toBe(1);
    });

    it('should process queued operations when online', async () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);

      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: true });
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({ type: 'gmail_sync', payload: { id: '1' } });
      service.enqueue({ type: 'gmail_sync', payload: { id: '2' } });

      const result = await service.processQueue();

      expect(result.processed).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.remaining).toBe(0);
      expect(executor).toHaveBeenCalledTimes(2);
    });

    it('should retry failed operations up to max_retries', async () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);

      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Temporary failure' });
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({
        type: 'gmail_sync',
        payload: {},
        max_retries: 2,
      });

      // First attempt - fails, re-queued
      let result = await service.processQueue();
      expect(result.processed).toBe(0);
      expect(result.remaining).toBe(1);

      // Second attempt - fails, permanent failure
      result = await service.processQueue();
      expect(result.processed).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.remaining).toBe(0);
    });

    it('should handle executor exceptions', async () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);

      const executor: OperationExecutor = vi.fn().mockRejectedValue(
        new Error('Network timeout')
      );
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({
        type: 'gmail_sync',
        payload: {},
        max_retries: 1,
      });

      // Fails and exhausts retries
      const result = await service.processQueue();
      expect(result.failed).toBe(1);
      expect(result.remaining).toBe(0);
    });

    it('should warn when no executor registered for operation type', async () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);
      service.enqueue({ type: 'unknown_op', payload: {} });

      const result = await service.processQueue();

      expect(result.failed).toBe(1);
      expect(result.remaining).toBe(0);
    });

    it('should not process concurrently', async () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);

      let resolveFirst: () => void;
      const firstPromise = new Promise<void>((resolve) => {
        resolveFirst = resolve;
      });

      const executor: OperationExecutor = vi.fn().mockImplementation(
        () =>
          firstPromise.then(() => ({ success: true }))
      );
      service.registerExecutor('slow_op', executor);
      service.enqueue({ type: 'slow_op', payload: {} });

      // Start first processQueue
      const first = service.processQueue();
      // Start second processQueue before first finishes
      const second = service.processQueue();

      const secondResult = await second;
      expect(secondResult.processed).toBe(0); // Should bail immediately

      resolveFirst!();
      await first;
    });
  });

  describe('auto-process on network restore', () => {
    it('should process queue when network status changes to online', async () => {
      service = new OfflineQueueService(networkService);
      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: true });
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({ type: 'gmail_sync', payload: {} });
      service.start();

      // Simulate going online
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      networkService._simulateStatusChange(true);

      // Wait for async processQueue
      await vi.waitFor(() => {
        expect(executor).toHaveBeenCalledTimes(1);
      });
    });

    it('should NOT process queue when status changes to offline', () => {
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
      service = new OfflineQueueService(networkService);
      const executor: OperationExecutor = vi.fn();
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({ type: 'gmail_sync', payload: {} });
      service.start();

      // Simulate going offline
      networkService._simulateStatusChange(false);

      expect(executor).not.toHaveBeenCalled();
    });
  });

  describe('getQueuedCount()', () => {
    it('should return 0 for empty queue', () => {
      service = new OfflineQueueService(networkService);
      expect(service.getQueuedCount()).toBe(0);
    });

    it('should return correct count', () => {
      service = new OfflineQueueService(networkService);
      service.enqueue({ type: 'op1', payload: {} });
      service.enqueue({ type: 'op2', payload: {} });

      expect(service.getQueuedCount()).toBe(2);
    });
  });

  describe('getQueuedOperations()', () => {
    it('should return a copy of the queue', () => {
      service = new OfflineQueueService(networkService);
      service.enqueue({ type: 'op1', payload: { key: 'value' } });

      const ops = service.getQueuedOperations();
      expect(ops).toHaveLength(1);
      expect(ops[0].type).toBe('op1');
    });
  });

  describe('persistence via OfflineQueueRepository', () => {
    function createTestDb() {
      const sqliteDb = new Database(':memory:');
      sqliteDb.exec(`
        CREATE TABLE offline_queue (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          retry_count INTEGER NOT NULL DEFAULT 0,
          max_retries INTEGER NOT NULL DEFAULT 3,
          last_error TEXT
        );
        CREATE INDEX idx_offline_queue_created_at ON offline_queue(created_at);
      `);
      const dbService = {
        db: sqliteDb,
        withTransaction<R>(cb: () => R): R {
          return sqliteDb.transaction(cb)();
        },
      } as any;
      return { sqliteDb, dbService };
    }

    let sqliteDb: Database.Database;
    let repository: OfflineQueueRepository;

    beforeEach(() => {
      const testDb = createTestDb();
      sqliteDb = testDb.sqliteDb;
      repository = new OfflineQueueRepository(testDb.dbService);
      // online so processQueue runs
      (networkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(
        true
      );
    });

    afterEach(() => {
      sqliteDb.close();
    });

    it('(a) enqueue persists a row that survives a fresh start()->loadPersistedQueue()', () => {
      service = new OfflineQueueService(networkService, { repository });
      service.enqueue({ type: 'gmail_sync', payload: { account_id: 'x' } });

      // Row is persisted (serialized JSON string)
      const persisted = repository.findAllOrdered();
      expect(persisted).toHaveLength(1);
      expect(persisted[0].payload).toBe(JSON.stringify({ account_id: 'x' }));

      // Fresh service over the SAME db loads it back, payload restored to object
      const fresh = new OfflineQueueService(networkService, { repository });
      fresh.start();
      const loaded = fresh.getQueuedOperations();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].type).toBe('gmail_sync');
      expect(loaded[0].payload).toEqual({ account_id: 'x' });
      fresh.stop();
    });

    it('(b) start() loads two pre-seeded rows in created_at order and dedupes by id', () => {
      repository.insertOperation({
        id: 'op-late',
        type: 'gmail_sync',
        payload: JSON.stringify({ n: 2 }),
        created_at: '2026-01-02T00:00:00.000Z',
        retry_count: 0,
        max_retries: 3,
        last_error: null,
      });
      repository.insertOperation({
        id: 'op-early',
        type: 'gmail_sync',
        payload: JSON.stringify({ n: 1 }),
        created_at: '2026-01-01T00:00:00.000Z',
        retry_count: 0,
        max_retries: 3,
        last_error: null,
      });

      service = new OfflineQueueService(networkService, { repository });
      service.start();
      // start() a second time should not duplicate ids in memory
      service.start();

      const ops = service.getQueuedOperations();
      expect(ops.map((o) => o.id)).toEqual(['op-early', 'op-late']);
    });

    it('(c) retry outcome calls updateRetryState (DB retry_count/last_error updated)', async () => {
      service = new OfflineQueueService(networkService, { repository });
      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'temporary' });
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({ type: 'gmail_sync', payload: {}, max_retries: 5 });

      await service.processQueue();

      const [row] = repository.findAllOrdered();
      expect(row).toBeDefined();
      expect(row.retry_count).toBe(1);
      expect(row.last_error).toBe('temporary');
    });

    it('(d) processed outcome calls removeOperation (row gone)', async () => {
      service = new OfflineQueueService(networkService, { repository });
      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: true });
      service.registerExecutor('gmail_sync', executor);
      service.enqueue({ type: 'gmail_sync', payload: {} });

      await service.processQueue();

      expect(repository.findAllOrdered()).toHaveLength(0);
    });

    it('(e) repository=null path: all four persistence helpers early-return without throwing', async () => {
      service = new OfflineQueueService(networkService); // no repository
      const executor: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: true });
      service.registerExecutor('gmail_sync', executor);

      // enqueue -> persistOperation; start -> loadPersistedQueue;
      // processQueue (success) -> removePersistedOperation
      expect(() => {
        service.enqueue({ type: 'gmail_sync', payload: {} });
        service.start();
      }).not.toThrow();
      await expect(service.processQueue()).resolves.toBeDefined();

      // retry path -> updatePersistedOperation, also no throw
      const failExec: OperationExecutor = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'x' });
      service.registerExecutor('retry_op', failExec);
      service.enqueue({ type: 'retry_op', payload: {}, max_retries: 5 });
      await expect(service.processQueue()).resolves.toBeDefined();
    });
  });
});
