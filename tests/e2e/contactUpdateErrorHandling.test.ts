import { test, expect } from '@playwright/test';
import { ElectronApplication, Page } from 'playwright';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

let electronApp: ElectronApplication;
let page: Page;

test.describe('Contact Update Error Handling E2E Tests', () => {
  test.beforeAll(async () => {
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
    await page.waitForTimeout(3000);
  });

  test.afterAll(async () => {
    await electronApp.close();
  });

  test.beforeEach(async () => {
    await page.goto('/contacts');
    await page.waitForLoadState('networkidle');
  });

  test('should create test contact for error handling tests', async () => {
    await page.click(
      'button:has-text("Add Contact"), [data-testid="create-contact"]'
    );
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    await page.fill('input[id="first_name"]', 'Error');
    await page.fill('input[id="last_name"]', 'TestContact');

    // Add initial contact methods
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('error@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+1111111111');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(2000);

    await expect(page.locator('text="Error TestContact"')).toBeVisible();
  });

  test('should handle form validation errors gracefully', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Try to add invalid data
    const emailInput = page.locator('input[id="email"]');

    // Test 1: Invalid email format
    await emailInput.fill('definitely-not-an-email');
    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );

    // Button should be disabled for invalid email
    await expect(addEmailBtn).toBeDisabled();

    // Test 2: Empty email
    await emailInput.clear();
    await expect(addEmailBtn).toBeDisabled();

    // Test 3: Valid email should enable button
    await emailInput.fill('valid@test.com');
    await expect(addEmailBtn).toBeEnabled();

    // Test 4: Invalid phone format
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('not-a-phone');
    const addPhoneBtn = page.locator(
      'button:has-text("Add"):near(input[id="phone"])'
    );
    await expect(addPhoneBtn).toBeDisabled();

    // Test 5: Valid phone should enable button
    await phoneInput.clear();
    await phoneInput.fill('+1234567890');
    await expect(addPhoneBtn).toBeEnabled();

    // Cancel without saving
    await page.click('button:has-text("Cancel")');
    await page.waitForTimeout(500);
  });

  test('should prevent duplicate contact methods within form', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Try to add existing email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('error@test.com'); // This already exists

    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );
    await expect(addEmailBtn).toBeDisabled();

    // Try to add existing phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+1111111111'); // This already exists

    const addPhoneBtn = page.locator(
      'button:has-text("Add"):near(input[id="phone"])'
    );
    await expect(addPhoneBtn).toBeDisabled();

    await page.click('button:has-text("Cancel")');
  });

  test('should handle required field validation', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Clear required fields
    await page.fill('input[id="first_name"]', '');
    await page.fill('input[id="last_name"]', '');

    // Submit button should be disabled
    const submitBtn = page.locator('button:has-text("Save Changes")');
    await expect(submitBtn).toBeDisabled();

    // Fill first name only
    await page.fill('input[id="first_name"]', 'Error');
    // Should still be disabled without last name
    await expect(submitBtn).toBeDisabled();

    // Fill last name too
    await page.fill('input[id="last_name"]', 'TestContact');
    // Now should be enabled
    await expect(submitBtn).toBeEnabled();

    await page.click('button:has-text("Cancel")');
  });

  test('should handle contact method removal and re-addition', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove existing email
    const emailBadge = page.locator(
      '[data-testid="badge"]:has-text("error@test.com")'
    );
    const removeBtn = emailBadge.locator('button:has([data-testid*="x"], svg)');
    await removeBtn.click();

    // Verify email is removed from form
    await expect(page.locator('text="error@test.com"')).not.toBeVisible();

    // Add it back
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('error@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Should appear again
    await expect(page.locator('text="error@test.com"')).toBeVisible();

    await page.click('button:has-text("Cancel")');
  });

  test('should handle form state consistency during rapid interactions', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Rapidly add and remove contact methods
    const emailInput = page.locator('input[id="email"]');
    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );

    // Add several emails quickly
    for (let i = 1; i <= 3; i++) {
      await emailInput.fill(`rapid${i}@test.com`);
      await addEmailBtn.click();
      await page.waitForTimeout(100); // Small delay to ensure form updates
    }

    // Verify all emails were added
    await expect(page.locator('text="rapid1@test.com"')).toBeVisible();
    await expect(page.locator('text="rapid2@test.com"')).toBeVisible();
    await expect(page.locator('text="rapid3@test.com"')).toBeVisible();

    // Remove them quickly
    for (let i = 1; i <= 3; i++) {
      const badge = page.locator(
        `[data-testid="badge"]:has-text("rapid${i}@test.com")`
      );
      const removeBtn = badge.locator('button:has([data-testid*="x"], svg)');
      await removeBtn.click();
      await page.waitForTimeout(100);
    }

    // Verify all emails were removed
    await expect(page.locator('text="rapid1@test.com"')).not.toBeVisible();
    await expect(page.locator('text="rapid2@test.com"')).not.toBeVisible();
    await expect(page.locator('text="rapid3@test.com"')).not.toBeVisible();

    await page.click('button:has-text("Cancel")');
  });

  test('should handle meeting platform changes correctly', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Add meeting with zoom platform
    await page.selectOption('select:near(input[id="meeting"])', 'zoom');
    const meetingInput = page.locator('input[id="meeting"]');
    await meetingInput.fill('123-456-789');
    await page.click(
      'button:near(input[id="meeting"]):has([data-testid*="video"], svg)'
    );

    // Verify meeting appears with zoom platform
    await expect(page.locator('text="123-456-789"')).toBeVisible();
    await expect(page.locator('text="zoom"')).toBeVisible();

    // Change platform and add same meeting ID (should be allowed with different platform)
    await page.selectOption('select:near(input[id="meeting"])', 'teams');
    await meetingInput.fill('123-456-789'); // Same ID, different platform
    await page.click(
      'button:near(input[id="meeting"]):has([data-testid*="video"], svg)'
    );

    // Should have both meetings
    const zoomBadges = page.locator('[data-testid="badge"]:has-text("zoom")');
    const teamsBadges = page.locator('[data-testid="badge"]:has-text("teams")');

    await expect(zoomBadges).toHaveCount(1);
    await expect(teamsBadges).toHaveCount(1);

    await page.click('button:has-text("Cancel")');
  });

  test('should handle empty form submission (remove all contact methods)', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Remove all existing contact methods
    const emailBadges = page.locator('[data-testid="badge"]:has-text("@")');
    const emailCount = await emailBadges.count();

    for (let i = 0; i < emailCount; i++) {
      const badge = emailBadges.nth(0);
      const removeBtn = badge.locator('button:has([data-testid*="x"], svg)');
      await removeBtn.click();
      await page.waitForTimeout(100);
    }

    const phoneBadges = page.locator('[data-testid="badge"]:has-text("+")');
    const phoneCount = await phoneBadges.count();

    for (let i = 0; i < phoneCount; i++) {
      const badge = phoneBadges.nth(0);
      const removeBtn = badge.locator('button:has([data-testid*="x"], svg)');
      await removeBtn.click();
      await page.waitForTimeout(100);
    }

    // Submit with no contact methods
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(2000);

    // Should still be able to save (basic contact info only)
    await expect(page.locator('text="Error TestContact"')).toBeVisible();

    // Verify no contact methods are displayed
    await expect(page.locator('text="No email"')).toBeVisible();
    await expect(page.locator('text="No phone"')).toBeVisible();
  });

  test('should handle keyboard shortcuts correctly', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Test Enter key for adding emails
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('keyboard@test.com');
    await emailInput.press('Enter');

    await expect(page.locator('text="keyboard@test.com"')).toBeVisible();

    // Test Enter key for adding phones
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+9999999999');
    await phoneInput.press('Enter');

    await expect(page.locator('text="+9999999999"')).toBeVisible();

    // Test Enter key for adding meetings
    const meetingInput = page.locator('input[id="meeting"]');
    await meetingInput.fill('keyboard-meeting');
    await meetingInput.press('Enter');

    await expect(page.locator('text="keyboard-meeting"')).toBeVisible();

    // Test Escape key to cancel
    await page.press('body', 'Escape');
    await page.waitForTimeout(500);

    // Should close modal without saving
    await expect(page.locator('[role="dialog"]')).not.toBeVisible();

    // Changes should not be persisted
    await expect(page.locator('text="keyboard@test.com"')).not.toBeVisible();
  });

  test('should maintain form state when switching between tabs or pages', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Make some changes
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('unsaved@test.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Simulate clicking outside modal (but not Cancel)
    await page.click('body', { position: { x: 10, y: 10 } });
    await page.waitForTimeout(500);

    // Modal should still be open with changes intact
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await expect(page.locator('text="unsaved@test.com"')).toBeVisible();

    // Properly cancel
    await page.click('button:has-text("Cancel")');
  });

  test('should clean up test contact', async () => {
    await page.click('a:has-text("Error TestContact")');
    await page.waitForLoadState('networkidle');

    await page.click('button:has-text("Delete")');
    await page.click(
      'button:has-text("Confirm"), button:has-text("Yes"), button:has-text("Delete")'
    );
    await page.waitForTimeout(1000);

    await expect(page.locator('text="Error TestContact"')).not.toBeVisible();
  });
});
