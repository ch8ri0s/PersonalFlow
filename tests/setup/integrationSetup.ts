import { jest } from '@jest/globals';

// Ensure we use REAL better-sqlite3 for integration tests, not mocks
jest.unmock('better-sqlite3');

// Mock Electron for integration tests
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test-integration'),
    getVersion: jest.fn().mockReturnValue('1.0.0'),
    isPackaged: false,
    quit: jest.fn(),
    on: jest.fn(),
    whenReady: jest.fn().mockResolvedValue(undefined),
  },
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
  },
  BrowserWindow: jest.fn().mockImplementation(() => ({
    loadURL: jest.fn(),
    show: jest.fn(),
    close: jest.fn(),
    isDestroyed: jest.fn().mockReturnValue(false),
    webContents: {
      send: jest.fn(),
      openDevTools: jest.fn(),
    },
  })),
}));

// NOTE: Integration tests should use REAL better-sqlite3, not mocks
// This allows TestDatabaseService to work with actual SQLite operations

// Set longer timeout for integration tests
jest.setTimeout(30000);

// Set test environment
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';
process.env.TEST_TYPE = 'integration';

beforeEach(() => {
  jest.clearAllMocks();
});

console.log('Integration test setup complete');
