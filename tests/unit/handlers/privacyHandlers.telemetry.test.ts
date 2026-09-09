/**
 * Privacy Handlers - Telemetry IPC Handler Tests
 * Story 6-10: No Telemetry by Default
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock logger before any imports
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock IntegrationManifest
vi.mock('../../../src/services/kg/privacy/IntegrationManifest', () => ({
  getIntegrationManifest: vi.fn(),
  getAllIntegrationManifests: vi.fn(),
}));

// Mock SecureConfigService — constructed inside the handler factory
const mockGetOAuthCredential = vi.hoisted(() =>
  vi.fn().mockResolvedValue(null)
);
vi.mock('../../../src/services/kg/SecureConfigService', () => ({
  SecureConfigService: class MockSecureConfigService {
    getOAuthCredential = mockGetOAuthCredential;
    async initialize() {}
  },
}));

import { registerPrivacyHandlers } from '../../../src/electron/handlers/migrated/privacyHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';

describe('Privacy Handlers - Telemetry (Story 6-10)', () => {
  let factory: IPCHandlerFactory;
  let handlers: Map<string, any>;
  let mockServices: Services;
  let mockEntityService: any;

  beforeEach(() => {
    handlers = new Map();

    factory = {
      register: vi.fn().mockImplementation((config) => {
        handlers.set(config.channel, config.handler);
      }),
    } as any;

    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'setting_1',
          type: 'Setting',
          properties: { key: 'telemetry_enabled', value: false },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'setting_1' },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
    };

    const mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
    };
    // Host privacy services are injected from the composition root — the
    // handlers throw rather than constructing their own (fail-closed).
    const auditLogService = new AuditLogService(
      mockDb as never,
      mockEntityService as never
    );
    const consentService = new ConsentService(
      mockDb as never,
      mockEntityService as never,
      auditLogService
    );

    mockServices = {
      db: mockDb,
      kgEntityService: mockEntityService,
      auditLogService,
      consentService,
      // Deliberately null: keeps the `?? new SecureConfigService` +
      // initialize() fallback branch in privacyHandlers covered.
      secureConfigService: null,
      postHogAnalyticsService: {
        start: vi.fn().mockResolvedValue({ success: true, data: true }),
        stop: vi.fn(),
        capture: vi.fn(),
        identify: vi.fn(),
        isClientLoaded: vi.fn().mockReturnValue(false),
      },
    } as any;

    registerPrivacyHandlers(factory, mockServices);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should register telemetry handlers', () => {
    expect(handlers.has('kg:privacy:getTelemetryStatus')).toBe(true);
    expect(handlers.has('kg:privacy:setTelemetryEnabled')).toBe(true);
    expect(handlers.has('kg:privacy:getTelemetryDataDescription')).toBe(true);
  });

  describe('kg:privacy:getTelemetryStatus', () => {
    it('should return disabled status by default', async () => {
      const handler = handlers.get('kg:privacy:getTelemetryStatus');
      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(false);
    });
  });

  describe('kg:privacy:setTelemetryEnabled', () => {
    it('should enable telemetry', async () => {
      const handler = handlers.get('kg:privacy:setTelemetryEnabled');
      const result = await handler({ enabled: true });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(true);
    });

    it('should disable telemetry', async () => {
      const handler = handlers.get('kg:privacy:setTelemetryEnabled');
      const result = await handler({ enabled: false });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(false);
    });

    it('setTelemetryEnabled(true) triggers PostHog start via TelemetryService', async () => {
      // Configure SecureConfigService mock to return an API key
      mockGetOAuthCredential.mockImplementation(
        (provider: string, key: string) => {
          if (provider === 'posthog' && key === 'api_key')
            return Promise.resolve('phc_test_key_123');
          if (provider === 'posthog' && key === 'host')
            return Promise.resolve(null);
          return Promise.resolve(null);
        }
      );

      const handler = handlers.get('kg:privacy:setTelemetryEnabled');
      const result = await handler({ enabled: true });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(true);
      expect(mockServices.postHogAnalyticsService.start).toHaveBeenCalledWith(
        'phc_test_key_123',
        'https://app.posthog.com'
      );
    });

    it('setTelemetryEnabled(false) triggers PostHog stop via TelemetryService', async () => {
      // First enable telemetry so provider_running becomes true
      mockGetOAuthCredential.mockImplementation(
        (provider: string, key: string) => {
          if (provider === 'posthog' && key === 'api_key')
            return Promise.resolve('phc_test_key_123');
          if (provider === 'posthog' && key === 'host')
            return Promise.resolve(null);
          return Promise.resolve(null);
        }
      );

      const handler = handlers.get('kg:privacy:setTelemetryEnabled');
      await handler({ enabled: true });

      // After start(), PostHog client is loaded
      mockServices.postHogAnalyticsService.isClientLoaded.mockReturnValue(true);

      // Now disable telemetry
      const result = await handler({ enabled: false });

      expect(result.success).toBe(true);
      expect(result.data.enabled).toBe(false);
      expect(mockServices.postHogAnalyticsService.stop).toHaveBeenCalled();
    });
  });

  describe('kg:privacy:getTelemetryDataDescription', () => {
    it('should return data description with categories', async () => {
      const handler = handlers.get('kg:privacy:getTelemetryDataDescription');
      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data.categories).toBeInstanceOf(Array);
      expect(result.data.categories.length).toBeGreaterThan(0);
      expect(result.data.notice).toContain(
        'No personal contact data, names, emails, or relationship information is ever collected.'
      );
    });
  });
});
