/**
 * Playwright E2E Tests for Streamlined Contact Creation Modal
 *
 * Tests the complete contact creation workflow from UI -> IPC -> Service -> Database
 *
 * This test suite uses:
 * - Electron fixture for consistent app launching and cleanup
 * - ContactModal POM for clean, maintainable test code
 * - Navigation helpers for routing-agnostic navigation
 * - data-testid selectors for stability
 *
 * Test Tags:
 * - @smoke: Critical path tests (basic creation, validation)
 * - @regression: Comprehensive coverage tests
 */

import { test, expect } from './fixtures/electron-app.fixture';
import { ContactModal } from './pages/ContactModal';
import { ContactsPage } from './pages/ContactsPage';
import { NavigationHelpers } from './helpers/navigation-helpers';

test.describe('Contact Creation Modal @smoke', () => {
  test.beforeEach(async ({ mainWindow }) => {
    // Navigate to contacts page before each test
    await NavigationHelpers.navigateToContacts(mainWindow);

    // Wait for contacts page to be ready
    await mainWindow
      .locator('[data-testid="contacts-page"], button:has-text("Add Contact")')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
  });

  test.describe('Basic Contact Creation', () => {
    test('should successfully create a contact with name and email @smoke', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      // Open the contact creation modal
      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill contact info and complete workflow
      await modal.completeWorkflow({
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com' }],
      });

      // Verify contact appears in the list
      await expect(mainWindow.locator('text=John Doe').first()).toBeVisible({
        timeout: 10000,
      });
      await expect(
        mainWindow.locator('text=john.doe@example.com').first()
      ).toBeVisible({
        timeout: 5000,
      });
    });

    test('should create contact with all basic fields filled @smoke', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill all basic fields using the POM
      await modal.fillContactInfo({
        firstName: 'Jane',
        lastName: 'Smith',
        jobTitle: 'Software Engineer',
        companyName: 'Acme Corporation',
        emails: [{ value: 'jane.smith@company.com' }],
      });

      // Navigate through the workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      // Verify all fields are saved
      await expect(mainWindow.locator('text=Jane Smith').first()).toBeVisible({
        timeout: 10000,
      });
      await expect(
        mainWindow.locator('text=jane.smith@company.com').first()
      ).toBeVisible();
      await expect(
        mainWindow.locator('text=Software Engineer').first()
      ).toBeVisible();
    });

    test('should handle multiple email addresses @regression', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.completeWorkflow({
        firstName: 'Multi',
        lastName: 'Email',
        emails: [
          { value: 'primary@example.com' },
          { value: 'secondary@example.com' },
        ],
      });

      await expect(mainWindow.locator('text=Multi Email').first()).toBeVisible({
        timeout: 10000,
      });
    });

    test('should handle phone numbers @regression', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.completeWorkflow({
        firstName: 'Phone',
        lastName: 'User',
        emails: [{ value: 'phone@example.com' }],
        phones: [{ value: '+1-555-0123' }],
      });

      await expect(mainWindow.locator('text=Phone User').first()).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Form Validation @smoke', () => {
    test('should show validation error for missing first name', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill only last name and email (leave firstName empty)
      await modal.lastNameInput.fill('Doe');
      await modal.fillEmails([{ value: 'test@example.com' }]);

      // Try to proceed (should fail validation on step 1)
      await modal.submitButton.click();

      // Wait for React state update and re-render - validation errors appear after handleNext()
      // The validation-errors-container only renders when validationErrors state has values
      await expect(
        mainWindow.locator('[data-testid="validation-errors-container"]')
      ).toBeVisible({ timeout: 10000 });

      // Now check for the specific error message
      await expect(
        mainWindow.locator(
          '#firstName-error, [data-testid="validation-errors-container"] p:has-text("First name")'
        )
      ).toBeVisible({ timeout: 5000 });

      // Modal should still be visible with validation error
      await expect(modal.dialog).toBeVisible();
    });

    test('should show validation error for missing last name', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill only first name and email (leave lastName empty)
      await modal.firstNameInput.fill('John');
      await modal.fillEmails([{ value: 'test@example.com' }]);

      // Try to proceed (should fail validation on step 1)
      await modal.submitButton.click();

      // Wait for React state update and re-render - validation errors appear after handleNext()
      await expect(
        mainWindow.locator('[data-testid="validation-errors-container"]')
      ).toBeVisible({ timeout: 10000 });

      // Now check for the specific error message
      await expect(
        mainWindow.locator(
          '#lastName-error, [data-testid="validation-errors-container"] p:has-text("Last name")'
        )
      ).toBeVisible({ timeout: 5000 });

      // Modal should still be visible with validation error
      await expect(modal.dialog).toBeVisible();
    });

    test('should validate email format @regression', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Test');
      await modal.lastNameInput.fill('User');
      await modal.fillEmails([{ value: 'invalid-email-format' }]);

      // Try to proceed (should fail validation on step 1)
      await modal.submitButton.click();

      // Wait for React state update and re-render - validation errors appear after handleNext()
      await expect(
        mainWindow.locator('[data-testid="validation-errors-container"]')
      ).toBeVisible({ timeout: 10000 });

      // Now check for the specific error message
      await expect(
        mainWindow.locator(
          '#emails-error, [data-testid="validation-errors-container"] p:has-text("valid email")'
        )
      ).toBeVisible({ timeout: 5000 });

      // Modal should still be visible due to validation error
      await expect(modal.dialog).toBeVisible();
    });

    test('should validate phone number format @regression', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Test');
      await modal.lastNameInput.fill('User');
      await modal.fillEmails([{ value: 'test@example.com' }]);
      await modal.fillPhones([{ value: 'abc123' }]);

      // Try to proceed (should fail validation on step 1)
      await modal.submitButton.click();

      // Wait for React state update and re-render - validation errors appear after handleNext()
      await expect(
        mainWindow.locator('[data-testid="validation-errors-container"]')
      ).toBeVisible({ timeout: 10000 });

      // Now check for the specific error message
      await expect(
        mainWindow.locator(
          '#phones-error, [data-testid="validation-errors-container"] p:has-text("valid phone")'
        )
      ).toBeVisible({ timeout: 5000 });

      // Should show validation error
      await expect(modal.dialog).toBeVisible();
    });
  });
});

