import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerAiHandlers } from '../../../src/electron/handlers/migrated/aiHandlers';

// Mock electron app (includes isReady/getPath for logger initialization)
vi.mock('electron', () => ({
  app: {
    isReady: vi.fn().mockReturnValue(true),
    getPath: vi.fn().mockReturnValue('/tmp'),
    getName: vi.fn().mockReturnValue('PersonalFlow'),
    getVersion: vi.fn().mockReturnValue('0.4.0'),
    getGPUInfo: vi.fn().mockResolvedValue({
      gpuDevice: [
        {
          vendor_id: 4318,
          device_id: 8710,
          active: true,
          driver_vendor: 'NVIDIA',
          driver_version: '535.0',
        },
      ],
      auxAttributes: {
        glRenderer: 'NVIDIA GeForce RTX 3080',
        glVendor: 'NVIDIA',
      },
    }),
  },
}));

// Mock electron-log (required by logger initialization)
vi.mock('electron-log', () => {
  const mockLog: any = vi.fn();
  mockLog.transports = {
    file: { resolvePathFn: null, level: 'info' },
    console: { level: 'info' },
  };
  mockLog.info = vi.fn();
  mockLog.warn = vi.fn();
  mockLog.error = vi.fn();
  mockLog.debug = vi.fn();
  return { default: mockLog };
});

// Mock os for HardwareCompatibilityService
vi.mock('os', () => ({
  default: {
    totalmem: vi.fn().mockReturnValue(16 * 1024 * 1024 * 1024),
    arch: vi.fn().mockReturnValue('arm64'),
    platform: vi.fn().mockReturnValue('darwin'),
    cpus: vi.fn().mockReturnValue(
      Array(10).fill({
        model: 'Apple M2 Pro',
        speed: 3500,
        times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 },
      })
    ),
  },
  totalmem: vi.fn().mockReturnValue(16 * 1024 * 1024 * 1024),
  arch: vi.fn().mockReturnValue('arm64'),
  platform: vi.fn().mockReturnValue('darwin'),
  cpus: vi.fn().mockReturnValue(
    Array(10).fill({
      model: 'Apple M2 Pro',
      speed: 3500,
      times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 },
    })
  ),
}));

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock serviceManager export used by aiHandlers
vi.mock('../../../src/electron/serviceManager', () => ({
  consumePendingHardwareRecommendation: vi.fn().mockReturnValue(null),
}));

// Test helpers
interface RegisteredHandler {
  channel: string;
  handler: (...args: any[]) => Promise<any>;
  schema: any;
  rateLimit?: any;
}

function createMockFactory() {
  const handlers: RegisteredHandler[] = [];
  return {
    register: vi.fn((config: RegisteredHandler) => {
      handlers.push(config);
    }),
    getHandler: (channel: string) =>
      handlers.find((h) => h.channel === channel)?.handler,
    handlers,
  };
}

function createMockServices() {
  return {
    kgIntelligenceService: {
      generateEmbedding: vi.fn(),
      extractEntities: vi.fn(),
      generateText: vi.fn(),
      analyzeDuplicates: vi.fn(),
      enrichEntity: vi.fn(),
      parseHtmlContent: vi.fn(),
      getProcessingStats: vi.fn(),
    },
    kgSettingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: null }),
      setSetting: vi.fn().mockResolvedValue({ success: true }),
    },
  } as any;
}

