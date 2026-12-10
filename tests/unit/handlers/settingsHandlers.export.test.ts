/**
 * Tests for Settings Export Database IPC Handler
 * Validates AC4: Encrypted exports - exported file remains encrypted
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

// Mock fs with hoisted references
vi.mock('fs', () => ({
  ...mockFs,
  default: mockFs,
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: {
    dbPath: '/mock/userData/database-dev.db',
    userDataPath: '/mock/userData',
  },
}));

import * as fs from 'fs';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Settings Export Database Handler (AC4)', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let mockServices: Services;

  beforeEach(() => {
    vi.clearAllMocks();

    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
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

    registerSettingsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:settings:get',
        'kg:settings:update',
        'kg:settings:batchUpdate',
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
  });

  describe('kg:settings:exportDatabase', () => {
    it('should copy encrypted database file to user-selected location', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.existsSync.mockReturnValue(false); // No WAL file
      mockFs.copyFileSync.mockReturnValue(undefined);

      const handler = registeredHandlers.get('kg:settings:exportDatabase');
      const result = await handler.handler();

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

      const mockDb = { pragma: vi.fn() };
      mockServices.db = { getDb: () => mockDb } as any;
      // Re-register handlers with updated services
      const factory = {
        register: vi.fn((config: any) => {
          registeredHandlers.set(config.channel, config);
        }),
        handle: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        getMetrics: vi.fn(),
        resetMetrics: vi.fn(),
      } as unknown as IPCHandlerFactory;
      registerSettingsHandlers(factory, mockServices);

      const handler = registeredHandlers.get('kg:settings:exportDatabase');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      // WAL checkpoint flushes WAL into the main DB, so only one copy is needed
      expect(mockDb.pragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)');
      expect(mockFs.copyFileSync).toHaveBeenCalledTimes(1);
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });

    it('should return error when user cancels the save dialog', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: true,
        filePath: undefined as any,
      });

      const handler = registeredHandlers.get('kg:settings:exportDatabase');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toContain('cancelled');
    });

    it('should handle file copy errors', async () => {
      mockDialog.showSaveDialog.mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      mockFs.copyFileSync.mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const handler = registeredHandlers.get('kg:settings:exportDatabase');
      const result = await handler.handler();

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

      const handler = registeredHandlers.get('kg:settings:exportDatabase');
      await handler.handler();

      // The key assertion: we use copyFileSync which copies raw bytes
      // This means the encrypted database file is copied as-is, preserving encryption
      expect(mockFs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });
  });
});
