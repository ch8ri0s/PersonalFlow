// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * PostHogService — Disabled State Unit Tests
 * Story 28.5: Verification — Zero Network Calls When Telemetry Disabled
 *
 * Verifies that when telemetry is disabled, PostHogService is inert:
 * no SDK loaded, no client created, all methods are no-ops.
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

describe('PostHogService — Disabled State (Story 28.5)', () => {
  let service: PostHogService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PostHogService();
    // Service is created but start() is never called — simulates disabled telemetry
  });

  describe('initial state without start()', () => {
    it('should not have client loaded', () => {
      expect(service.isClientLoaded()).toBe(false);
    });

    it('should not have called PostHog constructor', () => {
      expect(mockPostHogConstructor).not.toHaveBeenCalled();
    });
  });

  describe('capture() when disabled', () => {
    it('should be a no-op — no errors thrown', () => {
      expect(() =>
        service.capture('test_event', { key: 'value' })
      ).not.toThrow();
    });

    it('should not call PostHog SDK capture', () => {
      service.capture('test_event', { key: 'value' });
      expect(mockCapture).not.toHaveBeenCalled();
    });
  });

  describe('identify() when disabled', () => {
    it('should be a no-op — no errors thrown', () => {
      expect(() =>
        service.identify('user-123', { name: 'Test' })
      ).not.toThrow();
    });

    it('should not call PostHog SDK identify', () => {
      service.identify('user-123', { name: 'Test' });
      expect(mockIdentify).not.toHaveBeenCalled();
    });
  });

  describe('stop() when never started', () => {
    it('should be safe to call stop without start', () => {
      expect(() => service.stop()).not.toThrow();
    });

    it('should keep isClientLoaded false', () => {
      service.stop();
      expect(service.isClientLoaded()).toBe(false);
    });
  });
});
