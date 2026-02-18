/**
 * Tests for Settings Export Database IPC Handler
 * Validates AC4: Encrypted exports - exported file remains encrypted
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock electron modules before imports
vi.mock('electron', () => ({
  shell: {
    showItemInFolder: vi.fn(),
  },
  dialog: {
    showSaveDialog: vi.fn(),
  },
}));

// Mock fs
vi.mock('fs', () => ({
  copyFileSync: vi.fn(),
  existsSync: vi.fn(),
  default: {
    copyFileSync: vi.fn(),
    existsSync: vi.fn(),
  },
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: {
    dbPath: '/mock/userData/database-dev.db',
    userDataPath: '/mock/userData',
  },
}));

import { dialog } from 'electron';
import * as fs from 'fs';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Settings Export Database Handler (AC4)', () => {
  let registeredHandlers: Map<string, any>;
  let mockServices: Services;

  beforeEach(() => {
    vi.clearAllMocks();

    registeredHandlers = new Map();

    const factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as unknown as IPCHandlerFactory;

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

  describe('kg:settings:export-database', () => {
    it('should be registered as a handler', () => {
      const handler = registeredHandlers.get('kg:settings:export-database');
      expect(handler).toBeDefined();
    });

    it('should have a restrictive rate limit', () => {
      const handler = registeredHandlers.get('kg:settings:export-database');
      expect(handler.rateLimit.maxRequests).toBe(5);
    });

    it('should copy encrypted database file to user-selected location', async () => {
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      vi.mocked(fs.existsSync).mockReturnValue(false); // No WAL file
      vi.mocked(fs.copyFileSync).mockReturnValue(undefined);

      const handler = registeredHandlers.get('kg:settings:export-database');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.path).toBe('/Users/test/Desktop/backup.db');
      expect(fs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });

    it('should checkpoint WAL before copying (no separate WAL copy needed)', async () => {
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      vi.mocked(fs.copyFileSync).mockReturnValue(undefined);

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

      const handler = registeredHandlers.get('kg:settings:export-database');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      // WAL checkpoint flushes WAL into the main DB, so only one copy is needed
      expect(mockDb.pragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)');
      expect(fs.copyFileSync).toHaveBeenCalledTimes(1);
      expect(fs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });

    it('should return error when user cancels the save dialog', async () => {
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({
        canceled: true,
        filePath: undefined as any,
      });

      const handler = registeredHandlers.get('kg:settings:export-database');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toContain('cancelled');
    });

    it('should handle file copy errors', async () => {
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      vi.mocked(fs.copyFileSync).mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const handler = registeredHandlers.get('kg:settings:export-database');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Permission denied');
    });

    it('should preserve encryption by copying raw database file (not decrypting)', async () => {
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({
        canceled: false,
        filePath: '/Users/test/Desktop/backup.db',
      });
      vi.mocked(fs.existsSync).mockReturnValue(false);
      vi.mocked(fs.copyFileSync).mockReturnValue(undefined);

      const handler = registeredHandlers.get('kg:settings:export-database');
      await handler.handler();

      // The key assertion: we use copyFileSync which copies raw bytes
      // This means the encrypted database file is copied as-is, preserving encryption
      expect(fs.copyFileSync).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        '/Users/test/Desktop/backup.db'
      );
    });
  });
});
