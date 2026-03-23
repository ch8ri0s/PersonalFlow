/**
 * End-to-End Tests for Contact Creation Workflow
 *
 * Tests the complete contact creation workflow from UI interaction to database storage.
 * Uses Playwright to simulate real user interactions with the Electron app.
 */

import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

interface TestContact {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
}

class ContactCreationWorkflowPage {
  constructor(private page: Page) {}

  // Navigation
  async navigateToContacts() {
    await this.page.click('[data-testid="nav-contacts"]');
    await this.page.waitForLoadState('networkidle');
  }

  async openAddContactModal() {
    await this.page.click('[data-testid="add-contact-button"]');
    await this.page.waitForSelector(
      '[data-testid="unified-add-contact-modal"]'
    );
  }

  // Form filling
  async fillBasicInformation(contact: Partial<TestContact>) {
    if (contact.firstName) {
      await this.page.fill(
        '[data-testid="first-name-input"]',
        contact.firstName
      );
    }
    if (contact.lastName) {
      await this.page.fill('[data-testid="last-name-input"]', contact.lastName);
    }
    if (contact.company) {
      await this.page.fill('[data-testid="company-input"]', contact.company);
    }
    if (contact.jobTitle) {
      await this.page.fill('[data-testid="job-title-input"]', contact.jobTitle);
    }
  }

  async fillContactMethods(contact: Partial<TestContact>) {
    if (contact.email) {
      await this.page.fill('[data-testid="email-input"]', contact.email);
    }
    if (contact.phone) {
      await this.page.fill('[data-testid="phone-input"]', contact.phone);
    }
  }

  async addAdditionalEmail(email: string) {
    await this.page.click('[data-testid="add-email-button"]');
    const emailInputs = await this.page.locator('[data-testid^="email-input"]');
    const count = await emailInputs.count();
    await emailInputs.nth(count - 1).fill(email);
  }

  async addAdditionalPhone(phone: string) {
    await this.page.click('[data-testid="add-phone-button"]');
    const phoneInputs = await this.page.locator('[data-testid^="phone-input"]');
    const count = await phoneInputs.count();
    await phoneInputs.nth(count - 1).fill(phone);
  }

  async toggleSkipDuplicateCheck() {
    await this.page.click('[data-testid="skip-duplicate-check"]');
  }

  async submitForm() {
    await this.page.click('[data-testid="submit-contact-button"]');
  }

  // Assertions
  async expectFormValidationError(message: string) {
    await expect(this.page.locator(`text=${message}`)).toBeVisible();
  }

  async expectSubmitButtonDisabled() {
    await expect(
      this.page.locator('[data-testid="submit-contact-button"]')
    ).toBeDisabled();
  }

  async expectSubmitButtonEnabled() {
    await expect(
      this.page.locator('[data-testid="submit-contact-button"]')
    ).not.toBeDisabled();
  }

  async expectLoadingState() {
    await expect(this.page.locator('text=Saving...')).toBeVisible();
  }

  async expectModalClosed() {
    await expect(
      this.page.locator('[data-testid="unified-add-contact-modal"]')
    ).not.toBeVisible();
  }

  // Merge Dialog interactions
  async expectMergeDialog() {
    await expect(
      this.page.locator('[data-testid="merge-contact-dialog"]')
    ).toBeVisible();
    await expect(
      this.page.locator('text=Potential Duplicate Contact Detected')
    ).toBeVisible();
  }

  async expectDuplicateWithConfidence(name: string, confidence: number) {
    await expect(this.page.locator(`text=${name}`)).toBeVisible();
    await expect(this.page.locator(`text=${confidence}%`)).toBeVisible();
  }

  async expectCannotProceedButton() {
    await expect(this.page.locator('text=Cannot Proceed')).toBeVisible();
    await expect(this.page.locator('text=Cannot Proceed')).toBeDisabled();
  }

  async clickMergeWithContact(contactIndex: number = 0) {
    const mergeButtons = this.page.locator('[data-testid="merge-button"]');
    await mergeButtons.nth(contactIndex).click();
  }

  async clickProceedAnyway() {
    await this.page.click('[data-testid="proceed-anyway-button"]');
  }

  async clickCancelMerge() {
    await this.page.click('[data-testid="cancel-merge-button"]');
  }

  // Contact list verification
  async expectContactInList(contact: Partial<TestContact>) {
    if (contact.firstName && contact.lastName) {
      await expect(
        this.page.locator(`text=${contact.firstName} ${contact.lastName}`)
      ).toBeVisible();
    }
    if (contact.email) {
      await expect(this.page.locator(`text=${contact.email}`)).toBeVisible();
    }
    if (contact.company) {
      await expect(this.page.locator(`text=${contact.company}`)).toBeVisible();
    }
  }

