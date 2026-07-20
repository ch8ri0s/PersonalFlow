import { vi } from 'vitest';

// ── Phase 1: Polyfills & Environment ──────────────────────────────────────────
import './polyfills';

// ── Phase 6: Backend Logger Mocks ─────────────────────────────────────────────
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

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Phase 8: Electron Mocks ──────────────────────────────────────────────────
const mockApp = {
  isPackaged: false,
  getPath: vi.fn((name) => {
    if (name === 'userData') return '/tmp/test-userdata';
    return `/mock-path/${name}`;
  }),
  getAppPath: vi.fn(() => '/mock-app'),
  getVersion: vi.fn(() => '1.0.0'),
  getName: vi.fn(() => 'PersonalFlow'),
  isReady: vi.fn(() => true),
  whenReady: vi.fn().mockResolvedValue(undefined),
  quit: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
};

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
    removeHandler: vi.fn(),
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
    encryptString: vi
      .fn()
      .mockImplementation((plainText: string) =>
        Buffer.from(`encrypted:${plainText}`)
      ),
    decryptString: vi.fn().mockImplementation((encrypted: Buffer) => {
      const str = encrypted.toString();
      return str.replace('encrypted:', '');
    }),
  },
  // `net` is consumed by NetworkStatusService. The global Module.require
  // patch below pre-empts per-file vi.mock('electron', …) overrides, so any
  // electron sub-API used by source code must be present here.
  net: {
    isOnline: vi.fn().mockReturnValue(true),
  },
};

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
    // `createRequire()`-generated requires (used by some hybrid ESM/CJS
    // deps, and by vite-node's own externalized-dep loader) bypass
    // Module.prototype.require entirely and call Module._load directly
    // with an already-resolved absolute path rather than the bare
    // specifier 'electron' — so match on both, otherwise a real, unmocked
    // 'electron' package load can slip through and poison the shared
    // node-db module registry (isolate: false) for every subsequent
    // integration file.
    const isElectronRequest = (request: string) =>
      request === 'electron' ||
      /[\\/]node_modules[\\/]electron[\\/]index\.js$/.test(request);
    const originalLoad = Module._load;
    Module._load = function (request: string) {
      if (isElectronRequest(request)) {
        return electronMock;
      }
      return originalLoad.apply(this, arguments);
    };
  } catch (error) {
    // Ignore if Module patching fails in some environments
  }
});

vi.mock('electron', () => electronMock);

const mockAutoUpdater = {
  checkForUpdates: vi
    .fn()
    .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  checkForUpdatesAndNotify: vi
    .fn()
    .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  downloadUpdate: vi.fn().mockResolvedValue([]),
  quitAndInstall: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
  setFeedURL: vi.fn(),
  getFeedURL: vi.fn().mockReturnValue('https://example.com/updates'),
  currentVersion: {
    version: '1.0.0',
  },
};

vi.mock('electron-updater', () => ({
  default: { autoUpdater: mockAutoUpdater },
  autoUpdater: mockAutoUpdater,
}));

// ── Phase 9: Service Mocks ────────────────────────────────────────────────────
vi.mock('../../src/services/SecureStorageService', () => ({
  SecureStorageService: vi.fn().mockImplementation(() => ({
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({ success: true, data: key });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({ success: true, data: key });
    }),
    setEncryptionKey: vi
      .fn()
      .mockResolvedValue({ success: true, data: undefined }),
    deleteEncryptionKey: vi
      .fn()
      .mockResolvedValue({ success: true, data: true }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(
        32,
        `migrated-key-${keyId}`.repeat(10).slice(0, 32)
      );
      return Promise.resolve({ success: true, data: key });
    }),
  })),
  secureStorage: {
    isAvailable: vi.fn().mockReturnValue(true),
    generateEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({ success: true, data: key });
    }),
    getEncryptionKey: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `mock-key-${keyId}`.repeat(10).slice(0, 32));
      return Promise.resolve({ success: true, data: key });
    }),
    setEncryptionKey: vi
      .fn()
      .mockResolvedValue({ success: true, data: undefined }),
    deleteEncryptionKey: vi
      .fn()
      .mockResolvedValue({ success: true, data: true }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(
        32,
        `migrated-key-${keyId}`.repeat(10).slice(0, 32)
      );
      return Promise.resolve({ success: true, data: key });
    }),
  },
}));

