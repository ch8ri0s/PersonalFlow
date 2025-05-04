const { EventEmitter } = require('events');

// Mock Electron modules
const mockDialog = {
  showSaveDialog: jest.fn(),
  showOpenDialog: jest.fn(),
  showMessageBox: jest.fn(),
};

const mockApp = {
  getPath: jest.fn().mockImplementation((name) => {
    switch (name) {
      case 'userData':
        return '/mock/user/data';
      case 'documents':
        return '/mock/documents';
      default:
        return '/mock/path';
    }
  }),
};

const mockBrowserWindow = {
  getFocusedWindow: jest.fn().mockReturnValue({
    webContents: {
      send: jest.fn(),
    },
  }),
};

// Mock IPC Main
class MockIpcMain extends EventEmitter {
  handle(channel, handler) {
    this.on(channel, async (event, ...args) => {
      try {
        const result = await handler(event, ...args);
        return { success: true, data: result };
      } catch (error) {
        return { success: false, error: error.message };
      }
    });
  }

  removeHandler(channel) {
    this.removeAllListeners(channel);
  }
}

// Create mock services
const createMockServices = () => ({
  contactService: {
    exportContacts: jest.fn(),
    exportContactDetails: jest.fn(),
    getContactById: jest.fn(),
    createContact: jest.fn(),
    updateContact: jest.fn(),
    deleteContact: jest.fn(),
    searchContacts: jest.fn(),
  },
  organizationService: {
    createOrganization: jest.fn(),
    getOrganizationById: jest.fn(),
    updateOrganization: jest.fn(),
    deleteOrganization: jest.fn(),
    searchOrganizations: jest.fn(),
  },
  aiService: {
    generateOutreachTemplate: jest.fn(),
    summarizeNotes: jest.fn(),
    analyzeInteractions: jest.fn(),
  },
  syncService: {
    startSync: jest.fn(),
    stopSync: jest.fn(),
    getSyncStatus: jest.fn(),
    getLastSyncTime: jest.fn(),
  },
  userService: {
    getCurrentUser: jest.fn(),
    updateUserProfile: jest.fn(),
    updateSettings: jest.fn(),
  },
  reportingService: {
    generateActivityReport: jest.fn(),
    getContactMetrics: jest.fn(),
    getOrganizationMetrics: jest.fn(),
  },
  settingsService: {
    getSettings: jest.fn(),
    updateSettings: jest.fn(),
    resetSettings: jest.fn(),
  },
});

// Helper to create a mock event
const createMockEvent = () => ({
  sender: {
    send: jest.fn(),
  },
});

// Export all mocks and utilities
module.exports = {
  mockDialog,
  mockApp,
  mockBrowserWindow,
  MockIpcMain,
  createMockServices,
  createMockEvent,
  // Mock the entire electron module
  electron: {
    dialog: mockDialog,
    app: mockApp,
    BrowserWindow: mockBrowserWindow,
  },
};
