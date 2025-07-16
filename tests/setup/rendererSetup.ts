import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { jest } from '@jest/globals';
import { webcrypto } from 'crypto';

// Polyfill crypto for jsdom environment
if (!global.crypto) {
  global.crypto = webcrypto as any;
}

// Polyfill crypto.randomUUID specifically
if (!global.crypto.randomUUID) {
  global.crypto.randomUUID = () => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };
}

// Mock Electron renderer APIs
Object.defineProperty(window, 'electronAPI', {
  value: {
    contacts: {
      getAll: jest.fn(),
      getById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      search: jest.fn(),
      searchContacts: jest.fn(),
      exportContacts: jest.fn(),
      getContactsByUser: jest.fn(),
      getContactsByOrg: jest.fn(),
      addTag: jest.fn(),
      removeTag: jest.fn(),
      getTags: jest.fn(),
      updateTags: jest.fn(),
      updateLastContacted: jest.fn(),
    },
    organizations: {
      getAll: jest.fn(),
      getById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      search: jest.fn(),
    },
    settings: {
      get: jest.fn(),
      set: jest.fn(),
      getAll: jest.fn(),
      reset: jest.fn(),
    },
    ai: {
      enhanceContact: jest.fn(),
      generateOutreach: jest.fn(),
      summarizeNotes: jest.fn(),
      analyzeInteractions: jest.fn(),
      clearModelCache: jest.fn(),
    },
    database: {
      backup: jest.fn(),
      restore: jest.fn(),
      vacuum: jest.fn(),
      getStats: jest.fn(),
    },
    import: {
      importFromCSV: jest.fn(),
      importFromVCard: jest.fn(),
      importFromJSON: jest.fn(),
    },
    export: {
      exportToCSV: jest.fn(),
      exportToVCard: jest.fn(),
      exportToJSON: jest.fn(),
    },
    app: {
      getVersion: jest.fn().mockReturnValue('1.0.0'),
      quit: jest.fn(),
      restart: jest.fn(),
      openExternal: jest.fn(),
    },
    dialog: {
      showSaveDialog: jest.fn(),
      showOpenDialog: jest.fn(),
      showMessageBox: jest.fn(),
    },
  },
  writable: true,
});

// Mock window.api for IPC communication
Object.defineProperty(window, 'api', {
  value: {
    log: jest.fn(),
    invoke: jest.fn(),
    send: jest.fn(),
    on: jest.fn(),
    removeAllListeners: jest.fn(),
  },
  writable: true,
});

// Mock IntersectionObserver for components that use it
global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// Mock ResizeObserver for components that use it
global.ResizeObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}));

// Mock matchMedia for responsive components
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(), // deprecated
    removeListener: jest.fn(), // deprecated
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
});

// Mock scrollTo for components that scroll
window.scrollTo = jest.fn();

// Mock localStorage
const localStorageMock = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
  length: 0,
  key: jest.fn(),
};
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

// Mock sessionStorage
Object.defineProperty(window, 'sessionStorage', {
  value: localStorageMock,
});

// Mock URL.createObjectURL for file handling components
global.URL.createObjectURL = jest.fn(() => 'mock-object-url');
global.URL.revokeObjectURL = jest.fn();

// Mock File and FileReader for file upload components
global.File = jest.fn() as any;
global.FileReader = jest.fn().mockImplementation(() => ({
  readAsText: jest.fn(),
  readAsDataURL: jest.fn(),
  onload: null,
  onerror: null,
  result: null,
})) as any;

// Mock structuredClone if not available
if (!global.structuredClone) {
  global.structuredClone = (obj: any) => JSON.parse(JSON.stringify(obj));
}

// Mock console methods to reduce noise in tests
const originalError = console.error;
const originalWarn = console.warn;

beforeAll(() => {
  // Suppress specific console outputs during tests
  console.error = (...args: any[]) => {
    const message = args.join(' ');
    // Allow through actual errors but suppress known test noise
    if (
      !message.includes('Warning: ReactDOM.render is deprecated') &&
      !message.includes('Warning: React Router Future Flag') &&
      !message.includes('Cannot read properties of undefined')
    ) {
      originalError(...args);
    }
  };

  console.warn = (...args: any[]) => {
    const message = args.join(' ');
    // Allow through important warnings but suppress known test noise  
    if (
      !message.includes('React Router Future Flag Warning') &&
      !message.includes('componentWillReceiveProps')
    ) {
      originalWarn(...args);
    }
  };
});

afterAll(() => {
  // Restore console methods
  console.error = originalError;
  console.warn = originalWarn;
});

// Cleanup after each test
afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  
  // Reset localStorage/sessionStorage mocks
  localStorageMock.getItem.mockClear();
  localStorageMock.setItem.mockClear();
  localStorageMock.removeItem.mockClear();
  localStorageMock.clear.mockClear();
});

// Set up environment
process.env.NODE_ENV = 'test';

// Global test utilities for renderer
global.renderTestUtils = {
  // Mock data generators will be added here by test utilities
};