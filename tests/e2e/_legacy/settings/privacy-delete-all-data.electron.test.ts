import { test, expect } from '@playwright/test';
import {
  launchElectronApp,
  closeElectronApp,
  navigateToSettings,
  navigateToTab,
  createTestEntity,
  getEntityCount,
  waitForSuccessMessage,
  waitForErrorMessage,
  privacyHelpers,
  generateUniqueContact,
} from '../helpers/settings-helpers';

test.describe('Settings - Privacy - Delete All Data', () => {
  test('should delete all data successfully', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Step 1: Create some test data
      const contact1 = generateUniqueContact();
      const contact2 = generateUniqueContact();

      await createTestEntity(page, 'Contact', contact1);
      await createTestEntity(page, 'Contact', contact2);

      // Verify data created
      const initialCount = await getEntityCount(page, 'Contact');
      expect(initialCount).toBeGreaterThanOrEqual(2);

      // Step 2: Navigate to Settings → Privacy
      await navigateToSettings(page);
      await navigateToTab(page, 'privacy');

      // Verify Privacy panel loaded
      await expect(page.locator('[data-testid="privacy-panel"]')).toBeVisible();

      // Step 3: Find Delete All Data button
      const deleteButton = page.locator(
        '[data-testid="delete-all-data-button"]'
      );
      await expect(deleteButton).toBeVisible();

      // Step 4: Click Delete All Data
      await privacyHelpers.clickDeleteAllData(page);

      // Step 5: Handle confirmation dialog
      await expect(
        page.locator('[data-testid="confirm-dialog"]')
      ).toBeVisible();

      // Confirm deletion
      await privacyHelpers.confirmDelete(page);

      // Step 6: Wait for success message
      const successMessage = await waitForSuccessMessage(page, 'deleted');
      expect(successMessage).toBeTruthy();

      // Step 7: Verify all data actually deleted
      const finalCount = await getEntityCount(page);
      expect(finalCount).toBe(0);

      // Step 8: Verify app is still functional (Settings page still visible)
      await expect(page.locator('[data-testid="settings-page"]')).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should cancel delete operation', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Create test data
      const contact = generateUniqueContact();
      await createTestEntity(page, 'Contact', contact);

      const initialCount = await getEntityCount(page);
      expect(initialCount).toBeGreaterThan(0);

      // Navigate to Privacy settings
      await navigateToSettings(page);
      await navigateToTab(page, 'privacy');

      // Click Delete All Data
      await privacyHelpers.clickDeleteAllData(page);

      // Wait for confirmation dialog
      await expect(
        page.locator('[data-testid="confirm-dialog"]')
      ).toBeVisible();

      // Cancel deletion
      await privacyHelpers.cancelDelete(page);

      // Verify dialog closed
      await expect(
        page.locator('[data-testid="confirm-dialog"]')
      ).not.toBeVisible();

      // Verify data NOT deleted
      const finalCount = await getEntityCount(page);
      expect(finalCount).toBe(initialCount);
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should show error if database service unavailable', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock database service failure
      await page.evaluate(() => {
        const originalInvoke = (window as any).kg.invoke;
        (window as any).kg.invoke = async (channel: string, params: any) => {
          if (channel === 'data:deleteAll') {
            return {
              success: false,
              error: 'Database service not available',
            };
          }
          return originalInvoke(channel, params);
        };
      });

      // Navigate to Privacy settings
      await navigateToSettings(page);
      await navigateToTab(page, 'privacy');

      // Click Delete All Data
      await privacyHelpers.clickDeleteAllData(page);

      // Confirm deletion
      await expect(
        page.locator('[data-testid="confirm-dialog"]')
      ).toBeVisible();
      await privacyHelpers.confirmDelete(page);

      // Wait for error message
      const errorMessage = await waitForErrorMessage(page, 'not available');
      expect(errorMessage).toBeTruthy();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should handle multiple delete attempts gracefully', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Create test data
      const contact = generateUniqueContact();
      await createTestEntity(page, 'Contact', contact);

      // Navigate to Privacy settings
      await navigateToSettings(page);
      await navigateToTab(page, 'privacy');

      // First deletion
      await privacyHelpers.clickDeleteAllData(page);
      await privacyHelpers.confirmDelete(page);
      await waitForSuccessMessage(page);

      // Verify data deleted
      const count = await getEntityCount(page);
      expect(count).toBe(0);

      // Second deletion attempt (no data to delete)
      await privacyHelpers.clickDeleteAllData(page);
      await privacyHelpers.confirmDelete(page);

      // Should still show success (idempotent operation)
      await waitForSuccessMessage(page);
    } finally {
      await closeElectronApp(app);
    }
  });
});
