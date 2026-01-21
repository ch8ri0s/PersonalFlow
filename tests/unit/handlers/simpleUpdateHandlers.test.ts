/**
 * Tests for Simple Update Handlers
 * Covers IPC handler layer for version checking functionality
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ipcMain, BrowserWindow, app, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';

// Mock electron modules
vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
  app: {
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve()),
  },
  shell: {
    openExternal: vi.fn(),
  },
}));

// Mock electron-updater
vi.mock('electron-updater', () => ({
  autoUpdater: {
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
    autoDownload: false,
    autoInstallOnAppQuit: false,
  },
}));

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock SimpleVersionCheckService
vi.mock('../../../src/services/update/SimpleVersionCheckService', () => ({
  SimpleVersionCheckService: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    checkForUpdates: vi.fn().mockResolvedValue({
      current: '1.0.0',
      latest: '1.1.0',
      updateAvailable: true,
      releaseDate: '2024-01-15',
      releaseNotes: 'Bug fixes',
    }),
    getAppInfo: vi.fn().mockResolvedValue({
      current: '1.0.0',
      platform: 'darwin',
      arch: 'x64',
      isDev: false,
    }),
    downloadUpdate: vi.fn().mockResolvedValue(true),
    installUpdate: vi.fn().mockResolvedValue(true),
  })),
}));

describe('SimpleUpdateHandlers', () => {
  let handlers: Map<string, Function>;
  let mockService: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    handlers = new Map();

    // Capture registered handlers
    vi.mocked(ipcMain.handle).mockImplementation((channel: string, handler: Function) => {
      handlers.set(channel, handler);
    });

    // Import and register handlers
    const { registerSimpleUpdateHandlers } = await import(
      '../../../src/electron/handlers/simpleUpdateHandlers'
    );
    await registerSimpleUpdateHandlers();

    // Get mock service instance
    const { SimpleVersionCheckService } = await import(
      '../../../src/services/update/SimpleVersionCheckService'
    );
    mockService = new SimpleVersionCheckService();
  });

  afterEach(() => {
    vi.clearAllMocks();
    handlers.clear();
  });

  describe('Handler Registration', () => {
    it('should register all required handlers', () => {
      expect(handlers.has('version:check')).toBe(true);
      expect(handlers.has('version:getInfo')).toBe(true);
      expect(handlers.has('version:download')).toBe(true);
      expect(handlers.has('version:install')).toBe(true);
      expect(handlers.has('version:openReleases')).toBe(true);
      expect(handlers.has('check-for-updates')).toBe(true);
      expect(handlers.has('system:getAppInfo')).toBe(true);
    });

    it('should initialize service on registration', async () => {
      const { SimpleVersionCheckService } = await import(
        '../../../src/services/update/SimpleVersionCheckService'
      );
      expect(SimpleVersionCheckService).toHaveBeenCalled();
      expect(mockService.initialize).toHaveBeenCalled();
    });
  });

  describe('version:check Handler', () => {
    it('should check for updates successfully', async () => {
      const handler = handlers.get('version:check');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        success: true,
        data: {
          current: '1.0.0',
          latest: '1.1.0',
          updateAvailable: true,
          releaseDate: '2024-01-15',
          releaseNotes: 'Bug fixes',
        },
      });
    });

    it('should handle service not initialized', async () => {
      // Re-register with failed initialization
      vi.clearAllMocks();
      mockService.initialize.mockRejectedValue(new Error('Init failed'));

      const { registerSimpleUpdateHandlers } = await import(
        '../../../src/electron/handlers/simpleUpdateHandlers'
      );
      await registerSimpleUpdateHandlers();

      const handler = handlers.get('version:check');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Version check service not initialized');
    });

    it('should handle check errors gracefully', async () => {
      mockService.checkForUpdates.mockRejectedValue(new Error('Network error'));

      const handler = handlers.get('version:check');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Network error');
    });
  });

  describe('version:getInfo Handler', () => {
    it('should get app info successfully', async () => {
      const handler = handlers.get('version:getInfo');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        success: true,
        data: {
          current: '1.0.0',
          platform: 'darwin',
          arch: 'x64',
          isDev: false,
        },
      });
    });

    it('should handle getInfo errors', async () => {
      mockService.getAppInfo.mockRejectedValue(new Error('Failed to get info'));

      const handler = handlers.get('version:getInfo');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to get info');
    });
  });

  describe('version:download Handler', () => {
    it('should download update successfully', async () => {
      const handler = handlers.get('version:download');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        success: true,
        message: 'Download started successfully',
      });
    });

    it('should handle download already in progress', async () => {
      const handler = handlers.get('version:download');

      // Start first download
      await handler?.(null as any);

      // Try second download
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Download already in progress');
    });

    it('should handle download failure', async () => {
      mockService.downloadUpdate.mockResolvedValue(false);

      const handler = handlers.get('version:download');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Download failed');
    });
  });

  describe('version:install Handler', () => {
    it('should install update successfully', async () => {
      const handler = handlers.get('version:install');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        success: true,
        message: 'Installation started - app will restart',
      });
    });

    it('should handle install failure', async () => {
      mockService.installUpdate.mockResolvedValue(false);

      const handler = handlers.get('version:install');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Installation failed');
    });
  });

  describe('version:openReleases Handler', () => {
    it('should open releases page successfully', async () => {
      vi.mocked(shell.openExternal).mockResolvedValue();

      const handler = handlers.get('version:openReleases');
      const result = await handler?.(null as any);

      expect(result.success).toBe(true);
      expect(shell.openExternal).toHaveBeenCalledWith(
        'https://github.com/ch8ri0s/PersonalFlow/releases'
      );
    });

    it('should handle openExternal failure', async () => {
      vi.mocked(shell.openExternal).mockRejectedValue(new Error('Failed to open'));

      const handler = handlers.get('version:openReleases');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to open releases page');
    });
  });

  describe('check-for-updates Handler (Legacy)', () => {
    it('should check for updates in production mode', async () => {
      vi.mocked(app.isPackaged).mockReturnValue(true);

      const handler = handlers.get('check-for-updates');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        current: '1.0.0',
        latest: '1.1.0',
        updateAvailable: true,
        releaseDate: '2024-01-15',
        releaseNotes: 'Bug fixes',
      });
    });

    it('should return null in development mode', async () => {
      vi.mocked(app.isPackaged).mockReturnValue(false);

      const handler = handlers.get('check-for-updates');
      const result = await handler?.(null as any);

      expect(result).toBeNull();
    });
  });

  describe('system:getAppInfo Handler', () => {
    it('should return complete app info', async () => {
      process.env.npm_package_version = '1.0.0';
      process.versions.electron = '22.0.0';
      process.versions.node = '18.0.0';

      const handler = handlers.get('system:getAppInfo');
      const result = await handler?.(null as any);

      expect(result).toEqual({
        success: true,
        data: {
          version: '1.0.0',
          isDev: true,
          platform: process.platform,
          electronVersion: '22.0.0',
          nodeVersion: '18.0.0',
        },
      });
    });
  });

  describe('AutoUpdater Event Handling', () => {
    it('should handle download progress events', async () => {
      const { autoUpdater } = await import('electron-updater');
      const mockOn = vi.mocked(autoUpdater.on);

      // Find download-progress handler
      const progressHandler = mockOn.mock.calls.find(
        ([event]) => event === 'download-progress'
      )?.[1];

      expect(progressHandler).toBeDefined();

      // Simulate progress event
      progressHandler?.({ percent: 50, bytesPerSecond: 1000, total: 2000, transferred: 1000 });

      // Progress should be tracked internally
    });

    it('should handle update-downloaded event', async () => {
      const { autoUpdater } = await import('electron-updater');
      const mockOn = vi.mocked(autoUpdater.on);

      // Find update-downloaded handler
      const downloadedHandler = mockOn.mock.calls.find(
        ([event]) => event === 'update-downloaded'
      )?.[1];

      expect(downloadedHandler).toBeDefined();

      // Simulate downloaded event
      downloadedHandler?.();
    });

    it('should handle error event', async () => {
      const { autoUpdater } = await import('electron-updater');
      const mockOn = vi.mocked(autoUpdater.on);

      // Find error handler
      const errorHandler = mockOn.mock.calls.find(
        ([event]) => event === 'error'
      )?.[1];

      expect(errorHandler).toBeDefined();

      // Simulate error event
      errorHandler?.(new Error('Update failed'));
    });
  });

  describe('Cleanup', () => {
    it('should cleanup handlers on unregister', async () => {
      const { cleanupUpdateHandlers } = await import(
        '../../../src/electron/handlers/simpleUpdateHandlers'
      );

      cleanupUpdateHandlers();

      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:check');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:getInfo');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:download');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:install');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:openReleases');
    });
  });
});