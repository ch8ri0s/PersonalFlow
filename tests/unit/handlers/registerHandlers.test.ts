import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
    on: vi.fn(),
  },
  app: {
    isPackaged: false,
    getVersion: vi.fn(() => '1.0.0'),
    getPath: vi.fn(() => '/tmp'),
    getAppPath: vi.fn(() => '/tmp'),
    getName: vi.fn(() => 'PersonalFlow'),
    isReady: vi.fn(() => false),
    whenReady: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi
      .fn()
      .mockImplementation((t: string) => Buffer.from(`enc:${t}`)),
    decryptString: vi
      .fn()
      .mockImplementation((b: Buffer) => b.toString().replace('enc:', '')),
    getSelectedStorageBackend: vi.fn().mockReturnValue('unknown'),
  },
  shell: { openExternal: vi.fn() },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
  },
}));

vi.mock('../../../src/utils/userSessionManager', () => ({
  userSessionManager: {
    getCurrentUserId: vi.fn(() => 'user-1'),
    initializeCurrentUser: vi.fn(),
  },
}));

describe('shutdownHandlers', () => {
  it('is a no-op when factory is null (calls resolves cleanly)', async () => {
    const { shutdownHandlers } =
      await import('../../../src/electron/handlers/registerHandlers');
    // shutdownHandlers when factory is null should be a no-op
    await expect(shutdownHandlers()).resolves.toBeUndefined();
  });
});
