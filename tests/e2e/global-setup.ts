import { chromium, FullConfig } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Global setup for Playwright E2E tests
 * This runs once before all tests
 */
async function globalSetup(config: FullConfig) {
  console.log('🚀 Setting up E2E test environment...');

  // Set up test database path
  const testDbPath = path.join(__dirname, '../../e2e-test.db');
  process.env.TEST_DATABASE_PATH = testDbPath;

  // Build the Electron app if needed
  if (process.env.E2E_BUILD_APP) {
    console.log('📦 Building Electron app for E2E tests...');
    const { execSync } = await import('child_process');
    try {
      execSync('npm run build:electron', { stdio: 'inherit' });
      console.log('✅ Electron app built successfully');
    } catch (error) {
      console.error('❌ Failed to build Electron app:', error);
      throw error;
    }
  }

  // Warm up browser for faster test execution
  const browser = await chromium.launch();
  await browser.close();

  console.log('✅ E2E test environment ready');
}

export default globalSetup;
