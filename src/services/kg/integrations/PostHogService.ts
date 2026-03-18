// SPDX-License-Identifier: EUPL-1.2
/**
 * PostHog Analytics Service — Dumb Pipe Provider
 *
 * Minimal analytics transport with no consent logic.
 * Consent is managed by TelemetryService (Story 28.2).
 *
 * 4 public methods: start, stop, capture, identify.
 */

import type { PostHog } from 'posthog-node';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

export class PostHogService {
  private client: PostHog | null = null;
  private distinctId: string = 'anonymous';

  /**
   * Lazy-load posthog-node and create the client.
   * Idempotent — returns early if already started.
   * Returns ServiceResult<boolean> indicating success/failure.
   */
  async start(apiKey: string, host: string): Promise<ServiceResult<boolean>> {
    if (this.client !== null) {
      return { success: true, data: true };
    }
    try {
      const { PostHog } = await import('posthog-node');
      this.client = new PostHog(apiKey, {
        host,
        flushInterval: 30000,
      });
      logger.info('PostHogService started');
      return { success: true, data: true };
    } catch (error) {
      logger.error('PostHogService failed to start', error as Error);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to start PostHog',
      };
    }
  }

  /**
   * Destroy the client and cancel background timers.
   * No data is flushed — pending events are discarded.
   */
  stop(): void {
    if (this.client) {
      // Shutdown cancels internal flush timer; catch to discard pending events
      this.client.shutdown().catch(() => {});
      this.client = null;
    }
    this.distinctId = 'anonymous';
    logger.info('PostHogService stopped');
  }

  /**
   * Check if the PostHog client is loaded in memory.
   */
  isClientLoaded(): boolean {
    return this.client !== null;
  }

  /**
   * Flush any queued events to PostHog immediately.
   * No-op when client is not started.
   */
  async flush(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.flush();
    } catch (error) {
      logger.error('PostHogService flush error', error as Error);
    }
  }

  /**
   * Capture an analytics event. No-op when client is not started.
   * Must remain synchronous — analyticsHandlers depend on this.
   */
  capture(event: string, properties?: Record<string, any>): void {
    if (!this.client) return;
    try {
      this.client.capture({
        distinctId: this.distinctId,
        event,
        properties,
      });
    } catch (error) {
      logger.error('PostHogService capture error', error as Error);
    }
  }

  /**
   * Identify a user. No-op when client is not started.
   */
  identify(userId: string, properties?: Record<string, any>): void {
    if (!this.client) return;
    this.distinctId = userId;
    try {
      this.client.identify({
        distinctId: userId,
        properties,
      });
    } catch (error) {
      logger.error('PostHogService identify error', error as Error);
    }
  }
}
