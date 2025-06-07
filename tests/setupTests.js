// Jest global setup file
// Add global mocks or setup code here if needed

// Mock Electron
global.mockElectron = {
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
};

// Mock DatabaseService as a class with singleton pattern
const mockDatabaseService = {
  getInstance: jest.fn(),
  resetSingletonForTest: jest.fn(),
  prototype: {
    initialize: jest.fn().mockResolvedValue(undefined),
    close: jest.fn(),
    shutdown: jest.fn().mockResolvedValue(undefined),
    isConnected: jest.fn().mockReturnValue(true),
    setDatabasePaths: jest.fn(),
    dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
    dbAll: jest.fn().mockResolvedValue([]),
    dbGet: jest.fn().mockResolvedValue(null),
    encrypt: jest.fn((data) => `encrypted:${data}`),
    decrypt: jest.fn((data) => data.replace('encrypted:', '')),
    sqlEscape: jest.fn((str) => str?.replace(/'/g, "''")),
  }
};

// Create a mock constructor
function MockDatabaseService() {
  return Object.assign(this, mockDatabaseService.prototype);
}
MockDatabaseService.getInstance = mockDatabaseService.getInstance;
MockDatabaseService.resetSingletonForTest = mockDatabaseService.resetSingletonForTest;

// Set up the mock instance
const mockInstance = new MockDatabaseService();
mockDatabaseService.getInstance.mockResolvedValue(mockInstance);

global.MockDatabaseService = MockDatabaseService; 