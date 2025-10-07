/**
 * E2E Tests for Language Settings
 * Tests language setting persistence and UI updates
 */

import { test, expect } from '@playwright/test';

test.describe('Language Settings', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to settings page
    await page.goto('/');
    await page.click('[data-testid="settings-button"]');
    await page.waitForSelector('[data-testid="settings-page"]');
  });

  test('should display current language in General settings', async ({
    page,
  }) => {
    // Click on General tab
    await page.click('text=General');

    // Check that language select is visible
    const languageSelect = page.locator('[data-testid="language-select"]');
    await expect(languageSelect).toBeVisible();

    // Should have a value (either 'en' or 'fr')
    const value = await languageSelect.inputValue();
    expect(['en', 'fr']).toContain(value);
  });

  test('should change language from English to French', async ({ page }) => {
    // Go to General settings
    await page.click('text=General');

    // Get the language select
    const languageSelect = page.locator('[data-testid="language-select"]');

    // Change to French
    await languageSelect.click();
    await page.click('text=Français');

    // Wait for settings to save
    await page.waitForSelector('text=Settings saved', { timeout: 5000 });

    // Reload the page to verify persistence
    await page.reload();
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('text=General');

    // Verify language is still French
    const value = await languageSelect.inputValue();
    expect(value).toBe('fr');
  });

  test('should change language from French to English', async ({ page }) => {
    // First set to French
    await page.click('text=General');
    const languageSelect = page.locator('[data-testid="language-select"]');
    await languageSelect.click();
    await page.click('text=Français');
    await page.waitForSelector('text=Settings saved', { timeout: 5000 });

    // Now change back to English
    await languageSelect.click();
    await page.click('text=English');
    await page.waitForSelector('text=Settings saved', { timeout: 5000 });

    // Reload and verify
    await page.reload();
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('text=General');

    const value = await languageSelect.inputValue();
    expect(value).toBe('en');
  });

  test('should persist language setting across app restarts', async ({
    page,
    context,
  }) => {
    // Change language to French
    await page.click('text=General');
    const languageSelect = page.locator('[data-testid="language-select"]');
    await languageSelect.click();
    await page.click('text=Français');
    await page.waitForSelector('text=Settings saved', { timeout: 5000 });

    // Close the page and open a new one (simulating app restart)
    await page.close();
    const newPage = await context.newPage();
    await newPage.goto('/');
    await newPage.click('[data-testid="settings-button"]');
    await newPage.waitForSelector('[data-testid="settings-page"]');
    await newPage.click('text=General');

    // Verify language is still French
    const newLanguageSelect = newPage.locator(
      '[data-testid="language-select"]'
    );
    const value = await newLanguageSelect.inputValue();
    expect(value).toBe('fr');
  });

  test('should show save confirmation message', async ({ page }) => {
    await page.click('text=General');
    const languageSelect = page.locator('[data-testid="language-select"]');

    // Change language
    await languageSelect.click();
    await page.click('text=Français');

    // Should show success message
    const successMessage = page.locator('text=Settings saved');
    await expect(successMessage).toBeVisible();

    // Message should disappear after a few seconds
    await expect(successMessage).toBeHidden({ timeout: 5000 });
  });

  test('should update UI language immediately when changed', async ({
    page,
  }) => {
    await page.click('text=General');
    const languageSelect = page.locator('[data-testid="language-select"]');

    // Change to French
    await languageSelect.click();
    await page.click('text=Français');

    // UI should update to French
    // Note: This assumes your app has French translations
    // Adjust the expected text based on your actual translations
    await expect(page.locator('text=Paramètres')).toBeVisible();
  });
});
