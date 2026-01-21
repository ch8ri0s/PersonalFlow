/**
 * Reusable Handler Test Template for PersonalFlow IPC Handlers
 *
 * Provides utilities and patterns for testing IPC handlers with:
 * - Mock service factories
 * - Database setup/teardown
 * - Common test assertions
 * - Rate limiting validation
 * - Error handling verification
 * - Schema validation helpers
 *
 * @module tests/helpers/handler-test-template
 * @example
 * ```typescript
 * import { createHandlerTestSuite, mockIPCHandlerFactory } from '@tests/helpers/handler-test-template';
 *
 * describe('My Handler Tests', () => {
 *   const suite = createHandlerTestSuite({
 *     handlerName: 'aiHandlers',
 *     setupServices: () => ({
 *       kgIntelligenceService: {
 *         generateText: vi.fn(),
 *         summarize: vi.fn(),
 *       },
 *     }),
 *   });
 *
 *   beforeEach(async () => {
 *     await suite.setup();
 *   });
 *
 *   afterEach(async () => {
 *     await suite.teardown();
 *   });
 *
 *   it('should handle AI request', async () => {
 *     // Your test here
 *   });
 * });
 * ```
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Services } from '../../src/types/serviceManager';
import type { IPCHandlerFactory } from '../../src/electron/handlers/ipcHandlerFactory';
import type { ServiceResult } from '../../src/types/services';
import {
  createTestDatabase,
  teardownTestDatabase,
  type TestDatabase,
} from './test-database';

// ============================================================================
// Mock Factory Utilities
// ============================================================================

/**
 * Create a mock IPCHandlerFactory that stores registered handlers
 */
export function mockIPCHandlerFactory(): {
  factory: IPCHandlerFactory;
  registeredHandlers: Map<string, any>;
} {
  const registeredHandlers = new Map<string, any>();

  const factory = {
    register: vi.fn((config) => {
      registeredHandlers.set(config.channel, config);
    }),
    handle: vi.fn(),
    unregister: vi.fn(),
    unregisterAll: vi.fn(),
    getMetrics: vi.fn(),
    resetMetrics: vi.fn(),
    setSecurityConfig: vi.fn(),
  } as any;

  return { factory, registeredHandlers };
}

/**
 * Create a complete mock Services object with common service stubs
 */
export function createMockServices(overrides: Partial<Services> = {}): Services {
  const defaultServices: Services = {
    // Core Infrastructure
    db: {
      db: null,
      all: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      run: vi.fn().mockResolvedValue({ changes: 0 }),
      exec: vi.fn().mockResolvedValue(undefined),
      prepare: vi.fn().mockReturnValue({
        run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
        get: vi.fn().mockReturnValue(null),
        all: vi.fn().mockReturnValue([]),
      }),
    } as any,
    opikService: null,

    // THE 7 CORE KNOWLEDGE GRAPH SERVICES
    kgEntityService: {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      deleteEntity: vi.fn(),
      searchEntities: vi.fn(),
      getEntitiesByIds: vi.fn(),
      queryEntities: vi.fn(),
    },
    kgRelationshipService: {
      createRelation: vi.fn(),
      getRelation: vi.fn(),
      queryRelations: vi.fn(),
      deleteRelation: vi.fn(),
      traverseRelations: vi.fn(),
      getRelationNetwork: vi.fn(),
    },
    kgSearchService: {
      searchByName: vi.fn(),
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      semanticSearch: vi.fn(),
      findDuplicates: vi.fn(),
      quickSearch: vi.fn(),
      getCompanyDashboard: vi.fn(),
    },
    kgIntelligenceService: {
      generateText: vi.fn(),
      summarize: vi.fn(),
      enrichEntity: vi.fn(),
      extractEntities: vi.fn(),
      generateEmbedding: vi.fn(),
    },
    kgWorkflowService: {
      createContact: vi.fn(),
      updateContact: vi.fn(),
      importData: vi.fn(),
      deduplicateAllEntities: vi.fn(),
    },
    kgEntityMergeService: {
      mergeEntities: vi.fn(),
      previewMerge: vi.fn(),
      findMergeCandidates: vi.fn(),
    },
    kgContactWorkflowService: {
      createContact: vi.fn(),
      updateContact: vi.fn(),
    },
    kgContactRelationService: {
      addRelation: vi.fn(),
      removeRelation: vi.fn(),
      getRelations: vi.fn(),
    },
    kgDuplicateReviewService: {
      findDuplicates: vi.fn(),
      reviewDuplicate: vi.fn(),
      approveMerge: vi.fn(),
    },
    kgSettingsService: {
      get: vi.fn(),
      set: vi.fn(),
      getAll: vi.fn(),
      delete: vi.fn(),
    },
    kgUserService: {
      getCurrentUser: vi.fn(),
      createUser: vi.fn(),
      updateUser: vi.fn(),
    },

    // CSV BULK IMPORT SERVICES
    csvParserService: null,
    columnMappingService: null,
    validationService: null,
    duplicateDetectionService: null,
    bulkImportService: null,
    entityService: null,

    // INTEGRATION SERVICES
    appleSyncService: null,
    postHogAnalyticsService: null,
    gmailService: null,
    linkedInService: null,
    analyticsService: null,
    connectorAnalytics: null,

    // Legacy Services
    contactService: null,
    settingsService: null,
    userService: null,
  };

  return {
    ...defaultServices,
    ...overrides,
  };
}

