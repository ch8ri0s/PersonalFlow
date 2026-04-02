/**
 * Component Screenshot Visual Regression Tests
 * Captures baseline screenshots for key UI components.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SettingsPage, SidebarPage } from '../pages';

test.describe('Component Screenshots @regression @visual', () => {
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
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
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
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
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

    const createButtonVisible = await contactsPage.createButton
      .isVisible()
      .catch(() => false);

    if (!createButtonVisible) {
      test.skip(true, 'Create button not available for modal screenshot');
      return;
    }

    await contactsPage.clickCreateContact();

    // Wait for modal animation to complete
    await mainWindow.waitForTimeout(500);

    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    await expect(dialog).toHaveScreenshot('contact-creation-modal.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });

    // Clean up
    await mainWindow.keyboard.press('Escape');
  });

  test('should match screenshot for settings tabs', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // Capture the settings tab bar area
    const tabBar = mainWindow
      .locator('[role="tablist"], [data-testid*="settings-tab"]')
      .first();
    const tabBarVisible = await tabBar.isVisible().catch(() => false);

    if (tabBarVisible) {
      await expect(tabBar).toHaveScreenshot('settings-tabs.png', {
        maxDiffPixelRatio: 0.01,
        timeout: 10_000,
      });
    } else {
      // Fall back to capturing the entire settings page
      await expect(mainWindow).toHaveScreenshot('settings-full.png', {
        maxDiffPixelRatio: 0.01,
        timeout: 10_000,
      });
    }
  });
});