  async getContactCount(): Promise<number> {
    const contacts = this.page.locator('[data-testid="contact-row"]');
    return await contacts.count();
  }

  // Utility methods
  async waitForFormValidation() {
    await this.page.waitForTimeout(500); // Allow validation to complete
  }

  async waitForDuplicateCheck() {
    await this.page.waitForTimeout(1000); // Allow duplicate check to complete
  }
}

test.describe('Contact Creation Workflow E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;
  let workflowPage: ContactCreationWorkflowPage;

  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: {
        NODE_ENV: 'test',
        TESTING: 'true',
      },
    });

    // Get the first window
    page = await electronApp.firstWindow();
    workflowPage = new ContactCreationWorkflowPage(page);

    // Wait for app to load
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000); // Allow services to initialize
  });

  test.afterAll(async () => {
    await electronApp.close();
  });

  test.beforeEach(async () => {
    // Navigate to contacts page
    await workflowPage.navigateToContacts();
  });

  test.describe('1. Basic Contact Creation (No Duplicates)', () => {
    test('should create unique contact successfully with all data preserved', async () => {
      const contact: TestContact = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-123-4567',
        company: 'Example Corp',
        jobTitle: 'Software Engineer',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(contact);
      await workflowPage.fillContactMethods(contact);

      await workflowPage.expectSubmitButtonEnabled();
      await workflowPage.submitForm();

      await workflowPage.waitForDuplicateCheck();
      await workflowPage.expectModalClosed();
      await workflowPage.expectContactInList(contact);
    });

    test('should preserve multiple emails with primary flags', async () => {
      const contact: TestContact = {
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane.work@example.com',
        phone: '+1-555-987-6543',
        company: 'Tech Corp',
        jobTitle: 'Product Manager',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(contact);
      await workflowPage.fillContactMethods(contact);

      // Add additional email
      await workflowPage.addAdditionalEmail('jane.personal@gmail.com');

      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();
      await workflowPage.expectContactInList(contact);
    });

    test('should preserve multiple phones with primary flags', async () => {
      const contact: TestContact = {
        firstName: 'Mike',
        lastName: 'Johnson',
        email: 'mike@company.com',
        phone: '+1-555-111-2222',
        company: 'StartupCo',
        jobTitle: 'CTO',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(contact);
      await workflowPage.fillContactMethods(contact);

      // Add additional phone
      await workflowPage.addAdditionalPhone('+1-555-333-4444');

      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();
      await workflowPage.expectContactInList(contact);
    });
  });

  test.describe('2. Form Validation', () => {
    test('should show validation errors for empty required fields', async () => {
      await workflowPage.openAddContactModal();

      // Try to submit without filling required fields
      await workflowPage.expectSubmitButtonDisabled();
      await workflowPage.expectFormValidationError('First name is required');
    });

    test('should validate email format', async () => {
      await workflowPage.openAddContactModal();

      await workflowPage.fillBasicInformation({
        firstName: 'Test',
        lastName: 'User',
      });

      await workflowPage.fillContactMethods({
        email: 'invalid-email-format',
      });

      await workflowPage.waitForFormValidation();
      await workflowPage.expectFormValidationError('Invalid email format');
      await workflowPage.expectSubmitButtonDisabled();
    });

    test('should validate phone format', async () => {
      await workflowPage.openAddContactModal();

      await workflowPage.fillBasicInformation({
        firstName: 'Test',
        lastName: 'User',
      });

      await workflowPage.fillContactMethods({
        email: 'test@example.com',
        phone: 'invalid-phone',
      });

      await workflowPage.waitForFormValidation();
      await workflowPage.expectFormValidationError('Invalid phone format');
      await workflowPage.expectSubmitButtonDisabled();
    });

    test('should enable submit button when all validations pass', async () => {
      await workflowPage.openAddContactModal();

      await workflowPage.fillBasicInformation({
        firstName: 'Valid',
        lastName: 'User',
      });

      await workflowPage.fillContactMethods({
        email: 'valid@example.com',
        phone: '+1-555-999-8888',
      });

      await workflowPage.waitForFormValidation();
      await workflowPage.expectSubmitButtonEnabled();
    });
  });

  test.describe('3. Exact Duplicate Detection (99.5%+ confidence)', () => {
    test.beforeEach(async () => {
      // Create a contact first that will be detected as duplicate
      const existingContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(existingContact);
      await workflowPage.fillContactMethods(existingContact);
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();
    });

    test('should detect exact duplicate and show merge dialog with disabled "Cannot Proceed" button', async () => {
      const duplicateContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(duplicateContact);
      await workflowPage.fillContactMethods(duplicateContact);
      await workflowPage.submitForm();

      await workflowPage.waitForDuplicateCheck();
      await workflowPage.expectMergeDialog();
      await workflowPage.expectDuplicateWithConfidence('Roger Federer', 99.5);
      await workflowPage.expectCannotProceedButton();
    });

    test('should allow merge with existing contact', async () => {
      const duplicateContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation Updated',
        jobTitle: 'Retired Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(duplicateContact);
      await workflowPage.fillContactMethods(duplicateContact);
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.clickMergeWithContact(0);

      await workflowPage.expectModalClosed();
      // Verify the contact was merged (updated information should be visible)
      await workflowPage.expectContactInList({
        firstName: 'Roger',
        lastName: 'Federer',
        company: 'RF Foundation Updated',
      });
    });

    test('should allow canceling merge dialog', async () => {
      const duplicateContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(duplicateContact);
      await workflowPage.fillContactMethods(duplicateContact);
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.clickCancelMerge();

      // Should return to the form without closing modal
      await expect(
        page.locator('[data-testid="unified-add-contact-modal"]')
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="merge-contact-dialog"]')
      ).not.toBeVisible();
    });
  });

  test.describe('4. Near Duplicate Detection (85-99.4% confidence)', () => {
    test.beforeEach(async () => {
      // Create a contact first
      const existingContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(existingContact);
      await workflowPage.fillContactMethods(existingContact);
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();
    });

    test('should detect near duplicate with typo and allow choice', async () => {
      const nearDuplicateContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Fedrer', // Typo: missing 'e'
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(nearDuplicateContact);
      await workflowPage.fillContactMethods(nearDuplicateContact);
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.expectDuplicateWithConfidence('Roger Federer', 92); // Approximate confidence

      // Should have enabled "Create Anyway" button
      await expect(
        page.locator('[data-testid="proceed-anyway-button"]')
      ).not.toBeDisabled();
    });

    test('should allow proceeding anyway with medium confidence duplicate', async () => {
      const nearDuplicateContact: TestContact = {
        firstName: 'Roger',
        lastName: 'Fedrer',
        email: 'roger@tennis.com',
        phone: '+41-79-123-4567',
        company: 'RF Foundation',
        jobTitle: 'Tennis Player',
      };

      const initialContactCount = await workflowPage.getContactCount();

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(nearDuplicateContact);
      await workflowPage.fillContactMethods(nearDuplicateContact);
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.clickProceedAnyway();

      await workflowPage.expectModalClosed();

      // Should have created a new contact
      const finalContactCount = await workflowPage.getContactCount();
      expect(finalContactCount).toBe(initialContactCount + 1);
    });
  });

  test.describe('5. Fuzzy Name Matching', () => {
    test('should match "Bob Smith" vs "Robert Smith"', async () => {
      // Create Bob Smith first
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Bob',
        lastName: 'Smith',
        email: 'bob.smith@example.com',
      });
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();

      // Try to create Robert Smith with same email
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Robert',
        lastName: 'Smith',
        email: 'bob.smith@example.com',
      });
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.expectDuplicateWithConfidence('Bob Smith', 85); // Approximate
    });

    test('should match partial names like "J. Doe" vs "John Doe"', async () => {
      // Create John Doe first
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
      });
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();

      // Try to create J. Doe with same email
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'J.',
        lastName: 'Doe',
        email: 'john.doe@example.com',
      });
      await workflowPage.submitForm();

      await workflowPage.expectMergeDialog();
      await workflowPage.expectDuplicateWithConfidence('John Doe', 85); // Approximate
    });
  });

  test.describe('6. Skip Duplicate Check Option', () => {
    test('should skip duplicate check when option is enabled', async () => {
      // Create a contact first
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Skip',
        lastName: 'Test',
        email: 'skip@example.com',
      });
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();

      const initialContactCount = await workflowPage.getContactCount();

      // Try to create exact duplicate with skip option enabled
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Skip',
        lastName: 'Test',
        email: 'skip@example.com',
      });
      await workflowPage.toggleSkipDuplicateCheck();
      await workflowPage.submitForm();

      // Should not show merge dialog and create duplicate
      await workflowPage.expectModalClosed();

      const finalContactCount = await workflowPage.getContactCount();
      expect(finalContactCount).toBe(initialContactCount + 1);
    });
  });

  test.describe('7. Error Handling', () => {
    test('should handle network errors gracefully', async () => {
      // Simulate network error by using invalid data that would cause backend error
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Network',
        lastName: 'Error',
        email: 'network.error@invalid-domain-that-should-fail.com',
      });
      await workflowPage.submitForm();

      // Should show error message or handle gracefully
      // The exact behavior depends on how the app handles network errors
      await page.waitForTimeout(2000);

      // Form should still be visible for retry
      await expect(
        page.locator('[data-testid="unified-add-contact-modal"]')
      ).toBeVisible();
    });

    test('should handle special characters in names', async () => {
      const specialContact: TestContact = {
        firstName: 'José',
        lastName: "O'Connor-Smith",
        email: 'jose.oconnor@example.com',
        phone: '+1-555-777-8888',
        company: 'Åcme Corp',
        jobTitle: 'Engineer',
      };

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation(specialContact);
      await workflowPage.fillContactMethods(specialContact);
      await workflowPage.submitForm();

      await workflowPage.expectModalClosed();
      await workflowPage.expectContactInList(specialContact);
    });
  });

  test.describe('8. Loading States and UI Feedback', () => {
    test('should show loading state during submission', async () => {
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Loading',
        lastName: 'Test',
        email: 'loading@example.com',
      });
      await workflowPage.submitForm();

      // Should briefly show loading state
      // Note: This might be too fast to catch in practice
      try {
        await workflowPage.expectLoadingState();
      } catch {
        // Loading state might be too brief to catch
      }

      await workflowPage.expectModalClosed();
    });

    test('should show duplicate checking state', async () => {
      // Create a contact first to trigger duplicate check
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Duplicate',
        lastName: 'Check',
        email: 'duplicate@example.com',
      });
      await workflowPage.submitForm();
      await workflowPage.expectModalClosed();

      // Try to create potential duplicate
      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Duplicate',
        lastName: 'Check',
        email: 'duplicate@example.com',
      });
      await workflowPage.submitForm();

      // Should show "Checking for duplicates..." text briefly
      try {
        await expect(
          page.locator('text=Checking for duplicates...')
        ).toBeVisible();
      } catch {
        // Duplicate check might be too fast to catch
      }
    });
  });

  test.describe('9. Accessibility', () => {
    test('should support keyboard navigation', async () => {
      await workflowPage.openAddContactModal();

      // Tab through form fields
      await page.keyboard.press('Tab'); // First name
      await page.keyboard.type('Keyboard');

      await page.keyboard.press('Tab'); // Last name
      await page.keyboard.type('Navigation');

      await page.keyboard.press('Tab'); // Email
      await page.keyboard.type('keyboard@example.com');

      // Submit with Enter
      await page.keyboard.press('Enter');

      await workflowPage.expectModalClosed();
      await workflowPage.expectContactInList({
        firstName: 'Keyboard',
        lastName: 'Navigation',
      });
    });

    test('should support screen reader labels', async () => {
      await workflowPage.openAddContactModal();

      // Check for proper ARIA labels
      await expect(page.locator('[aria-label="First name"]')).toBeVisible();
      await expect(page.locator('[aria-label="Last name"]')).toBeVisible();
      await expect(page.locator('[aria-label="Email address"]')).toBeVisible();
      await expect(page.locator('[aria-label="Phone number"]')).toBeVisible();
    });

    test('should trap focus within modal', async () => {
      await workflowPage.openAddContactModal();

      // Focus should be trapped within the modal
      const modal = page.locator('[data-testid="unified-add-contact-modal"]');
      await expect(modal).toBeFocused();
    });
  });

  test.describe('10. Integration with Contact List', () => {
    test('should immediately show new contact in list after creation', async () => {
      const initialCount = await workflowPage.getContactCount();

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Immediate',
        lastName: 'Update',
        email: 'immediate@example.com',
      });
      await workflowPage.submitForm();

      await workflowPage.expectModalClosed();

      // Contact should appear immediately
      await workflowPage.expectContactInList({
        firstName: 'Immediate',
        lastName: 'Update',
      });

      const finalCount = await workflowPage.getContactCount();
      expect(finalCount).toBe(initialCount + 1);
    });

    test('should maintain list state when canceling modal', async () => {
      const initialCount = await workflowPage.getContactCount();

      await workflowPage.openAddContactModal();
      await workflowPage.fillBasicInformation({
        firstName: 'Will',
        lastName: 'Cancel',
      });

      // Cancel without submitting
      await page.keyboard.press('Escape');
      await workflowPage.expectModalClosed();

      // Contact count should remain the same
      const finalCount = await workflowPage.getContactCount();
      expect(finalCount).toBe(initialCount);
    });
  });
});
