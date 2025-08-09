/**
 * Mock implementation of fs for testing
 */

// Mock file stats
const mockStats = {
  size: 1024,
  isFile: jest.fn(() => true),
  isDirectory: jest.fn(() => false),
};

// Mock promises API
const promises = {
  stat: jest.fn(() => Promise.resolve(mockStats)),
  readFile: jest.fn(() => Promise.resolve('')),
  writeFile: jest.fn(() => Promise.resolve()),
  mkdir: jest.fn(() => Promise.resolve()),
  rmdir: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
  access: jest.fn(() => Promise.resolve()),
};

// Main fs mock object
const fs = {
  promises,
  // Mock sync API
  stat: jest.fn((path, callback) => {
    if (callback) {
      callback(null, mockStats);
    }
  }),
  readFile: jest.fn((path, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (callback) {
      callback(null, '');
    }
  }),
  writeFile: jest.fn((path, data, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (callback) {
      callback(null);
    }
  }),
  existsSync: jest.fn(() => true),
  mkdirSync: jest.fn(),
  mkdtempSync: jest.fn(() => '/tmp/test-dir'),
  writeFileSync: jest.fn(),
  readFileSync: jest.fn(() => ''),
  unlinkSync: jest.fn(),
  copyFileSync: jest.fn(),
  readdirSync: jest.fn(() => []),
  rmSync: jest.fn(),
};

module.exports = fs;
