/**
 * Smoke Test: Sidebar Navigation
 * Verifies all main routes are reachable via the sidebar.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';
import { SIDEBAR_ROUTES } from '../helpers';

test.describe('Navigation @smoke', () => {
  test('should navigate to all sidebar routes', async ({
    mainWindow,
    consoleMonitor,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    for (const route of SIDEBAR_ROUTES) {
      await sidebar.navigateTo(route);

      // Verify URL changed
      const url = mainWindow.url();
      expect(url).toContain(`#/${route}`);

      // Verify some content rendered (not blank page)
      const root = mainWindow.locator('#root');
      await expect(root).not.toBeEmpty();
    }

    // No console errors during navigation
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
  });

  test('sidebar toggle should work', async ({ mainWindow }) => {
    const sidebar = new SidebarPage(mainWindow);

    const wasExpanded = await sidebar.isExpanded();
    await sidebar.toggle();

    if (wasExpanded) {
      await expect(sidebar.collapsed).toBeVisible();
    } else {
      await expect(sidebar.expanded).toBeVisible();
    }

    // Toggle back
    await sidebar.toggle();
  });
});
