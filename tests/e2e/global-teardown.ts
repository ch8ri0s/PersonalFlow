import { FullConfig } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Global teardown for Playwright E2E tests
 * This runs once after all tests complete
 */
async function globalTeardown(config: FullConfig) {
  console.log('🧹 Cleaning up E2E test environment...');

  // Clean up test database
  const testDbPath = process.env.TEST_DATABASE_PATH;
  if (testDbPath && fs.existsSync(testDbPath)) {
    try {
      fs.unlinkSync(testDbPath);
      console.log('🗑️  Test database cleaned up');
    } catch (error) {
      console.warn('⚠️  Could not clean up test database:', error.message);
    }
  }

  // Clean up any temporary test files
  const tempDir = path.join(__dirname, '../../temp-e2e');
  if (fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
      console.log('🗑️  Temporary files cleaned up');
    } catch (error) {
      console.warn('⚠️  Could not clean up temp files:', error.message);
    }
  }

  console.log('✅ E2E test cleanup complete');
}

export default globalTeardown;
