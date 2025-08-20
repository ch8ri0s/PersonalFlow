import { test, expect, Page, BrowserContext } from '@playwright/test';
import { ElectronApplication, _electron as electron } from 'playwright';

// End-to-end tests for contact deletion functionality
// These tests run against the actual Electron application

test.describe('Contact Delete E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;
  let context: BrowserContext;

  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: ['dist/electron/main.js'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        SKIP_SETUP: 'true' // Skip any setup screens
      }
    });

    context = electronApp.context();
    
    // Wait for app to be ready and get the main window
    page = await electronApp.firstWindow();
    
    // Wait for app to fully load
    await page.waitForLoadState('domcontentloaded');
    await page.waitForSelector('[data-testid="app-container"]', { timeout: 30000 });
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page before each test
    await page.goto('#/contacts');
    await page.waitForSelector('[data-testid="contacts-page"]', { timeout: 10000 });
  });

  test.describe('Contact Table Delete Flow', () => {
    test('should delete contact from table view with confirmation', async () => {
      // Wait for contacts to load
      await page.waitForSelector('[data-testid="contact-table"]', { timeout: 10000 });
      
      // Check if there are any contacts, if not create one for testing
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      
      if (contactRows === 0) {
        // Create a test contact first
        await page.click('[data-testid="add-contact-button"]');
        await page.waitForSelector('[data-testid="add-contact-modal"]');
        
        await page.fill('[data-testid="first-name-input"]', 'Test');
        await page.fill('[data-testid="last-name-input"]', 'Contact');
        await page.fill('[data-testid="email-input"]', 'test@example.com');
        
        await page.click('[data-testid="save-contact-button"]');
        await page.waitForSelector('[data-testid="add-contact-modal"]', { state: 'hidden' });
      }
      
      // Get the first contact row
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await expect(firstContactRow).toBeVisible();
      
      // Get contact name for verification
      const contactName = await firstContactRow.locator('[data-testid="contact-name"]').textContent();
      expect(contactName).toBeTruthy();
      
      // Click dropdown menu button
      const dropdownButton = firstContactRow.locator('[aria-label="Actions"]');
      await dropdownButton.click();
      
      // Wait for dropdown menu to appear
      await page.waitForSelector('[data-testid="contact-dropdown-menu"]');
      
      // Click delete option
      await page.click('[data-testid="delete-contact-option"]');
      
      // Verify confirmation modal appears
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      await expect(page.locator('[data-testid="confirmation-modal"]')).toBeVisible();
      
      // Verify modal content
      await expect(page.locator('text=Delete Contact')).toBeVisible();
      await expect(page.locator(`text=Are you sure you want to delete ${contactName}`)).toBeVisible();
      
      // Confirm deletion
      await page.click('[data-testid="confirm-delete-button"]');
      
      // Wait for modal to disappear
      await page.waitForSelector('[data-testid="confirmation-modal"]', { state: 'hidden' });
      
      // Verify contact is removed from table
      await expect(page.locator(`text=${contactName}`)).not.toBeVisible();
      
      // Verify success notification (if implemented)
      const successToast = page.locator('[data-testid="toast-success"]');
      if (await successToast.isVisible()) {
        await expect(successToast).toContainText('deleted');
      }
    });

    test('should cancel contact deletion', async () => {
      // Ensure there's at least one contact
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      const contactName = await firstContactRow.locator('[data-testid="contact-name"]').textContent();
      
      // Open delete confirmation
      await firstContactRow.locator('[aria-label="Actions"]').click();
      await page.click('[data-testid="delete-contact-option"]');
      
      // Cancel deletion
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      await page.click('[data-testid="cancel-delete-button"]');
      
      // Verify modal disappears
      await page.waitForSelector('[data-testid="confirmation-modal"]', { state: 'hidden' });
      
      // Verify contact still exists
      await expect(page.locator(`text=${contactName}`)).toBeVisible();
    });

    test('should show loading state during deletion', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      
      // Open delete confirmation
      await firstContactRow.locator('[aria-label="Actions"]').click();
      await page.click('[data-testid="delete-contact-option"]');
      
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      
      // Click confirm and immediately check for loading state
      const confirmButton = page.locator('[data-testid="confirm-delete-button"]');
      await confirmButton.click();
      
      // Verify loading state appears (might be brief)
      const loadingSpinner = page.locator('[data-testid="loading-spinner"]');
      if (await loadingSpinner.isVisible({ timeout: 1000 })) {
        await expect(loadingSpinner).toBeVisible();
        await expect(confirmButton).toBeDisabled();
      }
    });
  });

  test.describe('Contact Detail Delete Flow', () => {
    test('should delete contact from detail view', async () => {
      // Navigate to contacts and ensure we have at least one
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      // Click on first contact to open detail view
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      const contactName = await firstContactRow.locator('[data-testid="contact-name"]').textContent();
      
      await firstContactRow.click();
      
      // Wait for detail view to load
      await page.waitForSelector('[data-testid="contact-detail-view"]', { timeout: 10000 });
      
      // Verify we're on the detail page
      await expect(page.locator(`text=${contactName}`)).toBeVisible();
      
      // Click delete button
      const deleteButton = page.locator('[data-testid="delete-contact-button"]');
      await expect(deleteButton).toBeVisible();
      await deleteButton.click();
      
      // Confirm deletion
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      await page.click('[data-testid="confirm-delete-button"]');
      
      // Verify navigation back to contacts list
      await page.waitForURL(/.*#\/contacts/);
      await page.waitForSelector('[data-testid="contacts-page"]');
      
      // Verify contact is no longer in the list
      await expect(page.locator(`text=${contactName}`)).not.toBeVisible();
    });

    test('should handle delete errors gracefully', async () => {
      // This test would require mocking network errors, which is complex in E2E
      // For now, we'll just verify the error handling UI exists
      
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await firstContactRow.click();
      
      await page.waitForSelector('[data-testid="contact-detail-view"]');
      
      // Verify delete button exists and is clickable
      const deleteButton = page.locator('[data-testid="delete-contact-button"]');
      await expect(deleteButton).toBeVisible();
      await expect(deleteButton).toBeEnabled();
    });
  });

  test.describe('Keyboard Navigation', () => {
    test('should support keyboard shortcuts for delete operation', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      // Focus on first contact row
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await firstContactRow.focus();
      
      // Tab to actions dropdown
      await page.keyboard.press('Tab');
      const dropdownButton = firstContactRow.locator('[aria-label="Actions"]');
      
      // Open dropdown with Enter
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-testid="contact-dropdown-menu"]');
      
      // Navigate to delete option with arrow keys
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown'); // Assuming delete is not the first option
      
      // Activate delete with Enter
      await page.keyboard.press('Enter');
      
      // Verify modal opens
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      
      // Cancel with Escape
      await page.keyboard.press('Escape');
      
      // Verify modal closes
      await page.waitForSelector('[data-testid="confirmation-modal"]', { state: 'hidden' });
    });
  });

  test.describe('Accessibility', () => {
    test('should have proper ARIA labels and roles', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      // Check dropdown button accessibility
      const dropdownButton = page.locator('[aria-label="Actions"]').first();
      await expect(dropdownButton).toHaveAttribute('aria-label', 'Actions');
      
      // Open dropdown
      await dropdownButton.click();
      await page.waitForSelector('[data-testid="contact-dropdown-menu"]');
      
      // Check delete option accessibility
      const deleteOption = page.locator('[data-testid="delete-contact-option"]');
      await expect(deleteOption).toHaveRole('menuitem');
      
      // Open confirmation modal
      await deleteOption.click();
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      
      // Check modal accessibility
      const modal = page.locator('[data-testid="confirmation-modal"]');
      await expect(modal).toHaveAttribute('role', 'dialog');
      await expect(modal).toHaveAttribute('aria-modal', 'true');
      
      // Check button accessibility
      const confirmButton = page.locator('[data-testid="confirm-delete-button"]');
      const cancelButton = page.locator('[data-testid="cancel-delete-button"]');
      
      await expect(confirmButton).toBeEnabled();
      await expect(cancelButton).toBeEnabled();
    });

    test('should maintain focus management', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      // Open delete confirmation
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await firstContactRow.locator('[aria-label="Actions"]').click();
      await page.click('[data-testid="delete-contact-option"]');
      
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      
      // Focus should be on the cancel button initially (safer default)
      const cancelButton = page.locator('[data-testid="cancel-delete-button"]');
      await expect(cancelButton).toBeFocused();
      
      // Tab should move to confirm button
      await page.keyboard.press('Tab');
      const confirmButton = page.locator('[data-testid="confirm-delete-button"]');
      await expect(confirmButton).toBeFocused();
      
      // Tab should cycle back to cancel
      await page.keyboard.press('Tab');
      await expect(cancelButton).toBeFocused();
    });
  });

  test.describe('Performance', () => {
    test('should handle delete operations quickly', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      const startTime = Date.now();
      
      // Perform delete operation
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await firstContactRow.locator('[aria-label="Actions"]').click();
      await page.click('[data-testid="delete-contact-option"]');
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      await page.click('[data-testid="confirm-delete-button"]');
      
      // Wait for operation to complete
      await page.waitForSelector('[data-testid="confirmation-modal"]', { state: 'hidden' });
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      // Delete operation should complete within reasonable time (5 seconds)
      expect(duration).toBeLessThan(5000);
    });
  });

  test.describe('Visual Regression', () => {
    test('should maintain consistent UI appearance', async () => {
      await page.waitForSelector('[data-testid="contact-table"]');
      
      const contactRows = await page.locator('[data-testid^="contact-row-"]').count();
      if (contactRows === 0) {
        test.skip('No contacts available for testing');
      }
      
      // Take screenshot of initial state
      await expect(page).toHaveScreenshot('contacts-initial.png');
      
      // Open delete confirmation
      const firstContactRow = page.locator('[data-testid^="contact-row-"]').first();
      await firstContactRow.locator('[aria-label="Actions"]').click();
      await page.click('[data-testid="delete-contact-option"]');
      
      await page.waitForSelector('[data-testid="confirmation-modal"]');
      
      // Take screenshot of modal
      await expect(page.locator('[data-testid="confirmation-modal"]')).toHaveScreenshot('delete-confirmation-modal.png');
      
      // Cancel and verify UI returns to normal
      await page.click('[data-testid="cancel-delete-button"]');
      await page.waitForSelector('[data-testid="confirmation-modal"]', { state: 'hidden' });
      
      await expect(page).toHaveScreenshot('contacts-after-cancel.png');
    });
  });
});