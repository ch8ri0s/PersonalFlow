/**
 * Locale Switching Tests
 * Verifies locale switching and persistence across navigation.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage, SidebarPage } from '../pages';
import { assertNoRawTranslationKeys } from '../helpers/i18n-scanner';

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
    // The default route is the dashboard — its header title is rendered
    // via t('dashboard.title'), "Dashboard" in the default English locale.
    // A concrete translated string proves i18n initialized, where the old
    // "body has some text" check passed even with raw keys on screen.
    await expect(
      mainWindow.getByRole('heading', { name: 'Dashboard' })
    ).toBeVisible({ timeout: 10000 });

    // index.html pins lang="en" on <html> (the app never rewrites it), so
    // the assert is unconditional — no silent warn-and-pass branch.
    await expect(mainWindow.locator('html')).toHaveAttribute('lang', 'en');

    // No raw i18n keys (e.g. "sidebar.nav.companies") anywhere on the
    // launch screen.
    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should switch locale via settings', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    // The language selector lives in the General tab; shadcn Tabs unmount
    // inactive panels, so the tab must be active for the control to exist.
    // (The previous version skipped here because it never opened the tab,
    // so the generic [data-testid*="language"] locator never matched.)
    await settingsPage.clickTab('general');

    const languageSelect = mainWindow.locator(
      '[data-testid="general-settings-panel-language-select"]'
    );
    await expect(languageSelect).toBeVisible();
    await expect(languageSelect).toContainText('English');

    // The page title is rendered via t('settings.title') — "Settings" (en)
    // → "Paramètres" (fr). Asserting the full title flips proves the whole
    // UI actually re-rendered in the new locale, not just the select value.
    const title = mainWindow.locator(
      '[data-testid="page-settings-title-text"]'
    );
    await expect(title).toHaveText('Settings');

    // Open the shadcn Select (button[role="combobox"]) and pick Français.
    await languageSelect.click();
    await mainWindow
      .locator('[role="option"]', { hasText: 'Français' })
      .click();

    await expect(title).toHaveText('Paramètres');
    await expect(languageSelect).toContainText('Français');
  });

  test('should maintain locale after navigation', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('general');

    // Switch to French.
    const languageSelect = mainWindow.locator(
      '[data-testid="general-settings-panel-language-select"]'
    );
    await expect(languageSelect).toBeVisible();
    await languageSelect.click();
    await mainWindow
      .locator('[role="option"]', { hasText: 'Français' })
      .click();

    const title = mainWindow.locator(
      '[data-testid="page-settings-title-text"]'
    );
    await expect(title).toHaveText('Paramètres');

    // Navigate away and back — changeLanguage persists the choice to
    // localStorage ('personalflow-language'), so the French locale must
    // survive a round-trip through another page.
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await sidebar.navigateTo('settings');
    await settingsPage.assertLoaded();

    await expect(title).toHaveText('Paramètres');

    // Reload the renderer entirely: the locale must be re-derived from the
    // persisted choice on a cold i18n init, not carried in React state.
    await mainWindow.reload();
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    await expect(title).toHaveText('Paramètres');
  });
});
