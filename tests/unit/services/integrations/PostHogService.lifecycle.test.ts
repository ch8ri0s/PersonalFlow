// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * PostHogService — Enable-Then-Disable Lifecycle Tests
 * Story 28.5: Verification — Zero Network Calls When Telemetry Disabled
 *
 * Verifies that after start() then stop():
 * - Client is destroyed (null) after shutdown() cancels timers
 * - capture/identify become no-ops
 * - Re-enabling creates a fresh client
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock posthog-node — class factory pattern per MEMORY.md
const mockPostHogConstructor = vi.fn();
const mockCapture = vi.fn();
const mockIdentify = vi.fn();
const mockShutdown = vi.fn();

vi.mock('posthog-node', () => ({
  PostHog: class MockPostHog {
    constructor(...args: any[]) {
      mockPostHogConstructor(...args);
    }
    capture = mockCapture;
    identify = mockIdentify;
    shutdown = mockShutdown;
  },
}));

import { PostHogService } from '../../../../src/services/kg/integrations/PostHogService';

describe('PostHogService — Lifecycle (Story 28.5)', () => {
  let service: PostHogService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockShutdown.mockResolvedValue(undefined);
    service = new PostHogService();
  });

  describe('start() then stop() lifecycle', () => {
    it('should destroy client after stop — isClientLoaded returns false', async () => {
      await service.start('test-key', 'https://app.posthog.com');
      expect(service.isClientLoaded()).toBe(true);

      service.stop();
      expect(service.isClientLoaded()).toBe(false);
    });

    it('should call client.shutdown() on stop to cancel background timers', async () => {
      mockShutdown.mockResolvedValue(undefined);
      await service.start('test-key', 'https://app.posthog.com');
      service.stop();

      expect(mockShutdown).toHaveBeenCalled();
    });

    it('should make capture() a no-op after stop', async () => {
      await service.start('test-key', 'https://app.posthog.com');
      service.stop();

      expect(() =>
        service.capture('test_event', { key: 'value' })
      ).not.toThrow();
      expect(mockCapture).not.toHaveBeenCalled();
    });

    it('should make identify() a no-op after stop', async () => {
      await service.start('test-key', 'https://app.posthog.com');
      service.stop();

      expect(() =>
        service.identify('user-123', { name: 'Test' })
      ).not.toThrow();
      expect(mockIdentify).not.toHaveBeenCalled();
    });
  });

  describe('re-enabling after disable', () => {
    it('should create a fresh client on second start()', async () => {
      await service.start('key-1', 'https://host-1.com');
      expect(mockPostHogConstructor).toHaveBeenCalledTimes(1);
      expect(mockPostHogConstructor).toHaveBeenCalledWith('key-1', {
        host: 'https://host-1.com',
        flushInterval: 10000,
        disableGeoip: true,
      });

      service.stop();

      await service.start('key-2', 'https://host-2.com');
      expect(mockPostHogConstructor).toHaveBeenCalledTimes(2);
      expect(mockPostHogConstructor).toHaveBeenLastCalledWith('key-2', {
        host: 'https://host-2.com',
        flushInterval: 10000,
        disableGeoip: true,
      });
      expect(service.isClientLoaded()).toBe(true);
    });

    it('should route capture to fresh client after re-enable', async () => {
      await service.start('key-1', 'https://host-1.com');
      service.stop();
      mockCapture.mockClear();

      await service.start('key-2', 'https://host-2.com');
      service.capture('re_enabled_event', { fresh: true });

      expect(mockCapture).toHaveBeenCalledTimes(1);
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 're_enabled_event',
        properties: { fresh: true },
      });
    });
  });

  describe('capture while active', () => {
    it('should forward capture to PostHog SDK client', async () => {
      await service.start('test-key', 'https://app.posthog.com');
      service.capture('feature_used', { feature: 'search' });

      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 'feature_used',
        properties: { feature: 'search' },
      });
    });

    it('should forward identify to PostHog SDK client', async () => {
      await service.start('test-key', 'https://app.posthog.com');
      service.identify('user-456', { plan: 'premium' });

      expect(mockIdentify).toHaveBeenCalledWith({
        distinctId: 'user-456',
        properties: { plan: 'premium' },
      });
    });
  });
});
