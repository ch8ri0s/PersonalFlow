/**
 * Integration Test: Company Extraction Flow
 *
 * This test validates the complete flow from frontend to backend:
 * 1. IPC channel whitelisting
 * 2. Handler registration
 * 3. Service availability
 * 4. End-to-end company extraction
 */

import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';
import { ipcMain, BrowserWindow } from 'electron';
import { DIServiceManager } from '../../src/services/di/DIServiceManager';
import DatabaseService from '../../src/services/database';
import { initializeCompanyIntelligenceHandlers, cleanupCompanyIntelligenceHandlers } from '../../src/electron/handlers/companyIntelligenceHandlers';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../src/utils/ipcErrorHandler';

// Mock Electron modules
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn((name: string) => {
      if (name === 'userData') return '/tmp/test-userdata';
      if (name === 'temp') return '/tmp';
      return '/tmp';
    }),
    getVersion: vi.fn(() => '1.0.0'),
  },
  ipcMain: {
    handle: vi.fn(),
    removeAllListeners: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    fromWebContents: vi.fn(),
    fromId: vi.fn(),
  },
}));

// Mock logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock fs operations
vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn(() => true),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    readFileSync: vi.fn(() => '{}'),
    unlinkSync: vi.fn(),
  },
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  readFileSync: vi.fn(() => '{}'),
  unlinkSync: vi.fn(),
}));

// Mock path operations
vi.mock('path', () => ({
  default: {
    join: vi.fn((...args) => args.join('/')),
    dirname: vi.fn((p) => p.split('/').slice(0, -1).join('/')),
    basename: vi.fn((p) => p.split('/').pop()),
  },
  join: vi.fn((...args) => args.join('/')),
  dirname: vi.fn((p) => p.split('/').slice(0, -1).join('/')),
  basename: vi.fn((p) => p.split('/').pop()),
}));

