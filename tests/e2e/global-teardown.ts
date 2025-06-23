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
  console.log('🧹 Starting global e2e teardown...');

  // Stop the dev server
  const devServer = (global as any).__DEV_SERVER__;
  if (devServer) {
    console.log('🛑 Stopping dev server...');
    devServer.kill('SIGTERM');
    
    // Wait for graceful shutdown
    await new Promise<void>((resolve) => {
      devServer.on('close', () => {
        console.log('✅ Dev server stopped');
        resolve();
      });
      
      // Force kill after 5 seconds if not gracefully closed
      setTimeout(() => {
        if (!devServer.killed) {
          devServer.kill('SIGKILL');
          console.log('🔪 Dev server force killed');
        }
        resolve();
      }, 5000);
    });
  }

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

  console.log('✅ Global teardown completed');
}

export default globalTeardown;
