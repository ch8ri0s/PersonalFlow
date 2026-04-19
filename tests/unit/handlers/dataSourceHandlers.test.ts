/**
 * Generic Data Source IPC Handlers Tests - Factory Pattern
 * Story 5.10 Task 9.1: Tests for registerDataSourceHandlers()
 *
 * Verifies that the generic factory registers 6 standard channels per source
 * and that handlers correctly delegate to the DataSourceScanOrchestrator.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { z } from 'zod';
import {
  registerDataSourceHandlers,
  dataSourceScanStartSchema,
  dataSourceScanCancelSchema,
  dataSourceScanProgressSchema,
  dataSourceScanStatusSchema,
  dataSourceRefreshSchema,
  dataSourceDisconnectSchema,
} from '../../../src/electron/handlers/migrated/dataSourceHandlers';
import type { IPCHandlerConfig } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import type { DataSourceScanOrchestrator } from '../../../src/services/kg/integrations/scanning/DataSourceScanOrchestrator';

// Mock dependencies
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/electron/windowManager', () => ({
  getMainWindow: vi.fn(() => ({
    id: 1,
    webContents: { send: vi.fn() },
    isDestroyed: vi.fn(() => false),
  })),
}));

vi.mock(
  '../../../src/services/kg/integrations/ContactSuggestionPipeline',
  () => {
    const MockPipeline = vi.fn().mockImplementation(function (this: any) {
      this.processDiscoveredContacts = vi.fn().mockResolvedValue({
        success: true,
        data: {
          total_discovered: 5,
          suggestions_created: 3,
          duplicates_skipped: 1,
          noise_filtered: 1,
        },
      });
    });
    return { ContactSuggestionPipeline: MockPipeline };
  }
);

// ── Helpers ────────────────────────────────────────────────────────────

function createMockOrchestrator(): DataSourceScanOrchestrator {
  return {
    startScan: vi.fn().mockResolvedValue({ success: true }),
    cancelScan: vi.fn().mockResolvedValue({ success: true }),
    getProgress: vi.fn().mockReturnValue({
      success: true,
      data: {
        status: 'idle',
        total_emails: 0,
        scanned_emails: 0,
        discovered_contacts: 0,
        duplicates_skipped: 0,
        started_at: '',
      },
    }),
    getDiscoveredContacts: vi.fn().mockReturnValue({
      success: true,
      data: [],
    }),
    onProgress: vi.fn(),
  } as unknown as DataSourceScanOrchestrator;
}

function createMockServices(): Services {
  return {
    suggestionRepository: {
      clearBySource: vi.fn().mockResolvedValue(3),
    } as any,
  } as Services;
}

/**
 * Simulate the IPCHandlerFactory's validation + handler execution pipeline.
 */
