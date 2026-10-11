/**
 * Routing Tests
 * Verifies hash-based routing, direct URL navigation, and history support.
 */
import { test, expect } from '../fixtures/electron-app.fixture';

test.describe('Routing @regression @navigation', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should handle hash-based routing', async ({ mainWindow }) => {
    // The app uses HashRouter. On the root route the URL may not contain a
    // visible hash fragment, so verify routing works by navigating to a route.
    await mainWindow.evaluate(() => {
      window.location.hash = '#/dashboard';
    });
    await mainWindow.waitForURL(/#\/dashboard/, { timeout: 5000 });
    expect(mainWindow.url()).toContain('#/dashboard');

    // The dashboard page itself must render — assert one of its stat
    // tiles (Dashboard.tsx), not just a non-empty #root.
    await expect(
      mainWindow.locator('[data-testid="stat-contacts"]')
    ).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to contacts via URL hash', async ({ mainWindow }) => {
    await mainWindow.evaluate(() => {
      window.location.hash = '#/contacts';
    });
    await mainWindow.waitForURL(/#\/contacts(\b|$)/, { timeout: 5000 });

    const url = mainWindow.url();
    expect(url).toContain('#/contacts');

    // Contacts page should render
    const contactsContainer = mainWindow.locator(
      '[data-testid="page-contacts"]'
    );
    await expect(contactsContainer).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to companies via URL hash', async ({ mainWindow }) => {
    await mainWindow.evaluate(() => {
      window.location.hash = '#/companies';
    });
    await mainWindow.waitForURL(/#\/companies(\b|$)/, { timeout: 5000 });

    const url = mainWindow.url();
    expect(url).toContain('#/companies');

    // Companies page should render
    const companiesContainer = mainWindow.locator(
      '[data-testid="page-companies"]'
    );
    await expect(companiesContainer).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to settings via URL hash', async ({ mainWindow }) => {
    await mainWindow.evaluate(() => {
      window.location.hash = '#/settings';
    });
    await mainWindow.waitForURL(/#\/settings(\b|$)/, { timeout: 5000 });

    const url = mainWindow.url();
    expect(url).toContain('#/settings');

    // Settings page should render
    const settingsContainer = mainWindow.locator(
      '[data-testid="settings-page"]'
    );
    await expect(settingsContainer).toBeVisible({ timeout: 10000 });
  });

  test('should handle unknown routes gracefully', async ({ mainWindow }) => {
    await mainWindow.evaluate(() => {
      window.location.hash = '#/nonexistent-route-12345';
    });
    await mainWindow.waitForTimeout(2000);

    // The app should not crash — root should still have content
    const root = mainWindow.locator('#root');
    await expect(root).not.toBeEmpty();

    // Should either redirect to a default page or show a not-found state
    // Verify the sidebar is still visible (app didn't crash)
    const sidebar = mainWindow
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first();
    await expect(sidebar).toBeVisible();
  });

  test('should support browser back/forward navigation', async ({
    mainWindow,
  }) => {
    // Navigate to contacts
    await mainWindow.evaluate(() => {
      window.location.hash = '#/contacts';
    });
    await mainWindow.waitForURL(/#\/contacts(\b|$)/, { timeout: 5000 });

    // Navigate to companies
    await mainWindow.evaluate(() => {
      window.location.hash = '#/companies';
    });
    await mainWindow.waitForURL(/#\/companies(\b|$)/, { timeout: 5000 });

    // Navigate to settings
    await mainWindow.evaluate(() => {
      window.location.hash = '#/settings';
    });
    await mainWindow.waitForURL(/#\/settings(\b|$)/, { timeout: 5000 });

    // Go back to companies
    await mainWindow.goBack();
    await mainWindow.waitForURL(/#\/companies(\b|$)/, { timeout: 5000 });

    // Go back to contacts
    await mainWindow.goBack();
    await mainWindow.waitForURL(/#\/contacts(\b|$)/, { timeout: 5000 });

    // Go forward to companies
    await mainWindow.goForward();
    await mainWindow.waitForURL(/#\/companies(\b|$)/, { timeout: 5000 });
  });
});
