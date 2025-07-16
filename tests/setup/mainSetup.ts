import { jest } from '@jest/globals';

// Mock Electron main process APIs
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
    getVersion: jest.fn().mockReturnValue('1.0.0'),
    isPackaged: false,
    quit: jest.fn(),
    on: jest.fn(),
    whenReady: jest.fn().mockResolvedValue(undefined),
  },
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
  },
  BrowserWindow: jest.fn().mockImplementation(() => ({
    loadURL: jest.fn(),
    show: jest.fn(),
    close: jest.fn(),
    isDestroyed: jest.fn().mockReturnValue(false),
    webContents: {
      send: jest.fn(),
      openDevTools: jest.fn(),
    },
  })),
  dialog: {
    showOpenDialog: jest.fn(),
    showSaveDialog: jest.fn(),
    showMessageBox: jest.fn(),
  },
  shell: {
    openExternal: jest.fn(),
    showItemInFolder: jest.fn(),
  },
}));

// Mock better-sqlite3 for main process services
jest.mock('better-sqlite3');

// Set test environment
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';

beforeEach(() => {
  jest.clearAllMocks();
});

console.log('Main process test setup complete');
