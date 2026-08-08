/**
 * Settings — AI Mode Switch (Layer 1+2)
 *
 * Verifies end-to-end that the user can pick a mode (local / cloud / ollama),
 * that only the active section is editable, and that the mode persists across
 * page navigation. Cloud switch must show a confirmation dialog when consent
 * has not yet been granted.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage, SidebarPage } from '../pages';

const PANEL = 'ai-providers-panel';

test.describe('Settings — AI Mode Switch @regression @settings @ai', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('aiProviders');
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('renders mode selector with three options and Local active by default', async ({
    mainWindow,
  }) => {
    const selector = mainWindow.locator(
      `[data-testid="${PANEL}-mode-selector"]`
    );
    await expect(selector).toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-mode-option-local"]`)
    ).toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-mode-option-cloud"]`)
    ).toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-mode-option-ollama"]`)
    ).toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'true');
  });

  test('switching to Ollama flips active section and persists the choice', async ({
    mainWindow,
  }) => {
    await mainWindow
      .locator(`[data-testid="${PANEL}-mode-option-ollama"]`)
      .click();

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'true');
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'false');

    // Persistence step 1: navigate away and back — forces a remount that
    // re-reads the mode from the backend.
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await settingsPage.navigate();
    await settingsPage.clickTab('aiProviders');

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'true');

    // Persistence step 2: reload the renderer entirely. The Electron main
    // process and SQLite survive the reload, so this proves the mode is
    // stored in the database, not merely in renderer state.
    await mainWindow.reload();
    await settingsPage.navigate();
    await settingsPage.clickTab('aiProviders');

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'true');
  });

  test('switching to Cloud shows confirmation dialog when consent missing', async ({
    mainWindow,
  }) => {
    await mainWindow
      .locator(`[data-testid="${PANEL}-mode-option-cloud"]`)
      .click();

    // Confirmation dialog visible
    const confirmBtn = mainWindow.locator(
      `[data-testid="${PANEL}-cloud-confirm-confirm"]`
    );
    await expect(confirmBtn).toBeVisible();

    // Cancel — section does NOT flip
    await mainWindow
      .locator(`[data-testid="${PANEL}-cloud-confirm-cancel"]`)
      .click();

    // After cancel, the previously-active section (local or ollama) remains
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-cloud"]`)
    ).toHaveAttribute('data-active', 'false');
  });

  test('confirming Cloud consent activates Cloud section', async ({
    mainWindow,
  }) => {
    await mainWindow
      .locator(`[data-testid="${PANEL}-mode-option-cloud"]`)
      .click();

    await mainWindow
      .locator(`[data-testid="${PANEL}-cloud-confirm-confirm"]`)
      .click();

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-cloud"]`)
    ).toHaveAttribute('data-active', 'true');
    // Scope notice visible in active Cloud section
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-cloud-scope-notice"]`)
    ).toBeVisible();
  });

  test('inactive section click expands it read-only', async ({
    mainWindow,
  }) => {
    // Start in Local mode (default). Click Cloud section header to expand.
    const cloudSection = mainWindow.locator(
      `[data-testid="${PANEL}-section-cloud"]`
    );
    // Scope notice should not be visible yet (collapsed)
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-cloud-scope-notice"]`)
    ).toHaveCount(0);

    await cloudSection.locator('.cursor-pointer').first().click();

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-cloud-scope-notice"]`)
    ).toBeVisible();
    // Section remains marked as inactive
    await expect(cloudSection).toHaveAttribute('data-active', 'false');
  });
});
