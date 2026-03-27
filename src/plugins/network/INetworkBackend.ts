// SPDX-License-Identifier: EUPL-1.2
/**
 * Network Backend Interface
 *
 * Abstraction over the cloud relay service (currently Convex).
 * The interface is deliberately backend-agnostic so that a different
 * provider (e.g., self-hosted, Firebase) could be swapped in later.
 *
 * All methods return ServiceResult for consistent error handling
 * across the PersonalFLOW service layer.
 */

import type { ServiceResult } from '../../utils/ServiceResultBuilder';

// ── Domain types ───────────────────────────────────────────────

export interface PermissionRequest {
  request_id: string;
  requester_id: string;
  intermediary_id: string;
  mutual_hash: string;
  status: 'pending' | 'granted' | 'denied';
  expires_at: number;
  denied_at?: number;
}

export interface IntroductionCard {
  request_id: string;
  requester_id: string;
  encrypted_card: string;
  ephemeral_public_key: string;
  created_at: number;
}

export interface BloomFilterData {
  data: string;
  salt: string;
  generation: number;
}

export interface HashMatch {
  user_id: string;
  hash: string;
}

// ── Backend interface ──────────────────────────────────────────

export interface INetworkBackend {
  // Registration
  registerUser(
    clerkId: string,
    publicKey: string
  ): Promise<ServiceResult<void>>;

  publishHashes(
    hashes: string[],
    generation: number
  ): Promise<ServiceResult<void>>;

  unregisterUser(): Promise<ServiceResult<void>>;

  // Discovery
  getBloomFilter(): Promise<ServiceResult<BloomFilterData>>;

  confirmMatches(
    candidateHashes: string[]
  ): Promise<ServiceResult<HashMatch[]>>;

  // Permissions
  requestPermission(
    intermediaryId: string,
    mutualHash: string
  ): Promise<ServiceResult<{ request_id: string }>>;

  grantPermission(
    requestId: string,
    encryptedCard: string,
    ephemeralPublicKey: string
  ): Promise<ServiceResult<void>>;

  denyPermission(requestId: string): Promise<ServiceResult<void>>;

  // Subscriptions
  getPendingRequests(): Promise<ServiceResult<PermissionRequest[]>>;

  getIntroductions(): Promise<ServiceResult<IntroductionCard[]>>;
}
