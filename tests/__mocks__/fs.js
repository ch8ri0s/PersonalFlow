/**
 * Mock implementation of fs for testing
 */
import { vi } from 'vitest';

// Mock file stats
const mockStats = {
  size: 1024,
  isFile: vi.fn(() => true),
  isDirectory: vi.fn(() => false),
};

// Mock promises API
const promises = {
  stat: vi.fn(() => Promise.resolve(mockStats)),
  readFile: vi.fn(() => Promise.resolve('')),
  writeFile: vi.fn(() => Promise.resolve()),
  mkdir: vi.fn(() => Promise.resolve()),
  rmdir: vi.fn(() => Promise.resolve()),
  unlink: vi.fn(() => Promise.resolve()),
  access: vi.fn(() => Promise.resolve()),
};

// Main fs mock object
const fs = {
  promises,
  // Mock sync API
  stat: vi.fn((path, callback) => {
    if (callback) {
      callback(null, mockStats);
    }
  }),
  readFile: vi.fn((path, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (callback) {
      callback(null, '');
    }
  }),
  writeFile: vi.fn((path, data, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (callback) {
      callback(null);
    }
  }),
  existsSync: vi.fn(() => true),
  mkdirSync: vi.fn(),
  mkdtempSync: vi.fn(() => '/tmp/test-dir'),
  writeFileSync: vi.fn(),
  readFileSync: vi.fn(() => ''),
  unlinkSync: vi.fn(),
  copyFileSync: vi.fn(),
  readdirSync: vi.fn(() => []),
  rmSync: vi.fn(),
};

export default fs;
