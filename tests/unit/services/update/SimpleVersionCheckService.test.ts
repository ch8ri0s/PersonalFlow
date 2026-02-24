import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock electron modules - these must be before imports
vi.mock('electron', () => ({
  app: {
    getVersion: vi.fn(() => '1.0.0'),
    isPackaged: false,
    getAppPath: vi.fn(() => '/test/path'),
  },
}));

// Mock electron-updater with default export (the actual module uses default import)
// Using inline object creation to avoid hoisting issues
vi.mock('electron-updater', () => {
  const mockAutoUpdater = {
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(),
    autoDownload: false,
    autoInstallOnAppQuit: false,
  };
  return {
    default: {
      autoUpdater: mockAutoUpdater,
    },
  };
});

// Mock logger to avoid console output during tests
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { SimpleVersionCheckService } from '../../../../src/services/update/SimpleVersionCheckService';
import electronUpdater from 'electron-updater';

// Get access to the mocked autoUpdater for assertions
const mockAutoUpdater = electronUpdater.autoUpdater;

describe('SimpleVersionCheckService', () => {
  let service: SimpleVersionCheckService;

  beforeEach(() => {
    service = new SimpleVersionCheckService();
    vi.clearAllMocks();
    // Reset autoUpdater flags
    mockAutoUpdater.autoDownload = false;
    mockAutoUpdater.autoInstallOnAppQuit = false;
  });

  describe('initialize', () => {
    it('should initialize successfully', async () => {
      await service.initialize();

      expect(mockAutoUpdater.setFeedURL).toHaveBeenCalledWith({
        provider: 'github',
        owner: 'ch8ri0s',
        repo: 'PersonalFlow',
        private: false,
      });

      expect(mockAutoUpdater.autoDownload).toBe(false);
      expect(mockAutoUpdater.autoInstallOnAppQuit).toBe(false);
    });
  });

  describe('checkForUpdates', () => {
    it('should return no update when none available', async () => {
      mockAutoUpdater.checkForUpdates.mockResolvedValue(null);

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

      mockAutoUpdater.checkForUpdates.mockResolvedValue(mockUpdateInfo);

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data?.updateAvailable).toBe(true);
      expect(result.data?.latest).toBe('2.0.0');
      expect(result.data?.current).toBe('1.0.0');
      expect(result.data?.releaseNotes).toBe('New features');
      expect(result.data?.sha512).toBe('abc123');
    });

    it('should handle errors gracefully', async () => {
      mockAutoUpdater.checkForUpdates.mockRejectedValue(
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

      mockAutoUpdater.checkForUpdates.mockResolvedValue(mockUpdateInfo);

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

      mockAutoUpdater.checkForUpdates.mockResolvedValue(mockUpdateInfo);

      const result = await service.checkForUpdates();

      expect(result.success).toBe(true);
      expect(result.data?.updateAvailable).toBe(false);
    });
  });
});
