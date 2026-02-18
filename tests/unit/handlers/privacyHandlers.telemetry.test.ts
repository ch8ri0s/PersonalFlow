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
vi.mock(
  '../../../src/services/kg/privacy/IntegrationManifest',
  () => ({
    getIntegrationManifest: vi.fn(),
    getAllIntegrationManifests: vi.fn(),
  })
);

import { registerPrivacyHandlers } from '../../../src/electron/handlers/migrated/privacyHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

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

    mockServices = {
      db: {
        isConnected: vi.fn().mockReturnValue(true),
      },
      kgEntityService: mockEntityService,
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
  });

  describe('kg:privacy:getTelemetryDataDescription', () => {
    it('should return data description with categories', async () => {
      const handler = handlers.get('kg:privacy:getTelemetryDataDescription');
      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data.categories).toBeInstanceOf(Array);
      expect(result.data.categories.length).toBeGreaterThan(0);
      expect(result.data.notice).toBeTruthy();
    });
  });
});
