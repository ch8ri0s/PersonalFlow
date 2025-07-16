// Global setup for Jest - uses CommonJS for Jest compatibility
const { pathToFileURL } = require('url');
const path = require('path');
import { setupTestEnvironment } from './testEnvironment';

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

export default async function globalSetup(): Promise<void> {
  console.log('🔧 Setting up global test environment...');
  
  // Set up ES module compatibility
  setGlobalESMHelpers();
  
  // Set up test environment
  await setupTestEnvironment();
  
  // CI specific setup
  if (process.env.CI) {
    console.log('🚀 Running in CI environment - optimizing for stability');
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'error'; // Reduce log noise in CI
  }
  
  // Set global test environment variables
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
  console.log('✅ Global test setup complete');
}