describe('AI Hardware IPC Handlers', () => {
  let factory: ReturnType<typeof createMockFactory>;
  let services: ReturnType<typeof createMockServices>;

  beforeEach(() => {
    vi.clearAllMocks();
    factory = createMockFactory();
    services = createMockServices();
    registerAiHandlers(factory as any, services);
  });

  it('registers ai:checkHardware channel', () => {
    const handler = factory.getHandler('ai:checkHardware');
    expect(handler).toBeDefined();
  });

  it('registers ai:getHardwareProfile channel', () => {
    const handler = factory.getHandler('ai:getHardwareProfile');
    expect(handler).toBeDefined();
  });

  it('registers ai:resetHardwareProfile channel', () => {
    const handler = factory.getHandler('ai:resetHardwareProfile');
    expect(handler).toBeDefined();
  });

  describe('ai:checkHardware', () => {
    it('returns hardware profile with verdict', async () => {
      const handler = factory.getHandler('ai:checkHardware')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.verdict).toBe('local-capable');
      expect(result.data.total_ram_gb).toBe(16);
      expect(result.data.is_apple_silicon).toBe(true);
    });

    it('persists profile as setting', async () => {
      const handler = factory.getHandler('ai:checkHardware')!;
      await handler({});

      expect(services.kgSettingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'ai_hardware_profile',
          category: 'ai',
        })
      );
    });

    it('sets provider preference based on verdict', async () => {
      const handler = factory.getHandler('ai:checkHardware')!;
      await handler({});

      // Apple Silicon 16GB → local-capable → auto
      expect(services.kgSettingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'ai_provider_preference',
          value: 'auto',
        })
      );
    });

    it('returns SERVICE_UNAVAILABLE when settings service is null', async () => {
      services.kgSettingsService = null;
      factory = createMockFactory();
      registerAiHandlers(factory as any, services);

      const handler = factory.getHandler('ai:checkHardware')!;
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Settings service not available');
    });

    it('returns error when setSetting throws', async () => {
      services.kgSettingsService.setSetting.mockRejectedValue(
        new Error('Database locked')
      );

      const handler = factory.getHandler('ai:checkHardware')!;
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to save hardware profile');
    });
  });

  describe('ai:getHardwareProfile', () => {
    it('returns null when no profile cached', async () => {
      const handler = factory.getHandler('ai:getHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('returns cached profile when available', async () => {
      const cachedProfile = {
        total_ram_gb: 16,
        cpu_arch: 'arm64',
        cpu_model: 'Apple M2 Pro',
        cpu_cores: 10,
        platform: 'darwin',
        is_apple_silicon: true,
        gpu: null,
        verdict: 'local-capable',
        verdict_reason: 'Apple Silicon',
        checked_at: '2026-01-01T00:00:00Z',
      };
      services.kgSettingsService.getSetting.mockResolvedValue({
        success: true,
        data: JSON.stringify(cachedProfile),
      });

      const handler = factory.getHandler('ai:getHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_ram_gb: 16,
        verdict: 'local-capable',
      });
    });

    it('returns null for invalid cached data', async () => {
      services.kgSettingsService.getSetting.mockResolvedValue({
        success: true,
        data: '{ invalid json',
      });

      const handler = factory.getHandler('ai:getHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('returns null for profile with invalid verdict value', async () => {
      const badProfile = {
        total_ram_gb: 16,
        cpu_arch: 'arm64',
        platform: 'darwin',
        is_apple_silicon: true,
        verdict: 'unknown-verdict',
        checked_at: '2026-01-01T00:00:00Z',
      };
      services.kgSettingsService.getSetting.mockResolvedValue({
        success: true,
        data: JSON.stringify(badProfile),
      });

      const handler = factory.getHandler('ai:getHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('returns null for profile missing required fields', async () => {
      const incompleteProfile = {
        total_ram_gb: 16,
        verdict: 'local-capable',
        checked_at: '2026-01-01T00:00:00Z',
        // missing: cpu_arch, platform, is_apple_silicon
      };
      services.kgSettingsService.getSetting.mockResolvedValue({
        success: true,
        data: JSON.stringify(incompleteProfile),
      });

      const handler = factory.getHandler('ai:getHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('ai:resetHardwareProfile', () => {
    it('clears both profile and preference', async () => {
      const handler = factory.getHandler('ai:resetHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(services.kgSettingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'ai_hardware_profile',
          value: null,
        })
      );
      expect(services.kgSettingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'ai_provider_preference',
          value: null,
        })
      );
    });

    it('returns error when settings service unavailable', async () => {
      services.kgSettingsService = null;
      // Re-register with null settings service
      factory = createMockFactory();
      registerAiHandlers(factory as any, services);

      const handler = factory.getHandler('ai:resetHardwareProfile')!;
      const result = await handler({});

      expect(result.success).toBe(false);
    });
  });

  describe('ai:getPendingHardwareRecommendation', () => {
    it('registers the channel', () => {
      const handler = factory.getHandler('ai:getPendingHardwareRecommendation');
      expect(handler).toBeDefined();
    });

    it('returns null when no pending recommendation', async () => {
      const handler = factory.getHandler(
        'ai:getPendingHardwareRecommendation'
      )!;
      const result = await handler({});
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('ai:getOllamaStatus', () => {
    it('registers the channel', () => {
      const handler = factory.getHandler('ai:getOllamaStatus');
      expect(handler).toBeDefined();
    });

    it('returns installed:false when fetch fails', async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi
        .fn()
        .mockRejectedValue(new Error('Connection refused'));

      const handler = factory.getHandler('ai:getOllamaStatus')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ installed: false, running: false });

      globalThis.fetch = originalFetch;
    });
  });
});