// ============================================================================
// Mock Service Result Factories
// ============================================================================

/**
 * Create a successful ServiceResult mock
 */
export function mockSuccessResult<T>(data: T): ServiceResult<T> {
  return {
    success: true,
    data,
  };
}

/**
 * Create a failed ServiceResult mock
 */
export function mockErrorResult(
  error: string,
  code: string = 'INTERNAL_ERROR'
): ServiceResult<never> {
  return {
    success: false,
    error,
    code,
  };
}

/**
 * Create a service unavailable error result
 */
export function mockServiceUnavailable(
  serviceName: string
): ServiceResult<never> {
  return mockErrorResult(`${serviceName} not available`, 'SERVICE_UNAVAILABLE');
}

// ============================================================================
// Test Assertion Helpers
// ============================================================================

/**
 * Assert that a handler was registered with expected configuration
 */
export function assertHandlerRegistered(
  registeredHandlers: Map<string, any>,
  channel: string,
  expectedConfig?: {
    hasSchema?: boolean;
    maxRequests?: number;
    windowMs?: number;
  }
): void {
  expect(registeredHandlers.has(channel)).toBe(true);

  if (expectedConfig) {
    const handler = registeredHandlers.get(channel);

    if (expectedConfig.hasSchema !== undefined) {
      if (expectedConfig.hasSchema) {
        expect(handler.schema).toBeDefined();
        expect(handler.schema).not.toBeNull();
        expect(handler.schema).toHaveProperty('parse');
      } else {
        // Schema can be null or undefined
        expect(handler.schema == null).toBe(true);
      }
    }

    if (expectedConfig.maxRequests !== undefined) {
      expect(handler.rateLimit).toBeDefined();
      expect(handler.rateLimit.maxRequests).toBe(expectedConfig.maxRequests);
    }

    if (expectedConfig.windowMs !== undefined) {
      expect(handler.rateLimit).toBeDefined();
      expect(handler.rateLimit.windowMs).toBe(expectedConfig.windowMs);
    }
  }
}

/**
 * Assert that a handler returns a successful result
 */
export async function assertHandlerSuccess<T>(
  handler: any,
  params: any,
  expectedDataMatcher?: (data: T) => void
): Promise<ServiceResult<T>> {
  const result = await handler.handler(params);

  expect(result.success).toBe(true);
  expect(result.error).toBeUndefined();

  if (expectedDataMatcher) {
    expectedDataMatcher(result.data);
  }

  return result;
}

/**
 * Assert that a handler returns an error result
 */
export async function assertHandlerError(
  handler: any,
  params: any,
  expectedError?: string | RegExp,
  expectedCode?: string
): Promise<ServiceResult<never>> {
  const result = await handler.handler(params);

  expect(result.success).toBe(false);
  expect(result.error).toBeDefined();

  if (expectedError) {
    if (typeof expectedError === 'string') {
      expect(result.error).toBe(expectedError);
    } else {
      expect(result.error).toMatch(expectedError);
    }
  }

  if (expectedCode) {
    expect(result.code).toBe(expectedCode);
  }

  return result;
}

/**
 * Assert that a handler throws an exception
 */
export async function assertHandlerThrows(
  handler: any,
  params: any,
  expectedError?: string | RegExp
): Promise<void> {
  if (expectedError) {
    await expect(handler.handler(params)).rejects.toThrow(expectedError);
  } else {
    await expect(handler.handler(params)).rejects.toThrow();
  }
}

