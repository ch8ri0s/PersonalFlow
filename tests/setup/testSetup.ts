import { jest } from '@jest/globals';
import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';
// Import Jest DOM for testing library matchers
import '@testing-library/jest-dom';

// Add TextEncoder/TextDecoder polyfill for jsdom
if (!global.TextEncoder) {
  global.TextEncoder = TextEncoder;
}
if (!global.TextDecoder) {
  global.TextDecoder = TextDecoder;
}

// Ensure crypto is available in test environment
if (!global.crypto) {
  global.crypto = webcrypto as any;
}

// Polyfill crypto.randomUUID for tests
if (!global.crypto.randomUUID) {
  global.crypto.randomUUID =
    (): `${string}-${string}-${string}-${string}-${string}` => {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
        /[xy]/g,
        function (c) {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        }
      ) as `${string}-${string}-${string}-${string}-${string}`;
    };
}

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';
process.env.LOG_LEVEL = 'error'; // Reduce log noise

// ES module compatibility helpers
if (typeof globalThis !== 'undefined') {
  if (!globalThis.__dirname) {
    globalThis.__dirname = process.cwd();
  }
  if (!globalThis.__filename) {
    globalThis.__filename = 'jest-test-file';
  }
}

// Mock DOM methods required by Radix UI components (only in jsdom environment)
if (typeof Element !== 'undefined' && Element.prototype) {
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: jest.fn(),
    writable: true,
    configurable: true,
  });
}

// Mock ResizeObserver
global.ResizeObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// Mock IntersectionObserver
global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// Mock getComputedStyle (only in jsdom environment)
if (typeof window !== 'undefined') {
  window.getComputedStyle = jest.fn().mockReturnValue({
    getPropertyValue: jest.fn().mockReturnValue(''),
  });
}

// Mock matchMedia (only in jsdom environment)
if (typeof window !== 'undefined') {
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
}

// Mock logger before other imports
jest.mock('@/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    trace: jest.fn(),
  },
  logError: jest.fn(),
  logWarning: jest.fn(),
}));

// Mock the logger import that validation.ts is trying to use
jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock better-sqlite3 for database operations
jest.mock('better-sqlite3', () => {
  const mockPreparedStatement = {
    run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: jest.fn().mockReturnValue(null),
    all: jest.fn().mockReturnValue([]),
    finalize: jest.fn(),
  };

  const mockDatabase = {
    prepare: jest.fn(() => mockPreparedStatement),
    exec: jest.fn(),
    close: jest.fn(),
    pragma: jest.fn().mockReturnValue([]),
    transaction: jest.fn().mockImplementation((fn: Function) => fn),
  };

  return jest.fn(() => mockDatabase);
});

// Mock electron modules
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn((name) => `/mock-path/${name}`),
    getVersion: jest.fn(() => '1.0.0'),
    getName: jest.fn(() => 'PersonalFlow'),
    isReady: jest.fn(() => true),
    whenReady: jest.fn().mockResolvedValue(undefined),
    quit: jest.fn(),
    on: jest.fn(),
    once: jest.fn(),
  },
  BrowserWindow: jest.fn().mockImplementation(() => ({
    loadURL: jest.fn(),
    loadFile: jest.fn(),
    show: jest.fn(),
    hide: jest.fn(),
    close: jest.fn(),
    webContents: {
      send: jest.fn(),
      on: jest.fn(),
    },
    on: jest.fn(),
  })),
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
  },
  ipcRenderer: {
    invoke: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
  },
  contextBridge: {
    exposeInMainWorld: jest.fn(),
  },
  shell: {
    openExternal: jest.fn(),
  },
  dialog: {
    showOpenDialog: jest.fn(),
    showSaveDialog: jest.fn(),
    showMessageBox: jest.fn(),
  },
}));

// Mock service manager to avoid circular dependencies
jest.mock('@/electron/serviceManager', () => ({
  getServices: jest.fn().mockReturnValue({
    analyticsService: {
      trackError: jest.fn().mockResolvedValue(undefined),
    },
  }),
}));

