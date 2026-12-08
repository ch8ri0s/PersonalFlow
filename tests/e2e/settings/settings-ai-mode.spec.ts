/**
 * Settings — AI Mode Switch (Layer 1+2)
 *
 * Verifies end-to-end that the user can pick a mode, that only the active
 * section is editable, and that the mode persists across page navigation.
 *
 * Local-only release: while `CLOUD_AI_PROVIDERS_ENABLED` is false
 * (src/shared/featureFlags.ts) the Cloud mode is hidden entirely — the mode
 * selector offers Local SLM and Ollama only, and this suite asserts the cloud
 * surface is absent. The original cloud-mode specs are preserved in the
 * skipped describe block at the bottom; un-skip them when the flag is
 * re-enabled.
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

  test('renders mode selector with Local and Ollama options and Ollama active by default', async ({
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
      mainWindow.locator(`[data-testid="${PANEL}-mode-option-ollama"]`)
    ).toBeVisible();
    // AD-29: fresh installs seed ai.mode = 'ollama' (generation is Ollama-only).
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'true');
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'false');
  });

  test('cloud tier is hidden: no Cloud mode option, section, or usage card', async ({
    mainWindow,
  }) => {
    // Selector is rendered…
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-mode-selector"]`)
    ).toBeVisible();
    // …but nothing cloud exists anywhere in the panel.
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-mode-option-cloud"]`)
    ).toHaveCount(0);
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-cloud"]`)
    ).toHaveCount(0);
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-cloud-provider-select"]`)
    ).toHaveCount(0);
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-usage"]`)
    ).toHaveCount(0);
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-migration-banner"]`)
    ).toHaveCount(0);
  });

  test('switching to Local flips active section and persists the choice', async ({
    mainWindow,
  }) => {
    await mainWindow
      .locator(`[data-testid="${PANEL}-mode-option-local"]`)
      .click();

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'true');
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'false');

    // Persistence step 1: navigate away and back — forces a remount that
    // re-reads the mode from the backend.
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await settingsPage.navigate();
    await settingsPage.clickTab('aiProviders');

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'true');

    // Persistence step 2: reload the renderer entirely. The Electron main
    // process and SQLite survive the reload, so this proves the mode is
    // stored in the database, not merely in renderer state.
    await mainWindow.reload();
    await settingsPage.navigate();
    await settingsPage.clickTab('aiProviders');

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-local"]`)
    ).toHaveAttribute('data-active', 'true');
  });

  test('inactive section click expands it read-only', async ({
    mainWindow,
  }) => {
    // Fresh installs start in Ollama mode (AD-29). Click the Local section
    // header (inactive) to expand it.
    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-section-ollama"]`)
    ).toHaveAttribute('data-active', 'true');
    const localSection = mainWindow.locator(
      `[data-testid="${PANEL}-section-local"]`
    );
    // Read-only hint not visible while collapsed
    await expect(
      localSection.getByText('Switch to this mode to edit settings.')
    ).toHaveCount(0);

    await localSection.locator('.cursor-pointer').first().click();

    // Read-only hint visible, section remains marked as inactive
    await expect(
      localSection.getByText('Switch to this mode to edit settings.')
    ).toBeVisible();
    await expect(localSection).toHaveAttribute('data-active', 'false');
  });
});

/**
 * Cloud-mode specs — preserved for when `CLOUD_AI_PROVIDERS_ENABLED` is
 * re-enabled (src/shared/featureFlags.ts). Skipped, not deleted, so
 * re-enabling the cloud tier restores this coverage by removing `.skip`.
 */
test.describe
  .skip('Settings — AI Mode Switch (cloud tier, flag-gated) @settings @ai', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('aiProviders');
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
});
