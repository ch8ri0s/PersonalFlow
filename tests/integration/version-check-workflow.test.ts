/**
 * Integration tests for Version Checking Workflow
 * Tests end-to-end version checking functionality via simpleUpdateHandlers
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock the module under test (vitest.setup.ts mocks it globally)
vi.unmock('../../src/electron/handlers/simpleUpdateHandlers');

// Mock electron modules
vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => [{ webContents: { send: vi.fn() } }]),
  },
  app: {
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    whenReady: vi.fn(() => Promise.resolve()),
  },
  shell: {
    openExternal: vi.fn(() => Promise.resolve()),
  },
}));

vi.mock('electron-updater', () => ({
  default: {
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
  },
}));

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import { ipcMain, app, shell } from 'electron';
import {
  registerSimpleUpdateHandlers,
  cleanupUpdateHandlers,
} from '../../src/electron/handlers/simpleUpdateHandlers';

describe('Version Check Workflow Integration', () => {
  let handlers: Map<string, Function>;

  beforeEach(() => {
    vi.clearAllMocks();
    handlers = new Map();

    // Capture IPC handler registrations
    vi.mocked(ipcMain.handle).mockImplementation(
      (channel: string, handler: Function) => {
        handlers.set(channel, handler);
      }
    );
  });

  afterEach(() => {
    // Reset module-level state so next test can re-register handlers
    cleanupUpdateHandlers();
    handlers.clear();
  });

  describe('Handler Registration', () => {
    it('should register all expected handlers', async () => {
      await registerSimpleUpdateHandlers();

      expect(handlers.has('version:check')).toBe(true);
      expect(handlers.has('version:getInfo')).toBe(true);
      expect(handlers.has('version:download')).toBe(true);
      expect(handlers.has('version:install')).toBe(true);
      expect(handlers.has('version:openReleases')).toBe(true);
      expect(handlers.has('check-for-updates')).toBe(true);
      expect(handlers.has('system:getAppInfo')).toBe(true);
    });
  });

  describe('Version Check Handler', () => {
    it('should return version info on successful check', async () => {
      const electronUpdater = await import('electron-updater');
      const { autoUpdater } = electronUpdater.default;

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue({
        updateInfo: {
          version: '1.1.0',
          releaseDate: '2024-01-15',
          releaseNotes: 'Bug fixes',
          sha512: 'abc123',
          files: [],
          path: '',
        },
        cancellationToken: null as any,
        downloadPromise: Promise.resolve([]),
      } as any);

      await registerSimpleUpdateHandlers();

      const checkHandler = handlers.get('version:check');
      const result = await checkHandler?.(null as any);

      // Handler wraps ServiceResult: { success: true, data: ServiceResult<VersionInfo> }
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.data.current).toBe('1.0.0');
      expect(result.data.data.latest).toBe('1.1.0');
      expect(result.data.data.updateAvailable).toBe(true);
    });

    it('should handle no updates available', async () => {
      const electronUpdater = await import('electron-updater');
      const { autoUpdater } = electronUpdater.default;

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue({
        updateInfo: {
          version: '1.0.0',
          releaseDate: '2024-01-01',
          files: [],
          path: '',
        },
        cancellationToken: null as any,
        downloadPromise: Promise.resolve([]),
      } as any);

      await registerSimpleUpdateHandlers();

      const checkHandler = handlers.get('version:check');
      const result = await checkHandler?.(null as any);

      expect(result.success).toBe(true);
      expect(result.data.data.updateAvailable).toBe(false);
    });

    it('should handle network errors during check', async () => {
      const electronUpdater = await import('electron-updater');
      const { autoUpdater } = electronUpdater.default;

      vi.mocked(autoUpdater.checkForUpdates).mockRejectedValue(
        new Error('Network timeout')
      );

      await registerSimpleUpdateHandlers();

      const checkHandler = handlers.get('version:check');
      const result = await checkHandler?.(null as any);

      // checkForUpdates catches the error and returns ServiceResultBuilder.error()
      // Handler wraps it: { success: true, data: { success: false, error: '...' } }
      expect(result.success).toBe(true);
      expect(result.data.success).toBe(false);
      expect(result.data.error).toContain('Network timeout');
    });
  });

  describe('Download and Install Handlers', () => {
    it('should return not-available for download handler', async () => {
      await registerSimpleUpdateHandlers();

      const downloadHandler = handlers.get('version:download');
      const result = await downloadHandler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Download not available');
    });

    it('should return not-available for install handler', async () => {
      await registerSimpleUpdateHandlers();

      const installHandler = handlers.get('version:install');
      const result = await installHandler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Install not available');
    });
  });

  describe('Legacy Check-For-Updates Handler', () => {
    it('should return null in development mode', async () => {
      (app as any).isPackaged = false;

      await registerSimpleUpdateHandlers();

      const handler = handlers.get('check-for-updates');
      const result = await handler?.(null as any);

      expect(result).toBeNull();
    });

    it('should check for updates in production mode', async () => {
      (app as any).isPackaged = true;

      const electronUpdater = await import('electron-updater');
      const { autoUpdater } = electronUpdater.default;

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue({
        updateInfo: {
          version: '1.1.0',
          files: [],
          path: '',
        },
        cancellationToken: null as any,
        downloadPromise: Promise.resolve([]),
      } as any);

      await registerSimpleUpdateHandlers();

      const handler = handlers.get('check-for-updates');
      const result = await handler?.(null as any);

      expect(result).toBeDefined();
      expect(result.success).toBe(true);

      // Reset
      (app as any).isPackaged = false;
    });
  });

  describe('System App Info Handler', () => {
    it('should return system information', async () => {
      await registerSimpleUpdateHandlers();

      const handler = handlers.get('system:getAppInfo');
      const result = await handler?.(null as any);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        version: '1.0.0',
        platform: expect.any(String),
        arch: expect.any(String),
      });
    });
  });

  describe('Open Releases Handler', () => {
    it('should open external URL for releases', async () => {
      await registerSimpleUpdateHandlers();

      const handler = handlers.get('version:openReleases');
      const result = await handler?.(null as any);

      expect(result.success).toBe(true);
      expect(shell.openExternal).toHaveBeenCalledWith(
        expect.stringContaining('github.com')
      );
    });

    it('should handle open external failure', async () => {
      vi.mocked(shell.openExternal).mockRejectedValueOnce(
        new Error('Failed to open')
      );

      await registerSimpleUpdateHandlers();

      const handler = handlers.get('version:openReleases');
      const result = await handler?.(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to open');
    });
  });

  describe('Cleanup', () => {
    it('should properly cleanup handlers', async () => {
      await registerSimpleUpdateHandlers();

      // Clear the mock calls from registration before testing cleanup
      vi.mocked(ipcMain.removeHandler).mockClear();

      cleanupUpdateHandlers();

      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:check');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:getInfo');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:download');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('version:install');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith(
        'version:openReleases'
      );
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('check-for-updates');
      expect(ipcMain.removeHandler).toHaveBeenCalledWith('system:getAppInfo');
    });
  });
});
