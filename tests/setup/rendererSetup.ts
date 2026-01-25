import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { vi } from 'vitest';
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
      getAll: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      search: vi.fn(),
      searchContacts: vi.fn(),
      exportContacts: vi.fn(),
      getContactsByUser: vi.fn(),
      getContactsByOrg: vi.fn(),
      addTag: vi.fn(),
      removeTag: vi.fn(),
      getTags: vi.fn(),
      updateTags: vi.fn(),
      updateLastContacted: vi.fn(),
    },
    organizations: {
      getAll: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      search: vi.fn(),
    },
    settings: {
      get: vi.fn(),
      set: vi.fn(),
      getAll: vi.fn(),
      reset: vi.fn(),
    },
    ai: {
      enhanceContact: vi.fn(),
      generateOutreach: vi.fn(),
      summarizeNotes: vi.fn(),
      analyzeInteractions: vi.fn(),
      clearModelCache: vi.fn(),
    },
    database: {
      backup: vi.fn(),
      restore: vi.fn(),
      vacuum: vi.fn(),
      getStats: vi.fn(),
    },
    import: {
      importFromCSV: vi.fn(),
      importFromVCard: vi.fn(),
      importFromJSON: vi.fn(),
    },
    export: {
      exportToCSV: vi.fn(),
      exportToVCard: vi.fn(),
      exportToJSON: vi.fn(),
    },
    app: {
      getVersion: vi.fn().mockReturnValue('1.0.0'),
      quit: vi.fn(),
      restart: vi.fn(),
      openExternal: vi.fn(),
    },
    dialog: {
      showSaveDialog: vi.fn(),
      showOpenDialog: vi.fn(),
      showMessageBox: vi.fn(),
    },
  },
  writable: true,
});

// Mock window.api for IPC communication
Object.defineProperty(window, 'api', {
  value: {
    log: vi.fn(),
    invoke: vi.fn(),
    send: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  writable: true,
});

// Mock IntersectionObserver for components that use it
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock ResizeObserver for components that use it
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock matchMedia for responsive components
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock scrollTo for components that scroll
window.scrollTo = vi.fn();

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
  length: 0,
  key: vi.fn(),
};
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

// Mock sessionStorage
Object.defineProperty(window, 'sessionStorage', {
  value: localStorageMock,
});

// Mock URL.createObjectURL for file handling components
global.URL.createObjectURL = vi.fn(() => 'mock-object-url');
global.URL.revokeObjectURL = vi.fn();

// Mock File and FileReader for file upload components
global.File = vi.fn() as any;
global.FileReader = vi.fn().mockImplementation(() => ({
  readAsText: vi.fn(),
  readAsDataURL: vi.fn(),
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
  vi.clearAllMocks();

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