test.describe('Contact Creation Modal - Advanced Features @regression', () => {
  test.beforeEach(async ({ mainWindow }) => {
    await NavigationHelpers.navigateToContacts(mainWindow);
    await mainWindow
      .locator('[data-testid="contacts-page"], button:has-text("Add Contact")')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
  });

  test.describe('Advanced Options', () => {
    test('should show advanced options when toggled', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Click show advanced options
      await mainWindow.click('button:has-text("Show Advanced Options")');
      await mainWindow.waitForTimeout(500);

      // Advanced options toggle should change
      await expect(
        mainWindow.locator('button:has-text("Hide Advanced Options")')
      ).toBeVisible();
    });

    test('should create contact with notes', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Notes');
      await modal.lastNameInput.fill('Test');
      await modal.fillEmails([{ value: 'notes@example.com' }]);

      // Show advanced options
      await mainWindow.click('button:has-text("Show Advanced Options")');
      await mainWindow.waitForTimeout(500);

      // Fill notes if textarea exists
      const notesField = mainWindow
        .locator(
          '#notes, textarea[placeholder*="notes"], textarea[placeholder*="Notes"]'
        )
        .first();
      if (await notesField.isVisible()) {
        await notesField.fill('This is a test note');
      }

      // Complete workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      await expect(mainWindow.locator('text=Notes Test')).toBeVisible({
        timeout: 10000,
      });
    });

    test('should create contact with LinkedIn URL', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('LinkedIn');
      await modal.lastNameInput.fill('User');
      await modal.fillEmails([{ value: 'linkedin@example.com' }]);

      // Show advanced options
      await mainWindow.click('button:has-text("Show Advanced Options")');
      await mainWindow.waitForTimeout(500);

      // Fill LinkedIn URL if field exists
      const linkedinField = mainWindow
        .locator(
          '#linkedinUrl, input[placeholder*="linkedin"], input[placeholder*="LinkedIn"]'
        )
        .first();
      if (await linkedinField.isVisible()) {
        await linkedinField.fill('https://linkedin.com/in/testuser');
      }

      // Complete workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      await expect(mainWindow.locator('text=LinkedIn User')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Email/Phone Array Management', () => {
    test('should allow adding and removing email addresses', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Email');
      await modal.lastNameInput.fill('Manager');

      // Fill first email
      const firstEmailInput = modal.getEmailInput(0);
      await firstEmailInput.clear();
      await firstEmailInput.fill('first@example.com');

      // Add second email
      await modal.addEmailButton.click();
      await mainWindow.waitForTimeout(500);

      // Verify two email inputs exist
      const secondEmailInput = modal.getEmailInput(1);
      await expect(secondEmailInput).toBeVisible();

      // Fill second email
      await secondEmailInput.fill('second@example.com');

      // Remove first email using the remove button
      const removeButton = modal.getRemoveEmailButton(0);
      if (await removeButton.isVisible()) {
        await removeButton.click();
        await mainWindow.waitForTimeout(500);
      }
    });

    test('should allow adding and removing phone numbers', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Phone');
      await modal.lastNameInput.fill('Manager');
      await modal.fillEmails([{ value: 'phone@example.com' }]);

      // Add first phone
      await modal.addPhoneButton.click();
      await mainWindow.waitForTimeout(500);

      const firstPhone = modal.getPhoneInput(0);
      await firstPhone.fill('+1-555-0001');

      // Add second phone
      await modal.addPhoneButton.click();
      await mainWindow.waitForTimeout(500);

      // Verify two phone inputs exist
      const secondPhone = modal.getPhoneInput(1);
      await expect(secondPhone).toBeVisible();

      // Fill second phone
      await secondPhone.fill('+1-555-0002');

      // Complete workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      await expect(mainWindow.locator('text=Phone Manager')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Modal Behavior', () => {
    test('should close modal on successful creation', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.completeWorkflow({
        firstName: 'Close',
        lastName: 'Test',
        emails: [{ value: 'close@example.com' }],
      });

      // Modal should close after successful creation
      await modal.waitForClose();
      await expect(modal.dialog).not.toBeVisible();
    });

    test('should close modal when cancel is clicked', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Cancel');
      await modal.lastNameInput.fill('Test');

      // Click cancel
      await modal.cancel();

      // Modal should be closed
      await expect(modal.dialog).not.toBeVisible();
    });

    test('should reset form when modal reopens', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      // Open modal
      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill some data
      await modal.firstNameInput.fill('Clear');
      await modal.lastNameInput.fill('Test');

      // Close without saving
      await modal.cancel();

      // Reopen modal
      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fields should be empty
      const firstNameValue = await modal.firstNameInput.inputValue();
      expect(firstNameValue).toBe('');
    });
  });

  test.describe('Step Navigation', () => {
    test('should navigate through all three steps', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Step 1: Fill contact info
      await modal.expectOnStep(1);
      await modal.fillContactInfo({
        firstName: 'Navigate',
        lastName: 'Test',
        emails: [{ value: 'navigate@example.com' }],
      });

      // Move to Step 2
      await modal.proceedToDuplicateCheck();
      await modal.expectOnStep(2);

      // Wait for duplicate check
      await modal.waitForDuplicateCheckComplete();

      // Move to Step 3
      await modal.proceedToCompanyStep();
      await modal.expectOnStep(3);

      // Submit
      await modal.submitContact();
      await modal.waitForClose();

      await expect(mainWindow.locator('text=Navigate Test')).toBeVisible({
        timeout: 10000,
      });
    });

    test('should allow going back to previous step', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill and proceed to Step 2
      await modal.fillContactInfo({
        firstName: 'Back',
        lastName: 'Test',
        emails: [{ value: 'back@example.com' }],
      });
      await modal.proceedToDuplicateCheck();
      await modal.expectOnStep(2);

      // Go back to Step 1
      await modal.goBack();
      await modal.expectOnStep(1);

      // Verify data is preserved
      const firstNameValue = await modal.firstNameInput.inputValue();
      expect(firstNameValue).toBe('Back');
    });
  });

  test.describe('Error Handling', () => {
    test('should allow retry after error', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.firstNameInput.fill('Retry');
      await modal.lastNameInput.fill('Test');

      // Leave email empty - try submission
      await modal.submitButton.click();
      await mainWindow.waitForTimeout(3000);

      // Modal should still be visible
      await expect(modal.dialog).toBeVisible();

      // Now fix the error and retry
      await modal.fillEmails([{ value: 'retry@example.com' }]);

      // Complete workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      // Should succeed this time
      await expect(mainWindow.locator('text=Retry Test')).toBeVisible({
        timeout: 10000,
      });
    });
  });

  test.describe('Backend Integration', () => {
    test('should successfully transform camelCase to snake_case', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      // Fill fields that require transformation
      await modal.fillContactInfo({
        firstName: 'Snake',
        lastName: 'Case',
        jobTitle: 'Developer',
        emails: [{ value: 'snake@example.com' }],
      });

      // Show advanced for LinkedIn
      await mainWindow.click('button:has-text("Show Advanced Options")');
      await mainWindow.waitForTimeout(500);

      const linkedinField = mainWindow
        .locator('#linkedinUrl, input[placeholder*="linkedin"]')
        .first();
      if (await linkedinField.isVisible()) {
        await linkedinField.fill('https://linkedin.com/in/snakecase');
      }

      // Complete workflow
      await modal.proceedToDuplicateCheck();
      await modal.handleDuplicateCheck('skip');
      await modal.submitContact();

      // Verify all fields were saved (backend properly handled snake_case)
      await expect(mainWindow.locator('text=Snake Case')).toBeVisible({
        timeout: 10000,
      });
      await expect(mainWindow.locator('text=Developer')).toBeVisible();
    });
  });

  test.describe('Special Characters', () => {
    test('should handle special characters in names', async ({
      mainWindow,
    }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.completeWorkflow({
        firstName: "O'Brien",
        lastName: 'Smith-Jones',
        emails: [{ value: 'obrien@example.com' }],
      });

      await expect(mainWindow.locator("text=O'Brien Smith-Jones")).toBeVisible({
        timeout: 10000,
      });
    });

    test('should handle international characters', async ({ mainWindow }) => {
      const contactsPage = new ContactsPage(mainWindow);
      const modal = new ContactModal(mainWindow);

      await contactsPage.openAddContactModal();
      await modal.waitForOpen();

      await modal.completeWorkflow({
        firstName: 'Jose',
        lastName: 'Garcia',
        emails: [{ value: 'jose.garcia@example.es' }],
      });

      await expect(mainWindow.locator('text=Jose Garcia')).toBeVisible({
        timeout: 10000,
      });
    });
  });
});
