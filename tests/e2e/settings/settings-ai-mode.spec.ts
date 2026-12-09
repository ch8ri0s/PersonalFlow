/**
 * Settings — AI Providers tab offers local AI (Ollama) only (Story 91.3).
 *
 * Generation runs only on the user's own Ollama (AD-29). The tab shows one
 * Ollama card: no Local SLM / cloud mode choice, no bundled-model download,
 * no cloud provider, consent, migration banner or usage card. The AI tab
 * keeps the deduplication stats and shows no hardware recommendation or
 * bundled-model card.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';

const PANEL = 'ai-providers-panel';

test.describe('Settings — local AI only @regression @settings @ai', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('AI Providers shows one Ollama card and nothing else', async ({
    mainWindow,
  }) => {
    await settingsPage.clickTab('aiProviders');

    await expect(
      mainWindow.locator(`[data-testid="${PANEL}-ollama-card"]`)
    ).toBeVisible();

    for (const id of [
      'mode-selector',
      'mode-option-local',
      'mode-option-cloud',
      'section-local',
      'section-cloud',
      'redownload-btn',
      'download-progress',
      'cloud-provider-select',
      'usage',
      'migration-banner',
    ]) {
      await expect(
        mainWindow.locator(`[data-testid="${PANEL}-${id}"]`)
      ).toHaveCount(0);
    }
  });

  test('AI tab shows no hardware recommendation or bundled model', async ({
    mainWindow,
  }) => {
    await settingsPage.clickTab('ai');

    await expect(
      mainWindow.locator('[data-testid="hardware-run-button"]')
    ).toHaveCount(0);
    await expect(
      mainWindow.locator('[data-testid="hardware-verdict-badge"]')
    ).toHaveCount(0);
    await expect(
      mainWindow.locator('[data-testid="ai-settings-panel-model-card"]')
    ).toHaveCount(0);
  });
});
