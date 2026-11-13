/**
 * Settings General Tab Tests
 * Verifies the general settings panel content and behavior.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage, SidebarPage } from '../pages';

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

  test('auto-update toggle persists across a renderer reload', async ({
    mainWindow,
  }) => {
    // GeneralSettingsPanel.tsx renders the auto-update Switch with this
    // exact testid; the setting is persisted via settingsClient.update
    // (useSettings.updateSetting → 'app.autoUpdate').
    const toggle = mainWindow.locator(
      '[data-testid="general-settings-panel-auto-update-switch"]'
    );
    await expect(toggle).toBeVisible();

    const initialChecked = await toggle.getAttribute('aria-checked');
    const flippedChecked = initialChecked === 'true' ? 'false' : 'true';

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', flippedChecked);

    // updateSetting flips the UI optimistically and saves via IPC in the
    // background; the success toast is the observable signal that the
    // write reached the settings service before we tear the renderer down.
    await expect(mainWindow.getByText('Settings saved').first()).toBeVisible({
      timeout: 5000,
    });

    // Persistence = database: the Electron main process and SQLite survive
    // a renderer reload, so a state that survives reload is genuinely
    // stored, not just React state.
    await mainWindow.reload();
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('general');
    await expect(toggle).toHaveAttribute('aria-checked', flippedChecked);

    // Restore the original value so the suite leaves settings untouched.
    await toggle.click();
    await expect(toggle).toHaveAttribute(
      'aria-checked',
      initialChecked ?? 'true'
    );
  });

  // Story 87.11: the switch is bound to the nav rail slice; with it off a
  // pointer resting on the rail never expands it.
  test('turning off "Expand sidebar on hover" stops the rail expanding on rest', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    const toggle = mainWindow.locator(
      '[data-testid="general-settings-panel-expand-on-hover-switch"]'
    );
    /** Rest the pointer on the middle of the rail, measured now. */
    const restOnRail = async () => {
      const rail = await sidebar.root.boundingBox();
      expect(rail).not.toBeNull();
      await mainWindow.mouse.move(
        rail!.x + rail!.width / 2,
        rail!.y + rail!.height / 2
      );
    };

    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await sidebar.unpin();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(
      await mainWindow.evaluate(() =>
        localStorage.getItem('personalflow:sidebarExpandOnHover')
      )
    ).toBe('false');

    // A rest well past the 150ms enter delay leaves the rail at its width.
    await restOnRail();
    await mainWindow.waitForTimeout(500);
    await expect(sidebar.root).toHaveAttribute('data-state', 'rail');
    await sidebar.waitForWidth('rail');

    // The pin still works with the setting off.
    await sidebar.pin();
    await sidebar.unpin();

    // Turning it back on restores hover-expand on a freshly measured rail.
    await sidebar.movePointerAway();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await restOnRail();
    await expect(sidebar.root).toHaveAttribute('data-state', 'hover-expanded');
    await sidebar.waitForWidth('hover-expanded');
    await sidebar.movePointerAway();
    await expect(sidebar.root).toHaveAttribute('data-state', 'rail');
    await sidebar.waitForWidth('rail');
  });
});
