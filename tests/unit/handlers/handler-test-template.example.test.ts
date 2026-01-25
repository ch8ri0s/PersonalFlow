/**
 * Example Test Using Handler Test Template
 *
 * This file demonstrates how to use the handler-test-template.ts utilities
 * to quickly scaffold comprehensive tests for IPC handlers.
 *
 * @module tests/helpers/handler-test-template.example.test
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createHandlerTestSuite,
  mockIPCHandlerFactory,
  assertHandlerRegistered,
  assertHandlerSuccess,
  assertHandlerError,
  assertServiceCalled,
  assertRateLimitConfig,
  generateRegistrationTests,
  generateServiceUnavailableTests,
  generateErrorPropagationTests,
  generateRateLimitTests,
  mockSuccessResult,
  mockErrorResult,
} from '../../helpers/handler-test-template';

// ============================================================================
// EXAMPLE 1: Simple Handler Test (No Database)
// ============================================================================

/**
 * Example handler registration function
 * (This would normally come from your actual handler file)
 */
function registerExampleHandlers(factory: any, services: any): void {
  factory.register({
    channel: 'example:getText',
    schema: null,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: any) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgIntelligenceService.generateText(params);
    },
  });

  factory.register({
    channel: 'example:getSummary',
    schema: null,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: any) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgIntelligenceService.summarize(params);
    },
  });
}

describe('EXAMPLE 1: Simple Handler Test Suite', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'exampleHandlers',
    setupServices: () => ({
      kgIntelligenceService: {
        generateText: vi.fn(),
        summarize: vi.fn(),
      },
    }),
    registerHandler: registerExampleHandlers,
    useDatabase: false,
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  // Use auto-generated registration tests
  generateRegistrationTests(suite.registeredHandlers, [
    {
      channel: 'example:getText',
      hasSchema: false,
      maxRequests: 100,
      windowMs: 60000,
    },
    {
      channel: 'example:getSummary',
      hasSchema: false,
      maxRequests: 50,
      windowMs: 60000,
    },
  ]);

  describe('Handler Functionality', () => {
    it('should generate text successfully', async () => {
      // Setup mock
      const mockService = suite.mockServices.kgIntelligenceService as any;
      mockService.generateText.mockResolvedValue(
        mockSuccessResult({ text: 'Generated text' })
      );

      // Get handler
      const handler = suite.registeredHandlers.get('example:getText');

      // Execute and assert
      await assertHandlerSuccess(handler, { prompt: 'Test' }, (data) => {
        expect(data.text).toBe('Generated text');
      });

      // Verify service was called
      assertServiceCalled(mockService.generateText, [{ prompt: 'Test' }]);
    });

    it('should handle text generation errors', async () => {
      // Setup mock
      const mockService = suite.mockServices.kgIntelligenceService as any;
      mockService.generateText.mockResolvedValue(
        mockErrorResult('Generation failed', 'AI_ERROR')
      );

      // Get handler
      const handler = suite.registeredHandlers.get('example:getText');

      // Execute and assert
      await assertHandlerError(
        handler,
        { prompt: 'Test' },
        'Generation failed',
        'AI_ERROR'
      );
    });
  });

  // Use auto-generated service unavailable tests
  generateServiceUnavailableTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: 'example:getText',
        serviceName: 'kgIntelligenceService',
        params: { prompt: 'Test' },
        expectedError: 'Intelligence service not available',
      },
      {
        channel: 'example:getSummary',
        serviceName: 'kgIntelligenceService',
        params: { text: 'Long text...' },
        expectedError: 'Intelligence service not available',
      },
    ]
  );

  // Use auto-generated rate limit tests
  generateRateLimitTests(suite.registeredHandlers, [
    {
      description: 'should have stricter limits for summary than text generation',
      stricterChannel: 'example:getSummary',
      lesserChannel: 'example:getText',
    },
  ]);
});

// ============================================================================
// EXAMPLE 2: Handler Test with Database
// ============================================================================

/**
 * Example database-dependent handler
 */
function registerDatabaseHandlers(factory: any, services: any): void {
  factory.register({
    channel: 'db:createEntity',
    schema: null,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: any) => {
      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgEntityService.createEntity(
        params.type,
        params.data
      );
    },
  });

  factory.register({
    channel: 'db:getEntity',
    schema: null,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params: any) => {
      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
          code: 'SERVICE_UNAVAILABLE',
        };
      }
      return await services.kgEntityService.getEntity(params.id);
    },
  });
}

// NOTE: Database tests disabled in example due to better-sqlite3 mocking complexity
// For real handler tests, use the actual test-database utilities directly
describe.skip('EXAMPLE 2: Handler Test Suite with Database', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'databaseHandlers',
    setupServices: () => ({
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
      },
    }),
    registerHandler: registerDatabaseHandlers,
    useDatabase: true,
    databaseConfig: {
      mode: 'memory',
      verbose: false,
    },
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  describe('Database Operations', () => {
    it('should create entity in database', async () => {
      // Setup mock
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.createEntity.mockResolvedValue(
        mockSuccessResult({
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
        })
      );

      // Get handler
      const handler = suite.registeredHandlers.get('db:createEntity');

      // Execute and assert
      await assertHandlerSuccess(
        handler,
        { type: 'Contact', data: { first_name: 'John', last_name: 'Doe' } },
        (data) => {
          expect(data.id).toBe('entity-123');
          expect(data.type).toBe('Contact');
        }
      );

      // Verify database is available
      expect(suite.database).toBeDefined();
      expect(suite.database?.instance).toBeDefined();
    });

    it('should get entity from database', async () => {
      // Setup mock
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.getEntity.mockResolvedValue(
        mockSuccessResult({
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
        })
      );

      // Get handler
      const handler = suite.registeredHandlers.get('db:getEntity');

      // Execute and assert
      await assertHandlerSuccess(handler, { id: 'entity-123' }, (data) => {
        expect(data.id).toBe('entity-123');
      });
    });
  });

  // Use auto-generated error propagation tests
  generateErrorPropagationTests(
    suite.registeredHandlers,
    suite.mockServices,
    [
      {
        channel: 'db:createEntity',
        serviceName: 'kgEntityService',
        methodName: 'createEntity',
        params: { type: 'Contact', data: {} },
        mockError: mockErrorResult('Validation failed', 'VALIDATION_ERROR'),
      },
      {
        channel: 'db:getEntity',
        serviceName: 'kgEntityService',
        methodName: 'getEntity',
        params: { id: 'entity-123' },
        mockError: mockErrorResult('Entity not found', 'NOT_FOUND'),
      },
    ]
  );
});

