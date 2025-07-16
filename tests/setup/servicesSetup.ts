import 'jest';
import { jest } from '@jest/globals';
import { webcrypto } from 'crypto';

// Ensure crypto is available in Node.js test environment
if (!global.crypto) {
  global.crypto = webcrypto as any;
}

// ES module compatibility - simplified for Jest
if (typeof globalThis !== 'undefined') {
  if (!globalThis.__dirname) {
    // Use process.cwd() as fallback instead of import.meta.url
    globalThis.__dirname = process.cwd();
  }
}

// Mock better-sqlite3 for services that use it
jest.mock('better-sqlite3', () => {
  const mockPreparedStatement = {
    run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: jest.fn().mockReturnValue(null),
    all: jest.fn().mockReturnValue([]),
    finalize: jest.fn(),
    bind: jest.fn().mockReturnThis(),
    expand: jest.fn().mockReturnThis(),
    raw: jest.fn().mockReturnThis(),
    columns: jest.fn().mockReturnValue([]),
    pluck: jest.fn().mockReturnThis(),
  };

  const mockDatabase = {
    prepare: jest.fn(() => mockPreparedStatement),
    exec: jest.fn(),
    close: jest.fn(),
    backup: jest.fn(),
    serialize: jest.fn(),
    function: jest.fn(),
    aggregate: jest.fn(),
    pragma: jest.fn().mockImplementation((query) => {
      // Mock table exists check for knowledge graph
      if (query && query.includes('table_info')) {
        return [{ name: 'entities' }, { name: 'relationships' }, { name: 'observations' }];
      }
      return [];
    }),
    checkpoint: jest.fn(),
    defaultSafeIntegers: jest.fn(),
    unsafeMode: jest.fn(),
    readonly: false,
    name: ':memory:',
    open: true,
    inTransaction: false,
    memory: true,
    // Add missing database methods
    query: jest.fn().mockReturnValue([]),
    transaction: jest.fn().mockImplementation((fn) => {
      // Mock transaction by just executing the function
      return fn;
    }),
  };

  return jest.fn(() => mockDatabase);
});

// Mock umzug for migration handling
jest.mock('umzug', () => ({
  Umzug: jest.fn().mockImplementation(() => ({
    up: jest.fn().mockResolvedValue([]),
    down: jest.fn().mockResolvedValue([]),
    executed: jest.fn().mockResolvedValue([]),
    pending: jest.fn().mockResolvedValue([]),
    context: jest.fn(),
  }))
}));

// Mock electron for services that need it
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
    getVersion: jest.fn().mockReturnValue('1.0.0'),
    isPackaged: false,
    quit: jest.fn(),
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

// Global test database service placeholder
let testDbService: any = null;

// Mock external service dependencies
jest.mock('../../src/services/AIService', () => ({
  default: jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    shutdown: jest.fn().mockResolvedValue(undefined),
    enhanceContact: jest.fn().mockResolvedValue({
      enhanced: true,
      suggestions: [],
    }),
    generateOutreach: jest.fn().mockResolvedValue('Generated outreach template'),
    summarizeNotes: jest.fn().mockResolvedValue('Summary of notes'),
    analyzeInteractions: jest.fn().mockResolvedValue({
      sentiment: 'positive',
      insights: [],
    }),
    clearModelCache: jest.fn().mockResolvedValue(undefined),
  })),
}));
// Mock file system operations for services that use them
jest.mock('fs', () => ({
  promises: {
    readFile: jest.fn().mockResolvedValue('mock file content'),
    writeFile: jest.fn().mockResolvedValue(undefined),
    mkdir: jest.fn().mockResolvedValue(undefined),
    access: jest.fn().mockResolvedValue(undefined),
    readdir: jest.fn().mockResolvedValue([]),
    stat: jest.fn().mockResolvedValue({ isDirectory: () => false, isFile: () => true }),
    unlink: jest.fn().mockResolvedValue(undefined),
    appendFile: jest.fn().mockResolvedValue(undefined),
  },
  existsSync: jest.fn().mockReturnValue(false), // No encryption key file exists
  mkdirSync: jest.fn(),
  readFileSync: jest.fn().mockImplementation((path) => {
    // Mock encryption key file - return a 32-byte buffer for valid encryption key
    if (path && path.toString().includes('.key')) {
      return Buffer.alloc(32, 'a'); // 32 bytes of 'a' characters
    }
    return 'mock file content';
  }),
  writeFileSync: jest.fn(),
  appendFile: jest.fn((path, data, callback) => {
    if (callback) callback(null);
  }),
  mkdir: jest.fn((path, options, callback) => {
    if (typeof options === 'function') {
      options(null);
    } else if (callback) {
      callback(null);
    }
  }),
}));

