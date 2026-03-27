// SPDX-License-Identifier: EUPL-1.2
/**
 * Network Plugin — PersonalFLOW Network relay via Convex + Clerk.
 *
 * This plugin is strictly additive (NFR7): it does NOT modify any
 * existing service, handler, migration, or repository file.
 *
 * The plugin provides:
 *   - INetworkBackend interface (backend-agnostic contract)
 *   - ConvexNetworkBackend (Convex implementation)
 *   - ConvexClerkProvider (React provider for renderer)
 *   - Convex schema and server functions (in /convex/)
 */

import type { IPlugin } from '../core/types';
import type { ServiceContainer } from '../../mcp/types';

export class NetworkPlugin implements IPlugin {
  readonly name = 'network';
  readonly version = '0.1.0';
  readonly description =
    'PersonalFLOW Network — blind matchmaker relay via Convex + Clerk';
  readonly requiredServices = [] as const;
  readonly channels = ['kg:network:'] as const;

  private initialized = false;

  async initialize(_services: ServiceContainer): Promise<void> {
    // Network plugin currently has no core service dependencies.
    // It operates in the renderer via ConvexClerkProvider and
    // communicates with Convex cloud directly — not through
    // the main-process service layer.
    this.initialized = true;
  }

  async activate(): Promise<void> {
    // IPC handler registration will be added in Story 19.3
    // (network:join, network:leave, etc.)
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (!this.initialized) {
      return { ok: false, message: 'Network plugin not initialized' };
    }
    return { ok: true };
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
  }
}

// Re-export public API
export type { INetworkBackend } from './INetworkBackend';
export type {
  PermissionRequest,
  IntroductionCard,
  BloomFilterData,
  HashMatch,
} from './INetworkBackend';
export { ConvexNetworkBackend } from './ConvexNetworkBackend';
