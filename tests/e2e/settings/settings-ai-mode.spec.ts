/**
 * Settings — Local AI (tab id `aiProviders`, Stories 91.3 / 91.10).
 *
 * Generation runs only on the user's own Ollama (AD-29). The tab shows one
 * local AI section: the status in one sentence and, unless the machine
 * cannot run local AI (`os_unsupported` / `below_memory_floor`, which show
 * only the statement), the model in use, the model picker and the setup
 * link. No old Ollama card, Local SLM / cloud mode choice, bundled-model
 * download, cloud provider, consent, migration banner or usage card. The AI
 * tab keeps the deduplication stats and shows no hardware recommendation or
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

  test('Local AI shows the status section and no old card', async ({
    mainWindow,
  }) => {
    await settingsPage.clickTab('aiProviders');

    const section = mainWindow.locator(`[data-testid="${PANEL}-local-ai"]`);
    await expect(section).toBeVisible();
    const status = mainWindow.locator(`[data-testid="${PANEL}-status"]`);
    await expect(status).not.toBeEmpty();

    // The CI machine decides the state: statement states show nothing else.
    const state = await section.getAttribute('data-state');
    const statement =
      state === 'os_unsupported' || state === 'below_memory_floor';
    const rest = [
      `[data-testid="${PANEL}-model-in-use"]`,
      `[data-testid="${PANEL}-model-picker"]`,
      `[data-testid="${PANEL}-open-local-ai-guide"]`,
    ];
    for (const selector of rest) {
      if (statement) {
        await expect(mainWindow.locator(selector)).toHaveCount(0);
      } else {
        await expect(mainWindow.locator(selector)).toBeVisible();
      }
    }

    for (const id of [
      'ollama-card',
      'ollama-refresh',
      'ollama-help-link',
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
