import { vi } from 'vitest';

/**
 * Create mock Electron app object.
 */
export function createMockElectronApp() {
  return {
    getPath: vi.fn((name) => {
      if (name === 'userData') return '/tmp/test-userdata';
      return `/mock-path/${name}`;
    }),
    getVersion: vi.fn(() => '1.0.0'),
    getName: vi.fn(() => 'PersonalFlow'),
    isReady: vi.fn(() => true),
    whenReady: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
  };
}

// Create mock outside function to avoid hoisting issues
const mockApp = createMockElectronApp();

const electronMock = {
  default: { app: mockApp },
  app: mockApp,
  BrowserWindow: vi.fn().mockImplementation(() => ({
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
    webContents: {
      send: vi.fn(),
      on: vi.fn(),
    },
    on: vi.fn(),
  })),
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(),
  },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
    showMessageBoxSync: vi.fn().mockReturnValue(0),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi
      .fn()
      .mockImplementation((plainText: string) =>
        Buffer.from(`encrypted:${plainText}`)
      ),
    decryptString: vi.fn().mockImplementation((encrypted: Buffer) => {
      const str = encrypted.toString();
      return str.replace('encrypted:', '');
    }),
  },
};

/**
 * Setup Electron module mocks.
 */
export function setupElectronMocks() {
  // Mock electron module
  vi.mock('electron', () => electronMock);

  // Mock electron-updater for auto-update functionality
  vi.mock('electron-updater', () => ({
    autoUpdater: {
      checkForUpdates: vi
        .fn()
        .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
      checkForUpdatesAndNotify: vi
        .fn()
        .mockResolvedValue({ updateInfo: { version: '1.0.1' } }),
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
    },
  }));

  // Mock keytar (native module for credential storage)
  vi.mock('keytar', () => ({
    default: {
      getPassword: vi.fn().mockResolvedValue('mock-password'),
      setPassword: vi.fn().mockResolvedValue(undefined),
      deletePassword: vi.fn().mockResolvedValue(true),
      findPassword: vi.fn().mockResolvedValue('mock-password'),
      findCredentials: vi.fn().mockResolvedValue([]),
    },
    getPassword: vi.fn().mockResolvedValue('mock-password'),
    setPassword: vi.fn().mockResolvedValue(undefined),
    deletePassword: vi.fn().mockResolvedValue(true),
    findPassword: vi.fn().mockResolvedValue('mock-password'),
    findCredentials: vi.fn().mockResolvedValue([]),
  }));

  // Make electron app available globally for services that import it directly
  global.mockElectronApp = mockApp;
}
