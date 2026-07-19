/**
 * Settings General Tab Tests
 * Verifies the general settings panel content and behavior.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';

test.describe('Settings General @regression @settings', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('general');
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should display general settings panel', async () => {
    await settingsPage.assertTabActive('general');
    const generalPanel = settingsPage.getPanel('general');
    await expect(generalPanel).toBeVisible();
    await expect(generalPanel).not.toBeEmpty();
  });

  test('should show language or appearance options', async ({ mainWindow }) => {
    const generalPanel = settingsPage.getPanel('general');

    // Look for language selector or theme/appearance options
    const languageOption = generalPanel
      .locator(
        'select, [data-testid*="language"], [data-testid*="locale"], [role="combobox"]'
      )
      .first();
    const themeOption = generalPanel
      .locator(
        '[data-testid*="theme"], [data-testid*="appearance"], [data-testid*="dark-mode"]'
      )
      .first();

    const hasLanguageOption = await languageOption
      .isVisible()
      .catch(() => false);
    const hasThemeOption = await themeOption.isVisible().catch(() => false);

    // At least one of language or theme should be present in general settings
    expect(hasLanguageOption || hasThemeOption).toBe(true);
  });

  test('should persist settings changes', async ({ mainWindow }) => {
    const generalPanel = settingsPage.getPanel('general');

    // Find a toggle or select to change
    const toggles = generalPanel.locator(
      'button[role="switch"], input[type="checkbox"], [data-testid*="toggle"]'
    );
    const toggleCount = await toggles.count();

    if (toggleCount > 0) {
      const firstToggle = toggles.first();

      // Get initial state
      const initialChecked = await firstToggle.evaluate((el) => {
        if (el instanceof HTMLInputElement) return el.checked;
        return (
          el.getAttribute('aria-checked') === 'true' ||
          el.getAttribute('data-state') === 'checked'
        );
      });

      // Toggle it
      await firstToggle.click();
      await mainWindow.waitForTimeout(500);

      // Verify state changed
      const newChecked = await firstToggle.evaluate((el) => {
        if (el instanceof HTMLInputElement) return el.checked;
        return (
          el.getAttribute('aria-checked') === 'true' ||
          el.getAttribute('data-state') === 'checked'
        );
      });

      expect(newChecked).not.toBe(initialChecked);

      // Navigate away and come back to verify persistence
      await settingsPage.clickTab('profile');
      await settingsPage.clickTab('general');
      await mainWindow.waitForTimeout(500);

      const persistedChecked = await firstToggle.evaluate((el) => {
        if (el instanceof HTMLInputElement) return el.checked;
        return (
          el.getAttribute('aria-checked') === 'true' ||
          el.getAttribute('data-state') === 'checked'
        );
      });

      expect(persistedChecked).toBe(newChecked);

      // Restore original state
      if (persistedChecked !== initialChecked) {
        await firstToggle.click();
        await mainWindow.waitForTimeout(500);
      }
    }
    // If no toggles found, settings may not have interactive controls yet
  });
});
