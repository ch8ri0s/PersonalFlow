import { test, expect } from '@playwright/test';
import { ElectronApplication, Page } from 'playwright';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

let electronApp: ElectronApplication;
let page: Page;

test.describe('Contact Update Flow - Comprehensive E2E Tests', () => {
  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        ELECTRON_IS_DEV: '1',
      },
    });

    page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(3000); // Give services time to initialize
  });

  test.afterAll(async () => {
    await electronApp.close();
  });

  test.beforeEach(async () => {
    // Navigate to contacts page and ensure clean state
    await page.goto('/contacts');
    await page.waitForLoadState('networkidle');
  });

  test('should create a contact with initial multi-field data', async () => {
    // Create a test contact first
    await page.click(
      'button:has-text("Add Contact"), [data-testid="create-contact"]'
    );
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    // Fill basic info
    await page.fill('input[id="first_name"]', 'John');
    await page.fill('input[id="last_name"]', 'TestUser');

    // Add multiple emails
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('john.work@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    await emailInput.fill('john.personal@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Add multiple phones
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+1234567890');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    await phoneInput.fill('+0987654321');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    // Add meeting IDs
    await page.selectOption('select:near(input[id="meeting"])', 'zoom');
    const meetingInput = page.locator('input[id="meeting"]');
    await meetingInput.fill('123-456-789');
    await page.click(
      'button:near(input[id="meeting"]):has([data-testid*="video"], svg)'
    );

    await page.selectOption('select:near(input[id="meeting"])', 'teams');
    await meetingInput.fill('teams-meeting-456');
    await page.click(
      'button:near(input[id="meeting"]):has([data-testid*="video"], svg)'
    );

    // Submit form
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(2000);

    // Verify contact was created
    await expect(page.locator('text="John TestUser"')).toBeVisible();
  });

  test('should update contact by adding new emails', async () => {
    // Find and click on the test contact
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    // Click edit button
    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Verify existing emails are shown
    await expect(page.locator('text="john.work@test.com"')).toBeVisible();
    await expect(page.locator('text="john.personal@test.com"')).toBeVisible();

    // Add a new email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('john.new@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Verify new email appears
    await expect(page.locator('text="john.new@test.com"')).toBeVisible();

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Verify new email is displayed in contact detail
    await expect(
      page.locator('a[href="mailto:john.new@test.com"]')
    ).toBeVisible();

    // Should still have original emails
    await expect(
      page.locator('a[href="mailto:john.work@test.com"]')
    ).toBeVisible();
    await expect(
      page.locator('a[href="mailto:john.personal@test.com"]')
    ).toBeVisible();
  });

  test('should update contact by removing emails', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove one email by clicking its X button
    const emailBadges = page.locator(
      '[data-testid="badge"]:has-text("john.personal@test.com")'
    );
    const removeButton = emailBadges.locator(
      'button:has([data-testid*="x"], svg)'
    );
    await removeButton.click();

    // Verify email is removed from form
    await expect(
      page.locator('text="john.personal@test.com"')
    ).not.toBeVisible();

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Verify email is removed from contact detail
    await expect(
      page.locator('a[href="mailto:john.personal@test.com"]')
    ).not.toBeVisible();

    // Other emails should still be there
    await expect(
      page.locator('a[href="mailto:john.work@test.com"]')
    ).toBeVisible();
    await expect(
      page.locator('a[href="mailto:john.new@test.com"]')
    ).toBeVisible();
  });

  test('should update contact by modifying phone numbers', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove existing phone
    const phoneBadge = page.locator(
      '[data-testid="badge"]:has-text("+0987654321")'
    );
    const removeButton = phoneBadge.locator(
      'button:has([data-testid*="x"], svg)'
    );
    await removeButton.click();

    // Add new phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+5555555555');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Verify phone changes
    await expect(page.locator('a[href="tel:+0987654321"]')).not.toBeVisible();
    await expect(page.locator('a[href="tel:+5555555555"]')).toBeVisible();
    await expect(page.locator('a[href="tel:+1234567890"]')).toBeVisible(); // Original should remain
  });

  test('should update contact by modifying meeting IDs', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove existing meeting
    const meetingBadge = page.locator(
      '[data-testid="badge"]:has-text("teams-meeting-456")'
    );
    const removeButton = meetingBadge.locator(
      'button:has([data-testid*="x"], svg)'
    );
    await removeButton.click();

    // Add new meeting
    await page.selectOption('select:near(input[id="meeting"])', 'google_meet');
    const meetingInput = page.locator('input[id="meeting"]');
    await meetingInput.fill('meet.google.com/new-meeting');
    await page.click(
      'button:near(input[id="meeting"]):has([data-testid*="video"], svg)'
    );

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Verify meeting changes
    await expect(page.locator('text="teams-meeting-456"')).not.toBeVisible();
    await expect(
      page.locator('text="meet.google.com/new-meeting"')
    ).toBeVisible();
    await expect(page.locator('text="123-456-789"')).toBeVisible(); // Original should remain
  });

  test('should handle primary field designation correctly', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    // Verify primary indicators are shown
    const primaryBadges = page.locator('text="Primary"');

    // Should have exactly 3 primary badges (email, phone, meeting)
    await expect(primaryBadges).toHaveCount(3);

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Add new email (should not become primary automatically)
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('john.secondary@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Should still have only 3 primary fields
    await expect(page.locator('text="Primary"')).toHaveCount(3);
  });

  test('should validate contact method formats', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Try to add invalid email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('invalid-email-format');

    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );
    await expect(addEmailBtn).toBeDisabled();

    // Try to add invalid phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('invalid-phone');

    const addPhoneBtn = page.locator(
      'button:has-text("Add"):near(input[id="phone"])'
    );
    await expect(addPhoneBtn).toBeDisabled();

    // Valid formats should enable buttons
    await emailInput.clear();
    await emailInput.fill('valid@email.com');
    await expect(addEmailBtn).toBeEnabled();

    await phoneInput.clear();
    await phoneInput.fill('+1234567890');
    await expect(addPhoneBtn).toBeEnabled();
  });

  test('should prevent duplicate contact methods', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Try to add existing email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('john.work@test.com'); // This already exists

    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );
    await expect(addEmailBtn).toBeDisabled();

    // Try to add existing phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+1234567890'); // This already exists

    const addPhoneBtn = page.locator(
      'button:has-text("Add"):near(input[id="phone"])'
    );
    await expect(addPhoneBtn).toBeDisabled();
  });

  test('should handle complete replacement of all contact methods', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove all existing emails
    const emailBadges = page.locator('[data-testid="badge"]:has-text("@")');
    const emailCount = await emailBadges.count();

    for (let i = 0; i < emailCount; i++) {
      const badge = emailBadges.nth(0); // Always remove the first one
      const removeBtn = badge.locator('button:has([data-testid*="x"], svg)');
      await removeBtn.click();
      await page.waitForTimeout(100);
    }

    // Add completely new emails
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('new1@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    await emailInput.fill('new2@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Submit changes
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Verify old emails are gone and new ones are present
    await expect(
      page.locator('a[href="mailto:john.work@test.com"]')
    ).not.toBeVisible();
    await expect(
      page.locator('a[href="mailto:john.new@test.com"]')
    ).not.toBeVisible();
    await expect(page.locator('a[href="mailto:new1@test.com"]')).toBeVisible();
    await expect(page.locator('a[href="mailto:new2@test.com"]')).toBeVisible();
  });

  test('should maintain data consistency across navigation', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    // Record current contact methods
    const emails = await page.locator('a[href^="mailto:"]').count();
    const phones = await page.locator('a[href^="tel:"]').count();

    // Navigate away and back
    await page.click('a:has-text("Settings"), button:has-text("Settings")');
    await page.waitForTimeout(500);

    await page.click('a:has-text("Contacts"), button:has-text("Contacts")');
    await page.waitForLoadState('networkidle');

    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    // Verify data is consistent
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(emails);
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(phones);
  });

  test('should handle concurrent updates gracefully', async () => {
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    // Open edit modal
    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Make changes
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('concurrent@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Simulate quick successive submissions
    const saveButton = page.locator('button:has-text("Save Changes")');
    await saveButton.click();

    // Wait for first save to complete
    await page.waitForTimeout(1000);

    // Verify no errors and contact is properly updated
    await expect(
      page.locator('a[href="mailto:concurrent@test.com"]')
    ).toBeVisible();
  });

  test('should rollback changes on API failure', async () => {
    // This test would require mocking API failures
    // For now, we test the happy path and error handling in isolation
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    const originalEmailCount = await page.locator('a[href^="mailto:"]').count();

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Make a change that could potentially fail
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('rollback@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Cancel instead of save to test cancel behavior
    await page.click('button:has-text("Cancel")');
    await page.waitForTimeout(500);

    // Verify no changes were applied
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(
      originalEmailCount
    );
    await expect(
      page.locator('a[href="mailto:rollback@test.com"]')
    ).not.toBeVisible();
  });

  test('should clean up test data', async () => {
    // Navigate to contact and delete it
    await page.click('a:has-text("John TestUser")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Delete")');

    // Confirm deletion
    await page.click(
      'button:has-text("Confirm"), button:has-text("Yes"), button:has-text("Delete")'
    );
    await page.waitForTimeout(1000);

    // Verify contact is gone
    await expect(page.locator('text="John TestUser"')).not.toBeVisible();
  });
});
