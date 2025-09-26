import { vi } from 'vitest';
import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';
// Import testing library matchers for Vitest
import '@testing-library/jest-dom/vitest';

// Add TextEncoder/TextDecoder polyfill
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
    globalThis.__filename = 'vitest-test-file';
  }
}

// Mock DOM methods required by Radix UI components (only in DOM environment)
if (typeof Element !== 'undefined' && Element.prototype) {
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    writable: true,
    configurable: true,
  });
}

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock IntersectionObserver
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock getComputedStyle (only in DOM environment)
if (typeof window !== 'undefined') {
  window.getComputedStyle = vi.fn().mockReturnValue({
    getPropertyValue: vi.fn().mockReturnValue(''),
    width: '0px',
    height: '0px',
    paddingLeft: '0px',
    paddingRight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px',
    marginLeft: '0px',
    marginRight: '0px',
    marginTop: '0px',
    marginBottom: '0px',
    borderLeftWidth: '0px',
    borderRightWidth: '0px',
    borderTopWidth: '0px',
    borderBottomWidth: '0px',
    overflow: 'visible',
    overflowX: 'visible',
    overflowY: 'visible',
    position: 'static',
    display: 'block',
  });
}

// Mock matchMedia (only in DOM environment)
if (typeof window !== 'undefined') {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  // Mock Knowledge Graph API (window.kg) for renderer process tests
  Object.defineProperty(window, 'kg', {
    value: {
      // System operations
      isServicesReady: vi.fn().mockResolvedValue(true),
      system: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Generic invoke method for all KG operations
      invoke: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Legacy query method for backward compatibility
      query: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Core entity operations
      entity: {
        create: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-entity-id', type: 'Contact' } }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        update: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-entity-id' } }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        search: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Relationship operations
      relation: {
        create: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-relation-id' } }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        traverse: vi.fn().mockResolvedValue({ success: true, data: [] }),
        network: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Unified search across all entities
      search: {
        semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
        duplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
        fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Workflow operations
      workflow: {
        createContact: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-contact-id' } }),
        mergeEntities: vi.fn().mockResolvedValue({ success: true, data: { mergedId: 'mock-merged-id' } }),
        importData: vi.fn().mockResolvedValue({ success: true, data: { imported: 0 } }),
        deduplicateAll: vi.fn().mockResolvedValue({ success: true, data: { duplicatesFound: 0 } }),
      },

      // Intelligence/AI operations
      intelligence: {
        generateText: vi.fn().mockResolvedValue({ success: true, data: 'Mock AI response' }),
        enrichEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
        extractEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
        generateEmbedding: vi.fn().mockResolvedValue({ success: true, data: new Float32Array([0.1, 0.2, 0.3]) }),
      },

      // Settings as entities in KG
      settings: {
        get: vi.fn().mockResolvedValue({
          success: true,
          data: {
            analyticsSettings: {
              enabled: false,
              shareErrorData: false,
              shareUsageData: false,
              consentDate: null,
            },
            debugTraces: false,
          }
        }),
        set: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getAll: vi.fn().mockResolvedValue({ success: true, data: {} }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
      },

      // User management through KG
      user: {
        getCurrent: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-user-id' } }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getPreferences: vi.fn().mockResolvedValue({ success: true, data: {} }),
        setPreference: vi.fn().mockResolvedValue({ success: true, data: undefined }),
      },

      // Events - KG event system only
      on: vi.fn(),
      off: vi.fn(),
      removeAllListeners: vi.fn(),
    },
    writable: true,
    configurable: true,
  });

  // NO window.api - Pure KG-first approach only
  // Tests MUST use window.kg directly
}

// Mock logger before other imports
vi.mock('@/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
  },
  logError: vi.fn(),
  logWarning: vi.fn(),
}));

// Mock the logger import that validation.ts is trying to use
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock better-sqlite3 for database operations
vi.mock('better-sqlite3', () => {
  const mockPreparedStatement = {
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  };

  const mockDatabase = {
    prepare: vi.fn(() => mockPreparedStatement),
    exec: vi.fn(),
    close: vi.fn(),
    pragma: vi.fn().mockReturnValue([]),
    transaction: vi.fn().mockImplementation((fn: Function) => fn),
  };

  return { default: vi.fn(() => mockDatabase) };
});