// Mock fs module for tests that need file operations
jest.mock('fs', () => ({
  mkdtempSync: jest.fn(() => '/tmp/test-dir'),
  existsSync: jest.fn(() => false),
  unlinkSync: jest.fn(),
  rmdirSync: jest.fn(),
  rmSync: jest.fn(),
  readFileSync: jest.fn(() => 'mock-file-content'),
  writeFileSync: jest.fn(),
  mkdirSync: jest.fn(), // Add this to fix SecureStorageService
  promises: {
    readFile: jest.fn().mockResolvedValue('mock-file-content'),
    writeFile: jest.fn().mockResolvedValue(undefined),
    unlink: jest.fn().mockResolvedValue(undefined),
    mkdir: jest.fn().mockResolvedValue(undefined),
  },
}));

// Global test utilities
global.createMockContact = (overrides = {}) => ({
  id: global.crypto.randomUUID(),
  first_name: 'Test',
  last_name: 'User',
  email: 'test@example.com',
  phone: '555-1234',
  company: 'Test Company',
  job_title: 'Developer',
  notes: 'Test notes',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

global.createMockDatabaseService = () => ({
  isConnected: jest.fn().mockReturnValue(true),
  initialize: jest.fn().mockResolvedValue(undefined),
  close: jest.fn().mockResolvedValue(undefined),
  shutdown: jest.fn().mockResolvedValue(undefined),
  dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
  dbGet: jest.fn().mockResolvedValue(null),
  dbAll: jest.fn().mockResolvedValue([]),
  beginTransaction: jest.fn().mockResolvedValue(undefined),
  commitTransaction: jest.fn().mockResolvedValue(undefined),
  rollbackTransaction: jest.fn().mockResolvedValue(undefined),
  encrypt: jest.fn().mockImplementation((data: any) => `encrypted:${data}`),
  decrypt: jest
    .fn()
    .mockImplementation((data: any) =>
      typeof data === 'string' ? data.replace('encrypted:', '') : ''
    ),
  sqlEscape: jest
    .fn()
    .mockImplementation((str: any) => str?.replace(/'/g, "''")),
  prepare: jest.fn().mockReturnValue({
    run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: jest.fn().mockReturnValue(null),
    all: jest.fn().mockReturnValue([]),
    finalize: jest.fn(),
  }),
});

// Clear all mocks before each test
beforeEach(() => {
  jest.clearAllMocks();
});

// Cleanup after each test
afterEach(async () => {
  // Clean up any services that might have timers
  try {
    // Clean up rate limiter if it was used in the test
    const { rateLimiterManager } = require('../../src/utils/rateLimiter');
    if (rateLimiterManager) {
      rateLimiterManager.destroy();
    }
  } catch (error) {
    // Ignore cleanup errors in individual tests
  }

  // Clear all mocks
  jest.clearAllMocks();

  // Reset modules to ensure fresh imports
  jest.resetModules();
});

// Suppress console output in tests unless explicitly needed
if (!process.env.VERBOSE_TESTS) {
  const originalConsole = { ...console };

  // Suppress debug logs completely in tests
  console.debug = () => {};

  // Suppress info logs unless they're important
  console.info = (...args) => {
    const message = args.join(' ');
    if (
      message.includes('ERROR') ||
      message.includes('FAIL') ||
      message.includes('✅') ||
      message.includes('🔧') ||
      process.env.VERBOSE_TESTS
    ) {
      originalConsole.info(...args);
    }
  };

  console.warn = (...args) => {
    const message = args.join(' ');
    if (
      message.includes('React') ||
      message.includes('Warning:') ||
      message.includes('Error:') ||
      message.includes('better-sqlite3') ||
      process.env.VERBOSE_TESTS
    ) {
      originalConsole.warn(...args);
    }
  };

  console.error = (...args) => {
    const message = args.join(' ');

    // Skip intentional test error messages
    const isIntentionalTestError =
      message.includes('Failed to update contact field') ||
      message.includes('Failed to delete contact') ||
      message.includes('Failed to delete contact in bulk operation');

    if (
      !isIntentionalTestError &&
      (message.includes('Error:') ||
        message.includes('Failed') ||
        process.env.VERBOSE_TESTS)
    ) {
      originalConsole.error(...args);
    }
  };
}
