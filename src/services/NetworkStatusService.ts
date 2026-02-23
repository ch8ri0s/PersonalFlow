// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkStatusService
 * Detects network connectivity using Electron's net module.
 * Provides isOnline() method and onStatusChange() event listener.
 *
 * Story 6-8: Offline Operation
 */

import { net } from 'electron';
import { logger } from '../utils/logger.js';

export type NetworkStatusCallback = (is_online: boolean) => void;

export class NetworkStatusService {
  private callbacks: Set<NetworkStatusCallback> = new Set();
  private current_status: boolean;
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private readonly poll_ms: number;

  constructor(options?: { poll_ms?: number }) {
    this.poll_ms = options?.poll_ms ?? 30_000;
    this.current_status = this.checkOnline();
  }

  /**
   * Start polling for network status changes.
   * Polling supplements Electron events for reliable detection.
   */
  start(): void {
    if (this.poll_interval) return;

    this.poll_interval = setInterval(() => {
      const online = this.checkOnline();
      if (online !== this.current_status) {
        this.current_status = online;
        logger.info(`Network status changed: ${online ? 'online' : 'offline'}`);
        this.notifyCallbacks(online);
      }
    }, this.poll_ms);

    logger.info('NetworkStatusService started');
  }

  /**
   * Stop polling for network status changes.
   */
  stop(): void {
    if (this.poll_interval) {
      clearInterval(this.poll_interval);
      this.poll_interval = null;
    }
    this.callbacks.clear();
    logger.info('NetworkStatusService stopped');
  }

  /**
   * Check current online status using Electron's net module.
   */
  isOnline(): boolean {
    this.current_status = this.checkOnline();
    return this.current_status;
  }

  /**
   * Register a callback for network status changes.
   * Returns an unsubscribe function.
   */
  onStatusChange(callback: NetworkStatusCallback): () => void {
    this.callbacks.add(callback);
    return () => {
      this.callbacks.delete(callback);
    };
  }

  private checkOnline(): boolean {
    try {
      return net.isOnline();
    } catch {
      // Fallback: assume online if net module is unavailable (e.g., during testing)
      return true;
    }
  }

  private notifyCallbacks(is_online: boolean): void {
    for (const cb of this.callbacks) {
      try {
        cb(is_online);
      } catch (err) {
        logger.error('Error in network status callback:', err as Error);
      }
    }
  }
}
