/**
 * Component Screenshot Visual Regression Tests
 * Captures baseline screenshots for key UI components.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SettingsPage, SidebarPage } from '../pages';

test.describe.skip('Component Screenshots @regression @visual', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should match screenshot for sidebar expanded', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    // Ensure sidebar is expanded
    const isExpanded = await sidebar.isExpanded();
    if (!isExpanded) {
      await sidebar.toggle();
    }

    await mainWindow.waitForTimeout(500);

    const sidebarElement = mainWindow.locator(
      '[data-testid="sidebar-expanded"]'
    );
    await expect(sidebarElement).toBeVisible();

    await expect(sidebarElement).toHaveScreenshot('sidebar-expanded.png', {
      maxDiffPixelRatio: 0.02,
      timeout: 15_000,
    });
  });

  test('should match screenshot for sidebar collapsed', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    // Ensure sidebar is collapsed
    const isExpanded = await sidebar.isExpanded();
    if (isExpanded) {
      await sidebar.toggle();
    }

    await mainWindow.waitForTimeout(500);

    const sidebarElement = mainWindow.locator(
      '[data-testid="sidebar-collapsed"]'
    );
    await expect(sidebarElement).toBeVisible();

    await expect(sidebarElement).toHaveScreenshot('sidebar-collapsed.png', {
      maxDiffPixelRatio: 0.02,
      timeout: 15_000,
    });

    // Restore expanded state for other tests
    await sidebar.toggle();
  });

  test('should match screenshot for contact creation modal', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // The create button is always rendered on the contacts page — assert it
    // with an auto-waiting expect instead of a zero-wait isVisible() snapshot
    // that silently skipped the whole test on a slow render.
    await expect(contactsPage.createButton).toBeVisible();
    await contactsPage.clickCreateContact();

    // Wait for modal animation to complete
    await mainWindow.waitForTimeout(500);

    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    await expect(dialog).toHaveScreenshot('contact-creation-modal.png', {
      maxDiffPixelRatio: 0.02,
      timeout: 15_000,
    });

    // Clean up
    await mainWindow.keyboard.press('Escape');
  });

  test.skip('should match screenshot for settings tabs', async ({ mainWindow }) => {
    // TODO: This test is flaky — SettingsPage navigation doesn't consistently reach
    // the tabs container. The test needs investigation into the navigation flow.
    // Other visual regression tests (sidebar, contact modal) are stable.
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // Wait for tabs to render
    await mainWindow.waitForTimeout(1000);

    // Capture the settings tabs area
    const tabBar = mainWindow.locator(
      '[data-testid="page-settings-tabs-container"]'
    );
    await expect(tabBar).toBeVisible({ timeout: 15_000 });
    await expect(tabBar).toHaveScreenshot('settings-tabs.png', {
      maxDiffPixelRatio: 0.02,
      timeout: 15_000,
    });
  });
});