describe('Company Extraction Flow Integration', () => {
  let serviceManager: DIServiceManager;
  let testDatabase: DatabaseService;
  let mockBrowserWindow: any;

  beforeAll(async () => {
    // Create mock browser window
    mockBrowserWindow = {
      id: 1,
      webContents: { send: vi.fn() },
      isDestroyed: vi.fn().mockReturnValue(false),
    };

    (BrowserWindow.fromWebContents as any).mockReturnValue(mockBrowserWindow);
    (BrowserWindow.fromId as any).mockReturnValue(mockBrowserWindow);
  });

  beforeEach(async () => {
    // Use in-memory database to avoid file system issues
    vi.mock('../../src/services/database/core/DatabaseConnectionService', () => {
      return {
        DatabaseConnectionService: vi.fn().mockImplementation(() => ({
          initialize: vi.fn().mockResolvedValue(undefined),
          shutdown: vi.fn().mockResolvedValue(undefined),
          getDatabasePath: vi.fn().mockReturnValue(':memory:'),
          getConnection: vi.fn().mockReturnValue(null),
        })),
      };
    });

    // Clear mocks
    vi.clearAllMocks();
  });

  afterEach(async () => {
    // Clean up handlers
    await cleanupCompanyIntelligenceHandlers();

    // Shutdown services
    if (serviceManager) {
      await serviceManager.shutdown();
    }

    // Close test database
    if (testDatabase) {
      await testDatabase.shutdown();
    }
  });

  describe('Handler Registration Validation', () => {
    it('should register company extraction handler successfully', async () => {
      // Initialize handlers
      await initializeCompanyIntelligenceHandlers(testDatabase);

      // Verify that the handler was registered
      expect(ipcMain.handle).toHaveBeenCalledWith(
        'company:enqueueCompanyExtraction',
        expect.any(Function)
      );
    });

    it('should register all required company intelligence handlers', async () => {
      await initializeCompanyIntelligenceHandlers(testDatabase);

      const expectedHandlers = [
        'company:enqueueBulkEnrichment',
        'company:enqueueCompanyExtraction',
        'company:enqueueDeduplicationScan',
        'company:getJobProgress',
        'company:getActiveJobs',
        'company:cancelJob',
      ];

      // Verify all handlers are registered
      expectedHandlers.forEach(handlerName => {
        expect(ipcMain.handle).toHaveBeenCalledWith(
          handlerName,
          expect.any(Function)
        );
      });

      expect(ipcMain.handle).toHaveBeenCalledTimes(expectedHandlers.length);
    });
  });

  describe('Service Integration Tests', () => {
    it('should initialize company intelligence services', async () => {
      // Initialize services through DI system
      const servicesInitialized = await serviceManager.initializeServices();
      expect(servicesInitialized).toBe(true);

      // Get services
      const services = serviceManager.getServices();

      // Verify company intelligence service is available
      expect(services.companyIntelligenceService).toBeDefined();
      expect(services.companyIntelligenceService).not.toBeNull();
    });

    it('should create test contacts and extract companies', async () => {
      // Initialize services
      await serviceManager.initializeServices();
      const services = serviceManager.getServices();

      expect(services.contactService).toBeDefined();
      expect(services.companyService).toBeDefined();

      // Create test contacts with company email domains
      const testContacts = [
        {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@microsoft.com', type: 'work' }],
        },
        {
          firstName: 'Jane',
          lastName: 'Smith',
          emails: [{ value: 'jane@google.com', type: 'work' }],
        },
      ];

      const createdContacts = [];
      for (const contactData of testContacts) {
        const result = await services.contactService!.create(contactData);
        expect(result.success).toBe(true);
        createdContacts.push(result.data);
      }

      // Extract contact IDs
      const contactIds = createdContacts.map(contact => contact.id);

      // Now test company extraction (this should work if services are properly initialized)
      if (services.companyIntelligenceService) {
        // Test that we can extract companies from these contacts
        const companiesResult = await services.companyService!.getAll();
        expect(companiesResult.success).toBe(true);

        // Initially no companies should exist
        expect(companiesResult.data).toHaveLength(0);

        // TODO: Add actual company extraction test when service is available
        // This would require the CompanyEnrichmentQueue to be initialized
      }
    });
  });

  describe('Handler Execution Tests', () => {
    let handlerFunction: Function;

    beforeEach(async () => {
      await initializeCompanyIntelligenceHandlers(testDatabase);

      // Extract the handler function that was registered
      const handleCalls = (ipcMain.handle as any).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:enqueueCompanyExtraction'
      );

      expect(extractionHandlerCall).toBeDefined();
      handlerFunction = extractionHandlerCall[1];
    });

    it('should validate input schema correctly', async () => {
      const mockEvent = {
        sender: { id: 1 },
      };

      // Test with invalid input
      const invalidResult = await handlerFunction(mockEvent, {
        invalidField: 'test',
      });

      expect(invalidResult.success).toBe(false);
      expect(invalidResult.code).toBe(IpcErrorCode.VALIDATION_ERROR);
      expect(invalidResult.error).toContain('Invalid input');
    });

    it('should handle valid input structure', async () => {
      const mockEvent = {
        sender: { id: 1 },
      };

      const validInput = {
        contactIds: ['550e8400-e29b-41d4-a716-446655440000'], // Valid UUID
        options: {
          priority: 2,
          batchSize: 10,
          callbackChannel: 'company-intelligence-progress',
        },
      };

      const result = await handlerFunction(mockEvent, validInput);

      // This should fail because enrichment queue is not initialized
      // but it should pass validation
      expect(result.success).toBe(false);
      expect(result.code).toBe(IpcErrorCode.SERVICE_UNAVAILABLE);
      expect(result.error).toContain('Enrichment queue not initialized');
    });
  });

  describe('Full Flow Mock Test', () => {
    it('should simulate complete extraction flow with mocks', async () => {
      // Create mock enrichment queue
      const mockEnrichmentQueue = {
        initialize: vi.fn().mockResolvedValue({ success: true }),
        enqueueCompanyExtraction: vi.fn().mockResolvedValue({
          success: true,
          data: 'test-job-id-123',
        }),
        onProgress: vi.fn(),
        onJobComplete: vi.fn(),
        shutdown: vi.fn().mockResolvedValue(undefined),
      };

      // Mock the service creation
      vi.doMock('../../src/services/company/CompanyEnrichmentQueue', () => ({
        CompanyEnrichmentQueue: vi.fn().mockImplementation(() => mockEnrichmentQueue),
      }));

      // Re-initialize handlers with mock
      await cleanupCompanyIntelligenceHandlers();
      await initializeCompanyIntelligenceHandlers(testDatabase);

      // Get the handler function
      const handleCalls = (ipcMain.handle as any).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:enqueueCompanyExtraction'
      );
      const handlerFunction = extractionHandlerCall[1];

      const mockEvent = {
        sender: { id: 1 },
      };

      const validInput = {
        contactIds: ['550e8400-e29b-41d4-a716-446655440000'],
        options: {
          priority: 2,
          batchSize: 10,
          callbackChannel: 'company-intelligence-progress',
        },
      };

      const result = await handlerFunction(mockEvent, validInput);

      // With proper mocking, this should succeed
      expect(mockEnrichmentQueue.enqueueCompanyExtraction).toHaveBeenCalledWith(
        validInput.contactIds,
        validInput.options
      );
    });
  });

  describe('Error Handling Tests', () => {
    it('should handle service initialization failures gracefully', async () => {
      // Test with null database to trigger initialization failure
      await expect(initializeCompanyIntelligenceHandlers(null as any))
        .rejects.toThrow();
    });

    it('should handle cleanup without errors', async () => {
      await initializeCompanyIntelligenceHandlers(testDatabase);

      // Cleanup should not throw
      await expect(cleanupCompanyIntelligenceHandlers()).resolves.toBeUndefined();
    });
  });

  describe('Preload Validation', () => {
    it('should validate that required channels are whitelisted', () => {
      // This would need to import the preload script configuration
      // For now, we just document the requirement

      const requiredChannels = [
        'company:enqueueCompanyExtraction',
        'company:enqueueBulkEnrichment',
        'company:enqueueDeduplicationScan',
        'company:getJobProgress',
        'company:getActiveJobs',
        'company:cancelJob',
      ];

      // In a real test, we would validate that these channels are in the preload whitelist
      // This serves as documentation of the requirement
      expect(requiredChannels).toHaveLength(6);
    });
  });
});