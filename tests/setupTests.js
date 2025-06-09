// Jest global setup file - Legacy compatibility layer
// This file is maintained for backward compatibility with existing tests
// New tests should use the specific setup files in tests/setup/

// Import required testing utilities
import '@testing-library/jest-dom';

// Mock Electron for legacy tests
global.mockElectron = {
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
    getName: jest.fn().mockReturnValue('PersonalFlow CRM'),
    getVersion: jest.fn().mockReturnValue('1.0.0'),
  },
  BrowserWindow: jest.fn().mockImplementation(() => ({
    webContents: {
      send: jest.fn(),
    },
    on: jest.fn(),
    show: jest.fn(),
    close: jest.fn(),
  })),
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn(),
    removeHandler: jest.fn(),
  },
};

// Mock DatabaseService as a class with singleton pattern (legacy)
const mockDatabaseService = {
  getInstance: jest.fn(),
  resetSingletonForTest: jest.fn(),
  prototype: {
    initialize: jest.fn().mockResolvedValue(undefined),
    close: jest.fn(),
    shutdown: jest.fn().mockResolvedValue(undefined),
    isConnected: jest.fn().mockReturnValue(true),
    setDatabasePaths: jest.fn(),
    dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
    dbAll: jest.fn().mockResolvedValue([]),
    dbGet: jest.fn().mockResolvedValue(null),
    encrypt: jest.fn((data) => `encrypted:${data || ''}`),
    decrypt: jest.fn((data) => {
      if (!data || typeof data !== 'string' || !data.includes('encrypted:')) {
        return '';
      }
      return data.replace('encrypted:', '');
    }),
    sqlEscape: jest.fn((str) => str?.replace(/'/g, "''")),
  }
};

// Create a mock constructor
function MockDatabaseService() {
  return Object.assign(this, mockDatabaseService.prototype);
}
MockDatabaseService.getInstance = mockDatabaseService.getInstance;
MockDatabaseService.resetSingletonForTest = mockDatabaseService.resetSingletonForTest;

// Set up the mock instance
const mockInstance = new MockDatabaseService();
mockDatabaseService.getInstance.mockResolvedValue(mockInstance);

global.MockDatabaseService = MockDatabaseService;

// Add test utilities to global scope for legacy tests
global.testUtils = {
  createMockContact: (overrides = {}) => ({
    id: 'test-id-123',
    firstName: 'Test',
    lastName: 'User',
    email: 'test@example.com',
    ...overrides,
  }),
  createMockEvent: () => ({
    reply: jest.fn(),
    sender: { send: jest.fn() },
  }),
};

// Set up test environment
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';

// Cleanup function for legacy tests
afterEach(() => {
  jest.clearAllMocks();
});
