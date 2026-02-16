/**
 * Unit tests for offlineGuard utility
 * Story 6-8: Offline Operation
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  checkConnectivityOrFail,
  checkConnectivityOrEnqueue,
} from '../../../src/services/offlineGuard';
import { NetworkStatusService } from '../../../src/services/NetworkStatusService';
import { OfflineQueueService } from '../../../src/services/OfflineQueueService';

function createMockNetworkService(online: boolean) {
  return {
    isOnline: vi.fn().mockReturnValue(online),
    onStatusChange: vi.fn().mockReturnValue(() => {}),
    start: vi.fn(),
    stop: vi.fn(),
  } as unknown as NetworkStatusService;
}

function createMockQueueService() {
  return {
    enqueue: vi.fn().mockReturnValue({ id: 'op_123', type: 'test' }),
    start: vi.fn(),
    stop: vi.fn(),
  } as unknown as OfflineQueueService;
}

describe('offlineGuard', () => {
  describe('checkConnectivityOrFail()', () => {
    it('should return null when online (proceed normally)', () => {
      const network = createMockNetworkService(true);
      const result = checkConnectivityOrFail(network, 'Gmail sync');
      expect(result).toBeNull();
    });

    it('should return error result with offline code when offline', () => {
      const network = createMockNetworkService(false);
      const result = checkConnectivityOrFail(network, 'Gmail sync');

      expect(result).not.toBeNull();
      expect(result!.success).toBe(false);
      expect(result!.code).toBe(503); // HTTP 503 Service Unavailable
      expect(result!.error).toContain('Gmail sync');
      expect(result!.error).toContain('network connectivity');
    });
  });

  describe('checkConnectivityOrEnqueue()', () => {
    it('should return null when online (proceed normally)', () => {
      const network = createMockNetworkService(true);
      const queue = createMockQueueService();

      const result = checkConnectivityOrEnqueue({
        networkStatusService: network,
        offlineQueueService: queue,
        feature_name: 'Gmail sync',
        operation_type: 'gmail_sync',
        payload: { account_id: '123' },
      });

      expect(result).toBeNull();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('should enqueue operation and return error when offline', () => {
      const network = createMockNetworkService(false);
      const queue = createMockQueueService();

      const result = checkConnectivityOrEnqueue({
        networkStatusService: network,
        offlineQueueService: queue,
        feature_name: 'Gmail sync',
        operation_type: 'gmail_sync',
        payload: { account_id: '123' },
      });

      expect(result).not.toBeNull();
      expect(result!.success).toBe(false);
      expect(result!.code).toBe(503); // HTTP 503 Service Unavailable
      expect(queue.enqueue).toHaveBeenCalledWith({
        type: 'gmail_sync',
        payload: { account_id: '123' },
      });
    });
  });
});
