import { vi } from 'vitest';

// Ensure we use REAL better-sqlite3 for integration tests, not mocks
vi.unmock('better-sqlite3');

// Mock Electron for integration tests
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp/test-integration'),
    getVersion: vi.fn().mockReturnValue('1.0.0'),
    isPackaged: false,
    quit: vi.fn(),
    on: vi.fn(),
    whenReady: vi.fn().mockResolvedValue(undefined),
  },
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  BrowserWindow: vi.fn().mockImplementation(() => ({
    loadURL: vi.fn(),
    show: vi.fn(),
    close: vi.fn(),
    isDestroyed: vi.fn().mockReturnValue(false),
    webContents: {
      send: vi.fn(),
      openDevTools: vi.fn(),
    },
  })),
}));

// NOTE: Integration tests should use REAL better-sqlite3, not mocks
// This allows TestDatabaseService to work with actual SQLite operations

// Set longer timeout for integration tests
vi.setConfig({ testTimeout: 30000 });

// Set test environment
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';
process.env.TEST_TYPE = 'integration';

beforeEach(() => {
  vi.clearAllMocks();
});

console.log('Integration test setup complete');
