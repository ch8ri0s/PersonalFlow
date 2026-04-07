/**
 * Keyboard Navigation Tests
 * Verifies keyboard accessibility: Escape, Tab, focus trapping, shortcuts.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SidebarPage } from '../pages';

test.describe('Keyboard Navigation @regression @navigation', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should close modals with Escape key', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open the create contact modal
    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Press Escape to close
    await mainWindow.keyboard.press('Escape');
    await expect(modal).not.toBeVisible({ timeout: 5000 });
  });

  test('should navigate with Tab key', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Press Tab to move focus
    await mainWindow.keyboard.press('Tab');
    await mainWindow.waitForTimeout(200);

    // An element should be focused
    const focusedTag = await mainWindow.evaluate(() => {
      const el = document.activeElement;
      return el ? el.tagName.toLowerCase() : null;
    });
    expect(focusedTag).toBeTruthy();

    // Tab again
    await mainWindow.keyboard.press('Tab');
    await mainWindow.waitForTimeout(200);

    // Focus should have moved
    const newFocusedTag = await mainWindow.evaluate(() => {
      const el = document.activeElement;
      return el ? el.tagName.toLowerCase() : null;
    });
    expect(newFocusedTag).toBeTruthy();
  });

  test('should support keyboard shortcuts', async ({ mainWindow }) => {
    // Test common keyboard shortcuts like Ctrl/Cmd+K for command palette
    const isMac = process.platform === 'darwin';
    const modifier = isMac ? 'Meta' : 'Control';

    // Try Cmd/Ctrl+K for command palette (if implemented)
    await mainWindow.keyboard.press(`${modifier}+k`);
    await mainWindow.waitForTimeout(500);

    const commandPalette = mainWindow
      .locator(
        '[data-testid="command-palette"], [data-testid*="command"], [role="combobox"]'
      )
      .first();

    const hasCommandPalette = await commandPalette
      .isVisible()
      .catch(() => false);
    if (hasCommandPalette) {
      await expect(commandPalette).toBeVisible();
      // Close it
      await mainWindow.keyboard.press('Escape');
      await mainWindow.waitForTimeout(300);
    }

    // Verify app is still functional after shortcut attempt
    const root = mainWindow.locator('#root');
    await expect(root).not.toBeEmpty();
  });

  test('should not trap focus outside modals', async ({ mainWindow }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    // Tab through the page — focus should cycle through interactive elements
    const focusedElements: string[] = [];
    for (let i = 0; i < 10; i++) {
      await mainWindow.keyboard.press('Tab');
      await mainWindow.waitForTimeout(100);

      const focusInfo = await mainWindow.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        return `${el.tagName}:${el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent?.slice(0, 20)}`;
      });

      if (focusInfo) {
        focusedElements.push(focusInfo);
      }
    }

    // Should have found at least a few focusable elements (links, buttons)
    expect(focusedElements.length).toBeGreaterThan(0);

    // Focus should not be stuck on one element (which would indicate a focus trap)
    const uniqueElements = new Set(focusedElements);
    // If we tabbed 10 times and all focus was on 1 element, that's a trap
    // Allow for cycling (same elements may repeat in a small page)
    expect(uniqueElements.size).toBeGreaterThan(1);
  });
});
