// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * TelemetryService + PostHogService Coordination Tests
 * Story 28.5: Verification — Zero Network Calls When Telemetry Disabled
 *
 * Verifies that PostHogService correctly responds to telemetry consent state:
 * - When telemetry is disabled, PostHogService never creates a client
 * - Full toggle cycle: disabled → enabled → capture → disabled → capture (no-op)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock posthog-node with class factory pattern per MEMORY.md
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
    shutdown = mockShutdown.mockReturnValue(Promise.resolve());
  },
}));

import { PostHogService } from '../../src/services/kg/integrations/PostHogService';

describe('TelemetryService + PostHogService Coordination (Story 28.5)', () => {
  let service: PostHogService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PostHogService();
  });

  describe('telemetry disabled — PostHogService never creates client', () => {
    it('should not have a client when start() is never called', () => {
      // Simulates the app behavior when TelemetryService reports telemetry disabled:
      // the orchestration layer never calls PostHogService.start()
      expect(service.isClientLoaded()).toBe(false);
      expect(mockPostHogConstructor).not.toHaveBeenCalled();
    });

    it('should silently ignore all capture calls', () => {
      service.capture('ignored_event_1', { data: 'test' });
      service.capture('ignored_event_2', { data: 'test2' });
      service.capture('ignored_event_3', {});

      expect(mockCapture).not.toHaveBeenCalled();
    });

    it('should silently ignore all identify calls', () => {
      service.identify('user-1', { name: 'Test' });
      service.identify('user-2', {});

      expect(mockIdentify).not.toHaveBeenCalled();
    });
  });

  describe('full toggle cycle: disabled → enabled → disabled', () => {
    it('should follow complete lifecycle correctly', async () => {
      // Phase 1: Disabled (default) — no client
      expect(service.isClientLoaded()).toBe(false);
      service.capture('should_not_send', {});
      expect(mockCapture).not.toHaveBeenCalled();

      // Phase 2: User enables telemetry → orchestration calls start()
      const startResult = await service.start(
        'phc_test_key',
        'https://app.posthog.com'
      );
      expect(startResult.success).toBe(true);
      expect(service.isClientLoaded()).toBe(true);
      expect(mockPostHogConstructor).toHaveBeenCalledTimes(1);

      // Phase 3: Capture event while enabled — should reach SDK
      service.capture('feature_used', { feature: 'search' });
      expect(mockCapture).toHaveBeenCalledTimes(1);
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 'feature_used',
        properties: { feature: 'search' },
      });

      // Phase 4: User disables telemetry → orchestration calls stop()
      service.stop();
      expect(service.isClientLoaded()).toBe(false);
      expect(mockShutdown).toHaveBeenCalledTimes(1); // shutdown() is called to cancel timers

      // Phase 5: Capture after disable — should be no-op
      mockCapture.mockClear();
      service.capture('should_not_send_after_disable', { data: 'gone' });
      expect(mockCapture).not.toHaveBeenCalled();
    });
  });

  describe('rapid toggle does not leak events', () => {
    it('should handle rapid start/stop/start/stop without leaking', async () => {
      // Start
      await service.start('key-1', 'https://host.com');
      service.capture('event_1', {});
      expect(mockCapture).toHaveBeenCalledTimes(1);

      // Quick stop
      service.stop();
      mockCapture.mockClear();

      // Capture during disabled — no-op
      service.capture('leaked_event', {});
      expect(mockCapture).not.toHaveBeenCalled();

      // Re-enable
      await service.start('key-2', 'https://host.com');
      service.capture('event_2', {});
      expect(mockCapture).toHaveBeenCalledTimes(1);

      // Final stop
      service.stop();
      mockCapture.mockClear();
      service.capture('final_leaked_event', {});
      expect(mockCapture).not.toHaveBeenCalled();
    });
  });
});
