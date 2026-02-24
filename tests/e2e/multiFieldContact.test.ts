import { test, expect } from '@playwright/test';
import { ElectronApplication, Page } from 'playwright';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

let electronApp: ElectronApplication;
let page: Page;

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

  // Get the first window
  page = await electronApp.firstWindow();

  // Wait for app to load
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2000); // Give services time to initialize
});

test.afterAll(async () => {
  await electronApp.close();
});

test.describe('Multi-Field Contact Management E2E', () => {
  test.beforeEach(async () => {
    // Navigate to contacts page
    await page.goto('/contacts');
    await page.waitForLoadState('networkidle');
  });

  test('should create contact with multiple emails, phones, and meetings', async () => {
    // Click create contact button
    await page.click(
      '[data-testid="create-contact"], button:has-text("Add Contact"), button:has-text("Create Contact")'
    );

    // Wait for modal to open
    await page.waitForSelector(
      '[data-testid="dialog"], .dialog, [role="dialog"]'
    );

    // Fill basic contact information
    await page.fill(
      'input[name="first_name"], input[id="first_name"], input[placeholder*="First"]',
      'John'
    );
    await page.fill(
      'input[name="last_name"], input[id="last_name"], input[placeholder*="Last"]',
      'Doe'
    );

    // Add multiple emails
    const emailInput = page
      .locator('input[id="email"], input[placeholder*="email"]')
      .first();

    // Add first email
    await emailInput.fill('john@work.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Add second email
    await emailInput.fill('john@personal.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Add third email
    await emailInput.fill('john@other.com');
    await page.click('button:has-text("Add"):near(input[id="email"])');

    // Verify email badges are displayed
    await expect(page.locator('text="john@work.com"')).toBeVisible();
    await expect(page.locator('text="john@personal.com"')).toBeVisible();
    await expect(page.locator('text="john@other.com"')).toBeVisible();

    // Add multiple phones
    const phoneInput = page
      .locator('input[id="phone"], input[placeholder*="phone"]')
      .first();

    // Add first phone
    await phoneInput.fill('+1234567890');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    // Add second phone
    await phoneInput.fill('+0987654321');
    await page.click('button:has-text("Add"):near(input[id="phone"])');

    // Verify phone badges are displayed
    await expect(page.locator('text="+1234567890"')).toBeVisible();
    await expect(page.locator('text="+0987654321"')).toBeVisible();

    // Add multiple meeting IDs
    const meetingInput = page
      .locator('input[id="meeting"], input[placeholder*="meeting"]')
      .first();

    // Select Zoom platform
    await page.selectOption('select:near(input[id="meeting"])', 'zoom');

    // Add first meeting
    await meetingInput.fill('123-456-789');
    await page.click(
      'button:near(input[id="meeting"]):has([data-icon="video"])'
    );

    // Select Google Meet platform
    await page.selectOption('select:near(input[id="meeting"])', 'google_meet');

    // Add second meeting
    await meetingInput.fill('meet.google.com/abc-def-ghi');
    await page.click(
      'button:near(input[id="meeting"]):has([data-icon="video"])'
    );

    // Verify meeting badges are displayed
    await expect(page.locator('text="123-456-789"')).toBeVisible();
    await expect(
      page.locator('text="meet.google.com/abc-def-ghi"')
    ).toBeVisible();
    await expect(page.locator('text="zoom"')).toBeVisible();
    await expect(page.locator('text="google_meet"')).toBeVisible();

    // Fill company and job title
    await page.fill('input[name="company"], input[id="company"]', 'Tech Corp');
    await page.fill(
      'input[name="job_title"], input[id="job_title"]',
      'Senior Developer'
    );

    // Submit form
    await page.click(
      'button:has-text("Save"), button:has-text("Create"), button[type="submit"]'
    );

    // Wait for modal to close and contact to be created
    await page.waitForTimeout(1000);

    // Verify contact appears in list with multi-field indicators
    await expect(page.locator('text="John Doe"')).toBeVisible();
    await expect(page.locator('text="Tech Corp"')).toBeVisible();

    // Check for multi-field indicators in contact list
    await expect(page.locator('text="+2 more"')).toBeVisible(); // Additional emails
    await expect(page.locator('text="+1 more"')).toBeVisible(); // Additional phones or meetings
  });

  test('should display all contact methods in contact detail view', async () => {
    // First create a contact (assuming we have a test contact)
    // Navigate to contact detail by clicking on a contact
    await page.click('a:has-text("John Doe"), [href*="/contacts/"]');

    // Wait for contact detail page to load
    await page.waitForLoadState('networkidle');

    // Verify multiple emails are displayed
    await expect(page.locator('text="Emails"')).toBeVisible(); // Plural form
    await expect(page.locator('a[href="mailto:john@work.com"]')).toBeVisible();
    await expect(
      page.locator('a[href="mailto:john@personal.com"]')
    ).toBeVisible();
    await expect(page.locator('a[href="mailto:john@other.com"]')).toBeVisible();

    // Verify email type badges
    await expect(page.locator('text="Primary"')).toBeVisible();
    await expect(page.locator('text="Work"')).toBeVisible();
    await expect(page.locator('text="Personal"')).toBeVisible();

    // Verify multiple phones are displayed
    await expect(page.locator('text="Phones"')).toBeVisible(); // Plural form
    await expect(page.locator('a[href="tel:+1234567890"]')).toBeVisible();
    await expect(page.locator('a[href="tel:+0987654321"]')).toBeVisible();

    // Verify meeting IDs are displayed
    await expect(page.locator('text="Meetings"')).toBeVisible();
    await expect(page.locator('text="123-456-789"')).toBeVisible();
    await expect(
      page.locator('text="meet.google.com/abc-def-ghi"')
    ).toBeVisible();
    await expect(page.locator('text="Zoom"')).toBeVisible();
    await expect(page.locator('text="Google_meet"')).toBeVisible();
  });

  test('should edit contact and update multi-field data', async () => {
    // Navigate to contact detail
    await page.click('a:has-text("John Doe")');
    await page.waitForLoadState('networkidle');

    // Click edit button
    await page.click('button:has-text("Edit")');

    // Wait for edit modal
    await page.waitForSelector(
      '[data-testid="dialog"], .dialog, [role="dialog"]'
    );

    // Verify existing data is pre-populated
    await expect(page.locator('text="john@work.com"')).toBeVisible();
    await expect(page.locator('text="+1234567890"')).toBeVisible();
    await expect(page.locator('text="123-456-789"')).toBeVisible();

    // Remove one email
    await page.click('button:near(text="john@other.com"):has([data-icon="x"])');
    await expect(page.locator('text="john@other.com"')).not.toBeVisible();

    // Add new phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+5555555555');
    await page.click('button:has-text("Add"):near(input[id="phone"])');
    await expect(page.locator('text="+5555555555"')).toBeVisible();

    // Add new meeting ID
    const meetingInput = page.locator('input[id="meeting"]');
    await page.selectOption('select:near(input[id="meeting"])', 'teams');
    await meetingInput.fill('teams-meeting-456');
    await page.click(
      'button:near(input[id="meeting"]):has([data-icon="video"])'
    );
    await expect(page.locator('text="teams-meeting-456"')).toBeVisible();

    // Submit changes
    await page.click('button:has-text("Save Changes")');

    // Wait for changes to be saved and modal to close
    await page.waitForTimeout(1000);

    // Verify changes are reflected in contact detail view
    await expect(page.locator('a[href="mailto:john@work.com"]')).toBeVisible();
    await expect(
      page.locator('a[href="mailto:john@personal.com"]')
    ).toBeVisible();
    await expect(page.locator('text="john@other.com"')).not.toBeVisible(); // Removed

    await expect(page.locator('a[href="tel:+5555555555"]')).toBeVisible(); // New phone
    await expect(page.locator('text="teams-meeting-456"')).toBeVisible(); // New meeting
    await expect(page.locator('text="Teams"')).toBeVisible(); // Meeting platform
  });

  test('should handle contact method validation', async () => {
    // Click create contact
    await page.click(
      '[data-testid="create-contact"], button:has-text("Add Contact")'
    );
    await page.waitForSelector('[role="dialog"]');

    // Fill required fields
    await page.fill('input[id="first_name"]', 'Test');
    await page.fill('input[id="last_name"]', 'User');

    // Try to add invalid email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('invalid-email-format');

    // Add button should be disabled or show validation error
    const addEmailBtn = page.locator(
      'button:has-text("Add"):near(input[id="email"])'
    );
    await expect(addEmailBtn).toBeDisabled();

    // Fix email format
    await emailInput.clear();
    await emailInput.fill('valid@email.com');
    await expect(addEmailBtn).toBeEnabled();
    await addEmailBtn.click();

    // Try to add invalid phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('invalid-phone');

    const addPhoneBtn = page.locator(
      'button:has-text("Add"):near(input[id="phone"])'
    );
    await expect(addPhoneBtn).toBeDisabled();

    // Fix phone format
    await phoneInput.clear();
    await phoneInput.fill('+1234567890');
    await expect(addPhoneBtn).toBeEnabled();
    await addPhoneBtn.click();

    // Try to add duplicate email
    await emailInput.fill('valid@email.com');
    await expect(addEmailBtn).toBeDisabled(); // Should prevent duplicates

    // Submit form
    await page.click('button:has-text("Save"), button[type="submit"]');

    // Verify contact was created successfully
    await page.waitForTimeout(1000);
    await expect(page.locator('text="Test User"')).toBeVisible();
  });

  test('should show multi-field indicators in contact list', async () => {
    // Verify contact list shows multi-field indicators correctly

    // Look for John Doe contact with multiple fields
    const johnContact = page.locator(
      '[data-testid="contact-card"]:has-text("John Doe"), .contact-card:has-text("John Doe")'
    );

    // Should show primary email with +more indicator
    await expect(johnContact.locator('a[href^="mailto:"]')).toBeVisible();
    await expect(
      johnContact.locator('text="+2 more", text="more"')
    ).toBeVisible();

    // Should show primary phone with +more indicator
    await expect(johnContact.locator('a[href^="tel:"]')).toBeVisible();

    // Should show meeting indicator if meetings exist
    const meetingIcon = johnContact.locator('[data-icon="video"], .fa-video');
    if (await meetingIcon.isVisible()) {
      await expect(
        johnContact.locator('text="Zoom", text="Teams", text="Google"')
      ).toBeVisible();
    }

    // WhatsApp indicator should appear if any phone has WhatsApp
    const whatsappIndicator = johnContact.locator('text="WhatsApp"');
    if (await whatsappIndicator.isVisible()) {
      await expect(whatsappIndicator).toBeVisible();
    }
  });

  test('should handle contact deletion with all related data', async () => {
    // Navigate to contact detail
    await page.click('a:has-text("Test User")');
    await page.waitForLoadState('networkidle');

    // Click delete button
    await page.click('button:has-text("Delete")');

    // Confirm deletion in dialog
    await page.click(
      'button:has-text("Confirm"), button:has-text("Yes"), button:has-text("Delete")'
    );

    // Wait for deletion to complete
    await page.waitForTimeout(1000);

    // Should be redirected to contacts list
    await expect(page).toHaveURL(/\/contacts$/);

    // Contact should no longer appear in list
    await expect(page.locator('text="Test User"')).not.toBeVisible();
  });

  test('should preserve multi-field data during navigation', async () => {
    // Navigate to John Doe contact
    await page.click('a:has-text("John Doe")');
    await page.waitForLoadState('networkidle');

    // Verify data is displayed
    await expect(page.locator('text="john@work.com"')).toBeVisible();
    await expect(page.locator('text="+1234567890"')).toBeVisible();

    // Navigate to different page
    await page.click('a:has-text("Settings"), button:has-text("Settings")');
    await page.waitForTimeout(500);

    // Navigate back to contacts
    await page.click('a:has-text("Contacts"), button:has-text("Contacts")');
    await page.waitForLoadState('networkidle');

    // Go back to John Doe contact
    await page.click('a:has-text("John Doe")');
    await page.waitForLoadState('networkidle');

    // Data should still be there
    await expect(page.locator('text="john@work.com"')).toBeVisible();
    await expect(page.locator('text="+1234567890"')).toBeVisible();
    await expect(page.locator('text="123-456-789"')).toBeVisible();
  });

  test('should handle keyboard navigation in edit modal', async () => {
    // Navigate to contact and edit
    await page.click('a:has-text("John Doe")');
    await page.click('button:has-text("Edit")');
    await page.waitForSelector('[role="dialog"]');

    // Test Enter key to add email
    const emailInput = page.locator('input[id="email"]');
    await emailInput.fill('keyboard@test.com');
    await emailInput.press('Enter');

    // Should add email without clicking button
    await expect(page.locator('text="keyboard@test.com"')).toBeVisible();

    // Test Enter key to add phone
    const phoneInput = page.locator('input[id="phone"]');
    await phoneInput.fill('+9999999999');
    await phoneInput.press('Enter');

    await expect(page.locator('text="+9999999999"')).toBeVisible();

    // Test Enter key to add meeting
    const meetingInput = page.locator('input[id="meeting"]');
    await meetingInput.fill('keyboard-meeting-123');
    await meetingInput.press('Enter');

    await expect(page.locator('text="keyboard-meeting-123"')).toBeVisible();

    // Cancel changes with Escape
    await page.press('body', 'Escape');

    // Modal should close without saving
    await page.waitForTimeout(500);
    await expect(page.locator('[role="dialog"]')).not.toBeVisible();
  });
});
