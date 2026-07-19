/**
 * Profile settings tab — multi-email + region preference.
 *
 * Verifies that the Profile panel:
 *   1. Adds emails to the User entity via has_email relations and
 *      surfaces them on reload.
 *   2. Persists the country / region preference and applies it on
 *      reload.
 *   3. Promotes a new primary, demoting the old one.
 *   4. Removes an email cleanly.
 *
 * Persistence is verified by reloading the renderer with
 * `mainWindow.reload()`. The Electron main process and SQLite database
 * stay alive across the reload, so anything that survives the reload
 * is genuinely persisted in the DB rather than just in renderer state.
 *
 * @tags @regression @settings @profile
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import type { Page, Locator } from '@playwright/test';
import { SettingsPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

const PANEL = '[data-testid="user-profile-panel"]';

/**
 * Locate the email row that owns an Input with the given value.
 * Email addresses live inside <input value="...">, not as visible
 * text, so `filter({ hasText: ... })` would never match them. We
 * resolve the input by its value, then climb to the row container.
 */
function rowByAddress(window: Page, address: string): Locator {
  return window.locator(
    `${PANEL} [data-testid^="user-profile-panel-emails-row-"]:has(input[value="${address}"])`
  );
}

async function addEmailViaUI(window: Page, address: string): Promise<void> {
  const addInput = window.locator(
    `${PANEL} [data-testid="user-profile-panel-emails-add-input"]`
  );
  const addButton = window.locator(
    `${PANEL} [data-testid="user-profile-panel-emails-add-button"]`
  );
  await addInput.fill(address);
  await addButton.click();
  // The hook clears the input AFTER refreshEmails resolves and the
  // new row is in state, so once the input is empty the row must be
  // in the DOM.
  await expect(addInput).toHaveValue('', { timeout: 5000 });
  await expect(rowByAddress(window, address)).toBeVisible({ timeout: 5000 });
}

async function reopenProfileTab(window: Page): Promise<void> {
  await window.reload();
  const settings = new SettingsPage(window);
  await settings.navigate();
  await settings.clickTab('profile');
  // The hook fetches in parallel from three IPCs on mount; wait for
  // the panel to fully settle before any assertion that depends on
  // the loaded state.
  await expect(
    window.locator(`${PANEL} [data-testid="user-profile-panel-emails-section"]`)
  ).toBeVisible({ timeout: 10000 });
}

test.describe('Profile settings — multi-email + region @regression @settings', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('adds an email and persists it across a renderer reload', async ({
    mainWindow,
  }) => {
    const settings = new SettingsPage(mainWindow);
    await settings.navigate();
    await settings.clickTab('profile');

    const newAddress = `e2e-${Date.now()}@example.com`;
    await addEmailViaUI(mainWindow, newAddress);

    await reopenProfileTab(mainWindow);

    await expect(rowByAddress(mainWindow, newAddress)).toBeVisible({
      timeout: 10000,
    });
  });

  test('persists the country / region preference across a renderer reload', async ({
    mainWindow,
  }) => {
    const settings = new SettingsPage(mainWindow);
    await settings.navigate();
    await settings.clickTab('profile');

    const select = mainWindow.locator(
      `${PANEL} [data-testid="user-profile-panel-region-select"]`
    );

    // Initial value is "" (system default). Pick a non-system country
    // so the change is detectable across the reload.
    await expect(select).toHaveValue('');
    await select.selectOption('CH');
    await expect(select).toHaveValue('CH');

    await reopenProfileTab(mainWindow);

    const reloadedSelect = mainWindow.locator(
      `${PANEL} [data-testid="user-profile-panel-region-select"]`
    );
    await expect(reloadedSelect).toHaveValue('CH', { timeout: 10000 });
  });

  test('promotes a non-primary email to primary and persists it', async ({
    mainWindow,
  }) => {
    const settings = new SettingsPage(mainWindow);
    await settings.navigate();
    await settings.clickTab('profile');

    const ts = Date.now();
    const first = `primary-${ts}@example.com`;
    const second = `secondary-${ts}@example.com`;

    await addEmailViaUI(mainWindow, first);
    await addEmailViaUI(mainWindow, second);

    // Click the star button on the second row to promote it.
    const secondRow = rowByAddress(mainWindow, second);
    const secondPrimary = secondRow.locator(
      'button[data-testid^="user-profile-panel-emails-primary-"]'
    );
    await secondPrimary.click();

    // Same row's primary button is now disabled (it IS primary).
    // Allow generous time: click triggers update IPC + refresh IPC,
    // both synchronous in main but the renderer's setSaving cycle plus
    // React's reconciliation can take longer than the default expect
    // timeout on slower CI runners.
    await expect(secondPrimary).toBeDisabled({ timeout: 10000 });

    await reopenProfileTab(mainWindow);

    // After reload, the second row's primary button is still disabled
    // (it is still primary) — i.e. demotion of the old primary
    // persisted in the DB.
    const reloadedSecondRow = rowByAddress(mainWindow, second);
    await expect(reloadedSecondRow).toBeVisible({ timeout: 10000 });
    await expect(
      reloadedSecondRow.locator(
        'button[data-testid^="user-profile-panel-emails-primary-"]'
      )
    ).toBeDisabled();

    // And the first row's primary button is re-enabled (no longer
    // primary, can be promoted again).
    const firstRow = rowByAddress(mainWindow, first);
    await expect(
      firstRow.locator(
        'button[data-testid^="user-profile-panel-emails-primary-"]'
      )
    ).not.toBeDisabled();
  });

  test('removes an email and the deletion persists', async ({ mainWindow }) => {
    const settings = new SettingsPage(mainWindow);
    await settings.navigate();
    await settings.clickTab('profile');

    const target = `delete-${Date.now()}@example.com`;
    await addEmailViaUI(mainWindow, target);

    const row = rowByAddress(mainWindow, target);

    await row
      .locator('button[data-testid^="user-profile-panel-emails-remove-"]')
      .click();
    await expect(row).toHaveCount(0, { timeout: 5000 });

    await reopenProfileTab(mainWindow);

    await expect(rowByAddress(mainWindow, target)).toHaveCount(0, {
      timeout: 10000,
    });
  });

  test('rejects an invalid address and does not persist anything', async ({
    mainWindow,
  }) => {
    const settings = new SettingsPage(mainWindow);
    await settings.navigate();
    await settings.clickTab('profile');

    const addInput = mainWindow.locator(
      `${PANEL} [data-testid="user-profile-panel-emails-add-input"]`
    );
    const addButton = mainWindow.locator(
      `${PANEL} [data-testid="user-profile-panel-emails-add-button"]`
    );

    await addInput.fill('not-an-email');
    await addButton.click();

    // Inline error appears, the value is still in the input.
    await expect(
      mainWindow.locator(
        `${PANEL} [data-testid="user-profile-panel-emails-add-error"]`
      )
    ).toBeVisible({ timeout: 3000 });
    await expect(addInput).toHaveValue('not-an-email');

    // No row was created.
    const allRows = mainWindow.locator(
      `${PANEL} [data-testid^="user-profile-panel-emails-row-"]`
    );
    const rowsBefore = await allRows.count();

    await reopenProfileTab(mainWindow);

    const rowsAfter = await mainWindow
      .locator(`${PANEL} [data-testid^="user-profile-panel-emails-row-"]`)
      .count();
    expect(rowsAfter).toBe(rowsBefore);
  });
});