// Mock electron modules - comprehensive mocking for both import and require
const mockApp = {
  getPath: vi.fn((name) => {
    if (name === 'userData') return '/tmp/test-userdata';
    return `/mock-path/${name}`;
  }),
  getVersion: vi.fn(() => '1.0.0'),
  getName: vi.fn(() => 'PersonalFlow'),
  isReady: vi.fn(() => true),
  whenReady: vi.fn().mockResolvedValue(undefined),
  quit: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
};

// Mock electron using hoisted function for require() calls
const electronMock = {
  default: { app: mockApp },
  app: mockApp,
  BrowserWindow: vi.fn().mockImplementation(() => ({
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    webContents: {
      send: vi.fn(),
      on: vi.fn(),
    },
    on: vi.fn(),
  })),
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(),
  },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
    showMessageBoxSync: vi.fn().mockReturnValue(0),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn().mockImplementation((plainText: string) => Buffer.from(`encrypted:${plainText}`)),
    decryptString: vi.fn().mockImplementation((encrypted: Buffer) => {
      const str = encrypted.toString();
      return str.replace('encrypted:', '');
    }),
  },
};

// Hoisted mock to override require at module level
vi.hoisted(() => {
  try {
    const Module = require('module');
    const originalRequire = Module.prototype.require;

    Module.prototype.require = function (id: string) {
      if (id === 'electron') {
        return electronMock;
      }
      return originalRequire.apply(this, arguments);
    };
  } catch (error) {
    // Ignore if Module patching fails in some environments
  }
});

vi.mock('electron', () => electronMock);

// Mock SecureStorageService
vi.mock('../../src/services/SecureStorageService', () => ({
  SecureStorageService: vi.fn().mockImplementation(() => ({
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    setEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: undefined,
    }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: true,
    }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `migrated-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
  })),
  secureStorage: {
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
    setEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: undefined,
    }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({
      success: true,
      data: true,
    }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      // Generate a proper 32-byte key for AES-256
      const key = Buffer.alloc(32, `migrated-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({
        success: true,
        data: key,
      });
    }),
  },
}));

// Mock service manager to avoid circular dependencies
vi.mock('@/electron/serviceManager', () => ({
  getServices: vi.fn().mockReturnValue({
    analyticsService: {
      trackError: vi.fn().mockResolvedValue(undefined),
    },
  }),
}));

// Enhanced service mocking for consistent service behavior
vi.mock('../../src/services/di/DIServiceManager', () => ({
  DIServiceManager: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue({ success: true, data: { servicesInitialized: 5 } }),
    shutdown: vi.fn().mockResolvedValue(undefined),
    getService: vi.fn().mockImplementation((name: string) => {
      const mockServices = {
        DatabaseService: global.createMockDatabaseService(),
        ContactService: {
          create: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-contact-id' } }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-contact-id' } }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          checkDuplicates: vi.fn().mockResolvedValue({ success: true, data: { hasDuplicates: false } }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        CompanyService: {
          create: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-company-id' } }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({ success: true, data: { id: 'mock-company-id' } }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          extractFromContact: vi.fn().mockResolvedValue({ success: true, data: null }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        AIService: {
          generateText: vi.fn().mockResolvedValue({ success: true, data: 'Mock AI response' }),
          analyzeText: vi.fn().mockResolvedValue({ success: true, data: { sentiment: 'neutral' } }),
          embedText: vi.fn().mockResolvedValue({ success: true, data: new Float32Array(128) }),
          isConfigured: vi.fn().mockReturnValue(true),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        }
      };
      return mockServices[name] || null;
    }),
    getServices: vi.fn().mockReturnValue({
      DatabaseService: global.createMockDatabaseService(),
    }),
    isServiceAvailable: vi.fn().mockReturnValue(true),
    triggerComprehensiveRefresh: vi.fn().mockResolvedValue({ success: true, data: 'Refresh completed' }),
  }))
}));

