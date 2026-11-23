/**
 * Analytics IPC Handlers Unit Tests
 * Story 28.3: page/track use PostHogService.isClientLoaded() (O(1) consent check).
 * getStatus delegates to TelemetryService (single consent authority).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerAnalyticsHandlers } from '../../../src/electron/handlers/migrated/analyticsHandlers';
import type { Services } from '../../../src/types/serviceManager';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock getSharedTelemetryService — used only by analytics:getStatus
const mockGetTelemetryStatus = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    success: true,
    data: { enabled: false, provider_configured: false },
  })
);
const mockGetSharedTelemetryService = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    getTelemetryStatus: mockGetTelemetryStatus,
  })
);
vi.mock('../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedTelemetryService: mockGetSharedTelemetryService,
}));

describe('Analytics IPC Handlers (Story 28.3)', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let mockServices: Services;
  let mockPostHogService: any;

  beforeEach(() => {
    vi.clearAllMocks();

    ({ factory, registeredHandlers } = makeMockFactory());

    mockPostHogService = {
      start: vi.fn().mockResolvedValue({ success: true, data: true }),
      stop: vi.fn(),
      capture: vi.fn(),
      identify: vi.fn(),
      flush: vi.fn().mockResolvedValue(undefined),
      isClientLoaded: vi.fn().mockReturnValue(false),
    };

    mockServices = {
      db: { isConnected: vi.fn().mockReturnValue(true) },
      postHogAnalyticsService: mockPostHogService,
      kgEntityService: {
        queryEntities: vi.fn(),
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
    } as any;

    registerAnalyticsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      // Exact set also proves requestConsent/setConsent are NOT registered.
      expectRegisteredChannels(factory, [
        'analytics:getStatus',
        'analytics:page',
        'analytics:track',
        'analytics:flush',
      ]);
    });
  });

  describe('analytics:getStatus', () => {
    it('should return enabled=false when telemetry is disabled', async () => {
      mockGetTelemetryStatus.mockResolvedValue({
        success: true,
        data: { enabled: false, provider_configured: false },
      });

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(false);
      expect(result.data.providerConfigured).toBe(false);
    });

    it('should return enabled=true when telemetry is enabled', async () => {
      mockGetTelemetryStatus.mockResolvedValue({
        success: true,
        data: { enabled: true, provider_configured: true },
      });

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(true);
      expect(result.data.providerConfigured).toBe(true);
    });

    it('should return failure when getTelemetryStatus fails', async () => {
      mockGetTelemetryStatus.mockResolvedValue({
        success: false,
        error: 'DB error',
      });

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('DB error');
    });

    it('should return failure when getSharedTelemetryService() throws', async () => {
      mockGetSharedTelemetryService.mockRejectedValueOnce(
        new Error('TelemetryService init failed')
      );

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('TelemetryService init failed');
    });

    it('should NEVER return API key or userId', async () => {
      mockGetTelemetryStatus.mockResolvedValue({
        success: true,
        data: { enabled: true, provider_configured: true },
      });

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.data).not.toHaveProperty('apiKey');
      expect(result.data).not.toHaveProperty('userId');
      expect(result.data).not.toHaveProperty('hasConsent');
    });
  });

  describe('analytics:page', () => {
    it('should block tracking when PostHog client is not loaded', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(false);

      const handler = registeredHandlers.get('analytics:page');
      const result = await handler.handler({
        page: '/dashboard',
        properties: { section: 'contacts' },
      });

      expect(result.success).toBe(true);
      expect(result.data.tracked).toBe(false);
      expect(result.data.reason).toBe('provider_not_active');
      expect(mockPostHogService.capture).not.toHaveBeenCalled();
    });

    it('should track page view when PostHog client is loaded', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const handler = registeredHandlers.get('analytics:page');
      const result = await handler.handler({
        page: '/dashboard',
        properties: { section: 'contacts' },
      });

      expect(result.success).toBe(true);
      expect(result.data.tracked).toBe(true);
      expect(result.data.page).toBe('/dashboard');
      expect(mockPostHogService.capture).toHaveBeenCalledWith('$pageview', {
        $current_url: '/dashboard',
        $pathname: '/dashboard',
        section: 'contacts',
      });
    });

    it('should redact record ids from the tracked route', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const handler = registeredHandlers.get('analytics:page');
      const result = await handler.handler({
        page: '/contacts/c0ffee00-dead-beef-cafe-000000000000',
      });

      expect(result.data.page).toBe('/contacts/:id');
      expect(mockPostHogService.capture).toHaveBeenCalledWith('$pageview', {
        $current_url: '/contacts/:id',
        $pathname: '/contacts/:id',
      });
    });

    it('should return provider_not_active when PostHog service is null', async () => {
      mockServices.postHogAnalyticsService = undefined as any;

      // Re-register with null service
      registeredHandlers.clear();
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerAnalyticsHandlers(factory, mockServices);

      const handler = registeredHandlers.get('analytics:page');
      const result = await handler.handler({ page: '/test' });

      expect(result.data.tracked).toBe(false);
      expect(result.data.reason).toBe('provider_not_active');
    });
  });

  describe('analytics:track', () => {
    it('should block tracking when PostHog client is not loaded', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(false);

      const handler = registeredHandlers.get('analytics:track');
      const result = await handler.handler({
        event: 'contact_created',
        properties: { source: 'manual' },
      });

      expect(result.success).toBe(true);
      expect(result.data.tracked).toBe(false);
      expect(result.data.reason).toBe('provider_not_active');
      expect(mockPostHogService.capture).not.toHaveBeenCalled();
    });

    it('should track event when PostHog client is loaded', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const handler = registeredHandlers.get('analytics:track');
      const result = await handler.handler({
        event: 'contact_created',
        properties: { source: 'manual' },
      });

      expect(result.success).toBe(true);
      expect(result.data.tracked).toBe(true);
      expect(result.data.event).toBe('contact_created');
      expect(mockPostHogService.capture).toHaveBeenCalledWith(
        'contact_created',
        { source: 'manual' }
      );
    });

    it('should track event without properties', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const handler = registeredHandlers.get('analytics:track');
      const result = await handler.handler({ event: 'app_opened' });

      expect(result.data.tracked).toBe(true);
      // The sanitizer always hands PostHog a concrete (empty) property bag.
      expect(mockPostHogService.capture).toHaveBeenCalledWith('app_opened', {});
    });

    it('should strip contact data from event properties', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const handler = registeredHandlers.get('analytics:track');
      await handler.handler({
        event: 'contact_field_edited',
        properties: {
          contactId: 'c0ffee00-dead-beef-cafe-000000000000',
          oldValue: 'jane@example.com',
          newValue: 'jane.doe@example.com',
          query: 'Jane Doe',
          fieldName: 'email',
          hasChanged: true,
        },
      });

      expect(mockPostHogService.capture).toHaveBeenCalledWith(
        'contact_field_edited',
        { fieldName: 'email', hasChanged: true }
      );
    });

    it('should return provider_not_active when PostHog service is null', async () => {
      mockServices.postHogAnalyticsService = undefined as any;

      registeredHandlers.clear();
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerAnalyticsHandlers(factory, mockServices);

      const handler = registeredHandlers.get('analytics:track');
      const result = await handler.handler({ event: 'test' });

      expect(result.data.tracked).toBe(false);
      expect(result.data.reason).toBe('provider_not_active');
    });
  });

  describe('analytics:flush', () => {
    it('should call postHogService.flush() and return flushed=true on success', async () => {
      const handler = registeredHandlers.get('analytics:flush');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.flushed).toBe(true);
      expect(mockPostHogService.flush).toHaveBeenCalledOnce();
    });

    it('should return flushed=false with reason when flush throws', async () => {
      mockPostHogService.flush.mockRejectedValueOnce(
        new Error('Network timeout')
      );

      const handler = registeredHandlers.get('analytics:flush');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.flushed).toBe(false);
      expect(result.data.reason).toBe('Network timeout');
    });

    it('should return flushed=false when postHogService is null', async () => {
      mockServices.postHogAnalyticsService = undefined as any;

      registeredHandlers.clear();
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;
      registerAnalyticsHandlers(factory, mockServices);

      const handler = registeredHandlers.get('analytics:flush');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.flushed).toBe(false);
      expect(result.data.reason).toBe('analytics_service_not_available');
    });
  });

  describe('O(1) consent check via isClientLoaded', () => {
    it('uses isClientLoaded() for page/track — no DB round-trip', async () => {
      mockPostHogService.isClientLoaded.mockReturnValue(true);

      const pageHandler = registeredHandlers.get('analytics:page');
      await pageHandler.handler({ page: '/test' });

      const trackHandler = registeredHandlers.get('analytics:track');
      await trackHandler.handler({ event: 'test' });

      expect(mockPostHogService.isClientLoaded).toHaveBeenCalledTimes(2);
    });
  });
});
