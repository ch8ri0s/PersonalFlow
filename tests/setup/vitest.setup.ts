import { vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';

// ── Phase 1: Polyfills & Environment ──────────────────────────────────────────
import './polyfills';

// ── Phase 2: i18n ─────────────────────────────────────────────────────────────
import './i18n-setup';

// ── Phase 3: DOM Mocks ────────────────────────────────────────────────────────
import './dom-mocks';

// ── Phase 4: Logger Mocks ─────────────────────────────────────────────────────
// Mock Frontend Logger (for all renderer components)
const createLoggerMock = () => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  setOptions: vi.fn(),
  getOptions: vi.fn().mockReturnValue({
    level: 'debug',
    timestamp: true,
    console: true,
    sendToMain: false,
  }),
  formatLogMessage: vi.fn((level: string, message: string, data = {}) => {
    const timestamp = `[${new Date().toISOString()}]`;
    const dataStr =
      data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
    return `${timestamp} ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
  }),
});

vi.mock('../../src/renderer/src/utils/logger', () => {
  const mockLogger = createLoggerMock();
  return {
    logger: mockLogger,
    default: mockLogger,
  };
});

// ── Phase 5: KG Mocks (window.kg) ────────────────────────────────────────────
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'kg', {
    value: {
      // System operations
      isServicesReady: vi.fn().mockResolvedValue(true),
      system: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Generic invoke method for all KG operations
      invoke: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Legacy query method for backward compatibility
      query: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Direct createContact method (used by ContactIntelligencePanel)
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'mock-contact-id', type: 'Contact' },
      }),

      // Core entity operations
      entity: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-entity-id', type: 'Contact' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        getBatch: vi.fn().mockResolvedValue({ success: true, data: [] }),
        query: vi.fn().mockResolvedValue({ success: true, data: [] }),
        update: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-entity-id' } }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        search: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Relationship operations
      relation: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-relation-id' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        traverse: vi.fn().mockResolvedValue({ success: true, data: [] }),
        network: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Unified search across all entities
      search: {
        semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
        duplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
        fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findPath: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, path: [], relations: [] },
        }),
        findAllPaths: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, paths: [], totalPathsFound: 0 },
        }),
      },

      // Workflow operations
      workflow: {
        createContact: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-contact-id' },
        }),
        mergeEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { mergedId: 'mock-merged-id' },
        }),
        importData: vi
          .fn()
          .mockResolvedValue({ success: true, data: { imported: 0 } }),
        deduplicateAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { duplicatesFound: 0 } }),
      },

      // Intelligence/AI operations
      intelligence: {
        generateText: vi
          .fn()
          .mockResolvedValue({ success: true, data: 'Mock AI response' }),
        enrichEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
        extractEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
        generateEmbedding: vi.fn().mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2, 0.3]),
        }),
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
          },
        }),
        set: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getAll: vi.fn().mockResolvedValue({ success: true, data: {} }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
      },

      // Version/update management
      version: {
        getInfo: vi.fn().mockResolvedValue({
          success: true,
          data: { version: '1.0.0', current: '1.0.0', isDev: true, platform: 'darwin' },
        }),
        check: vi.fn().mockResolvedValue({
          success: true,
          data: { updateAvailable: false },
        }),
        download: vi.fn().mockResolvedValue({ success: true }),
        install: vi.fn().mockResolvedValue({ success: true }),
      },

      // User management through KG
      user: {
        getCurrent: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-user-id' } }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getPreferences: vi.fn().mockResolvedValue({ success: true, data: {} }),
        setPreference: vi
          .fn()
          .mockResolvedValue({ success: true, data: undefined }),
      },

      // Activity operations (Story 15.1, 15.3)
      activity: {
        getActive: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getRecent: vi.fn().mockResolvedValue({ success: true, data: [] }),
        cancel: vi.fn().mockResolvedValue({ success: true, data: { cancelled: true } }),
        retry: vi.fn().mockResolvedValue({ success: true, data: null }),
        onProgress: vi.fn().mockReturnValue(() => {}),
      },

      // Duplicate detection operations (Story 16.1)
      duplicate: {
        findAll: vi.fn().mockResolvedValue({ success: true, data: { duplicate_groups: [] } }),
        findForEntity: vi.fn().mockResolvedValue({ success: true, data: { duplicate_groups: [] } }),
        getGroups: vi.fn().mockResolvedValue({ success: true, data: { groups: [], total_count: 0, has_more: false } }),
        markReviewed: vi.fn().mockResolvedValue({ success: true, data: { updated: true } }),
        dismiss: vi.fn().mockResolvedValue({ success: true, data: { dismissed: true } }),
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
}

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

// ── Phase 7: better-sqlite3 Mock ──────────────────────────────────────────────
const createBetterSqliteMock = () => {
  const createMockDatabase = () => {
    const tables: Record<string, any[]> = {};

    const createMockPreparedStatement = (sql: string) => {
      return {
        run: vi.fn().mockImplementation((...params: any[]) => {
          const insertMatch = sql.match(/INSERT INTO (\w+)/i);
          if (insertMatch) {
            const tableName = insertMatch[1];
            if (!tables[tableName]) tables[tableName] = [];
            const row: Record<string, any> = {};
            const valuesMatch = sql.match(/VALUES\s*\(([\s\S]*?)\)/i);
            if (valuesMatch) {
              const columnsMatch = sql.match(/\(([^)]+)\)\s*VALUES/i);
              if (columnsMatch) {
                const columns = columnsMatch[1].split(',').map((c) => c.trim());
                columns.forEach((col, i) => {
                  row[col] = params[i];
                });
                tables[tableName].push(row);
              }
            }
            return { changes: 1, lastInsertRowid: tables[tableName].length };
          }

          const updateMatch = sql.match(/UPDATE (\w+)/i);
          if (updateMatch) {
            const tableName = updateMatch[1];
            if (tables[tableName]) {
              const setMatch = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
              const whereMatch = sql.match(/WHERE\s+([\s\S]+)/i);
              if (setMatch && whereMatch) {
                const whereClause = whereMatch[1].trim();
                let changedCount = 0;
                tables[tableName].forEach((row) => {
                  let matches = false;
                  if (whereClause.includes(' OR ')) {
                    const orConditions = whereClause.split(' OR ');
                    matches = orConditions.some((condition) => {
                      const match = condition.match(/(\w+)\s*=\s*\?/);
                      if (match) {
                        const col = match[1];
                        const val =
                          params[
                            params.length -
                              orConditions.length +
                              orConditions.indexOf(condition)
                          ];
                        return row[col] === val;
                      }
                      return false;
                    });
                  } else {
                    const simpleMatch = whereClause.match(/(\w+)\s*=\s*\?/);
                    if (simpleMatch) {
                      const col = simpleMatch[1];
                      const val = params[params.length - 1];
                      matches = row[col] === val;
                    }
                  }
                  if (matches) {
                    const setPairs = setMatch[1].split(',');
                    setPairs.forEach((pair, i) => {
                      const [col] = pair.trim().split('=');
                      row[col.trim()] = params[i];
                    });
                    changedCount++;
                  }
                });
                return { changes: changedCount, lastInsertRowid: 0 };
              }
              return { changes: 1 };
            }
          }

          return { changes: 0, lastInsertRowid: 0 };
        }),
        get: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            if (tables[tableName] && tables[tableName].length > 0) {
              const whereMatch = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
              if (whereMatch && params.length > 0) {
                const column = whereMatch[1];
                const value = params[0];
                return (
                  tables[tableName].find((row) => row[column] === value) || null
                );
              }
              return tables[tableName][0];
            }
          }
          return null;
        }),
        all: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            return tables[tableName] || [];
          }
          return [];
        }),
        finalize: vi.fn(),
      };
    };

    const mockDatabase = {
      prepare: vi.fn((sql: string) => createMockPreparedStatement(sql)),
      exec: vi.fn().mockImplementation((sql: string) => {
        const createMatch = sql.match(/CREATE TABLE (\w+)/gi);
        if (createMatch) {
          createMatch.forEach((stmt) => {
            const tableMatch = stmt.match(/CREATE TABLE (\w+)/i);
            if (tableMatch) {
              tables[tableMatch[1]] = [];
            }
          });
        }
      }),
      close: vi.fn(),
      pragma: vi.fn().mockReturnValue([]),
      transaction: vi.fn().mockImplementation((fn: Function) => fn),
    };

    return mockDatabase;
  };

  const DatabaseConstructor = vi.fn(function (this: any, ...args: any[]) {
    return createMockDatabase();
  }) as any;

  return { default: DatabaseConstructor };
};

vi.mock('better-sqlite3', () => createBetterSqliteMock());
vi.mock('better-sqlite3-multiple-ciphers', () => createBetterSqliteMock());

// ── Phase 8: Electron Mocks ──────────────────────────────────────────────────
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

vi.mock('../../src/electron/handlers/simpleUpdateHandlers', () => ({
  registerSimpleUpdateHandlers: vi.fn().mockResolvedValue(undefined),
  cleanupUpdateHandlers: vi.fn(),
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
    setEncryptionKey: vi.fn().mockResolvedValue({ success: true, data: undefined }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({ success: true, data: true }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `migrated-key-${keyId}`.repeat(10).slice(0, 32));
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
    setEncryptionKey: vi.fn().mockResolvedValue({ success: true, data: undefined }),
    deleteEncryptionKey: vi.fn().mockResolvedValue({ success: true, data: true }),
    migrateKeyToSecureStorage: vi.fn().mockImplementation((keyId: string) => {
      const key = Buffer.alloc(32, `migrated-key-${keyId}`.repeat(10).slice(0, 32));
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

// ── Phase 12: Test Lifecycle ──────────────────────────────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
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

  // Clear all mocks
  vi.clearAllMocks();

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
