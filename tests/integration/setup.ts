import { vi } from 'vitest';

// Create the mock dialog object first and make it globally accessible
const mockDialogObject = {
  showSaveDialog: vi.fn<any>(),
  showOpenDialog: vi.fn<any>(),
  showErrorBox: vi.fn<any>(),
  showMessageBox: vi.fn<any>().mockResolvedValue({ response: 0 }),
  showMessageBoxSync: vi.fn<any>().mockReturnValue(0),
};

// Store the mock in global for access by handlers
(global as any).__electronMocks = {
  dialog: mockDialogObject,
  app: {
    getPath: vi.fn(() => '/mock/documents'),
  },
};

// Mock Electron modules with proper destructuring support
vi.mock('electron', () => {
  const mocks = (global as any).__electronMocks;
  return {
    ipcMain: {
      handle: vi.fn(),
      removeHandler: vi.fn(),
    },
    dialog: mocks.dialog,
    app: mocks.app,
    BrowserWindow: vi.fn(),
  };
});

// Mock logger module
vi.mock('../../src/utils/logger.ts', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
  logInfo: vi.fn(),
}));

// Mock path module (Node.js built-in)
vi.mock('path', () => ({
  join: vi.fn((...args) => args.join('/')),
  dirname: vi.fn(),
  basename: vi.fn(),
  extname: vi.fn(),
}));

// Export the mocked dialog and path for use in tests
export const mockDialog = mockDialogObject;

export const path = {
  join: vi.fn((...args) => args.join('/')),
  dirname: vi.fn(),
  basename: vi.fn(),
  extname: vi.fn(),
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
      initialize: vi.fn<any>(),
      shutdown: vi.fn<any>(),
      getContactById: vi.fn<any>(),
      getById: vi.fn<any>(),
      getAll: vi.fn<any>(),
      getByUser: vi.fn<any>(),
      getByOrg: vi.fn<any>(),
      search: vi.fn<any>(),
      searchContacts: vi.fn<any>(),
      create: vi.fn<any>(),
      createContact: vi.fn<any>(),
      update: vi.fn<any>(),
      updateContact: vi.fn<any>(),
      delete: vi.fn<any>(),
      deleteContact: vi.fn<any>(),
      addTag: vi.fn<any>(),
      removeTag: vi.fn<any>(),
      getTags: vi.fn<any>(),
      getContactTags: vi.fn<any>(),
      getContactNotes: vi.fn<any>(),
      updateTags: vi.fn<any>(),
      updateLastContacted: vi.fn<any>(),
      getContacts: vi.fn<any>(),
      getContactsByUser: vi.fn<any>(),
      getContactsByOrg: vi.fn<any>(),
      exportContacts: vi.fn<any>(),
      exportContactDetails: vi.fn<any>(),
    },

    aiService: {
      initialize: vi.fn<any>(),
      shutdown: vi.fn<any>(),
      enhanceContact: vi.fn<any>(),
      clearModelCache: vi.fn<any>(),
      generateOutreachTemplate: vi.fn<any>(),
      summarizeNotes: vi.fn<any>(),
      analyzeInteractions: vi.fn<any>(),
    },

    transformersService: {
      initialize: vi.fn<any>(),
      shutdown: vi.fn<any>(),
      getAvailableModels: vi.fn<any>(),
      changeModel: vi.fn<any>(),
      clearModelCache: vi.fn<any>(),
      generate: vi.fn<any>(),
    },

    databaseService: {
      initialize: vi.fn<any>(),
      shutdown: vi.fn<any>(),
      isConnected: vi.fn<any>(),
      dbGet: vi.fn<any>(),
      dbAll: vi.fn<any>(),
      all: vi.fn<any>(),
      dbRun: vi.fn<any>(),
      dbExec: vi.fn<any>(),
      beginTransaction: vi.fn<any>(),
      commitTransaction: vi.fn<any>(),
      rollbackTransaction: vi.fn<any>(),
      backup: vi.fn<any>(),
      restore: vi.fn<any>(),
      vacuum: vi.fn<any>(),
    },

    exportService: {
      exportToCSV: vi.fn<any>(),
      exportToVCard: vi.fn<any>(),
      exportToJSON: vi.fn<any>(),
    },

    importService: {
      importFromCSV: vi.fn<any>(),
      importFromVCard: vi.fn<any>(),
      importFromJSON: vi.fn<any>(),
    },
  };
}

// Create mock Electron event
export function createMockEvent() {
  return {
    reply: vi.fn(),
    sender: {
      send: vi.fn(),
    },
  };
}
