// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(),
}));

const mockPostHogInstance = vi.hoisted(() => ({
  capture: vi.fn(),
  identify: vi.fn(),
  shutdown: vi.fn(),
  flush: vi.fn(),
}));

const mockPostHogConstructor = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/utils/logger', () => ({
  logger: mockLogger,
}));

vi.mock('posthog-node', () => ({
  PostHog: class MockPostHog {
    capture = mockPostHogInstance.capture;
    identify = mockPostHogInstance.identify;
    shutdown = mockPostHogInstance.shutdown;
    flush = mockPostHogInstance.flush;

    constructor(...args: any[]) {
      mockPostHogConstructor(...args);
    }
  },
}));

import { PostHogService } from '../../../../src/services/kg/integrations/PostHogService';

describe('PostHogService', () => {
  let service: PostHogService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PostHogService();
  });

  describe('constructor', () => {
    it('instantiates with no args and client is null', () => {
      service.capture('test_event');
      expect(mockPostHogInstance.capture).not.toHaveBeenCalled();
    });
  });

  describe('start()', () => {
    it('returns success ServiceResult on successful start', async () => {
      const result = await service.start(
        'phc_test_key',
        'https://app.posthog.com'
      );

      expect(result).toEqual({ success: true, data: true });
      expect(mockPostHogConstructor).toHaveBeenCalledWith('phc_test_key', {
        host: 'https://app.posthog.com',
        flushInterval: 10000,
        disableGeoip: true,
      });
      expect(mockLogger.info).toHaveBeenCalledWith('PostHogService started');
    });

    it('is idempotent — returns early if already started', async () => {
      await service.start('key', 'https://host.com');
      mockPostHogConstructor.mockClear();

      const result = await service.start('key2', 'https://other.com');

      expect(result).toEqual({ success: true, data: true });
      expect(mockPostHogConstructor).not.toHaveBeenCalled();
    });

    it('returns failure ServiceResult when dynamic import throws', async () => {
      // Make the capture fn throw on next call to simulate broken client
      // Instead, we need start() itself to fail. The constructor is inside start().
      // We can make the constructor throw by temporarily changing the mock behavior.
      mockPostHogConstructor.mockImplementationOnce(() => {
        throw new Error('Module not found');
      });

      const result = await service.start('key', 'host');

      expect(result).toEqual({
        success: false,
        error: 'Module not found',
      });
      expect(mockLogger.error).toHaveBeenCalled();
    });
  });

  describe('stop()', () => {
    it('makes client-dependent operations no-ops after stop', async () => {
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com');
      vi.clearAllMocks();
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);

      service.stop();

      service.capture('event_after_stop');
      service.identify('user_after_stop');

      expect(mockPostHogInstance.capture).not.toHaveBeenCalled();
      expect(mockPostHogInstance.identify).not.toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('PostHogService stopped');
    });

    it('calls client.shutdown() on stop to cancel background timers', async () => {
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com');
      service.stop();

      expect(mockPostHogInstance.shutdown).toHaveBeenCalled();
    });

    it('resets distinctId on stop', async () => {
      await service.start('key', 'https://host.com');
      service.identify('user_123');
      service.stop();

      // After restart, distinctId should be back to anonymous
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key2', 'https://host.com');
      service.capture('test_event');

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith(
        expect.objectContaining({ distinctId: 'anonymous' })
      );
    });
  });

  describe('capture()', () => {
    it('calls client.capture() with anonymous distinctId when started', async () => {
      await service.start('key', 'https://host.com');

      service.capture('button_clicked', { page: 'home' });

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 'button_clicked',
        properties: { page: 'home' },
      });
    });

    it('uses distinctId set by identify()', async () => {
      await service.start('key', 'https://host.com');
      service.identify('user_456');

      service.capture('button_clicked', { page: 'home' });

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith({
        distinctId: 'user_456',
        event: 'button_clicked',
        properties: { page: 'home' },
      });
    });

    it('is a no-op and does not throw when not started', () => {
      expect(() => service.capture('test_event')).not.toThrow();
      expect(mockPostHogInstance.capture).not.toHaveBeenCalled();
    });

    it('is a no-op after stop', async () => {
      await service.start('key', 'https://host.com');
      service.stop();

      service.capture('event_after_stop', { foo: 'bar' });

      expect(mockPostHogInstance.capture).not.toHaveBeenCalled();
    });
  });

  describe('identify()', () => {
    it('calls client.identify() with correct args when started', async () => {
      await service.start('key', 'https://host.com');

      service.identify('user_123', { plan: 'pro' });

      expect(mockPostHogInstance.identify).toHaveBeenCalledWith({
        distinctId: 'user_123',
        properties: { plan: 'pro' },
      });
    });

    it('is a no-op and does not throw when not started', () => {
      expect(() => service.identify('user_123')).not.toThrow();
      expect(mockPostHogInstance.identify).not.toHaveBeenCalled();
    });
  });

  describe('flush()', () => {
    it('calls client.flush() when started', async () => {
      mockPostHogInstance.flush.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com');

      await service.flush();

      expect(mockPostHogInstance.flush).toHaveBeenCalledOnce();
    });

    it('is a no-op when client is null (not started)', async () => {
      await service.flush();

      expect(mockPostHogInstance.flush).not.toHaveBeenCalled();
    });

    it('catches and logs errors without throwing', async () => {
      await service.start('key', 'https://host.com');
      mockPostHogInstance.flush.mockRejectedValueOnce(
        new Error('Network error')
      );

      await expect(service.flush()).resolves.toBeUndefined();

      expect(mockLogger.error).toHaveBeenCalledWith(
        'PostHogService flush error',
        expect.any(Error)
      );
    });
  });

  describe('no consent logic', () => {
    it('does not have consent-related methods', () => {
      const proto = Object.getOwnPropertyNames(PostHogService.prototype);
      expect(proto).not.toContain('checkOrCreateConsent');
      expect(proto).not.toContain('hasConsent');
      expect(proto).not.toContain('revokeConsent');
    });
  });

  describe('install id and super properties', () => {
    it('uses the distinctId passed to start()', async () => {
      await service.start('key', 'https://host.com', {
        distinctId: 'install-1',
      });
      service.capture('evt');

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith(
        expect.objectContaining({ distinctId: 'install-1' })
      );
    });

    it('merges constructor defaults, start() super properties, then event properties', async () => {
      service = new PostHogService({
        default_super_properties: { $app_version: '2.0.4', $os: 'Mac OS X' },
      });
      await service.start('key', 'https://host.com', {
        super_properties: { $os: 'Linux' },
      });
      service.capture('evt', { $app_version: 'override', count: 3 });

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 'evt',
        properties: { $app_version: 'override', $os: 'Linux', count: 3 },
      });
    });

    it('drops start() super properties and id after stop()', async () => {
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com', {
        distinctId: 'install-1',
        super_properties: { a: 1 },
      });
      service.stop();
      await service.start('key', 'https://host.com');
      service.capture('evt');

      expect(mockPostHogInstance.capture).toHaveBeenCalledWith({
        distinctId: 'anonymous',
        event: 'evt',
        properties: {},
      });
    });
  });

  describe('shutdown()', () => {
    it('awaits client.shutdown with the timeout so the last batch is delivered', async () => {
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com');

      await service.shutdown(1500);

      expect(mockPostHogInstance.shutdown).toHaveBeenCalledWith(1500);
      expect(service.isClientLoaded()).toBe(false);
    });

    it('uses a bounded default timeout', async () => {
      mockPostHogInstance.shutdown.mockResolvedValue(undefined);
      await service.start('key', 'https://host.com');

      await service.shutdown();

      expect(mockPostHogInstance.shutdown).toHaveBeenCalledWith(3000);
    });

    it('is a no-op when not started', async () => {
      await service.shutdown();
      expect(mockPostHogInstance.shutdown).not.toHaveBeenCalled();
    });

    it('logs and swallows shutdown errors', async () => {
      await service.start('key', 'https://host.com');
      mockPostHogInstance.shutdown.mockRejectedValueOnce(new Error('offline'));

      await expect(service.shutdown()).resolves.toBeUndefined();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'PostHogService shutdown error',
        expect.any(Error)
      );
    });
  });
});
