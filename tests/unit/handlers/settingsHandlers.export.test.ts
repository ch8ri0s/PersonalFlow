/**
 * Tests for Settings Export Database IPC Handler
 * Validates Story 6-3 AC4: Encrypted exports - exported file remains encrypted
 *
 * Restored after #1214 deleted the channel; adds the WAL-busy and
 * missing-db cases (both used to copy a backup that could lack writes).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Hoist mock objects so they're shared between test and handler
const { mockDialog, mockFs } = vi.hoisted(() => ({
  mockDialog: {
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn(),
  },
  mockFs: {
    copyFileSync: vi.fn(),
    existsSync: vi.fn(),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    readFileSync: vi.fn(),
    chmodSync: vi.fn(),
    unlinkSync: vi.fn(),
    statSync: vi.fn(),
  },
}));

// Mock electron modules before imports
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/mock/userData'),
    getName: vi.fn().mockReturnValue('personalflow'),
    getVersion: vi.fn().mockReturnValue('0.4.0'),
  },
  shell: {
    showItemInFolder: vi.fn(),
  },
  dialog: mockDialog,
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
  },
}));

// Mock fs with hoisted references (both specifiers resolve separately)
vi.mock('fs', () => ({
  ...mockFs,
  default: mockFs,
}));
vi.mock('node:fs', () => ({
  ...mockFs,
  default: mockFs,
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: {
    dbPath: '/mock/userData/database-dev.db',
    userDataPath: '/mock/userData',
  },
}));

import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import { DATABASE_EXPORT_CANCELLED } from '../../../src/shared/databaseExport';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

function makeDb(row: unknown) {
  const get = vi.fn().mockReturnValue(row);
  const prepare = vi.fn().mockReturnValue({ get });
  return { db: { prepare } as any, prepare, get };
}

const FLUSHED = { busy: 0, log: 0, checkpointed: 0 };

describe('Settings Export Database Handler (AC4)', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let mockServices: Services;
  let dbMock: ReturnType<typeof makeDb>;

  const register = () => {
    ({ factory, registeredHandlers } = makeMockFactory());
    registerSettingsHandlers(factory, mockServices);
  };
  const runExport = () =>
    registeredHandlers.get('kg:settings:exportDatabase').handler();

  beforeEach(() => {
    vi.clearAllMocks();
    mockFs.copyFileSync.mockReset();
    dbMock = makeDb(FLUSHED);

    mockServices = {
      db: dbMock.db,
      kgSettingsService: {
        getDatabaseInfo: vi.fn(),
        getEncryptionStatus: vi.fn(),
        getSetting: vi.fn(),
        setSetting: vi.fn(),
        updateSettings: vi.fn(),
        deleteSetting: vi.fn(),
        getAllSettings: vi.fn(),
      },
    } as any;

    register();
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:settings:get',
        'kg:settings:update',
        'kg:settings:delete',
        'kg:settings:getAll',
        'kg:settings:getDatabaseInfo',
        'kg:settings:showDatabaseFolder',
        'kg:settings:listAssistants',
        'kg:settings:getHiddenSources',
        'kg:settings:getEncryptionStatus',
        'kg:settings:exportDatabase',
        'kg:settings:getNotesPath',
        'kg:settings:changeNotesPath',
        'kg:settings:showNotesFolder',
        'kg:settings:set',
      ]);
    });

    it('is rate limited to 5 per minute and takes no parameters', () => {
      const config = registeredHandlers.get('kg:settings:exportDatabase');
      expect(config.rateLimit).toEqual({ maxRequests: 5, windowMs: 60000 });
      expect(config.schema.safeParse({}).success).toBe(true);
      expect(config.schema.safeParse({ path: '/tmp/x.db' }).success).toBe(
        false
      );
    });
  });

  describe('kg:settings:exportDatabase', () => {
    it('should copy encrypted database file to user-selected location', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.existsSync.mockReturnValue(false); // No WAL file
      mockFs.copyFileSync.mockReturnValue(undefined);

      const result = await runExport();

      expect(result.success).toBe(true);
      expect(result.data.path).toBe('/Users/test/Desktop/backup.db');
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });

    it('should checkpoint WAL before copying (no separate WAL copy needed)', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.copyFileSync.mockReturnValue(undefined);

      const result = await runExport();

      expect(result.success).toBe(true);
      // WAL checkpoint flushes WAL into the main DB, so only one copy is needed
      expect(dbMock.prepare).toHaveBeenCalledWith(
        'PRAGMA wal_checkpoint(TRUNCATE)'
      );
      expect(dbMock.get).toHaveBeenCalledTimes(1);
      expect(dbMock.get.mock.invocationCallOrder[0]).toBeLessThan(
        mockFs.copyFileSync.mock.invocationCallOrder[0]
      );
      expect(mockFs.copyFileSync).toHaveBeenCalledTimes(1);
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });

    it('should not copy when the WAL checkpoint is busy (backup would miss writes)', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      dbMock = makeDb({ busy: 1, log: 12, checkpointed: 3 });
      mockServices.db = dbMock.db;
      register();

      const result = await runExport();

      expect(result.success).toBe(false);
      expect(result.error).toBe('The database is busy. Try again in a moment.');
      expect(mockFs.copyFileSync).not.toHaveBeenCalled();
    });

    it('should not copy when the WAL checkpoint throws', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      dbMock.get.mockImplementation(() => {
        throw new Error('database is locked');
      });

      const result = await runExport();

      expect(result.success).toBe(false);
      expect(result.error).toBe('database is locked');
      expect(mockFs.copyFileSync).not.toHaveBeenCalled();
    });

    it('should not copy when the database is not available', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockServices.db = null;
      register();

      const result = await runExport();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database is not available');
      expect(mockFs.copyFileSync).not.toHaveBeenCalled();
    });

    it('should return error when user cancels the save dialog', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined as any,
      });

      const result = await runExport();

      expect(result.success).toBe(false);
      expect(result.error).toContain('cancelled');
      expect(result.error).toBe(DATABASE_EXPORT_CANCELLED);
      expect(dbMock.get).not.toHaveBeenCalled();
      expect(mockFs.copyFileSync).not.toHaveBeenCalled();
    });

    it('should handle file copy errors', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.copyFileSync.mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const result = await runExport();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Permission denied');
    });

    it('should preserve encryption by copying raw database file (not decrypting)', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.existsSync.mockReturnValue(false);
      mockFs.copyFileSync.mockReturnValue(undefined);

      await runExport();

      // The key assertion: we use copyFileSync which copies raw bytes
      // This means the encrypted database file is copied as-is, preserving encryption
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });
  });
});
