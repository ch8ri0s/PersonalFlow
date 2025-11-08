import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Example E2E test for PersonalFlow CRM
 * Tests the basic application startup and navigation
 */
test.describe('PersonalFlow CRM - Basic Functionality', () => {
  test('should launch application and show main window', async () => {
    // Launch Electron app
    const electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
        // Disable problematic services
        DISABLE_AI_SERVICES: 'true',
        DISABLE_KNOWLEDGE_GRAPH: 'true',
      },
      timeout: 60000,
    });

    // Wait for window to be available
    await electronApp.waitForEvent('window', { timeout: 30000 });

    // Find the main application window (not DevTools)
    let mainWindow;
    let attempts = 0;
    const maxAttempts = 10;
    
    while (attempts < maxAttempts && !mainWindow) {
      const windows = electronApp.windows();
      
      for (const window of windows) {
        try {
          const url = window.url();
          const title = await window.title();
          
          // Skip DevTools windows
          if (url.includes('devtools://') || title === 'DevTools') {
            continue;
          }
          
          // This should be our main app window
          mainWindow = window;
          break;
        } catch (error) {
          // Continue if window is not ready
        }
      }
      
      if (!mainWindow) {
        // Wait and try again
        await new Promise(resolve => setTimeout(resolve, 1000));
        attempts++;
      }
    }

    if (!mainWindow) {
      // Fallback to first window
      mainWindow = electronApp.firstWindow();
    }
    
    if (!mainWindow) {
      throw new Error('Could not find any application window');
    }
    
    // Wait for the window to load
    await mainWindow.waitForLoadState('domcontentloaded');
    
    // Wait for React app to mount
    await mainWindow.waitForTimeout(2000);

    // Check if the main navigation is visible (more reliable than title)
    const sidebar = mainWindow.locator('[data-testid="sidebar"]');
    await expect(sidebar).toBeVisible({ timeout: 15000 });

    // Check if contacts section is accessible
    const contactsLink = mainWindow.locator('text=Contacts');
    await expect(contactsLink).toBeVisible();

    // Take a screenshot for verification
    await mainWindow.screenshot({ path: 'tests/e2e-results/app-startup.png' });

    // Close the app
    await electronApp.close();
  });

  test('should navigate to contacts page', async () => {
    const electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      }
    });

    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Navigate to contacts
    const contactsLink = window.locator('text=Contacts');
    await contactsLink.click();

    // Wait for contacts page to load
    const contactsHeader = window.locator('h1:has-text("Contacts")');
    await expect(contactsHeader).toBeVisible({ timeout: 5000 });

    // Check if contact table or list is present
    const contactsList = window.locator('[data-testid="contacts-table"], [data-testid="contacts-list"]');
    await expect(contactsList).toBeVisible();

    await electronApp.close();
  });

  test('should open add contact modal', async () => {
    const electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      }
    });

    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Navigate to contacts
    await window.locator('text=Contacts').click();
    
    // Look for add contact button
    const addButton = window.locator('button:has-text("Add Contact"), button:has-text("New Contact"), [data-testid="add-contact"]');
    await expect(addButton).toBeVisible();
    
    // Click add contact button
    await addButton.click();

    // Check if modal opened
    const modal = window.locator('[role="dialog"], .modal, [data-testid="contact-modal"]');
    await expect(modal).toBeVisible({ timeout: 3000 });

    // Check for form fields
    const firstNameField = window.locator('input[name="firstName"], input[placeholder*="First"], input[placeholder*="first"]');
    const lastNameField = window.locator('input[name="lastName"], input[placeholder*="Last"], input[placeholder*="last"]');
    const emailField = window.locator('input[name="email"], input[type="email"], input[placeholder*="email"]');

    await expect(firstNameField).toBeVisible();
    await expect(lastNameField).toBeVisible();
    await expect(emailField).toBeVisible();

    await electronApp.close();
  });
});

/**
 * Performance tests
 */
test.describe('PersonalFlow CRM - Performance', () => {
  test('should start up within reasonable time', async () => {
    const startTime = Date.now();
    
    const electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      }
    });

    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    
    // Wait for main UI to be ready
    await window.locator('[data-testid="sidebar"]').waitFor({ timeout: 10000 });
    
    const endTime = Date.now();
    const startupTime = endTime - startTime;

    // App should start within 10 seconds
    expect(startupTime).toBeLessThan(10000);
    
    console.log(`✅ App startup time: ${startupTime}ms`);

    await electronApp.close();
  });
});
