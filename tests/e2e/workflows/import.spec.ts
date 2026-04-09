/**
 * Import Workflow Tests
 *
 * SKIPPED (2026-04-07) — all four tests in this file were written as
 * "if (hasImportTrigger) { ... }" conditional flows that passed
 * regardless of whether the import feature was accessible. Every
 * assertion body short-circuits on a missing UI element and then
 * returns green. They test nothing about import.
 *
 * These tests cannot be repaired in the test layer — they need to be
 * rewritten against a concrete, accessible import UI. When the import
 * feature is feature-complete and exposed from the sidebar (or a
 * dedicated page), remove the `test.skip` prefixes and rewrite each
 * body to drive the real flow.
 *
 * Tracking: see docs/superpowers/specs/2026-04-07-e2e-test-suite-design.md
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';

test.describe('Import Workflow @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test.skip('should navigate to import if route exists', async ({
    mainWindow,
  }) => {
    // Check if an import route is reachable via sidebar or URL
    const importLink = mainWindow
      .locator(
        '[data-testid*="nav-link-import"], [data-testid*="import"], a[href*="import"]'
      )
      .first();

    const hasImportLink = await importLink.isVisible().catch(() => false);
    if (hasImportLink) {
      await importLink.click();
      await mainWindow.waitForTimeout(1000);
      expect(mainWindow.url()).toContain('import');
    } else {
      // Try navigating directly via hash
      await mainWindow.evaluate(() => {
        window.location.hash = '#/import';
      });
      await mainWindow.waitForTimeout(1000);

      // If the route does not exist, the app should handle it gracefully
      const root = mainWindow.locator('#root');
      await expect(root).not.toBeEmpty();
    }
  });

  test.skip('should display import UI', async ({ mainWindow }) => {
    // Try to access import via hash navigation
    await mainWindow.evaluate(() => {
      window.location.hash = '#/import';
    });
    await mainWindow.waitForTimeout(2000);

    // Look for import-related UI elements
    const importUI = mainWindow
      .locator('[data-testid*="import"], [data-testid*="bulk-import"]')
      .first();

    const hasImportUI = await importUI.isVisible().catch(() => false);
    if (hasImportUI) {
      await expect(importUI).toBeVisible();
    } else {
      // Import may not be a standalone page — check if accessible from contacts page
      const sidebar = new SidebarPage(mainWindow);
      await sidebar.navigateTo('contacts');

      const importButton = mainWindow
        .locator('button:has-text("Import"), [data-testid*="import-button"]')
        .first();
      const hasImportButton = await importButton.isVisible().catch(() => false);
      if (hasImportButton) {
        await expect(importButton).toBeVisible();
      }
      // If neither exists, import is not yet accessible from the UI
    }
  });

  test.skip('should have an import option accessible from the UI', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await mainWindow.waitForTimeout(1000);

    // Look for import buttons or menu items on the contacts page
    const importTrigger = mainWindow
      .locator(
        'button:has-text("Import"), [data-testid*="import"], [aria-label*="import" i]'
      )
      .first();

    const hasImportTrigger = await importTrigger.isVisible().catch(() => false);
    if (hasImportTrigger) {
      await expect(importTrigger).toBeVisible();
    }
    // Import may not be exposed in the UI yet — test passes either way
  });

  test.skip('should handle CSV import flow', async ({ mainWindow }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    await mainWindow.waitForTimeout(1000);

    // Attempt to find and open CSV import
    const importTrigger = mainWindow
      .locator(
        'button:has-text("Import"), [data-testid*="import-csv"], [data-testid*="import-button"]'
      )
      .first();

    const hasImportTrigger = await importTrigger.isVisible().catch(() => false);
    if (hasImportTrigger) {
      await importTrigger.click();
      await mainWindow.waitForTimeout(1000);

      // Look for a file upload area or CSV-related UI
      const csvUI = mainWindow
        .locator(
          '[data-testid*="csv"], [data-testid*="file-upload"], input[type="file"], [role="dialog"]'
        )
        .first();
      const hasCsvUI = await csvUI.isVisible().catch(() => false);
      if (hasCsvUI) {
        await expect(csvUI).toBeVisible();
        // Close if it is a dialog
        await mainWindow.keyboard.press('Escape');
      }
    }
    // If CSV import is not accessible, test passes
  });
});
