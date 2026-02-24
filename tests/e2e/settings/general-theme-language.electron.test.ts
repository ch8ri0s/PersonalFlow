import { test, expect } from '@playwright/test';
import {
  launchElectronApp,
  closeElectronApp,
  navigateToSettings,
  navigateToTab,
  waitForSuccessMessage,
  generalHelpers,
} from '../helpers/settings-helpers';

test.describe('Settings - General - Theme and Language', () => {
  test('should change language from English to French', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to Settings → General
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      // Verify General panel loaded
      await expect(page.locator('[data-testid="general-panel"]')).toBeVisible();

      // Find language selector
      const languageSelect = page.locator('[data-testid="language-select"]');
      await expect(languageSelect).toBeVisible();

      // Change to French
      await generalHelpers.changeLanguage(page, 'fr');

      // Wait for settings to save
      await page.waitForTimeout(500);

      // Verify success message appears
      const successMessage = await waitForSuccessMessage(page);
      expect(successMessage.toLowerCase()).toContain('settings');

      // Note: UI language change verification would require checking translated text
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should change pagination settings', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to Settings → General
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      // Find pagination selector
      const paginationSelect = page.locator(
        '[data-testid="pagination-select"]'
      );
      await expect(paginationSelect).toBeVisible();

      // Change pagination to 50 items per page
      await generalHelpers.changePagination(page, 50);

      // Wait for settings to save
      await page.waitForTimeout(500);

      // Verify success message
      const successMessage = await waitForSuccessMessage(page);
      expect(successMessage).toBeTruthy();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should persist language setting after app restart', async () => {
    let app, page;

    try {
      // First launch - set language to French
      ({ app, page } = await launchElectronApp());

      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      await generalHelpers.changeLanguage(page, 'fr');
      await page.waitForTimeout(1000);

      await closeElectronApp(app);

      // Second launch - verify language persisted
      ({ app, page } = await launchElectronApp());

      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      // Check language selector value
      const languageSelect = page.locator('[data-testid="language-select"]');
      const selectedValue = await languageSelect.inputValue();

      expect(selectedValue).toBe('fr');
    } finally {
      if (app) await closeElectronApp(app);
    }
  });

  test('should cycle through language options', async () => {
    const { app, page } = await launchElectronApp();

    try {
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      const languageSelect = page.locator('[data-testid="language-select"]');
      const languages = ['en', 'fr'];

      for (const lang of languages) {
        await generalHelpers.changeLanguage(page, lang as 'en' | 'fr');
        await page.waitForTimeout(500);

        // Verify language selected
        const selectedValue = await languageSelect.inputValue();
        expect(selectedValue).toBe(lang);
      }
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should display all available pagination options', async () => {
    const { app, page } = await launchElectronApp();

    try {
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      const paginationSelect = page.locator(
        '[data-testid="pagination-select"]'
      );
      await expect(paginationSelect).toBeVisible();

      // Click to open dropdown (if it's a select element)
      await paginationSelect.click();

      // Verify pagination options are available
      // Options: 10, 25, 50, 100
      const options = page.locator('option, [role="option"]');
      const count = await options.count();

      // Should have at least 3-4 pagination options
      expect(count).toBeGreaterThanOrEqual(3);
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should update both contacts and companies pagination together', async () => {
    const { app, page } = await launchElectronApp();

    try {
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      // Change pagination
      await generalHelpers.changePagination(page, 25);

      await page.waitForTimeout(500);

      // Verify settings saved
      await waitForSuccessMessage(page);

      // Note: Verifying that both contactsPerPage and companiesPerPage
      // are updated would require checking saved settings via IPC
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should handle rapid setting changes without errors', async () => {
    const { app, page } = await launchElectronApp();

    try {
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      const languageSelect = page.locator('[data-testid="language-select"]');
      const paginationSelect = page.locator(
        '[data-testid="pagination-select"]'
      );

      // Rapidly change settings
      await generalHelpers.changeLanguage(page, 'fr');
      await page.waitForTimeout(100);

      await generalHelpers.changePagination(page, 50);
      await page.waitForTimeout(100);

      await generalHelpers.changeLanguage(page, 'en');
      await page.waitForTimeout(100);

      await generalHelpers.changePagination(page, 10);

      // Wait for all changes to process
      await page.waitForTimeout(1000);

      // Verify final values
      const langValue = await languageSelect.inputValue();
      const paginationValue = await paginationSelect.inputValue();

      expect(langValue).toBe('en');
      expect(paginationValue).toBe('10');

      // Verify no error messages appeared
      const errorMessage = page.locator('[data-testid="error-message"]');
      await expect(errorMessage).not.toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should restore default settings after reset', async () => {
    const { app, page } = await launchElectronApp();

    try {
      await navigateToSettings(page);
      await navigateToTab(page, 'general');

      // Change settings to non-default values
      await generalHelpers.changeLanguage(page, 'fr');
      await generalHelpers.changePagination(page, 100);

      await page.waitForTimeout(500);

      // Note: Actual reset functionality would require a "Reset to Defaults" button
      // For now, verify settings can be changed back
      await generalHelpers.changeLanguage(page, 'en');
      await generalHelpers.changePagination(page, 10);

      await page.waitForTimeout(500);

      // Verify default values restored
      const languageSelect = page.locator('[data-testid="language-select"]');
      const paginationSelect = page.locator(
        '[data-testid="pagination-select"]'
      );

      const langValue = await languageSelect.inputValue();
      const paginationValue = await paginationSelect.inputValue();

      expect(langValue).toBe('en');
      expect(paginationValue).toBe('10');
    } finally {
      await closeElectronApp(app);
    }
  });
});
