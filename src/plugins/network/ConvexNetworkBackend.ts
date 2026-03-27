// SPDX-License-Identifier: EUPL-1.2
/**
 * Convex implementation of INetworkBackend.
 *
 * Wraps Convex client mutations/queries and maps results to ServiceResult.
 * This class is used inside the Electron renderer where the Convex React
 * client is available via ConvexClerkProvider.
 */

import type { ConvexReactClient } from 'convex/react';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  BloomFilterData,
  HashMatch,
  INetworkBackend,
  IntroductionCard,
  PermissionRequest,
} from './INetworkBackend';
export class ConvexNetworkBackend implements INetworkBackend {
  constructor(private readonly client: ConvexReactClient) {}

  async registerUser(
    clerkId: string,
    publicKey: string
  ): Promise<ServiceResult<void>> {
    try {
      await this.client.mutation('network:registerUser' as unknown as any, {
        clerk_id: clerkId,
        public_key: publicKey,
      });
      return { success: true };
    } catch (err) {
      return this.toError(err);
    }
  }

  async publishHashes(
    hashes: string[],
    generation: number
  ): Promise<ServiceResult<void>> {
    try {
      await this.client.mutation('network:publishHashes' as unknown as any, {
        hashes,
        generation,
      });
      return { success: true };
    } catch (err) {
      return this.toError(err);
    }
  }

  async unregisterUser(): Promise<ServiceResult<void>> {
    // Implemented in Story 19.4 (Leave Network)
    return { success: false, error: 'Not implemented' };
  }

  async getBloomFilter(): Promise<ServiceResult<BloomFilterData>> {
    try {
      const result = await this.client.query(
        'network:getBloomFilter' as unknown as any,
        {}
      );
      if (!result) {
        return { success: false, error: 'No bloom filter available' };
      }
      return { success: true, data: result };
    } catch (err) {
      return this.toError(err);
    }
  }

  async confirmMatches(
    candidateHashes: string[]
  ): Promise<ServiceResult<HashMatch[]>> {
    try {
      const result = await this.client.query(
        'network:getMatches' as unknown as any,
        { candidate_hashes: candidateHashes }
      );
      return { success: true, data: result };
    } catch (err) {
      return this.toError(err);
    }
  }

  async requestPermission(
    intermediaryId: string,
    mutualHash: string
  ): Promise<ServiceResult<{ request_id: string }>> {
    try {
      const result = await this.client.mutation(
        'network:requestPermission' as unknown as any,
        { intermediary_id: intermediaryId, mutual_hash: mutualHash }
      );
      return { success: true, data: result };
    } catch (err) {
      return this.toError(err);
    }
  }

  async grantPermission(
    requestId: string,
    encryptedCard: string,
    ephemeralPublicKey: string
  ): Promise<ServiceResult<void>> {
    try {
      await this.client.mutation('network:grantPermission' as unknown as any, {
        request_id: requestId,
        encrypted_card: encryptedCard,
        ephemeral_public_key: ephemeralPublicKey,
      });
      return { success: true };
    } catch (err) {
      return this.toError(err);
    }
  }

  async denyPermission(requestId: string): Promise<ServiceResult<void>> {
    try {
      await this.client.mutation('network:denyPermission' as unknown as any, {
        request_id: requestId,
      });
      return { success: true };
    } catch (err) {
      return this.toError(err);
    }
  }

  async getPendingRequests(): Promise<ServiceResult<PermissionRequest[]>> {
    try {
      const result = await this.client.query(
        'network:getPendingRequests' as unknown as any,
        {}
      );
      return { success: true, data: result };
    } catch (err) {
      return this.toError(err);
    }
  }

  async getIntroductions(): Promise<ServiceResult<IntroductionCard[]>> {
    try {
      const result = await this.client.query(
        'network:getIntroductions' as unknown as any,
        {}
      );
      return { success: true, data: result };
    } catch (err) {
      return this.toError(err);
    }
  }

  private toError<T>(err: unknown): ServiceResult<T> {
    const message = err instanceof Error ? err.message : 'Unknown Convex error';
    return { success: false, error: message };
  }
}