// ============================================================================
// EXAMPLE 3: Manual Test Setup (Maximum Control)
// ============================================================================

describe('EXAMPLE 3: Manual Test Setup with Template Utilities', () => {
  const { factory, registeredHandlers } = mockIPCHandlerFactory();
  let mockServices: any;

  beforeEach(() => {
    mockServices = {
      kgSearchService: {
        searchByName: vi.fn(),
        findByEmail: vi.fn(),
      },
    };

    // Manually register handlers
    factory.register({
      channel: 'search:byName',
      schema: null,
      rateLimit: { maxRequests: 200, windowMs: 60000 },
      handler: async (params: any) => {
        if (!mockServices.kgSearchService) {
          return mockErrorResult(
            'Search service not available',
            'SERVICE_UNAVAILABLE'
          );
        }
        return await mockServices.kgSearchService.searchByName(params.name);
      },
    });

    factory.register({
      channel: 'search:byEmail',
      schema: null,
      rateLimit: { maxRequests: 200, windowMs: 60000 },
      handler: async (params: any) => {
        if (!mockServices.kgSearchService) {
          return mockErrorResult(
            'Search service not available',
            'SERVICE_UNAVAILABLE'
          );
        }
        return await mockServices.kgSearchService.findByEmail(params.email);
      },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should search by name using template assertions', async () => {
    // Setup mock
    mockServices.kgSearchService.searchByName.mockResolvedValue(
      mockSuccessResult([{ id: 'entity-1', name: 'John Doe' }])
    );

    // Get handler
    const handler = registeredHandlers.get('search:byName');

    // Use template assertions
    await assertHandlerSuccess(handler, { name: 'John' }, (data) => {
      expect(data).toHaveLength(1);
      expect(data[0].name).toBe('John Doe');
    });

    assertServiceCalled(mockServices.kgSearchService.searchByName, ['John']);
  });

  it('should validate rate limit configuration', () => {
    assertRateLimitConfig(registeredHandlers, 'search:byName', 200, 60000);
    assertRateLimitConfig(registeredHandlers, 'search:byEmail', 200, 60000);
  });
});

// ============================================================================
// EXAMPLE 4: Custom Test Patterns
// ============================================================================

describe('EXAMPLE 4: Custom Test Patterns with Template', () => {
  const suite = createHandlerTestSuite({
    handlerName: 'customHandlers',
    setupServices: () => ({
      kgEntityService: {
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
      },
    }),
    registerHandler: (factory, services) => {
      // Register CRUD handlers
      ['create', 'update', 'delete'].forEach((operation) => {
        const maxRequests = operation === 'delete' ? 50 : 100;
        factory.register({
          channel: `entity:${operation}`,
          schema: null,
          rateLimit: { maxRequests, windowMs: 60000 },
          handler: async (params: any) => {
            if (!services.kgEntityService) {
              return mockErrorResult(
                'Entity service not available',
                'SERVICE_UNAVAILABLE'
              );
            }
            const methodName = `${operation}Entity`;
            return await (services.kgEntityService as any)[methodName](params);
          },
        });
      });
    },
  });

  beforeEach(async () => {
    await suite.setup();
  });

  afterEach(async () => {
    await suite.teardown();
  });

  describe('CRUD Operations', () => {
    it('should handle create operation', async () => {
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.createEntity.mockResolvedValue(
        mockSuccessResult({ id: 'new-entity' })
      );

      const handler = suite.registeredHandlers.get('entity:create');
      await assertHandlerSuccess(handler, { type: 'Contact' }, (data) => {
        expect(data.id).toBe('new-entity');
      });
    });

    it('should handle update operation', async () => {
      const mockService = suite.mockServices.kgEntityService as any;
      mockService.updateEntity.mockResolvedValue(
        mockSuccessResult({ id: 'entity-123', updated: true })
      );

      const handler = suite.registeredHandlers.get('entity:update');
      await assertHandlerSuccess(
        handler,
        { id: 'entity-123', data: {} },
        (data) => {
          expect(data.updated).toBe(true);
        }
      );
    });

    it('should have stricter rate limits for delete', () => {
      const deleteHandler = suite.registeredHandlers.get('entity:delete');
      const createHandler = suite.registeredHandlers.get('entity:create');

      expect(deleteHandler.rateLimit.maxRequests).toBe(50);
      expect(createHandler.rateLimit.maxRequests).toBe(100);
      expect(deleteHandler.rateLimit.maxRequests).toBeLessThan(
        createHandler.rateLimit.maxRequests
      );
    });
  });
});
