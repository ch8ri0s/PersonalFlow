// SPDX-License-Identifier: EUPL-1.2
/**
 * PostHog Analytics Service — Dumb Pipe Provider
 *
 * Minimal analytics transport with no consent logic.
 * Consent is managed by TelemetryService (Story 28.2).
 *
 * Public surface: start, stop, shutdown, capture, identify, flush.
 */

import type { PostHog } from 'posthog-node';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

/** Fallback when no install id is supplied — every install would collapse into one person. */
const ANONYMOUS_DISTINCT_ID = 'anonymous';

/** Events are batched; a short interval keeps short sessions from being lost on quit. */
const FLUSH_INTERVAL_MS = 10000;

/** Upper bound on how long app quit may wait for the final flush. */
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 3000;

export interface PostHogStartOptions {
  /**
   * Random per-install identifier (never derived from user data). Without it
   * every install shares one distinct id, so unique users, retention and
   * funnels cannot be computed.
   */
  distinctId?: string;
  /** Properties attached to every captured event (app version, OS, ...). */
  super_properties?: Record<string, unknown>;
}

export interface PostHogServiceOptions {
  /**
   * Process-wide properties (app version, OS, environment) attached to every
   * event. Built in the Electron layer — services import no Electron (AD-28).
   */
  default_super_properties?: Record<string, unknown>;
}

export class PostHogService {
  private client: PostHog | null = null;
  private distinctId: string = ANONYMOUS_DISTINCT_ID;
  private super_properties: Record<string, unknown> = {};
  private readonly default_super_properties: Record<string, unknown>;

  constructor(options: PostHogServiceOptions = {}) {
    this.default_super_properties = { ...options.default_super_properties };
  }

  /**
   * Lazy-load posthog-node and create the client.
   * Idempotent — returns early if already started.
   * Returns ServiceResult<boolean> indicating success/failure.
   */
  async start(
    apiKey: string,
    host: string,
    options: PostHogStartOptions = {}
  ): Promise<ServiceResult<boolean>> {
    if (this.client !== null) {
      return { success: true, data: true };
    }
    try {
      const { PostHog } = await import('posthog-node');
      this.client = new PostHog(apiKey, {
        host,
        flushInterval: FLUSH_INTERVAL_MS,
        // The consent notice promises data "cannot be linked to your identity".
        disableGeoip: true,
      });
      this.distinctId = options.distinctId || ANONYMOUS_DISTINCT_ID;
      this.super_properties = {
        ...this.default_super_properties,
        ...options.super_properties,
      };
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
   * Destroy the client and cancel background timers (consent withdrawn).
   * Not awaited: callers must not block on network after an opt-out.
   */
  stop(): void {
    if (this.client) {
      // Shutdown cancels internal flush timer; swallow network errors
      this.client.shutdown().catch(() => {});
      this.client = null;
    }
    this.resetIdentity();
    logger.info('PostHogService stopped');
  }

  /**
   * App quit: deliver queued events (bounded by `timeoutMs`), then release
   * the client. Without this, every event of the last batch window — the
   * whole of a short session — is lost.
   */
  async shutdown(
    timeoutMs: number = DEFAULT_SHUTDOWN_TIMEOUT_MS
  ): Promise<void> {
    const client = this.client;
    if (!client) return;
    this.client = null;
    this.resetIdentity();
    try {
      await client.shutdown(timeoutMs);
    } catch (error) {
      logger.error('PostHogService shutdown error', error as Error);
    }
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
   * Event properties win over super properties on key collision.
   */
  capture(event: string, properties?: Record<string, any>): void {
    if (!this.client) return;
    try {
      this.client.capture({
        distinctId: this.distinctId,
        event,
        properties: { ...this.super_properties, ...properties },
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

  private resetIdentity(): void {
    this.distinctId = ANONYMOUS_DISTINCT_ID;
    this.super_properties = {};
  }
}