vi.mock('@/electron/serviceManager', () => ({
  getServices: vi.fn().mockReturnValue({
    analyticsService: {
      trackError: vi.fn().mockResolvedValue(undefined),
    },
  }),
}));

vi.mock('../../src/services/di/DIServiceManager', () => ({
  DIServiceManager: vi.fn().mockImplementation(() => ({
    initialize: vi
      .fn()
      .mockResolvedValue({ success: true, data: { servicesInitialized: 5 } }),
    shutdown: vi.fn().mockResolvedValue(undefined),
    getService: vi.fn().mockImplementation((name: string) => {
      const mockServices = {
        DatabaseService: global.createMockDatabaseService(),
        ContactService: {
          create: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-contact-id' },
          }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-contact-id' },
          }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          checkDuplicates: vi.fn().mockResolvedValue({
            success: true,
            data: { hasDuplicates: false },
          }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        CompanyService: {
          create: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-company-id' },
          }),
          getById: vi.fn().mockResolvedValue({ success: true, data: null }),
          getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
          update: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-company-id' },
          }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          extractFromContact: vi
            .fn()
            .mockResolvedValue({ success: true, data: null }),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
        AIService: {
          generateText: vi
            .fn()
            .mockResolvedValue({ success: true, data: 'Mock AI response' }),
          analyzeText: vi.fn().mockResolvedValue({
            success: true,
            data: { sentiment: 'neutral' },
          }),
          embedText: vi
            .fn()
            .mockResolvedValue({ success: true, data: new Float32Array(128) }),
          isConfigured: vi.fn().mockReturnValue(true),
          initialize: vi.fn().mockResolvedValue({ success: true }),
          shutdown: vi.fn().mockResolvedValue(undefined),
        },
      };
      return mockServices[name] || null;
    }),
    getServices: vi.fn().mockReturnValue({
      DatabaseService: global.createMockDatabaseService(),
    }),
    isServiceAvailable: vi.fn().mockReturnValue(true),
    triggerComprehensiveRefresh: vi
      .fn()
      .mockResolvedValue({ success: true, data: 'Refresh completed' }),
  })),
}));

vi.mock('../../src/services/TransformersService', () => ({
  default: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(true),
    generateEmbedding: vi
      .fn()
      .mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
    isAvailable: vi.fn().mockReturnValue(true),
    shutdown: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock(
  '../../src/services/database/security/DatabaseEncryptionService',
  () => {
    const MockDatabaseEncryptionService = vi.fn().mockImplementation(() => ({
      initialize: vi.fn().mockResolvedValue(true),
      encrypt: vi
        .fn()
        .mockImplementation((data: string) => `encrypted:${data}`),
      decrypt: vi
        .fn()
        .mockImplementation((data: string) => data.replace('encrypted:', '')),
      shutdown: vi.fn().mockResolvedValue(undefined),
    }));
    MockDatabaseEncryptionService.isEncryptionEnabled = vi
      .fn()
      .mockReturnValue(false);
    MockDatabaseEncryptionService.getEncryptionStatus = vi
      .fn()
      .mockReturnValue({
        enabled: false,
        keyAvailable: false,
      });
    return {
      DatabaseEncryptionService: MockDatabaseEncryptionService,
    };
  }
);

vi.mock('../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: vi.fn().mockImplementation(() => ({
    entityToCompany: vi.fn().mockImplementation((entity) => {
      if (!entity) return null;
      const properties =
        typeof entity.properties === 'string'
          ? JSON.parse(entity.properties)
          : entity.properties || {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        industry: properties.industry,
        created_at: entity.created_at,
        updated_at: entity.updated_at,
      };
    }),
    updateCompanyEntity: vi.fn().mockResolvedValue(undefined),
  })),
}));