// Mock path operations - ensure we return actual path strings
jest.mock('path', () => {
  const originalPath = jest.requireActual('path');
  return {
    ...originalPath,
    join: jest.fn((...args) => args.filter(Boolean).join('/')),
    resolve: jest.fn((...args) => '/' + args.filter(Boolean).join('/')),
    dirname: jest.fn((path) => {
      if (typeof path !== 'string') return '/';
      const parts = path.split('/');
      return parts.slice(0, -1).join('/') || '/';
    }),
    basename: jest.fn((path) => {
      if (typeof path !== 'string') return '';
      return path.split('/').pop() || '';
    }),
    extname: jest.fn((path) => {
      if (typeof path !== 'string') return '';
      const parts = path.split('.');
      return parts.length > 1 ? '.' + parts.pop() : '';
    }),
  };
});

// Mock crypto for encryption services
jest.mock('crypto', () => ({
  randomBytes: jest.fn((size) => Buffer.alloc(size, 0)),
  randomUUID: jest.fn(() => 'mock-uuid-' + Math.random().toString(36).substr(2, 9)),
  createHash: jest.fn(() => ({
    update: jest.fn().mockReturnThis(),
    digest: jest.fn().mockReturnValue('mocked-hash'),
  })),
  createCipher: jest.fn(() => ({
    update: jest.fn().mockReturnValue('encrypted'),
    final: jest.fn().mockReturnValue('data'),
  })),
  createDecipher: jest.fn(() => ({
    update: jest.fn().mockReturnValue('decrypted'),
    final: jest.fn().mockReturnValue('data'),
  })),
  pbkdf2Sync: jest.fn().mockReturnValue(Buffer.alloc(32, 0)),
  scryptSync: jest.fn().mockReturnValue(Buffer.alloc(32, 0)),
}));

// Mock keytar for secure storage
jest.mock('keytar', () => ({
  getPassword: jest.fn().mockResolvedValue('mock-password'),
  setPassword: jest.fn().mockResolvedValue(undefined),
  deletePassword: jest.fn().mockResolvedValue(true),
  findPassword: jest.fn().mockResolvedValue('mock-password'),
  findCredentials: jest.fn().mockResolvedValue([]),
}));

// Mock external HTTP requests
global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: new Map(),
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
    blob: () => Promise.resolve(new Blob()),
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
  })
) as jest.Mock;

// Setup and teardown hooks
beforeAll(async () => {
  // Initialize any global test resources
  console.log('Setting up services test environment...');
});

afterAll(async () => {
  // Cleanup global test resources
  if (testDbService) {
    try {
      await testDbService.close();
    } catch (error) {
      console.warn('Error closing test database:', error);
    }
    testDbService = null;
  }
  console.log('Cleaning up services test environment...');
});

beforeEach(async () => {
  // Reset mocks before each test
  jest.clearAllMocks();
  
  // Reset fetch mock
  if (global.fetch) {
    (global.fetch as jest.Mock).mockClear();
  }
});

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';

// Make test database available globally for services that need it
global.getTestDbService = () => testDbService;
global.setTestDbService = (service: any) => {
  testDbService = service;
};