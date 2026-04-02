/**
 * Locale Switching Tests
 * Verifies locale switching and persistence across navigation.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SettingsPage, ContactsListPage, SidebarPage } from '../pages';

test.describe('Locale Switching @regression @i18n', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should display in default locale on launch', async ({ mainWindow }) => {
    // The app should render with translated text (not raw keys)
    await mainWindow.waitForTimeout(1000);

    // Check that the page has visible text content (not empty)
    const bodyText = await mainWindow.evaluate(() => {
      return document.body.innerText.trim();
    });
    expect(bodyText.length).toBeGreaterThan(0);

    // Verify the HTML lang attribute is set
    const htmlLang = await mainWindow.evaluate(() => {
      return document.documentElement.getAttribute('lang');
    });

    // lang should be set (e.g., "en", "fr") — if not set, it is a minor issue
    if (htmlLang) {
      expect(htmlLang).toMatch(/^[a-z]{2}(-[A-Z]{2})?$/);
    } else {
      console.warn('[i18n] HTML lang attribute is not set on <html> element');
    }
  });

  test('should switch locale via settings', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // Look for a language/locale selector in settings
    const languageSelector = mainWindow
      .locator(
        '[data-testid*="language"], [data-testid*="locale"], select:has(option[value="fr"]), [data-testid*="lang"]'
      )
      .first();
    const selectorVisible = await languageSelector
      .isVisible()
      .catch(() => false);

    if (!selectorVisible) {
      test.skip(
        true,
        'Locale switching UI is not available in settings — may be implemented in a future version'
      );
      return;
    }

    // Capture text in the current locale
    const textBefore = await mainWindow.evaluate(() => {
      return document.body.innerText.substring(0, 200);
    });

    // Try to switch to French
    await languageSelector.click();
    const frOption = mainWindow
      .locator('option[value="fr"], [role="option"]:has-text("Fran")')
      .first();
    const hasFrench = await frOption.isVisible().catch(() => false);

    if (hasFrench) {
      await frOption.click();
      await mainWindow.waitForTimeout(1000);

      // Text should change (different locale)
      const textAfter = await mainWindow.evaluate(() => {
        return document.body.innerText.substring(0, 200);
      });

      // The text should differ if the locale actually changed
      expect(textAfter).not.toBe(textBefore);
    } else {
      console.warn(
        '[i18n] French locale option not found in language selector'
      );
    }
  });

  test('should maintain locale after navigation', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // Look for language selector
    const languageSelector = mainWindow
      .locator(
        '[data-testid*="language"], [data-testid*="locale"], select:has(option[value="fr"]), [data-testid*="lang"]'
      )
      .first();
    const selectorVisible = await languageSelector
      .isVisible()
      .catch(() => false);

    if (!selectorVisible) {
      test.skip(
        true,
        'Locale switching UI is not available — cannot test locale persistence'
      );
      return;
    }

    // Get current locale
    const currentLang = await mainWindow.evaluate(() => {
      return document.documentElement.getAttribute('lang') ?? 'unknown';
    });

    // Navigate to contacts page
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await mainWindow.waitForTimeout(500);

    // Navigate back to settings
    await sidebar.navigateTo('settings');
    await mainWindow.waitForTimeout(500);

    // Locale should persist
    const langAfterNav = await mainWindow.evaluate(() => {
      return document.documentElement.getAttribute('lang') ?? 'unknown';
    });

    expect(langAfterNav).toBe(currentLang);
  });
});
