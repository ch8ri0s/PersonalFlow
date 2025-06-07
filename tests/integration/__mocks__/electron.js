// Mock Electron module for integration tests
const mockDialog = {
  showSaveDialog: jest.fn(),
  showOpenDialog: jest.fn(),
};

const mockApp = {
  getPath: jest.fn(() => '/mock/documents'),
};

const mockIpcMain = {
  handle: jest.fn(),
  removeHandler: jest.fn(),
};

const mockBrowserWindow = jest.fn();

module.exports = {
  ipcMain: mockIpcMain,
  dialog: mockDialog,
  app: mockApp,
  BrowserWindow: mockBrowserWindow,
};

// Export for use in tests
module.exports.mockDialog = mockDialog;
module.exports.mockApp = mockApp;
module.exports.mockIpcMain = mockIpcMain; 