// Mock Electron module for integration tests
import { vi } from 'vitest';

const mockDialog = {
  showSaveDialog: vi.fn(),
  showOpenDialog: vi.fn(),
};

const mockApp = {
  getPath: vi.fn(() => '/mock/documents'),
};

const mockIpcMain = {
  handle: vi.fn(),
  removeHandler: vi.fn(),
};

const mockBrowserWindow = vi.fn();

const electronMock = {
  ipcMain: mockIpcMain,
  dialog: mockDialog,
  app: mockApp,
  BrowserWindow: mockBrowserWindow,
  mockDialog,
  mockApp,
  mockIpcMain,
};

export default electronMock; 