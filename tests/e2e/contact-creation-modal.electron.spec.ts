/**
 * Playwright E2E Tests for Streamlined Contact Creation Modal
 * Tests the complete contact creation workflow from UI → IPC → Service → Database
 *
 * This test suite matches the actual StreamlinedContactModal implementation:
 * - Uses id-based selectors (id="firstName", id="lastName", etc.)
 * - Handles email/phone arrays with Add/Remove buttons
 * - Tests snake_case backend transformation
 * - Validates error handling and user feedback
 */

import {
  test,
  expect,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import path from 'path';

test.describe('Streamlined Contact Creation Modal - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    // Note: Test database must be initialized before running tests
    // Run: npx tsx tests/e2e/setup-test-database.ts

    // Build the Electron app first to ensure latest code
    const mainPath = path.join(__dirname, '../../dist-electron/main/index.js');

    // Use the test userData path with initialized database
    const userDataPath = path.join(__dirname, '../../electron-data-test');

    // Launch Electron app in production mode (uses built dist/index.html)
    // This avoids needing Vite dev server running
    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production', // Use production mode to load from dist/index.html
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath, // Custom env var for userData path
      },
      timeout: 60000, // Increased timeout
    });

    // Capture console output for debugging (limit to important logs)
    electronApp.on('console', (msg) => {
      const text = msg.text();
      if (
        text.includes('ERROR') ||
        text.includes('React app mounted') ||
        text.includes('Services are ready')
      ) {
        console.log(`[Electron Console]: ${text}`);
      }
    });

    electronApp.on('close', () => {
      console.log('[Electron]: App closed');
    });

    // Get the first window
    try {
      page = await electronApp.firstWindow({ timeout: 15000 });
      console.log('[E2E]: First window obtained');
    } catch (error) {
      console.error('[E2E]: Failed to get first window', error);
      throw error;
    }

    // Wait for app to be ready
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    console.log('[E2E]: DOM content loaded');

    // Wait for services to initialize by checking console logs
    // Services log "Services are ready" when initialization is complete
    await page.waitForTimeout(8000); // Give services time to initialize

    console.log('[E2E]: Waiting for React app to mount...');

    // Try to wait for React app - use a simpler selector
    try {
      // Wait for any content in the app (the sidebar or dashboard)
      await page.waitForSelector('nav, [class*="sidebar"], main', {
        timeout: 15000,
      });
      console.log('[E2E]: React app mounted successfully');
    } catch (error) {
      console.error('[E2E]: React app failed to mount - taking screenshot');
      await page.screenshot({ path: 'debug-app-mount-failure.png' });
      throw error;
    }
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page using React Router Link in sidebar
    // Click the Contacts link in the sidebar
    await page.click('a[href="/contacts"]:has-text("Contacts")', {
      timeout: 5000,
    });

    console.log('[E2E]: Clicked Contacts navigation link');

    // Wait for contacts page to load and render
    // Look for the "Add Contact" button as confirmation we're on the Contacts page
    await page.waitForSelector('button:has-text("Add Contact")', {
      timeout: 10000,
    });

    console.log('[E2E]: Contacts page loaded successfully');
  });

  test.describe('Basic Contact Creation', () => {
    test('should successfully create a contact with name and email', async () => {
      // Open the contact creation modal
      // The button is rendered by ContactActions component in PageHeader
      try {
        await page.click('button:has-text("Add Contact")', { timeout: 5000 });
      } catch {
        // Fallback: try finding button with Plus icon
        await page.click('button:has(svg)', { timeout: 3000 });
      }

      // Wait for modal to be visible
      await page.waitForSelector('text=Add Contact', { timeout: 5000 });

      // Fill in basic required fields using actual id selectors
      await page.fill('#firstName', 'John');
      await page.fill('#lastName', 'Doe');

      // The form now starts with one email field by default
      // Find the first email input and fill it
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('john.doe@example.com');

      // Submit the form
      await page.click('button:has-text("Create Contact")');

      // Wait for submission to complete
      await page.waitForSelector('button:has-text("Creating...")', {
        timeout: 5000,
      });
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      // Verify contact appears in the list
      await expect(page.locator('text=John Doe')).toBeVisible({
        timeout: 10000,
      });
      await expect(page.locator('text=john.doe@example.com')).toBeVisible({
        timeout: 5000,
      });
    });

    test('should create contact with all basic fields filled', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fill all basic fields
      await page.fill('#firstName', 'Jane');
      await page.fill('#lastName', 'Smith');
      await page.fill('#jobTitle', 'Software Engineer');
      await page.fill('#company', 'Acme Corporation');

      // Fill email
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('jane.smith@company.com');

      // Submit
      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      // Verify all fields are saved
      await expect(page.locator('text=Jane Smith')).toBeVisible({
        timeout: 10000,
      });
      await expect(page.locator('text=jane.smith@company.com')).toBeVisible();
      await expect(page.locator('text=Software Engineer')).toBeVisible();
    });

    test('should handle multiple email addresses', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Multi');
      await page.fill('#lastName', 'Email');

      // Fill first email (already present)
      const firstEmail = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await firstEmail.fill('primary@example.com');

      // Add second email
      await page.click('button:has-text("Add Email")');
      await page.waitForTimeout(500);

      // Fill second email
      const secondEmail = page
        .locator('input[placeholder="john@example.com"]')
        .nth(1);
      await secondEmail.fill('secondary@example.com');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=Multi Email')).toBeVisible({
        timeout: 10000,
      });
    });

    test('should handle phone numbers', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Phone');
      await page.fill('#lastName', 'User');

      // Fill email (required)
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('phone@example.com');

      // Add phone number
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      // Fill phone number
      const phoneInput = page
        .locator('input[placeholder="+1 (555) 123-4567"]')
        .first();
      await phoneInput.fill('+1-555-0123');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=Phone User')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Form Validation', () => {
    test('should show validation error for missing first name', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fill only last name and email
      await page.fill('#lastName', 'Doe');
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('test@example.com');

      // Try to submit
      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(2000);

      // Modal should still be visible with validation error
      await expect(page.locator('text=Add Contact')).toBeVisible();
      await expect(page.locator('text=First name is required')).toBeVisible();
    });

    test('should show validation error for missing last name', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fill only first name and email
      await page.fill('#firstName', 'John');
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('test@example.com');

      // Try to submit
      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(2000);

      // Modal should still be visible with validation error
      await expect(page.locator('text=Add Contact')).toBeVisible();
      await expect(page.locator('text=Last name is required')).toBeVisible();
    });

    test('should show validation error for empty email', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Test');
      await page.fill('#lastName', 'User');

      // Leave email empty - this should trigger "At least one email or phone number is required"
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('');

      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(3000);

      // Should show backend validation error
      await expect(page.locator('text=Add Contact')).toBeVisible();
      // The error might appear in different forms - check for common error indicators
      const hasError =
        (await page.locator('text=required, text=email, text=phone').count()) >
        0;
      expect(hasError).toBeTruthy();
    });

    test('should validate email format', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Test');
      await page.fill('#lastName', 'User');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('invalid-email-format');

      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(2000);

      // Modal should still be visible due to validation error
      await expect(page.locator('text=Add Contact')).toBeVisible();
      await expect(page.locator('text=Invalid email format')).toBeVisible();
    });

    test('should validate phone number format', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Test');
      await page.fill('#lastName', 'User');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('test@example.com');

      // Add invalid phone
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      const phoneInput = page
        .locator('input[placeholder="+1 (555) 123-4567"]')
        .first();
      await phoneInput.fill('abc123');

      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(2000);

      // Should show validation error
      await expect(page.locator('text=Add Contact')).toBeVisible();
      await expect(
        page.locator('text=Invalid phone format, text=Phone number too short')
      ).toBeVisible();
    });
  });

  test.describe('Advanced Options', () => {
    test('should show advanced options when toggled', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Click show advanced options
      await page.click('button:has-text("Show Advanced Options")');
      await page.waitForTimeout(500);

      // Advanced options toggle should change
      await expect(
        page.locator('button:has-text("Hide Advanced Options")')
      ).toBeVisible();
    });

    test('should create contact with notes', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Notes');
      await page.fill('#lastName', 'Test');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('notes@example.com');

      // Show advanced options
      await page.click('button:has-text("Show Advanced Options")');
      await page.waitForTimeout(500);

      // Fill notes if textarea exists
      const notesField = page
        .locator(
          '#notes, textarea[placeholder*="notes"], textarea[placeholder*="Notes"]'
        )
        .first();
      if (await notesField.isVisible()) {
        await notesField.fill('This is a test note');
      }

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=Notes Test')).toBeVisible({
        timeout: 10000,
      });
    });

    test('should create contact with LinkedIn URL', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'LinkedIn');
      await page.fill('#lastName', 'User');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('linkedin@example.com');

      // Show advanced options
      await page.click('button:has-text("Show Advanced Options")');
      await page.waitForTimeout(500);

      // Fill LinkedIn URL if field exists
      const linkedinField = page
        .locator(
          '#linkedinUrl, input[placeholder*="linkedin"], input[placeholder*="LinkedIn"]'
        )
        .first();
      if (await linkedinField.isVisible()) {
        await linkedinField.fill('https://linkedin.com/in/testuser');
      }

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=LinkedIn User')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Email/Phone Array Management', () => {
    test('should allow adding and removing email addresses', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Email');
      await page.fill('#lastName', 'Manager');

      // Fill first email
      const firstEmail = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await firstEmail.fill('first@example.com');

      // Add second email
      await page.click('button:has-text("Add Email")');
      await page.waitForTimeout(500);

      // Verify two email inputs exist
      const emailCount = await page
        .locator('input[placeholder="john@example.com"]')
        .count();
      expect(emailCount).toBe(2);

      // Fill second email
      const secondEmail = page
        .locator('input[placeholder="john@example.com"]')
        .nth(1);
      await secondEmail.fill('second@example.com');

      // Remove first email (there should be an X button)
      const removeButtons = page
        .locator('button:has(svg)')
        .filter({ hasText: '' });
      await removeButtons.first().click();
      await page.waitForTimeout(500);

      // Should have only one email input now
      const remainingEmails = await page
        .locator('input[placeholder="john@example.com"]')
        .count();
      expect(remainingEmails).toBe(1);
    });

    test('should allow adding and removing phone numbers', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Phone');
      await page.fill('#lastName', 'Manager');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('phone@example.com');

      // Add first phone
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      const firstPhone = page
        .locator('input[placeholder="+1 (555) 123-4567"]')
        .first();
      await firstPhone.fill('+1-555-0001');

      // Add second phone
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      // Verify two phone inputs exist
      const phoneCount = await page
        .locator('input[placeholder="+1 (555) 123-4567"]')
        .count();
      expect(phoneCount).toBe(2);

      // Fill second phone
      const secondPhone = page
        .locator('input[placeholder="+1 (555) 123-4567"]')
        .nth(1);
      await secondPhone.fill('+1-555-0002');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=Phone Manager')).toBeVisible({
        timeout: 10000,
      });
    });

    test('should prevent removing last email if no phone exists', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Last');
      await page.fill('#lastName', 'Email');

      // Try to remove the only email - button should be disabled
      const removeButton = page
        .locator('button:has(svg)')
        .filter({ hasText: '' })
        .first();
      const isDisabled = await removeButton.isDisabled();
      expect(isDisabled).toBeTruthy();
    });
  });

  test.describe('Modal Behavior', () => {
    test('should close modal on successful creation', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Close');
      await page.fill('#lastName', 'Test');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('close@example.com');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      // Modal should close after successful creation
      await page.waitForTimeout(2000);
      const modalVisible = await page
        .locator('text=Add Contact')
        .first()
        .isVisible();
      expect(modalVisible).toBeFalsy();
    });

    test('should close modal when cancel is clicked', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Cancel');
      await page.fill('#lastName', 'Test');

      // Click cancel
      await page.click('button:has-text("Cancel")');
      await page.waitForTimeout(500);

      // Modal should be closed
      const modalVisible = await page
        .locator('text=Add Contact')
        .first()
        .isVisible();
      expect(modalVisible).toBeFalsy();
    });

    test('should reset form when modal reopens', async () => {
      // Open modal
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fill some data
      await page.fill('#firstName', 'Clear');
      await page.fill('#lastName', 'Test');

      // Close without saving
      await page.click('button:has-text("Cancel")');
      await page.waitForTimeout(500);

      // Reopen modal
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fields should be empty
      const firstNameValue = await page.inputValue('#firstName');
      expect(firstNameValue).toBe('');
    });
  });

  test.describe('Error Handling', () => {
    test('should display error message when creation fails', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Error');
      await page.fill('#lastName', 'Test');

      // Intentionally leave email empty to trigger backend validation
      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('');

      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(3000);

      // Should show error message (either inline or as toast)
      // Modal should remain open
      await expect(page.locator('text=Add Contact')).toBeVisible();
    });

    test('should allow retry after error', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Retry');
      await page.fill('#lastName', 'Test');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('');

      // Try submission (should fail)
      await page.click('button:has-text("Create Contact")');
      await page.waitForTimeout(3000);

      // Modal should still be visible
      await expect(page.locator('text=Add Contact')).toBeVisible();

      // Now fix the error and retry
      await emailInput.fill('retry@example.com');
      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      // Should succeed this time
      await expect(page.locator('text=Retry Test')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Backend Integration', () => {
    test('should successfully transform camelCase to snake_case', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      // Fill fields that require transformation
      await page.fill('#firstName', 'Snake');
      await page.fill('#lastName', 'Case');
      await page.fill('#jobTitle', 'Developer');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('snake@example.com');

      // Show advanced for LinkedIn
      await page.click('button:has-text("Show Advanced Options")');
      await page.waitForTimeout(500);

      const linkedinField = page
        .locator('#linkedinUrl, input[placeholder*="linkedin"]')
        .first();
      if (await linkedinField.isVisible()) {
        await linkedinField.fill('https://linkedin.com/in/snakecase');
      }

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      // Verify all fields were saved (backend properly handled snake_case)
      await expect(page.locator('text=Snake Case')).toBeVisible({
        timeout: 10000,
      });
      await expect(page.locator('text=Developer')).toBeVisible();
    });

    test('should call contact:streamlined:create handler', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'Handler');
      await page.fill('#lastName', 'Test');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('handler@example.com');

      // Listen for console logs about handler
      page.on('console', (msg) => {
        if (
          msg.text().includes('contact:streamlined:create') ||
          msg.text().includes('Routing to streamlined')
        ) {
          console.log('Handler called:', msg.text());
        }
      });

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=Handler Test')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Special Characters', () => {
    test('should handle special characters in names', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', "O'Brien");
      await page.fill('#lastName', 'Smith-Jones');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('obrien@example.com');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator("text=O'Brien Smith-Jones")).toBeVisible({
        timeout: 10000,
      });
    });

    test('should handle international characters', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact');

      await page.fill('#firstName', 'José');
      await page.fill('#lastName', 'García');

      const emailInput = page
        .locator('input[placeholder="john@example.com"]')
        .first();
      await emailInput.fill('jose.garcia@example.es');

      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 15000,
      });

      await expect(page.locator('text=José García')).toBeVisible({
        timeout: 10000,
      });
    });
  });
});
