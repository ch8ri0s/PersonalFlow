/**
 * Keyboard Navigation Tests
 * Verifies keyboard accessibility: Escape, focus trapping, shortcuts.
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

  test('should open and close the command palette with Cmd/Ctrl+K', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Cmd+K on macOS, Ctrl+K elsewhere (useShellShortcuts.ts listens for
    // metaKey || ctrlKey + 'k' globally — the shell's one keydown listener,
    // mounted once by layout/AppShell.tsx).
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await mainWindow.keyboard.press(`${modifier}+k`);

    // The palette input autofocuses when the dialog opens
    // (CommandPalette.tsx Command.Input autoFocus).
    const paletteInput = mainWindow.locator(
      '[data-testid="command-palette-input"]'
    );
    await expect(paletteInput).toBeVisible();
    await expect(paletteInput).toBeFocused();

    // Escape closes the palette.
    await mainWindow.keyboard.press('Escape');
    await expect(paletteInput).not.toBeVisible();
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
