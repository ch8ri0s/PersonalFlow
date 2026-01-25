import { vi } from 'vitest';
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
vi.mock('better-sqlite3', () => {
  const mockPreparedStatement = {
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
    bind: vi.fn().mockReturnThis(),
    expand: vi.fn().mockReturnThis(),
    raw: vi.fn().mockReturnThis(),
    columns: vi.fn().mockReturnValue([]),
    pluck: vi.fn().mockReturnThis(),
  };

  const mockDatabase = {
    prepare: vi.fn(() => mockPreparedStatement),
    exec: vi.fn(),
    close: vi.fn(),
    backup: vi.fn(),
    serialize: vi.fn(),
    function: vi.fn(),
    aggregate: vi.fn(),
    pragma: vi.fn().mockImplementation((query) => {
      // Mock table exists check for knowledge graph
      if (query && query.includes('table_info')) {
        return [{ name: 'entities' }, { name: 'relationships' }, { name: 'observations' }];
      }
      return [];
    }),
    checkpoint: vi.fn(),
    defaultSafeIntegers: vi.fn(),
    unsafeMode: vi.fn(),
    readonly: false,
    name: ':memory:',
    open: true,
    inTransaction: false,
    memory: true,
    // Add missing database methods
    query: vi.fn().mockReturnValue([]),
    transaction: vi.fn().mockImplementation((fn) => {
      // Mock transaction by just executing the function
      return fn;
    }),
  };

  return vi.fn(() => mockDatabase);
});

// Mock umzug for migration handling
vi.mock('umzug', () => ({
  Umzug: vi.fn().mockImplementation(() => ({
    up: vi.fn().mockResolvedValue([]),
    down: vi.fn().mockResolvedValue([]),
    executed: vi.fn().mockResolvedValue([]),
    pending: vi.fn().mockResolvedValue([]),
    context: vi.fn(),
  }))
}));

// Mock electron for services that need it
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp/test'),
    getVersion: vi.fn().mockReturnValue('1.0.0'),
    isPackaged: false,
    quit: vi.fn(),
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

// Global test database service placeholder
let testDbService: any = null;

// Mock external service dependencies
vi.mock('../../src/services/AIService', () => ({
  default: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
    enhanceContact: vi.fn().mockResolvedValue({
      enhanced: true,
      suggestions: [],
    }),
    generateOutreach: vi.fn().mockResolvedValue('Generated outreach template'),
    summarizeNotes: vi.fn().mockResolvedValue('Summary of notes'),
    analyzeInteractions: vi.fn().mockResolvedValue({
      sentiment: 'positive',
      insights: [],
    }),
    clearModelCache: vi.fn().mockResolvedValue(undefined),
  })),
}));
// Mock file system operations for services that use them
vi.mock('fs', () => ({
  promises: {
    readFile: vi.fn().mockResolvedValue('mock file content'),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdir: vi.fn().mockResolvedValue(undefined),
    access: vi.fn().mockResolvedValue(undefined),
    readdir: vi.fn().mockResolvedValue([]),
    stat: vi.fn().mockResolvedValue({ isDirectory: () => false, isFile: () => true }),
    unlink: vi.fn().mockResolvedValue(undefined),
    appendFile: vi.fn().mockResolvedValue(undefined),
  },
  existsSync: vi.fn().mockReturnValue(false), // No encryption key file exists
  mkdirSync: vi.fn(),
  readFileSync: vi.fn().mockImplementation((path) => {
    // Mock encryption key file - return a 32-byte buffer for valid encryption key
    if (path && path.toString().includes('.key')) {
      return Buffer.alloc(32, 'a'); // 32 bytes of 'a' characters
    }
    return 'mock file content';
  }),
  writeFileSync: vi.fn(),
  appendFile: vi.fn((path, data, callback) => {
    if (callback) callback(null);
  }),
  mkdir: vi.fn((path, options, callback) => {
    if (typeof options === 'function') {
      options(null);
    } else if (callback) {
      callback(null);
    }
  }),
}));

// Mock path operations - ensure we return actual path strings
vi.mock('path', () => {
  const originalPath = vi.importActual('path');
  return {
    ...originalPath,
    join: vi.fn((...args) => args.filter(Boolean).join('/')),
    resolve: vi.fn((...args) => '/' + args.filter(Boolean).join('/')),
    dirname: vi.fn((path) => {
      if (typeof path !== 'string') return '/';
      const parts = path.split('/');
      return parts.slice(0, -1).join('/') || '/';
    }),
    basename: vi.fn((path) => {
      if (typeof path !== 'string') return '';
      return path.split('/').pop() || '';
    }),
    extname: vi.fn((path) => {
      if (typeof path !== 'string') return '';
      const parts = path.split('.');
      return parts.length > 1 ? '.' + parts.pop() : '';
    }),
  };
});

// Mock crypto for encryption services
vi.mock('crypto', () => ({
  randomBytes: vi.fn((size) => Buffer.alloc(size, 0)),
  randomUUID: vi.fn(() => 'mock-uuid-' + Math.random().toString(36).substr(2, 9)),
  createHash: vi.fn(() => ({
    update: vi.fn().mockReturnThis(),
    digest: vi.fn().mockReturnValue('mocked-hash'),
  })),
  createCipher: vi.fn(() => ({
    update: vi.fn().mockReturnValue('encrypted'),
    final: vi.fn().mockReturnValue('data'),
  })),
  createDecipher: vi.fn(() => ({
    update: vi.fn().mockReturnValue('decrypted'),
    final: vi.fn().mockReturnValue('data'),
  })),
  pbkdf2Sync: vi.fn().mockReturnValue(Buffer.alloc(32, 0)),
  scryptSync: vi.fn().mockReturnValue(Buffer.alloc(32, 0)),
}));

// Mock keytar for secure storage
vi.mock('keytar', () => ({
  getPassword: vi.fn().mockResolvedValue('mock-password'),
  setPassword: vi.fn().mockResolvedValue(undefined),
  deletePassword: vi.fn().mockResolvedValue(true),
  findPassword: vi.fn().mockResolvedValue('mock-password'),
  findCredentials: vi.fn().mockResolvedValue([]),
}));

// Mock external HTTP requests
global.fetch = vi.fn(() =>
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
) as any;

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
  vi.clearAllMocks();

  // Reset fetch mock
  if (global.fetch) {
    (global.fetch as any).mockClear();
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