/**
 * Assert that a service method was called with expected arguments
 */
export function assertServiceCalled(
  mockFn: any,
  expectedArgs?: any[],
  callIndex: number = 0
): void {
  expect(mockFn).toHaveBeenCalled();

  if (expectedArgs) {
    expect(mockFn).toHaveBeenNthCalledWith(callIndex + 1, ...expectedArgs);
  }
}

/**
 * Assert that a service method was not called
 */
export function assertServiceNotCalled(mockFn: any): void {
  expect(mockFn).not.toHaveBeenCalled();
}

// ============================================================================
// Rate Limiting Test Helpers
// ============================================================================

/**
 * Assert handler has rate limiting configured
 */
export function assertRateLimitConfig(
  registeredHandlers: Map<string, any>,
  channel: string,
  maxRequests: number,
  windowMs: number = 60000
): void {
  const handler = registeredHandlers.get(channel);
  expect(handler.rateLimit).toBeDefined();
  expect(handler.rateLimit.maxRequests).toBe(maxRequests);
  expect(handler.rateLimit.windowMs).toBe(windowMs);
}

/**
 * Compare rate limits between handlers
 */
export function assertStricterRateLimit(
  registeredHandlers: Map<string, any>,
  stricterChannel: string,
  lesserChannel: string
): void {
  const stricter = registeredHandlers.get(stricterChannel);
  const lesser = registeredHandlers.get(lesserChannel);

  expect(stricter.rateLimit).toBeDefined();
  expect(lesser.rateLimit).toBeDefined();
  expect(stricter.rateLimit.maxRequests).toBeLessThan(
    lesser.rateLimit.maxRequests
  );
}

// ============================================================================
// Handler Test Suite Factory
// ============================================================================

export interface HandlerTestSuiteConfig {
  /**
   * Handler name for logging/debugging
   */
  handlerName: string;

  /**
   * Function to create mock services for the handler
   */
  setupServices: () => Partial<Services>;

  /**
   * Optional function to register the handler
   * If not provided, you must register handlers manually in beforeEach
   */
  registerHandler?: (factory: IPCHandlerFactory, services: Services) => void;

  /**
   * Whether to create a test database (default: false)
   */
  useDatabase?: boolean;

  /**
   * Database configuration if useDatabase is true
   */
  databaseConfig?: {
    mode?: 'memory' | 'file';
    verbose?: boolean;
  };
}

export interface HandlerTestSuite {
  factory: IPCHandlerFactory;
  registeredHandlers: Map<string, any>;
  mockServices: Services;
  database?: TestDatabase;
  setup: () => Promise<void>;
  teardown: () => Promise<void>;
  resetMocks: () => void;
}

/**
 * Create a complete test suite for handler testing
 *
 * @example
 * ```typescript
 * describe('AI Handlers', () => {
 *   const suite = createHandlerTestSuite({
 *     handlerName: 'aiHandlers',
 *     setupServices: () => ({
 *       kgIntelligenceService: {
 *         generateText: vi.fn().mockResolvedValue({
 *           success: true,
 *           data: { text: 'Generated text' }
 *         }),
 *       },
 *     }),
 *     registerHandler: (factory, services) => {
 *       registerAIHandlers(factory, services);
 *     },
 *   });
 *
 *   beforeEach(async () => {
 *     await suite.setup();
 *   });
 *
 *   afterEach(async () => {
 *     await suite.teardown();
 *   });
 *
 *   it('should generate text', async () => {
 *     const handler = suite.registeredHandlers.get('kg:ai:generateText');
 *     const result = await handler.handler({ prompt: 'Test' });
 *     expect(result.success).toBe(true);
 *   });
 * });
 * ```
 */
