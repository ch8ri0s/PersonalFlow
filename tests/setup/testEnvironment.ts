/**
 * Test environment setup utilities
 */

import path from 'path';
import fs from 'fs';

export async function setupTestEnvironment(): Promise<void> {
  // Ensure test directories exist
  const testDataDir = path.join(process.cwd(), 'tests', 'data');
  if (!fs.existsSync(testDataDir)) {
    fs.mkdirSync(testDataDir, { recursive: true });
  }

  // Set up test database path
  process.env.TEST_DB_PATH = path.join(testDataDir, 'test.db');
  
  // Clean up any existing test database
  if (fs.existsSync(process.env.TEST_DB_PATH)) {
    fs.unlinkSync(process.env.TEST_DB_PATH);
  }

  // Set test-specific environment variables
  process.env.NODE_ENV = 'test';
  process.env.TESTING = 'true';
  process.env.DISABLE_ANALYTICS = 'true';
  process.env.DISABLE_NOTIFICATIONS = 'true';
}

export async function cleanupTestEnvironment(): Promise<void> {
  // Clean up test database
  if (process.env.TEST_DB_PATH && fs.existsSync(process.env.TEST_DB_PATH)) {
    try {
      fs.unlinkSync(process.env.TEST_DB_PATH);
    } catch (error) {
      console.warn('Could not clean up test database:', error);
    }
  }
  
  // Clean up any other test artifacts
  const testDataDir = path.join(process.cwd(), 'tests', 'data');
  if (fs.existsSync(testDataDir)) {
    try {
      fs.rmSync(testDataDir, { recursive: true, force: true });
    } catch (error) {
      console.warn('Could not clean up test data directory:', error);
    }
  }
} 