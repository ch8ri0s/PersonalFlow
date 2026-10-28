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
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Settings Database IPC Handlers', () => {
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
        'kg:settings:getEncryptionStatus',
        'kg:settings:exportDatabase',
        'kg:settings:getNotesPath',
        'kg:settings:changeNotesPath',
        'kg:settings:showNotesFolder',
        'kg:settings:set',
      ]);
    });
  });

  describe('kg:settings:getDatabaseInfo', () => {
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

      const handler = registeredHandlers.get('kg:settings:getDatabaseInfo');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(
        mockServices.kgSettingsService!.getDatabaseInfo
      ).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db',
        expect.any(String),
        expect.any(String)
      );

      // Third argument is the mcp.json snippet, rendered in the main process
      // so the settings UI never rebuilds a path or command of its own (#737).
      const [, serverPath, configJson] = (
        mockServices.kgSettingsService!.getDatabaseInfo as ReturnType<
          typeof vi.fn
        >
      ).mock.calls[0];
      const parsed = JSON.parse(configJson);
      // Story 70.1: the ledger descriptor travels as a launch argument.
      expect(parsed.mcpServers.personalflow.args).toEqual([
        serverPath,
        '--descriptor',
        '/mock/userData/agent-ledger/descriptor.json',
      ]);
      expect(parsed.mcpServers.personalflow.env.PERSONALFLOW_DB_PATH).toBe(
        '/mock/userData/database-dev.db'
      );
      expect(parsed.mcpServers.personalflow.env.PERSONALFLOW_MCP).toBe('1');
      expect(parsed.mcpServers.personalflow.env.ELECTRON_USER_DATA).toBe(
        '/mock/userData'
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

      const handler = registeredHandlers.get('kg:settings:getDatabaseInfo');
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

      const handler = handlers.get('kg:settings:getDatabaseInfo');
      const result = await handler.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'Settings service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:settings:showDatabaseFolder', () => {
    it('should call shell.showItemInFolder with database path', async () => {
      const handler = registeredHandlers.get('kg:settings:showDatabaseFolder');
      expect(handler).toBeDefined();

      const result = await handler.handler();

      expect(mockShell.showItemInFolder).toHaveBeenCalledWith(
        '/mock/userData/database-dev.db'
      );
      expect(result.success).toBe(true);
    });
  });

  describe('kg:settings:getEncryptionStatus', () => {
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

      const handler = registeredHandlers.get('kg:settings:getEncryptionStatus');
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

      const handler = registeredHandlers.get('kg:settings:getEncryptionStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.is_encrypted).toBe(false);
      expect(result.data.encryption_method).toBeNull();
    });
  });
});
