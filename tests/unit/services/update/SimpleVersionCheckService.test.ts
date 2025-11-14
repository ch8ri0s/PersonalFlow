import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SimpleVersionCheckService } from '../../../../src/services/update/SimpleVersionCheckService';
import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

// Mock electron modules
vi.mock('electron', () => ({
  app: {
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    getAppPath: vi.fn(() => '/test/path'),
  },
}));

vi.mock('electron-updater', () => ({
  autoUpdater: {
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(),
    autoDownload: false,
    autoInstallOnAppQuit: false,
  },
}));

describe('SimpleVersionCheckService', () => {
  let service: SimpleVersionCheckService;

  beforeEach(() => {
    service = new SimpleVersionCheckService();
    vi.clearAllMocks();
  });

  describe('initialize', () => {
    it('should initialize successfully', async () => {
      await service.initialize();

      expect(autoUpdater.setFeedURL).toHaveBeenCalledWith({
        provider: 'github',
        owner: 'ch8ri0s',
        repo: 'PersonalFlow',
        private: false,
      });

      expect(autoUpdater.autoDownload).toBe(false);
      expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    });
  });

  describe('checkForUpdates', () => {
    it('should return no update when none available', async () => {
      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue(null as any);

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        current: '1.0.0',
        updateAvailable: false,
      });
    });

    it('should return update info when available', async () => {
      const mockUpdateInfo = {
        updateInfo: {
          version: '2.0.0',
          releaseDate: '2024-01-01',
          releaseNotes: 'New features',
          sha512: 'abc123',
          files: [
            {
              url: 'https://example.com/update.zip',
              sha512: 'abc123',
              size: 1024,
            },
          ],
        },
      };

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue(
        mockUpdateInfo as any
      );

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data?.updateAvailable).toBe(true);
      expect(result.data?.latest).toBe('2.0.0');
      expect(result.data?.current).toBe('1.0.0');
      expect(result.data?.releaseNotes).toBe('New features');
      expect(result.data?.sha512).toBe('abc123');
    });

    it('should handle errors gracefully', async () => {
      vi.mocked(autoUpdater.checkForUpdates).mockRejectedValue(
        new Error('Network error')
      );

      const result = await service.checkForUpdates();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });
  });

  describe('getAppInfo', () => {
    it('should return current app info', async () => {
      const result = await service.getAppInfo();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        current: '1.0.0',
        updateAvailable: false,
      });
    });
  });

  describe('verifyFileHash', () => {
    it('should return false when no expected hash provided', async () => {
      const result = await service.verifyFileHash('/path/to/file', '');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('version comparison', () => {
    it('should correctly identify newer versions', async () => {
      const mockUpdateInfo = {
        updateInfo: {
          version: '1.1.0',
          releaseDate: '2024-01-01',
          releaseNotes: 'Minor update',
        },
      };

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue(
        mockUpdateInfo as any
      );

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data?.updateAvailable).toBe(true);
      expect(result.data?.latest).toBe('1.1.0');
    });

    it('should correctly identify same versions', async () => {
      const mockUpdateInfo = {
        updateInfo: {
          version: '1.0.0',
          releaseDate: '2024-01-01',
          releaseNotes: 'Same version',
        },
      };

      vi.mocked(autoUpdater.checkForUpdates).mockResolvedValue(
        mockUpdateInfo as any
      );

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data?.updateAvailable).toBe(false);
    });
  });
});
