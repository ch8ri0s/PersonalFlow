// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConvexNetworkBackend } from '../../../../src/plugins/network/ConvexNetworkBackend';
import type { ConvexReactClient } from 'convex/react';

function createMockClient(): ConvexReactClient {
  return {
    mutation: vi.fn().mockResolvedValue(undefined),
    query: vi.fn().mockResolvedValue(null),
  } as unknown as ConvexReactClient;
}

describe('ConvexNetworkBackend', () => {
  let mockClient: ConvexReactClient;
  let backend: ConvexNetworkBackend;

  beforeEach(() => {
    mockClient = createMockClient();
    backend = new ConvexNetworkBackend(mockClient);
  });

  describe('registerUser', () => {
    it('calls mutation with clerk_id and public_key', async () => {
      const result = await backend.registerUser('clerk_123', 'pk_abc');

      expect(result.success).toBe(true);
      expect(mockClient.mutation).toHaveBeenCalledWith(expect.anything(), {
        clerk_id: 'clerk_123',
        public_key: 'pk_abc',
      });
    });

    it('returns error on mutation failure', async () => {
      (mockClient.mutation as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Already registered')
      );

      const result = await backend.registerUser('clerk_123', 'pk_abc');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Already registered');
    });
  });

  describe('publishHashes', () => {
    it('calls mutation with hashes and generation', async () => {
      const result = await backend.publishHashes(['hash1', 'hash2'], 1);

      expect(result.success).toBe(true);
      expect(mockClient.mutation).toHaveBeenCalledWith(expect.anything(), {
        hashes: ['hash1', 'hash2'],
        generation: 1,
      });
    });
  });

  describe('getBloomFilter', () => {
    it('returns bloom filter data on success', async () => {
      const filterData = { data: 'bf_data', salt: 'salt_123', generation: 5 };
      (mockClient.query as ReturnType<typeof vi.fn>).mockResolvedValue(
        filterData
      );

      const result = await backend.getBloomFilter();

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual(filterData);
      }
    });

    it('returns error when no bloom filter available', async () => {
      (mockClient.query as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await backend.getBloomFilter();
      expect(result.success).toBe(false);
    });
  });

  describe('confirmMatches', () => {
    it('returns matching user/hash pairs', async () => {
      const matches = [{ user_id: 'u1', hash: 'h1' }];
      (mockClient.query as ReturnType<typeof vi.fn>).mockResolvedValue(matches);

      const result = await backend.confirmMatches(['h1', 'h2']);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual(matches);
      }
    });
  });

  describe('requestPermission', () => {
    it('returns request_id on success', async () => {
      (mockClient.mutation as ReturnType<typeof vi.fn>).mockResolvedValue({
        request_id: 'req_123',
      });

      const result = await backend.requestPermission('user_456', 'mutual_hash');

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data?.request_id).toBe('req_123');
      }
    });
  });

  describe('grantPermission', () => {
    it('calls mutation with encrypted card', async () => {
      const result = await backend.grantPermission(
        'req_123',
        'encrypted_data',
        'ephemeral_pk'
      );

      expect(result.success).toBe(true);
      expect(mockClient.mutation).toHaveBeenCalledWith(expect.anything(), {
        request_id: 'req_123',
        encrypted_card: 'encrypted_data',
        ephemeral_public_key: 'ephemeral_pk',
      });
    });
  });

  describe('denyPermission', () => {
    it('calls mutation with request_id', async () => {
      const result = await backend.denyPermission('req_123');

      expect(result.success).toBe(true);
      expect(mockClient.mutation).toHaveBeenCalledWith(expect.anything(), {
        request_id: 'req_123',
      });
    });
  });

  describe('getPendingRequests', () => {
    it('returns pending requests', async () => {
      const requests = [
        {
          request_id: 'r1',
          requester_id: 'u1',
          intermediary_id: 'u2',
          mutual_hash: 'h1',
          status: 'pending' as const,
          expires_at: Date.now() + 86400000,
        },
      ];
      (mockClient.query as ReturnType<typeof vi.fn>).mockResolvedValue(
        requests
      );

      const result = await backend.getPendingRequests();

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toHaveLength(1);
      }
    });
  });

  describe('unregisterUser', () => {
    it('returns not implemented', async () => {
      const result = await backend.unregisterUser();
      expect(result.success).toBe(false);
    });
  });
});
