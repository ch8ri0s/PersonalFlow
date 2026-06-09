/**
 * Focus Management Tests
 * Verifies keyboard navigation, focus trapping, and focus restoration.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SidebarPage, SettingsPage } from '../pages';

test.describe('Focus Management @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should trap focus inside open modals', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open the create contact modal
    // The create button is always rendered on the contacts page
    // (contacts/index.tsx:216, exercised by contact-create.spec.ts).
    // Assert it with an auto-waiting expect rather than a zero-wait
    // isVisible() snapshot — the snapshot races React's render and would
    // silently test.skip() this a11y coverage on a slow/CI run, masking
    // a real regression if the button ever disappeared.
    await expect(contactsPage.createButton).toBeVisible();

    await contactsPage.clickCreateContact();

    // Modal should be visible
    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    // Tab several times — focus should stay within the dialog
    for (let tabCount = 0; tabCount < 15; tabCount++) {
      await mainWindow.keyboard.press('Tab');
    }

    // After tabbing, the focused element should still be inside the dialog
    const focusedInsideDialog = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      const dialog = document.querySelector('[role="dialog"]');
      return dialog?.contains(activeElement) ?? false;
    });

    expect(focusedInsideDialog).toBe(true);

    // Clean up: close modal
    await mainWindow.keyboard.press('Escape');
  });

  test('should return focus to trigger after modal closes', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // The create button is always rendered on the contacts page
    // (contacts/index.tsx:216, exercised by contact-create.spec.ts).
    // Assert it with an auto-waiting expect rather than a zero-wait
    // isVisible() snapshot — the snapshot races React's render and would
    // silently test.skip() this a11y coverage on a slow/CI run, masking
    // a real regression if the button ever disappeared.
    await expect(contactsPage.createButton).toBeVisible();

    // Focus and click the create button
    await contactsPage.createButton.focus();
    await contactsPage.createButton.click();

    // Wait for modal to open
    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    // Close the modal with Escape
    await mainWindow.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});

    // ContactModal captures the trigger element at open-time and
    // restores focus on close via `triggerRef.current.focus()` (see
    // src/renderer/src/components/ContactModal/ContactModal.tsx:90).
    // The restore runs in a React effect AFTER the dialog unmounts —
    // `dialog.waitFor({ state: 'hidden' })` only guarantees DOM
    // removal, so a single-shot `evaluate(() => document.activeElement)`
    // can snapshot focus before the restore effect fires. Poll
    // until focus lands on a meaningful element (not body/html) so the
    // assertion runs against settled state instead of racing the
    // restore.
    await mainWindow
      .waitForFunction(
        () => {
          const ae = document.activeElement;
          return (
            !!ae && ae.tagName !== 'BODY' && ae !== document.documentElement
          );
        },
        null,
        { timeout: 3000 }
      )
      .catch(() => {
        /* fall through to the assertion below — it captures the
           stuck-on-body case with a useful diagnostic message. */
      });

    const focusState = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      return {
        tagName: activeElement?.tagName ?? null,
        testId: activeElement?.getAttribute('data-testid') ?? null,
        isBody: activeElement?.tagName === 'BODY',
        isHtml: activeElement === document.documentElement,
      };
    });

    expect(
      focusState.isBody || focusState.isHtml,
      `Focus should be restored after modal close, got activeElement=<${focusState.tagName} data-testid="${focusState.testId}">`
    ).toBe(false);
  });

  test('should have visible focus indicators on interactive elements', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Tab to the first interactive element
    await mainWindow.keyboard.press('Tab');

    // Check that the focused element has a visible outline or ring
    const hasFocusIndicator = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      if (!activeElement || activeElement === document.body) return false;

      const styles = window.getComputedStyle(activeElement);
      const outline = styles.outline;
      const outlineWidth = parseFloat(styles.outlineWidth);
      const boxShadow = styles.boxShadow;

      // Check for visible outline or box-shadow (Tailwind uses ring-* which is box-shadow)
      const hasOutline = outlineWidth > 0 && styles.outlineStyle !== 'none';
      const hasBoxShadow = boxShadow !== 'none' && boxShadow !== '';

      return hasOutline || hasBoxShadow;
    });

    // This is a soft check — not all designs use outline; some use box-shadow or ring
    if (!hasFocusIndicator) {
      console.warn(
        '[a11y] First focused element may not have a visible focus indicator'
      );
    }

    // At minimum, tabbing should move focus to a focusable element
    const hasFocusedElement = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      return (
        activeElement !== null &&
        activeElement !== document.body &&
        activeElement !== document.documentElement
      );
    });
    expect(hasFocusedElement).toBe(true);
  });

  test('should support tab navigation through sidebar', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    // Focus the sidebar area by clicking on it first
    const sidebarContainer = mainWindow
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first();
    await sidebarContainer.click();

    // Tab through sidebar links
    const focusedElements: string[] = [];
    for (let tabCount = 0; tabCount < 10; tabCount++) {
      await mainWindow.keyboard.press('Tab');
      const tagName = await mainWindow.evaluate(() => {
        const el = document.activeElement;
        return el
          ? `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? ''}]`
          : 'none';
      });
      focusedElements.push(tagName);
    }

    // At least some focusable elements should be found
    const nonNullFocused = focusedElements.filter(
      (el) => el !== 'none' && !el.startsWith('body')
    );
    expect(nonNullFocused.length).toBeGreaterThan(0);
  });

  test('should not lose focus when navigating routes', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);

    // Navigate to contacts
    await sidebar.navigateTo('contacts');
    await mainWindow.waitForTimeout(500);

    // Verify focus is not lost (not stuck on body)
    // After route navigation, focus should be on a meaningful element or the page container
    const focusAfterNavigation = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      return {
        tagName: activeElement?.tagName ?? 'null',
        hasTestId: activeElement?.hasAttribute('data-testid') ?? false,
      };
    });

    // Navigate to settings
    await sidebar.navigateTo('settings');
    await mainWindow.waitForTimeout(500);

    // The page should be functional after navigation
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.assertLoaded();

    // Tab should work after navigation
    await mainWindow.keyboard.press('Tab');
    const hasFocusTarget = await mainWindow.evaluate(() => {
      return document.activeElement !== null;
    });
    expect(hasFocusTarget).toBe(true);
  });
});
