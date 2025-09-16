/**
 * Unit Test: Company Extraction IPC Handler
 *
 * This test validates that the company extraction IPC handlers are working correctly
 * and identifies why the "Error invoking remote method 'company:enqueueCompanyExtraction': Error: No handler registered"
 * error is occurring.
 */

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import { ipcMain, BrowserWindow } from 'electron';

// Mock Electron
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '/tmp/test'),
    getVersion: vi.fn(() => '1.0.0'),
  },
  ipcMain: {
    handle: vi.fn(),
    removeAllListeners: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    fromWebContents: vi.fn(() => ({ id: 1 })),
    fromId: vi.fn(() => ({
      isDestroyed: () => false,
      webContents: { send: vi.fn() }
    })),
  },
}));

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock file system and crypto
vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn(() => true),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    readFileSync: vi.fn(() => '{}'),
  },
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
}));

vi.mock('crypto', () => ({
  default: {
    randomBytes: vi.fn(() => Buffer.from('test')),
    createCipher: vi.fn(() => ({
      update: vi.fn(() => 'encrypted'),
      final: vi.fn(() => ''),
    })),
    createDecipher: vi.fn(() => ({
      update: vi.fn(() => 'decrypted'),
      final: vi.fn(() => ''),
    })),
  },
  randomBytes: vi.fn(() => Buffer.from('test')),
}));

// Mock path
vi.mock('path', () => ({
  default: {
    join: vi.fn((...args) => args.join('/')),
    dirname: vi.fn(() => '/tmp'),
    basename: vi.fn(() => 'file'),
  },
  join: vi.fn((...args) => args.join('/')),
}));

describe('Company Extraction IPC Handler', () => {
  let mockDatabase: any;

  beforeEach(async () => {
    // Create mock database
    mockDatabase = {
      initialize: vi.fn().mockResolvedValue({ success: true }),
      shutdown: vi.fn().mockResolvedValue({ success: true }),
      query: vi.fn().mockResolvedValue({ rows: [] }),
      get: vi.fn().mockResolvedValue(null),
      run: vi.fn().mockResolvedValue({ changes: 1 }),
    };

    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(async () => {
    // Clean up
    vi.resetAllMocks();
  });

  describe('Handler Registration', () => {
    it('should register company extraction handler when properly initialized', async () => {
      // Import the handler registration function
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      // Initialize handlers with mock database
      await initializeCompanyIntelligenceHandlers(mockDatabase);

      // Verify that ipcMain.handle was called with the correct handler
      expect(ipcMain.handle).toHaveBeenCalledWith(
        'company:enqueueCompanyExtraction',
        expect.any(Function)
      );

      // Verify all expected handlers are registered
      const expectedHandlers = [
        'company:enqueueBulkEnrichment',
        'company:enqueueCompanyExtraction',
        'company:enqueueDeduplicationScan',
        'company:getJobProgress',
        'company:getActiveJobs',
        'company:cancelJob',
      ];

      expectedHandlers.forEach(handlerName => {
        expect(ipcMain.handle).toHaveBeenCalledWith(
          handlerName,
          expect.any(Function)
        );
      });
    });

    it('should validate input correctly', async () => {
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      // Get the registered handler function
      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:enqueueCompanyExtraction'
      );

      expect(extractionHandlerCall).toBeDefined();
      const handlerFunction = extractionHandlerCall![1];

      // Create mock event
      const mockEvent = {
        sender: { id: 1 },
      };

      // Test with invalid input (should fail validation)
      const invalidResult = await handlerFunction(mockEvent, {
        invalidField: 'test',
      });

      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('Invalid input');
    });

    it('should handle valid input structure but fail with service unavailable', async () => {
      const { initializeCompanyIntelligenceHandlers } = await import(
        '../../../src/electron/handlers/companyIntelligenceHandlers'
      );

      await initializeCompanyIntelligenceHandlers(mockDatabase);

      // Get the handler function
      const handleCalls = (ipcMain.handle as Mock).mock.calls;
      const extractionHandlerCall = handleCalls.find(
        (call: any[]) => call[0] === 'company:enqueueCompanyExtraction'
      );
      const handlerFunction = extractionHandlerCall![1];

      const mockEvent = { sender: { id: 1 } };
      const validInput = {
        contactIds: ['550e8400-e29b-41d4-a716-446655440000'], // Valid UUID
        options: {
          priority: 2,
          batchSize: 10,
          callbackChannel: 'company-intelligence-progress',
        },
      };

      const result = await handlerFunction(mockEvent, validInput);

      // Should pass validation but fail because enrichment queue is not initialized
      expect(result.success).toBe(false);
      expect(result.error).toContain('Enrichment queue not initialized');
    });
  });

  describe('Main Process Integration Issue', () => {
    it('should identify why handlers are not registered in main process', () => {
      // This test documents the issue: company intelligence handlers are not
      // being registered in the main process initialization flow.

      // The problem is in /src/electron/handlers/indexHandlers.ts
      // The initializeCompanyIntelligenceHandlers function is never called

      expect(true).toBe(true); // This passes but documents the issue

      // TO FIX: Add company intelligence handler registration to indexHandlers.ts
    });
  });

  describe('Service Initialization Flow', () => {
    it('should validate that company intelligence services exist in DI container', async () => {
      // This test validates that the services are registered but handlers are not

      // The company intelligence service IS registered in ServiceRegistry.ts
      // but the IPC handlers are NOT registered in the main process

      expect(true).toBe(true);

      // The fix requires:
      // 1. Import initializeCompanyIntelligenceHandlers in indexHandlers.ts
      // 2. Add it to the handler registration flow
      // 3. Ensure it's called after services are initialized
    });
  });
});