// ── Phase 10: fs Mock ─────────────────────────────────────────────────────────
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

// ── Phase 11: Global Utilities ────────────────────────────────────────────────
global.mockElectronApp = mockApp;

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
  all: vi.fn().mockResolvedValue([]),
  beginTransaction: vi.fn().mockResolvedValue(undefined),
  commitTransaction: vi.fn().mockResolvedValue(undefined),
  rollbackTransaction: vi.fn().mockResolvedValue(undefined),
  encrypt: vi.fn().mockImplementation((data: any) => `encrypted:${data}`),
  decrypt: vi
    .fn()
    .mockImplementation((data: any) =>
      typeof data === 'string' ? data.replace('encrypted:', '') : ''
    ),
  prepare: vi.fn().mockReturnValue({
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn().mockReturnValue(null),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  }),
});

// ── Phase 12: Test Lifecycle ──────────────────────────────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
});

// Track open resources for cleanup
const openDatabases = new Set<any>();
const eventListeners = new Map<any, any[]>();
const timers = new Set<any>();

global.registerDatabaseForCleanup = (db: any) => {
  if (db) openDatabases.add(db);
};

global.registerEventListenerForCleanup = (
  target: any,
  event: string,
  handler: any
) => {
  if (!eventListeners.has(target)) {
    eventListeners.set(target, []);
  }
  eventListeners.get(target)!.push({ event, handler });
};

// Pre-import rateLimiterManager once to avoid repeated dynamic imports in afterEach
let _rateLimiterManager: { destroy: () => void } | null = null;
try {
  import('../../src/utils/rateLimiter')
    .then((mod) => {
      _rateLimiterManager = mod.rateLimiterManager;
    })
    .catch(() => {
      // Module not available, skip cleanup
    });
} catch {
  // Ignore import errors
}

afterEach(() => {
  // Clean up rate limiter if it was used in the test
  try {
    if (_rateLimiterManager) {
      _rateLimiterManager.destroy();
    }
  } catch {
    // Ignore cleanup errors
  }

  // Close all registered databases
  for (const db of openDatabases) {
    try {
      if (db && typeof db.close === 'function') {
        db.close();
      }
    } catch {
      // Ignore close errors
    }
  }
  openDatabases.clear();

  // Remove all registered event listeners
  for (const [target, listeners] of eventListeners) {
    for (const { event, handler } of listeners) {
      try {
        if (target && typeof target.removeEventListener === 'function') {
          target.removeEventListener(event, handler);
        }
      } catch {
        // Ignore removal errors
      }
    }
  }
  eventListeners.clear();

  // Clear all timers
  vi.clearAllTimers();
  timers.clear();

  // Force garbage collection if available (for memory profiling)
  if (global.gc && process.env.TEST_MEMORY_PROFILE) {
    try {
      global.gc();
    } catch {
      // GC not available
    }
  }

  // Log memory usage if profiling is enabled
  if (process.env.TEST_MEMORY_PROFILE) {
    const usage = process.memoryUsage();
    const heapUsedMB = (usage.heapUsed / 1024 / 1024).toFixed(2);
    const heapTotalMB = (usage.heapTotal / 1024 / 1024).toFixed(2);
    if (usage.heapUsed > 2 * 1024 * 1024 * 1024) {
      // > 2GB
      console.warn(
        `⚠️  High memory usage: ${heapUsedMB}MB / ${heapTotalMB}MB heap`
      );
    }
  }
});

// ── Phase 13: Console Suppression ─────────────────────────────────────────────
if (!process.env.VERBOSE_TESTS) {
  const originalConsole = { ...console };

  console.debug = () => {};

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
