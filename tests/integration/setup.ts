import { jest } from '@jest/globals';

// Create the mock dialog object first and make it globally accessible
const mockDialogObject = {
  showSaveDialog: jest.fn<any>(),
  showOpenDialog: jest.fn<any>(),
};

// Store the mock in global for access by handlers
(global as any).__electronMocks = {
  dialog: mockDialogObject,
  app: {
    getPath: jest.fn(() => '/mock/documents'),
  },
};

// Mock Electron modules with proper destructuring support
jest.mock('electron', () => {
  const mocks = (global as any).__electronMocks;
  return {
    ipcMain: {
      handle: jest.fn(),
      removeHandler: jest.fn(),
    },
    dialog: mocks.dialog,
    app: mocks.app,
    BrowserWindow: jest.fn(),
  };
});

// Mock logger module
jest.mock('../../src/utils/logger.ts', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
  logError: jest.fn(),
  logInfo: jest.fn(),
}));

// Mock path module (Node.js built-in)
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn(),
  basename: jest.fn(),
  extname: jest.fn(),
}));

// Export the mocked dialog and path for use in tests
export const mockDialog = mockDialogObject;

export const path = {
  join: jest.fn((...args) => args.join('/')),
  dirname: jest.fn(),
  basename: jest.fn(),
  extname: jest.fn(),
};

// Mock IPC Main for testing Electron handlers
export class MockIpcMain {
  public handlers = new Map<string, Function>();

  handle(channel: string, handler: Function): void {
    this.handlers.set(channel, handler);
  }

  removeHandler(channel: string): void {
    this.handlers.delete(channel);
  }

  removeAllListeners(): void {
    this.handlers.clear();
  }

  // Emit method to trigger handlers for testing
  async emit(channel: string, event: any, ...args: any[]): Promise<any> {
    const handler = this.handlers.get(channel);
    if (handler) {
      return await handler(event, ...args);
    }
    throw new Error(`No handler registered for channel: ${channel}`);
  }
}

// Create mock services for integration tests
export function createMockServices() {
  return {
    contactService: {
      initialize: jest.fn<any>(),
      shutdown: jest.fn<any>(),
      getContactById: jest.fn<any>(),
      getById: jest.fn<any>(),
      getAll: jest.fn<any>(),
      getByUser: jest.fn<any>(),
      getByOrg: jest.fn<any>(),
      search: jest.fn<any>(),
      searchContacts: jest.fn<any>(),
      create: jest.fn<any>(),
      createContact: jest.fn<any>(),
      update: jest.fn<any>(),
      updateContact: jest.fn<any>(),
      delete: jest.fn<any>(),
      deleteContact: jest.fn<any>(),
      addTag: jest.fn<any>(),
      removeTag: jest.fn<any>(),
      getTags: jest.fn<any>(),
      getContactTags: jest.fn<any>(),
      getContactNotes: jest.fn<any>(),
      updateTags: jest.fn<any>(),
      updateLastContacted: jest.fn<any>(),
      getContacts: jest.fn<any>(),
      getContactsByUser: jest.fn<any>(),
      getContactsByOrg: jest.fn<any>(),
      exportContacts: jest.fn<any>(),
      exportContactDetails: jest.fn<any>(),
    },
    
    aiService: {
      initialize: jest.fn<any>(),
      shutdown: jest.fn<any>(),
      enhanceContact: jest.fn<any>(),
      clearModelCache: jest.fn<any>(),
      generateOutreachTemplate: jest.fn<any>(),
      summarizeNotes: jest.fn<any>(),
      analyzeInteractions: jest.fn<any>(),
    },
    
    transformersService: {
      initialize: jest.fn<any>(),
      shutdown: jest.fn<any>(),
      getAvailableModels: jest.fn<any>(),
      changeModel: jest.fn<any>(),
      clearModelCache: jest.fn<any>(),
      generate: jest.fn<any>(),
    },
    
    databaseService: {
      initialize: jest.fn<any>(),
      shutdown: jest.fn<any>(),
      isConnected: jest.fn<any>(),
      dbGet: jest.fn<any>(),
      dbAll: jest.fn<any>(),
      dbRun: jest.fn<any>(),
      dbExec: jest.fn<any>(),
      beginTransaction: jest.fn<any>(),
      commitTransaction: jest.fn<any>(),
      rollbackTransaction: jest.fn<any>(),
      backup: jest.fn<any>(),
      restore: jest.fn<any>(),
      vacuum: jest.fn<any>(),
    },
    
    exportService: {
      exportToCSV: jest.fn<any>(),
      exportToVCard: jest.fn<any>(),
      exportToJSON: jest.fn<any>(),
    },
    
    importService: {
      importFromCSV: jest.fn<any>(),
      importFromVCard: jest.fn<any>(),
      importFromJSON: jest.fn<any>(),
    },
  };
}

// Create mock Electron event
export function createMockEvent() {
  return {
    reply: jest.fn(),
    sender: {
      send: jest.fn(),
    },
  };
} 