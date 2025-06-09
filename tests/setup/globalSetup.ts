// Global setup for Jest - uses CommonJS for Jest compatibility
const { pathToFileURL } = require('url');
const path = require('path');

// ES module compatibility helpers
const setGlobalESMHelpers = () => {
  // Provide __dirname and __filename for ES modules if they don't exist
  if (typeof globalThis !== 'undefined') {
    if (!globalThis.__dirname && typeof __dirname === 'undefined') {
      globalThis.__dirname = process.cwd();
    }
    
    if (!globalThis.__filename && typeof __filename === 'undefined') {
      globalThis.__filename = pathToFileURL(path.join(process.cwd(), 'jest-setup.js')).href;
    }
  }
};

async function globalSetup() {
  console.log('🚀 Starting Jest global setup...');
  
  // Set up ES module compatibility
  setGlobalESMHelpers();
  
  // Set global test environment variables
  process.env.NODE_ENV = 'test';
  process.env.TESTING = 'true';
  process.env.CI = process.env.CI || 'false';
  
  // Suppress console warnings in tests unless explicitly needed
  if (!process.env.VERBOSE_TESTS) {
    const originalWarn = console.warn;
    console.warn = (...args) => {
      // Allow specific warnings through
      const message = args.join(' ');
      if (
        message.includes('React') ||
        message.includes('Warning:') ||
        message.includes('Error:') ||
        message.includes('better-sqlite3')
      ) {
        originalWarn(...args);
      }
    };
  }
  
  // Set up any global test resources
  console.log('✅ Jest global setup complete');
}

module.exports = globalSetup;
