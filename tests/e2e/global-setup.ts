import { chromium, FullConfig } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn, ChildProcess } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let devServer: ChildProcess | null = null;

async function waitForServer(url: string, maxAttempts = 30): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        console.log(`✅ Server ready at ${url}`);
        return true;
      }
    } catch (error) {
      // Server not ready yet
    }
    
    console.log(`⏳ Waiting for server... (attempt ${i + 1}/${maxAttempts})`);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  return false;
}

/**
 * Global setup for Playwright E2E tests
 * This runs once before all tests
 */
async function globalSetup(config: FullConfig) {
  console.log('🚀 Starting global e2e setup...');

  // Set up test database path
  const testDbPath = path.join(__dirname, '../../e2e-test.db');
  process.env.TEST_DATABASE_PATH = testDbPath;

  // Start the main dev server (which includes both main and renderer)
  console.log('📦 Starting main dev server...');
  devServer = spawn('npm', ['run', 'dev'], {
    stdio: 'pipe',
    shell: true,
    env: { ...process.env, NODE_ENV: 'development' }
  });

  // Store the process for cleanup
  (global as any).__DEV_SERVER__ = devServer;

  let serverReady = false;
  
  if (devServer.stdout) {
    devServer.stdout.on('data', (data) => {
      const output = data.toString();
      console.log('📦 Dev server:', output);
      
      // Look for the renderer server ready message
      if (output.includes('➜') && output.includes('localhost:')) {
        serverReady = true;
      }
    });
  }

  if (devServer.stderr) {
    devServer.stderr.on('data', (data) => {
      console.error('⚠️ Dev server error:', data.toString());
    });
  }

  // Wait for the server to be ready
  let attempts = 0;
  while (!serverReady && attempts < 30) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    attempts++;
    console.log(`⏳ Waiting for dev server to be ready... (attempt ${attempts}/30)`);
  }

  if (!serverReady) {
    console.error('❌ Dev server failed to start within timeout');
    throw new Error('Dev server failed to start');
  }

  console.log('✅ Global setup completed');
}

export default globalSetup;