export function createHandlerTestSuite(
  config: HandlerTestSuiteConfig
): HandlerTestSuite {
  const {
    handlerName,
    setupServices,
    registerHandler,
    useDatabase = false,
    databaseConfig = {},
  } = config;

  const { factory, registeredHandlers } = mockIPCHandlerFactory();
  const mockServices = createMockServices(setupServices());
  let database: TestDatabase | undefined;

  const suite: HandlerTestSuite = {
    factory,
    registeredHandlers,
    mockServices,
    database: undefined,

    setup: async () => {
      // Clear registered handlers
      registeredHandlers.clear();

      // Reset all mocks
      vi.clearAllMocks();

      // Create database if needed
      if (useDatabase) {
        database = await createTestDatabase(databaseConfig);
        mockServices.db = database.instance as any;
        suite.database = database;
      }

      // Register handler if provided
      if (registerHandler) {
        registerHandler(factory, mockServices);
      }
    },

    teardown: async () => {
      // Close database if created
      if (database) {
        await teardownTestDatabase(database);
        database = undefined;
        suite.database = undefined;
      }

      // Clear mocks
      vi.clearAllMocks();
    },

    resetMocks: () => {
      vi.clearAllMocks();
    },
  };

  return suite;
}

// ============================================================================
// Common Test Pattern Generators
// ============================================================================

/**
 * Generate standard handler registration tests
 */
export function generateRegistrationTests(
  registeredHandlers: Map<string, any>,
  expectedChannels: Array<{
    channel: string;
    hasSchema?: boolean;
    maxRequests?: number;
    windowMs?: number;
  }>
): void {
  describe('Handler Registration', () => {
    it(`should register all ${expectedChannels.length} handlers`, () => {
      expect(registeredHandlers.size).toBe(expectedChannels.length);
    });

    expectedChannels.forEach(({ channel, hasSchema, maxRequests, windowMs }) => {
      it(`should register ${channel} handler`, () => {
        assertHandlerRegistered(registeredHandlers, channel, {
          hasSchema,
          maxRequests,
          windowMs,
        });
      });
    });
  });
}

/**
 * Generate standard service unavailable tests
 *
 * NOTE: This function generates tests that expect the handler to return
 * SERVICE_UNAVAILABLE errors when services are not available. Your handler
 * must check if the service exists before using it.
 *
 * @param registeredHandlers Map of registered handlers
 * @param mockServices Services object to modify (will set services to null)
 * @param tests Array of test configurations
 */
export function generateServiceUnavailableTests(
  registeredHandlers: Map<string, any>,
  mockServices: Services,
  tests: Array<{
    channel: string;
    serviceName: keyof Services;
    params: any;
    expectedError?: string;
  }>
): void {
  describe('Service Unavailable Error Handling', () => {
    tests.forEach(({ channel, serviceName, params, expectedError }) => {
      it(`should handle ${channel} when service not available`, async () => {
        // Temporarily set service to null
        const originalService = mockServices[serviceName];
        (mockServices as any)[serviceName] = null;

        const handler = registeredHandlers.get(channel);
        await assertHandlerError(
          handler,
          params,
          expectedError || /not available/i,
          'SERVICE_UNAVAILABLE'
        );

        // Restore service
        (mockServices as any)[serviceName] = originalService;
      });
    });
  });
}

/**
 * Generate standard error propagation tests
 */
export function generateErrorPropagationTests(
  registeredHandlers: Map<string, any>,
  mockServices: Services,
  tests: Array<{
    channel: string;
    serviceName: keyof Services;
    methodName: string;
    params: any;
    mockError: ServiceResult<never>;
  }>
): void {
  describe('Error Propagation', () => {
    tests.forEach(({ channel, serviceName, methodName, params, mockError }) => {
      it(`should propagate errors from ${String(serviceName)}.${methodName}`, async () => {
        const service = mockServices[serviceName] as any;
        service[methodName] = vi.fn().mockResolvedValue(mockError);

        const handler = registeredHandlers.get(channel);
        const result = await handler.handler(params);

        expect(result.success).toBe(false);
        expect(result.error).toBe(mockError.error);
        if (mockError.code) {
          expect(result.code).toBe(mockError.code);
        }
      });
    });
  });
}

/**
 * Generate standard rate limiting validation tests
 */
export function generateRateLimitTests(
  registeredHandlers: Map<string, any>,
  comparisons: Array<{
    description: string;
    stricterChannel: string;
    lesserChannel: string;
  }>
): void {
  describe('Rate Limiting Configuration', () => {
    comparisons.forEach(({ description, stricterChannel, lesserChannel }) => {
      it(description, () => {
        assertStricterRateLimit(
          registeredHandlers,
          stricterChannel,
          lesserChannel
        );
      });
    });
  });
}

// ============================================================================
// Exports
// ============================================================================

export {
  createTestDatabase,
  teardownTestDatabase,
  type TestDatabase,
} from './test-database';
