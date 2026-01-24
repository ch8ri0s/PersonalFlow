/**
 * Mock for electron-updater package
 * Used in vitest tests to avoid native module issues
 */

import { vi } from 'vitest';

const mockAutoUpdater = {
  checkForUpdates: vi.fn().mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  checkForUpdatesAndNotify: vi.fn().mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
  downloadUpdate: vi.fn().mockResolvedValue([]),
  quitAndInstall: vi.fn(),
  on: vi.fn(),
  once: vi.fn(),
  removeListener: vi.fn(),
  removeAllListeners: vi.fn(),
  setFeedURL: vi.fn(),
  getFeedURL: vi.fn().mockReturnValue('https://example.com/updates'),
  currentVersion: {
    version: '1.0.0',
  },
  autoDownload: false,
  autoInstallOnAppQuit: true,
  allowPrerelease: false,
  fullChangelog: false,
  allowDowngrade: false,
  channel: 'latest',
  requestHeaders: null,
};

export const autoUpdater = mockAutoUpdater;
export default { autoUpdater: mockAutoUpdater };