async function invokeWithValidation(
  config: IPCHandlerConfig<any, any>,
  params: unknown
): Promise<{
  success: boolean;
  error?: string;
  code?: string;
  data?: any;
  details?: string[];
}> {
  if (config.schema) {
    const validation = config.schema.safeParse(params);
    if (!validation.success) {
      const details = validation.error.issues.map((issue: z.ZodIssue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      });
      return {
        success: false,
        error: `Invalid request parameters: ${details.join(', ')}`,
        code: 'VALIDATION_ERROR',
        details,
      };
    }
    return await config.handler(validation.data, {} as any, {} as any);
  }

  return await config.handler(params, {} as any, {} as any);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Generic Data Source IPC Handlers', () => {
  let registeredHandlers: Map<string, IPCHandlerConfig<any, any>>;
  let mockOrchestrator: DataSourceScanOrchestrator;
  let mockServices: Services;
  const sourceId = 'gmail';

  beforeEach(() => {
    vi.clearAllMocks();
    registeredHandlers = new Map();
    mockOrchestrator = createMockOrchestrator();
    mockServices = createMockServices();

    const factory = {
      register: vi.fn((config: IPCHandlerConfig<any, any>) => {
        registeredHandlers.set(config.channel, config);
      }),
      getMetrics: vi.fn(() => ({
        totalHandlers: registeredHandlers.size,
        registeredChannels: [],
      })),
    } as any;

    registerDataSourceHandlers(
      factory,
      mockServices,
      sourceId,
      mockOrchestrator
    );
  });

  afterEach(() => {
    registeredHandlers.clear();
  });

  // =====================================================================
  // Handler Registration
  // =====================================================================
  describe('Handler Registration', () => {
    it('should register all 6 standard channels for the given sourceId', () => {
      expect(registeredHandlers.size).toBe(6);
      expect(registeredHandlers.has(`datasource:${sourceId}:scan:start`)).toBe(
        true
      );
      expect(registeredHandlers.has(`datasource:${sourceId}:scan:cancel`)).toBe(
        true
      );
      expect(
        registeredHandlers.has(`datasource:${sourceId}:scan:progress`)
      ).toBe(true);
      expect(registeredHandlers.has(`datasource:${sourceId}:scan:status`)).toBe(
        true
      );
      expect(registeredHandlers.has(`datasource:${sourceId}:refresh`)).toBe(
        true
      );
      expect(registeredHandlers.has(`datasource:${sourceId}:disconnect`)).toBe(
        true
      );
    });

    it('should register channels for a different sourceId', () => {
      const otherHandlers = new Map<string, any>();
      const otherFactory = {
        register: vi.fn((config: any) =>
          otherHandlers.set(config.channel, config)
        ),
      } as any;

      registerDataSourceHandlers(
        otherFactory,
        mockServices,
        'outlook',
        createMockOrchestrator()
      );

      expect(otherHandlers.has('datasource:outlook:scan:start')).toBe(true);
      expect(otherHandlers.has('datasource:outlook:disconnect')).toBe(true);
    });

    it('should configure rate limiting for all handlers', () => {
      registeredHandlers.forEach((config, channel) => {
        expect(config.rateLimit).toBeDefined();
        expect(config.rateLimit!.maxRequests).toBeGreaterThan(0);
        expect(config.rateLimit!.windowMs).toBe(60000);
      });
    });

    it('should attach Zod schemas for all handlers', () => {
      registeredHandlers.forEach((config) => {
        expect(config.schema).toBeDefined();
      });
    });

    it('should use stricter rate limits for scan:start and refresh (2/min)', () => {
      const startConfig = registeredHandlers.get(
        `datasource:${sourceId}:scan:start`
      );
      const refreshConfig = registeredHandlers.get(
        `datasource:${sourceId}:refresh`
      );

      expect(startConfig!.rateLimit!.maxRequests).toBe(2);
      expect(refreshConfig!.rateLimit!.maxRequests).toBe(2);
    });

    it('should use relaxed rate limits for progress polling (60/min)', () => {
      const progressConfig = registeredHandlers.get(
        `datasource:${sourceId}:scan:progress`
      );
      expect(progressConfig!.rateLimit!.maxRequests).toBe(60);
    });
  });

  // =====================================================================
  // datasource:${sourceId}:scan:start
  // =====================================================================
  describe('datasource:${sourceId}:scan:start', () => {
    it('should delegate to orchestrator.startScan', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:start`
      )!.handler;

      const result = await handler({ incremental: false });

      expect(mockOrchestrator.startScan).toHaveBeenCalledWith({
        incremental: false,
        max_emails: undefined,
      });
      expect(result.success).toBe(true);
    });

    it('should pass incremental and max_emails options', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:start`
      )!.handler;

      await handler({ incremental: true, max_emails: 100 });

      expect(mockOrchestrator.startScan).toHaveBeenCalledWith({
        incremental: true,
        max_emails: 100,
      });
    });

    it('should setup progress listener with a callback function', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:start`
      )!.handler;

      await handler({ incremental: false });

      expect(mockOrchestrator.onProgress).toHaveBeenCalledWith(
        expect.any(Function)
      );
    });
  });

  // =====================================================================
  // datasource:${sourceId}:scan:cancel
  // =====================================================================
  describe('datasource:${sourceId}:scan:cancel', () => {
    it('should delegate to orchestrator.cancelScan', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:cancel`
      )!.handler;

      const result = await handler({});

      expect(mockOrchestrator.cancelScan).toHaveBeenCalledTimes(1);
      expect(result.success).toBe(true);
    });

    it('should return error when no scan is in progress', async () => {
      (mockOrchestrator.cancelScan as any).mockResolvedValue({
        success: false,
        error: 'No scan is currently in progress',
      });

      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:cancel`
      )!.handler;
      const result = await handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('No scan is currently in progress');
    });
  });

  // =====================================================================
  // datasource:${sourceId}:scan:progress
  // =====================================================================
  describe('datasource:${sourceId}:scan:progress', () => {
    it('should delegate to orchestrator.getProgress', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:progress`
      )!.handler;

      const result = await handler({});

      expect(mockOrchestrator.getProgress).toHaveBeenCalledTimes(1);
      expect(result.success).toBe(true);
      expect(result.data.status).toBe('idle');
    });
  });

  // =====================================================================
  // datasource:${sourceId}:scan:status
  // =====================================================================
  describe('datasource:${sourceId}:scan:status', () => {
    it('should delegate to orchestrator.getProgress (same as progress)', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:scan:status`
      )!.handler;

      const result = await handler({});

      expect(mockOrchestrator.getProgress).toHaveBeenCalledTimes(1);
      expect(result.success).toBe(true);
    });
  });

  // =====================================================================
  // datasource:${sourceId}:refresh
  // =====================================================================
  describe('datasource:${sourceId}:refresh', () => {
    it('should start incremental scan by default', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:refresh`
      )!.handler;

      await handler({});

      expect(mockOrchestrator.startScan).toHaveBeenCalledWith({
        incremental: true,
        max_emails: undefined,
      });
    });

    it('should start full scan when force=true', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:refresh`
      )!.handler;

      await handler({ force: true });

      expect(mockOrchestrator.startScan).toHaveBeenCalledWith({
        incremental: false,
        max_emails: 500,
      });
    });

    it('should use custom max_emails when provided with force', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:refresh`
      )!.handler;

      await handler({ force: true, max_emails: 200 });

      expect(mockOrchestrator.startScan).toHaveBeenCalledWith({
        incremental: false,
        max_emails: 200,
      });
    });

    it('should setup progress listener with a callback function', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:refresh`
      )!.handler;

      await handler({});

      expect(mockOrchestrator.onProgress).toHaveBeenCalledWith(
        expect.any(Function)
      );
    });
  });

  // =====================================================================
  // datasource:${sourceId}:disconnect
  // =====================================================================
  describe('datasource:${sourceId}:disconnect', () => {
    it('should return success with disconnect info', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:disconnect`
      )!.handler;

      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.source_id).toBe(sourceId);
      expect(result.data.suggestions_cleared).toBe(3);
    });

    it('should cancel active scan during disconnect', async () => {
      (mockOrchestrator.getProgress as any).mockReturnValue({
        success: true,
        data: { status: 'scanning' },
      });
      (mockOrchestrator.cancelScan as any).mockResolvedValue({ success: true });

      const handler = registeredHandlers.get(
        `datasource:${sourceId}:disconnect`
      )!.handler;
      await handler({});

      expect(mockOrchestrator.cancelScan).toHaveBeenCalledTimes(1);
    });

    it('should not cancel when no scan is active', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:disconnect`
      )!.handler;
      await handler({});

      expect(mockOrchestrator.cancelScan).not.toHaveBeenCalled();
    });

    it('should clear suggestions for this source', async () => {
      const handler = registeredHandlers.get(
        `datasource:${sourceId}:disconnect`
      )!.handler;
      await handler({});

      expect(
        mockServices.suggestionRepository!.clearBySource
      ).toHaveBeenCalledWith(`${sourceId}_scan`);
    });

    it('should handle missing suggestionRepository gracefully', async () => {
      const servicesWithoutRepo = {
        ...mockServices,
        suggestionRepository: undefined,
      };
      const handlers2 = new Map<string, any>();
      const factory2 = {
        register: vi.fn((config: any) => handlers2.set(config.channel, config)),
      } as any;

      registerDataSourceHandlers(
        factory2,
        servicesWithoutRepo as Services,
        sourceId,
        mockOrchestrator
      );

      const handler = handlers2.get(
        `datasource:${sourceId}:disconnect`
      ).handler;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data.suggestions_cleared).toBe(0);
    });

    it('should handle suggestion clearing failure gracefully', async () => {
      (
        mockServices.suggestionRepository!.clearBySource as any
      ).mockRejectedValue(new Error('DB connection failed'));

      const handler = registeredHandlers.get(
        `datasource:${sourceId}:disconnect`
      )!.handler;
      const result = await handler({});

      // Should still succeed — suggestion clearing is best-effort
      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.suggestions_cleared).toBe(0);
    });
  });

  // =====================================================================
  // Zod Schema Validation
  // =====================================================================
  describe('Zod Schema Validation', () => {
    describe('dataSourceScanStartSchema', () => {
      it('should accept empty object (defaults apply)', () => {
        const result = dataSourceScanStartSchema.safeParse({});
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.incremental).toBe(false);
          expect(result.data.max_emails).toBeUndefined();
        }
      });

      it('should reject undefined', () => {
        expect(dataSourceScanStartSchema.safeParse(undefined).success).toBe(
          false
        );
      });

      it('should accept valid incremental and max_emails', () => {
        const result = dataSourceScanStartSchema.safeParse({
          incremental: true,
          max_emails: 500,
        });
        expect(result.success).toBe(true);
      });

      it('should reject non-positive max_emails', () => {
        expect(
          dataSourceScanStartSchema.safeParse({ max_emails: 0 }).success
        ).toBe(false);
        expect(
          dataSourceScanStartSchema.safeParse({ max_emails: -1 }).success
        ).toBe(false);
      });

      it('should reject non-integer max_emails', () => {
        expect(
          dataSourceScanStartSchema.safeParse({ max_emails: 1.5 }).success
        ).toBe(false);
      });
    });

    describe('dataSourceScanCancelSchema', () => {
      it('should accept empty object', () => {
        expect(dataSourceScanCancelSchema.safeParse({}).success).toBe(true);
      });

      it('should reject undefined', () => {
        expect(dataSourceScanCancelSchema.safeParse(undefined).success).toBe(
          false
        );
      });
    });

    describe('dataSourceScanProgressSchema', () => {
      it('should accept empty object', () => {
        expect(dataSourceScanProgressSchema.safeParse({}).success).toBe(true);
      });

      it('should reject undefined', () => {
        expect(dataSourceScanProgressSchema.safeParse(undefined).success).toBe(
          false
        );
      });
    });

    describe('dataSourceScanStatusSchema', () => {
      it('should accept empty object', () => {
        expect(dataSourceScanStatusSchema.safeParse({}).success).toBe(true);
      });

      it('should reject undefined', () => {
        expect(dataSourceScanStatusSchema.safeParse(undefined).success).toBe(
          false
        );
      });
    });

    describe('dataSourceRefreshSchema', () => {
      it('should accept empty object', () => {
        expect(dataSourceRefreshSchema.safeParse({}).success).toBe(true);
      });

      it('should reject undefined', () => {
        expect(dataSourceRefreshSchema.safeParse(undefined).success).toBe(
          false
        );
      });

      it('should accept force and max_emails', () => {
        const result = dataSourceRefreshSchema.safeParse({
          force: true,
          max_emails: 100,
        });
        expect(result.success).toBe(true);
      });

      it('should reject non-positive max_emails', () => {
        expect(
          dataSourceRefreshSchema.safeParse({ max_emails: 0 }).success
        ).toBe(false);
      });
    });

    describe('dataSourceDisconnectSchema', () => {
      it('should accept empty object', () => {
        expect(dataSourceDisconnectSchema.safeParse({}).success).toBe(true);
      });

      it('should reject undefined', () => {
        expect(dataSourceDisconnectSchema.safeParse(undefined).success).toBe(
          false
        );
      });
    });

    describe('full pipeline validation (Zod → handler)', () => {
      it('scan:start should REJECT undefined params', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:scan:start`
        )!;
        const result = await invokeWithValidation(config, undefined);

        expect(result.success).toBe(false);
        expect(result.code).toBe('VALIDATION_ERROR');
      });

      it('scan:start should ACCEPT empty object with defaults', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:scan:start`
        )!;
        const result = await invokeWithValidation(config, {});

        expect(result.success).toBe(true);
      });

      it('scan:cancel should REJECT null params', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:scan:cancel`
        )!;
        const result = await invokeWithValidation(config, null);

        expect(result.success).toBe(false);
        expect(result.code).toBe('VALIDATION_ERROR');
      });

      it('disconnect should REJECT array params', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:disconnect`
        )!;
        const result = await invokeWithValidation(config, []);

        expect(result.success).toBe(false);
        expect(result.code).toBe('VALIDATION_ERROR');
      });

      it('refresh should REJECT string params', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:refresh`
        )!;
        const result = await invokeWithValidation(config, 'invalid');

        expect(result.success).toBe(false);
        expect(result.code).toBe('VALIDATION_ERROR');
      });

      it('refresh should ACCEPT force=true', async () => {
        const config = registeredHandlers.get(
          `datasource:${sourceId}:refresh`
        )!;
        const result = await invokeWithValidation(config, { force: true });

        expect(result.success).toBe(true);
      });
    });
  });
});
