/**
 * Sidebar Navigation Tests
 * Verifies sidebar toggle, active-route highlighting, and navigation.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';
import { SIDEBAR_ROUTES } from '../helpers';

test.describe('Sidebar Navigation @regression @navigation', () => {
  let sidebar: SidebarPage;

  test.beforeEach(async ({ mainWindow }) => {
    sidebar = new SidebarPage(mainWindow);
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should toggle between expanded and collapsed', async () => {
    const wasExpanded = await sidebar.isExpanded();
    await sidebar.toggle();

    if (wasExpanded) {
      await expect(sidebar.collapsed).toBeVisible();
    } else {
      await expect(sidebar.expanded).toBeVisible();
    }

    // Toggle back to original state
    await sidebar.toggle();

    if (wasExpanded) {
      await expect(sidebar.expanded).toBeVisible();
    } else {
      await expect(sidebar.collapsed).toBeVisible();
    }
  });

  test('should highlight active route', async ({ mainWindow }) => {
    // Navigate to contacts
    await sidebar.navigateTo('contacts');
    const url = mainWindow.url();
    expect(url).toContain('#/contacts');

    // Active nav links get the action-primary background class
    // (NavComponents.tsx isActive branch: `bg-[var(--action-primary)]`);
    // there is no aria-current or data-active marker. Assert the class
    // directly on the active link and its absence on an inactive one.
    const activeLink = sidebar.getNavLink('contacts');
    await expect(activeLink).toHaveClass(/bg-\[var\(--action-primary\)\]/);

    const inactiveLink = sidebar.getNavLink('companies');
    await expect(inactiveLink).not.toHaveClass(
      /bg-\[var\(--action-primary\)\]/
    );
  });

  test('should navigate to each route via sidebar links', async ({
    mainWindow,
  }) => {
    for (const route of SIDEBAR_ROUTES) {
      await sidebar.navigateTo(route);
      const url = mainWindow.url();
      expect(url).toContain(`#/${route}`);

      // Content should have rendered
      const root = mainWindow.locator('#root');
      await expect(root).not.toBeEmpty();
    }
  });

  test('should preserve sidebar state after navigation', async () => {
    // Ensure expanded
    const wasExpanded = await sidebar.isExpanded();
    if (!wasExpanded) {
      await sidebar.toggle();
    }
    await expect(sidebar.expanded).toBeVisible();

    // Navigate to multiple routes
    await sidebar.navigateTo('contacts');
    await expect(sidebar.expanded).toBeVisible();

    await sidebar.navigateTo('companies');
    await expect(sidebar.expanded).toBeVisible();

    await sidebar.navigateTo('settings');
    await expect(sidebar.expanded).toBeVisible();

    // Now collapse and verify it stays collapsed
    await sidebar.toggle();
    await expect(sidebar.collapsed).toBeVisible();

    await sidebar.navigateTo('contacts');
    await expect(sidebar.collapsed).toBeVisible();

    // Restore expanded state
    await sidebar.toggle();
  });
});
