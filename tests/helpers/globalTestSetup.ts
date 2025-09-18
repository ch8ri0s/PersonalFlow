/**
 * Global Test Setup
 *
 * Provides comprehensive service mocking and initialization patterns
 * that can be automatically applied to all tests to resolve common
 * service initialization and database connectivity issues.
 */

import { vi, beforeEach } from 'vitest';
import { setupMockServices } from '../__mocks__/services';

// Global mock setup for common modules
export const setupGlobalMocks = () => {
  // Mock Electron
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
    dialog: {
      showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
      showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
      showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
      showErrorBox: vi.fn(),
      showMessageBoxSync: vi.fn().mockReturnValue(0),
    },
  }));

  // Mock file system operations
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

  // Mock logger
  vi.mock('../../src/utils/logger', () => ({
    logger: {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    },
  }));
};

// Enhanced service mock setup that handles complex initialization patterns
export const setupServiceMocksForTest = () => {
  const mockSetup = setupMockServices();

  // Set up database service to be connected and initialized
  mockSetup.setDatabaseConnected(true);

  // Mock core service modules
  vi.doMock('../../src/services/database/index.ts', () => ({
    default: mockSetup.services.DatabaseService
  }));

  vi.doMock('../../src/services/di/DIServiceManager', () => ({
    DIServiceManager: vi.fn().mockImplementation(() => mockSetup.serviceManager)
  }));

  // Mock ContactService
  vi.doMock('../../src/services/contact/ContactService', () => ({
    ContactService: vi.fn().mockImplementation(() => mockSetup.services.ContactService)
  }));

  // Mock CompanyService
  vi.doMock('../../src/services/company/CompanyService', () => ({
    CompanyService: vi.fn().mockImplementation(() => mockSetup.services.CompanyService)
  }));

  // Mock TransformersService
  vi.doMock('../../src/services/TransformersService', () => ({
    default: vi.fn().mockImplementation(() => mockSetup.services.AIService)
  }));

  // Mock DatabaseEncryptionService
  vi.doMock('../../src/services/database/security/DatabaseEncryptionService', () => ({
    DatabaseEncryptionService: vi.fn().mockImplementation(() => ({
      initialize: vi.fn().mockResolvedValue(true),
      encrypt: vi.fn().mockImplementation((data) => `encrypted:${data}`),
      decrypt: vi.fn().mockImplementation((data) => data.replace('encrypted:', '')),
    }))
  }));

  return mockSetup;
};

// Database transaction mixin mock for services that extend it
export const createMockDatabaseTransactionMixin = () => ({
  withTransaction: vi.fn().mockImplementation(async (operation) => {
    try {
      const result = await operation({
        dbGet: vi.fn().mockResolvedValue(null),
        dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
        dbAll: vi.fn().mockResolvedValue([]),
        beginTransaction: vi.fn().mockResolvedValue(true),
        commitTransaction: vi.fn().mockResolvedValue(true),
        rollbackTransaction: vi.fn().mockResolvedValue(true),
      });
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: error.message };
    }
  })
});

// Universal mock database service that works with all test patterns
export const createUniversalMockDatabase = () => ({
  // Core database operations
  dbGet: vi.fn().mockImplementation(async (query, params) => {
    // Return appropriate mock data based on query pattern
    if (query.includes('entities WHERE type = \'company\'')) {
      return null; // No entities found by default
    }
    if (query.includes('entities WHERE type = \'contact\'')) {
      return null; // No entities found by default
    }
    return null;
  }),
  dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
  dbAll: vi.fn().mockResolvedValue([]),

  // Transaction support
  beginTransaction: vi.fn().mockResolvedValue(true),
  commitTransaction: vi.fn().mockResolvedValue(true),
  rollbackTransaction: vi.fn().mockResolvedValue(true),

  // Lifecycle
  initialize: vi.fn().mockResolvedValue({ success: true }),
  shutdown: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),

  // Connection state
  isConnected: vi.fn().mockReturnValue(true),
  isInitialized: vi.fn().mockReturnValue(true),

  // Health check
  healthCheck: vi.fn().mockResolvedValue({ status: 'healthy' }),
});

// Global beforeEach setup that can be imported by any test
export const setupTestEnvironment = () => {
  setupGlobalMocks();
  const mockSetup = setupServiceMocksForTest();

  beforeEach(async () => {
    // Ensure services are properly initialized for each test
    await mockSetup.simulateServiceInitialization();
  });

  return mockSetup;
};