import { test, expect, _electron as electron } from '@playwright/test';
import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let devServer: ChildProcess | null = null;

test.describe('Working Contact CRUD Test', () => {
  
  test.beforeAll(async () => {
    console.log('Starting dev server for Electron...');
    
    // Start dev server
    devServer = spawn('npm', ['run', 'dev'], {
      stdio: 'pipe',
      shell: true,
      detached: false,
    });
    
    if (devServer.stdout) {
      devServer.stdout.on('data', (data) => {
        const output = data.toString();
        console.log('Dev server:', output);
      });
    }
    
    if (devServer.stderr) {
      devServer.stderr.on('data', (data) => {
        const output = data.toString();
        if (!output.includes('npm warn')) {
          console.error('Dev server error:', output);
        }
      });
    }
    
    // Wait for server to start
    console.log('Waiting for dev server to start...');
    await new Promise(resolve => setTimeout(resolve, 20000));
  });
  
  test.afterAll(async () => {
    if (devServer) {
      console.log('Stopping dev server...');
      devServer.kill('SIGTERM');
      
      // Wait for graceful shutdown
      await new Promise<void>((resolve) => {
        if (!devServer) {
          resolve();
          return;
        }
        
        devServer.on('close', () => {
          console.log('Dev server stopped');
          resolve();
        });
        
        // Force kill after 5 seconds
        setTimeout(() => {
          if (devServer && !devServer.killed) {
            devServer.kill('SIGKILL');
            console.log('Dev server force killed');
          }
          resolve();
        }, 5000);
      });
    }
  });

  test('should create a contact successfully via Electron', async () => {
    console.log('Launching Electron app...');
    
    // Launch Electron app
    const electronApp = await electron.launch({
      args: [path.join(__dirname, '../../src/main/index.ts')],
      executablePath: require('electron'),
    });
    
    try {
      // Get the first window
      const window = await electronApp.firstWindow();
      console.log('Electron app launched, waiting for app to be ready...');
      
      // Wait for app to load
      await window.waitForSelector('#root', { timeout: 30000 });
      console.log('App loaded');
      
      // Take screenshot to see what's loaded
      await window.screenshot({ path: 'test-results/electron-app-loaded.png' });
      
      // Navigate to contacts
      await window.goto('http://localhost:3003/contacts');
      await window.waitForSelector('h1:has-text("Contacts")', { timeout: 10000 });
      console.log('Contacts page loaded');
      
      // Create contact
      const testContact = {
        firstName: `ElectronTest${Date.now()}`,
        lastName: `Contact${Math.floor(Math.random() * 1000)}`
      };
      
      console.log('Creating contact:', testContact);
      
      // Click Add Contact button
      await window.click('button:has-text("Add Contact")');
      await window.waitForSelector('[role="dialog"]', { timeout: 5000 });
      console.log('Modal opened');
      
      // Fill form
      await window.fill('#firstName', testContact.firstName);
      await window.fill('#lastName', testContact.lastName);
      console.log('Form filled');
      
      // Take screenshot before submit
      await window.screenshot({ path: 'test-results/electron-form-filled.png' });
      
      // Submit form
      await window.click('[role="dialog"] button[type="submit"]');
      console.log('Submit clicked');
      
      // Wait for modal to close
      await window.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 8000 });
      console.log('Modal closed');
      
      // Wait for UI to update
      await window.waitForTimeout(2000);
      
      // Take screenshot after submission
      await window.screenshot({ path: 'test-results/electron-after-submit.png' });
      
      // Check if contact appears in list
      const contactName = `${testContact.firstName} ${testContact.lastName}`;
      console.log('Looking for contact:', contactName);
      
      // Verify contact is visible
      await expect(window.locator(`text=${contactName}`)).toBeVisible({ timeout: 10000 });
      console.log('Contact created successfully:', contactName);
      
    } finally {
      await electronApp.close();
    }
  });
});