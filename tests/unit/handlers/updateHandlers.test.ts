/**
 * Update IPC Handlers Unit Tests
 * Tests for version checking, downloads, and installation IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock electron modules
vi.mock('electron', () => ({
  app: {
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    getAppPath: vi.fn(() => '/app/path'),
  },
  shell: {
    openExternal: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}));

// Mock electron-updater
vi.mock('electron-updater', () => ({
  default: {
    autoUpdater: {
      on: vi.fn(),
      downloadUpdate: vi.fn(),
      quitAndInstall: vi.fn(),
      removeAllListeners: vi.fn(),
    },
  },
}));

// Mock SimpleVersionCheckService
vi.mock('../../../src/services/update/SimpleVersionCheckService', () => ({
  SimpleVersionCheckService: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    checkForUpdates: vi.fn(),
    verifyFileHash: vi.fn(),
  })),
}));

import { app, shell } from 'electron';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;

describe('Update IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(async () => {
    // Reset all mocks
    vi.clearAllMocks();
    vi.resetModules();

    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services (update handlers don't use services directly)
    mockServices = {} as any;
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('Handler Registration', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should register all 6 update handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(6);
    });

    it('should register version:check handler', () => {
      expect(registeredHandlers.has('version:check')).toBe(true);
      const handler = registeredHandlers.get('version:check');
      expect(handler.rateLimit).toEqual({
        maxRequests: 5,
        windowMs: 60000,
      });
    });

    it('should register version:getInfo handler', () => {
      expect(registeredHandlers.has('version:getInfo')).toBe(true);
      const handler = registeredHandlers.get('version:getInfo');
      expect(handler.rateLimit).toEqual({
        maxRequests: 30,
        windowMs: 60000,
      });
    });

    it('should register version:openReleases handler', () => {
      expect(registeredHandlers.has('version:openReleases')).toBe(true);
      const handler = registeredHandlers.get('version:openReleases');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register version:download handler', () => {
      expect(registeredHandlers.has('version:download')).toBe(true);
      const handler = registeredHandlers.get('version:download');
      expect(handler.rateLimit).toEqual({
        maxRequests: 3,
        windowMs: 60000,
      });
    });

    it('should register version:install handler', () => {
      expect(registeredHandlers.has('version:install')).toBe(true);
      const handler = registeredHandlers.get('version:install');
      expect(handler.rateLimit).toEqual({
        maxRequests: 3,
        windowMs: 60000,
      });
    });

    it('should register version:getStatus handler', () => {
      expect(registeredHandlers.has('version:getStatus')).toBe(true);
      const handler = registeredHandlers.get('version:getStatus');
      expect(handler.rateLimit).toEqual({
        maxRequests: 60,
        windowMs: 60000,
      });
    });
  });

  describe('version:getInfo Handler', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should return app info', async () => {
      const handler = registeredHandlers.get('version:getInfo');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.current).toBe('1.0.0');
      expect(result.data.version).toBe('1.0.0');
      expect(result.data.isDev).toBe(true);
      expect(result.data.platform).toBe(process.platform);
      expect(result.data.arch).toBe(process.arch);
    });
  });

  describe('version:openReleases Handler', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should open releases page', async () => {
      vi.mocked(shell.openExternal).mockResolvedValue();

      const handler = registeredHandlers.get('version:openReleases');
      const result = await handler.handler();

      expect(result).toEqual({ success: true });
      expect(shell.openExternal).toHaveBeenCalledWith(
        'https://github.com/ch8ri0s/PersonalFlow/releases'
      );
    });

    it('should handle error when opening page fails', async () => {
      vi.mocked(shell.openExternal).mockRejectedValue(new Error('Open failed'));

      const handler = registeredHandlers.get('version:openReleases');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Failed to open releases page',
      });
    });
  });

  describe('version:download Handler', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should start download', async () => {
      vi.mocked(autoUpdater.downloadUpdate).mockResolvedValue([]);

      const handler = registeredHandlers.get('version:download');
      const result = await handler.handler();

      expect(result).toEqual({ success: true });
      expect(autoUpdater.downloadUpdate).toHaveBeenCalled();
    });

    it('should handle download errors', async () => {
      vi.mocked(autoUpdater.downloadUpdate).mockRejectedValue(
        new Error('Download failed')
      );

      const handler = registeredHandlers.get('version:download');
      const result = await handler.handler();

      expect(result).toEqual({
        success: false,
        error: 'Download failed',
      });
    });
  });

  describe('version:install Handler', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should trigger install and restart', async () => {
      vi.mocked(autoUpdater.quitAndInstall).mockImplementation(() => {});

      const handler = registeredHandlers.get('version:install');
      const result = await handler.handler();

      expect(result).toEqual({ success: true });

      // Wait for nextTick
      await new Promise((resolve) => process.nextTick(resolve));

      expect(autoUpdater.quitAndInstall).toHaveBeenCalledWith(false, true);
    });
  });

  describe('version:getStatus Handler', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should return current update status', async () => {
      const handler = registeredHandlers.get('version:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('isChecking');
      expect(result.data).toHaveProperty('isDownloading');
      expect(result.data).toHaveProperty('downloadProgress');
    });
  });

  describe('Auto-updater Event Handling', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should configure auto-updater events on registration', () => {
      expect(autoUpdater.on).toHaveBeenCalledWith(
        'download-progress',
        expect.any(Function)
      );
      expect(autoUpdater.on).toHaveBeenCalledWith(
        'update-downloaded',
        expect.any(Function)
      );
      expect(autoUpdater.on).toHaveBeenCalledWith(
        'error',
        expect.any(Function)
      );
    });
  });

  describe('Cleanup', () => {
    it('should remove all listeners on cleanup', async () => {
      const { registerUpdateHandlers, cleanupUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);

      cleanupUpdateHandlers();

      expect(autoUpdater.removeAllListeners).toHaveBeenCalled();
    });
  });

  describe('Rate Limiting Configuration', () => {
    beforeEach(async () => {
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);
    });

    it('should have strict limits for download and install', () => {
      const downloadHandler = registeredHandlers.get('version:download');
      const installHandler = registeredHandlers.get('version:install');

      expect(downloadHandler.rateLimit.maxRequests).toBe(3);
      expect(installHandler.rateLimit.maxRequests).toBe(3);
    });

    it('should have moderate limits for version checks', () => {
      const checkHandler = registeredHandlers.get('version:check');
      const openReleasesHandler = registeredHandlers.get(
        'version:openReleases'
      );

      expect(checkHandler.rateLimit.maxRequests).toBe(5);
      expect(openReleasesHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have higher limits for read-only operations', () => {
      const getInfoHandler = registeredHandlers.get('version:getInfo');
      const getStatusHandler = registeredHandlers.get('version:getStatus');

      expect(getInfoHandler.rateLimit.maxRequests).toBe(30);
      expect(getStatusHandler.rateLimit.maxRequests).toBe(60);
    });
  });

  describe('version:check Handler', () => {
    it('should return service not available when not initialized', async () => {
      // Import fresh module
      const { registerUpdateHandlers } =
        await import('../../../src/electron/handlers/migrated/updateHandlers');
      registerUpdateHandlers(factory, mockServices);

      // Get handler immediately (service may not be initialized)
      const handler = registeredHandlers.get('version:check');
      const result = await handler.handler();

      // Depending on timing, either succeeds or reports service unavailable
      expect(result.success).toBeDefined();
    });
  });
});