// Mock TransformersService for AI operations
vi.mock('../../src/services/TransformersService', () => ({
  default: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(true),
    generateEmbedding: vi.fn().mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
    isAvailable: vi.fn().mockReturnValue(true),
    shutdown: vi.fn().mockResolvedValue(undefined),
  }))
}));

// Mock DatabaseEncryptionService
vi.mock('../../src/services/database/security/DatabaseEncryptionService', () => ({
  DatabaseEncryptionService: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(true),
    encrypt: vi.fn().mockImplementation((data) => `encrypted:${data}`),
    decrypt: vi.fn().mockImplementation((data) => data.replace('encrypted:', '')),
    shutdown: vi.fn().mockResolvedValue(undefined),
  }))
}));

// Mock CompanyEntityMixin
vi.mock('../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: vi.fn().mockImplementation(() => ({
    entityToCompany: vi.fn().mockImplementation((entity) => {
      if (!entity) return null;
      const properties = typeof entity.properties === 'string'
        ? JSON.parse(entity.properties)
        : entity.properties || {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        industry: properties.industry,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      };
    }),
    updateCompanyEntity: vi.fn().mockResolvedValue(undefined),
  }))
}));

// Mock fs module for tests that need file operations
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    mkdtempSync: vi.fn(() => '/tmp/test-dir'),
    existsSync: vi.fn(() => false),
    unlinkSync: vi.fn(),
    rmdirSync: vi.fn(),
    rmSync: vi.fn(),
    readFileSync: vi.fn(() => 'mock-file-content'),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
    readdirSync: vi.fn(() => []),
    statSync: vi.fn(() => ({ isDirectory: () => false, isFile: () => true })),
    appendFile: vi.fn((path, data, callback) => callback?.(null)),
    appendFileSync: vi.fn(),
    createWriteStream: vi.fn(() => ({
      write: vi.fn(),
      end: vi.fn(),
      on: vi.fn(),
    })),
    promises: {
      readFile: vi.fn().mockResolvedValue('mock-file-content'),
      writeFile: vi.fn().mockResolvedValue(undefined),
      unlink: vi.fn().mockResolvedValue(undefined),
      mkdir: vi.fn().mockResolvedValue(undefined),
      appendFile: vi.fn().mockResolvedValue(undefined),
      stat: vi
        .fn()
        .mockResolvedValue({ isDirectory: () => false, isFile: () => true }),
      readdir: vi.fn().mockResolvedValue([]),
    },
  };
});

// Make electron app available globally for services that import it directly
global.mockElectronApp = mockApp;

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
  isConnected: vi.fn().mockReturnValue(true),
  initialize: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
  shutdown: vi.fn().mockResolvedValue(undefined),
  dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
  dbGet: vi.fn().mockResolvedValue(null),
  dbAll: vi.fn().mockResolvedValue([]),
  beginTransaction: vi.fn().mockResolvedValue(undefined),
  commitTransaction: vi.fn().mockResolvedValue(undefined),
  rollbackTransaction: vi.fn().mockResolvedValue(undefined),
  encrypt: vi.fn().mockImplementation((data: any) => `encrypted:${data}`),
  decrypt: vi
    .fn()
    .mockImplementation((data: any) =>
      typeof data === 'string' ? data.replace('encrypted:', '') : ''
    ),
  sqlEscape: vi.fn().mockImplementation((str: any) => str?.replace(/'/g, "''")),
  prepare: vi.fn().mockReturnValue({
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  }),
});

// Clear all mocks before each test
beforeEach(() => {
  vi.clearAllMocks();
});

// Cleanup after each test
afterEach(async () => {
  // Clean up any services that might have timers
  try {
    // Clean up rate limiter if it was used in the test
    const { rateLimiterManager } = await import('../../src/utils/rateLimiter');
    if (rateLimiterManager) {
      rateLimiterManager.destroy();
    }
  } catch (error) {
    // Ignore cleanup errors in individual tests
  }

  // Clear all mocks
  vi.clearAllMocks();

  // Reset modules to ensure fresh imports
  vi.resetModules();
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
