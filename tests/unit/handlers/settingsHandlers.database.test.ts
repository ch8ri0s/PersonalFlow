import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock electron modules before imports
const mockShell = vi.hoisted(() => ({
  showItemInFolder: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/mock/userData'),
    getAppPath: vi.fn().mockReturnValue('/mock/app'),
    getName: vi.fn().mockReturnValue('personalflow'),
    getVersion: vi.fn().mockReturnValue('0.4.0'),
  },
  shell: mockShell,
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
  },
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: {
    dbPath: '/mock/userData/database-dev.db',
    userDataPath: '/mock/userData',
  },
}));

import { shell } from 'electron';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Settings Database IPC Handlers', () => {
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

  describe('kg:settings:get-database-info', () => {
    it('should call getDatabaseInfo with the database path', async () => {
      (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          database_path: '/mock/userData/database-dev.db',
          file_size_bytes: 1048576,
          last_modified: '2026-02-15T10:00:00.000Z',
        },
      });

      const handler = registeredHandlers.get('kg:settings:get-database-info');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(
        mockServices.kgSettingsService!.getDatabaseInfo
      ).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        expect.any(String)
      );
      expect(result.success).toBe(true);
      expect(result.data.database_path).toBe('/mock/userData/database-dev.db');
      expect(result.data.file_size_bytes).toBe(1048576);
    });

    it('should propagate service errors', async () => {
      (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'File not found',
      });

      const handler = registeredHandlers.get('kg:settings:get-database-info');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('File not found');
    });

    it('should return SERVICE_UNAVAILABLE when settings service is not available', async () => {
      const emptyServices = {} as Services;
      const handlers = new Map<string, any>();
      const factory = {
        register: vi.fn((config) => handlers.set(config.channel, config)),
        handle: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        getMetrics: vi.fn(),
        resetMetrics: vi.fn(),
      } as unknown as IPCHandlerFactory;

      registerSettingsHandlers(factory, emptyServices);

      const handler = handlers.get('kg:settings:get-database-info');
      const result = await handler.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'Settings service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:settings:show-database-folder', () => {
    it('should call shell.showItemInFolder with database path', async () => {
      const handler = registeredHandlers.get(
        'kg:settings:show-database-folder'
      );
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(mockShell.showItemInFolder).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db'
      );
      expect(result.success).toBe(true);
    });

    it('should have a restrictive rate limit', () => {
      const handler = registeredHandlers.get(
        'kg:settings:show-database-folder'
      );
      expect(handler.rateLimit.maxRequests).toBe(10);
    });
  });

  describe('kg:settings:get-encryption-status', () => {
    it('should call getEncryptionStatus and return result', async () => {
      (
        mockServices.kgSettingsService!.getEncryptionStatus as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          is_encrypted: true,
          encryption_method: 'AES-256 (SQLCipher)',
          cipher_version: '4.5.6',
          enabled_date: '2026-01-15T10:00:00.000Z',
        },
      });

      const handler = registeredHandlers.get(
        'kg:settings:get-encryption-status'
      );
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.is_encrypted).toBe(true);
      expect(result.data.encryption_method).toBe('AES-256 (SQLCipher)');
      expect(result.data.cipher_version).toBe('4.5.6');
      expect(result.data.enabled_date).toBe('2026-01-15T10:00:00.000Z');
    });

    it('should return unencrypted status when database is not encrypted', async () => {
      (
        mockServices.kgSettingsService!.getEncryptionStatus as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: {
          is_encrypted: false,
          encryption_method: null,
          cipher_version: null,
          enabled_date: null,
        },
      });

      const handler = registeredHandlers.get(
        'kg:settings:get-encryption-status'
      );
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.is_encrypted).toBe(false);
      expect(result.data.encryption_method).toBeNull();
    });
  });
});
