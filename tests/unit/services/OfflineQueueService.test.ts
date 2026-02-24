/**
 * Unit tests for OfflineQueueService
 * Story 6-8: Offline Operation
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  OfflineQueueService,
  OperationExecutor,
} from '../../../src/services/OfflineQueueService';
import { NetworkStatusService } from '../../../src/services/NetworkStatusService';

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
});
