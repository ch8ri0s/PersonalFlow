/**
 * Focus Management Tests
 * Verifies keyboard navigation, focus trapping, and focus restoration.
 *
 * Consolidation note: these five focus checks previously launched Electron
 * five times. They are independent behavioural probes over the SAME running
 * app, so we run them all inside ONE launch. Independent verifications use
 * `expect.soft` so a failure in one probe still lets the others run and
 * reports every failing probe by name — you never lose coverage to an
 * early hard-fail.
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

  test('should manage focus across modals, sidebar, and route navigation', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // ── Probe 1: focus trapping inside an open modal ────────────────
    // The create button is always rendered on the contacts page
    // (contacts/index.tsx:216, exercised by contact-create.spec.ts).
    // Assert it with an auto-waiting expect rather than a zero-wait
    // isVisible() snapshot — the snapshot races React's render and would
    // silently skip this a11y coverage on a slow/CI run.
    await expect(contactsPage.createButton).toBeVisible();
    await contactsPage.clickCreateContact();

    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    // Tab several times — focus should stay within the dialog.
    for (let tabCount = 0; tabCount < 15; tabCount++) {
      await mainWindow.keyboard.press('Tab');
    }

    const focusedInsideDialog = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      const dialog = document.querySelector('[role="dialog"]');
      return dialog?.contains(activeElement) ?? false;
    });
    expect
      .soft(focusedInsideDialog, 'focus should stay trapped in modal')
      .toBe(true);

    // ── Probe 2: focus restoration to the trigger on close ──────────
    // Close the modal with Escape and confirm focus is NOT dumped on
    // <body>/<html>. ContactModal captures the trigger element at
    // open-time and restores focus on close via `triggerRef.current.focus()`
    // (src/renderer/src/components/ContactModal/ContactModal.tsx:90). The
    // restore runs in a React effect AFTER the dialog unmounts, so poll
    // until focus lands on a meaningful element before asserting.
    await mainWindow.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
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
    expect
      .soft(
        focusState.isBody || focusState.isHtml,
        `Focus should be restored after modal close, got activeElement=<${focusState.tagName} data-testid="${focusState.testId}">`
      )
      .toBe(false);

    // ── Probe 3: visible focus indicator on the first interactive el ─
    await mainWindow.keyboard.press('Tab');
    const hasFocusIndicator = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      if (!activeElement || activeElement === document.body) return false;
      const styles = window.getComputedStyle(activeElement);
      const outlineWidth = parseFloat(styles.outlineWidth);
      const boxShadow = styles.boxShadow;
      const hasOutline = outlineWidth > 0 && styles.outlineStyle !== 'none';
      const hasBoxShadow = boxShadow !== 'none' && boxShadow !== '';
      return hasOutline || hasBoxShadow;
    });
    // Soft check — not all designs use outline; some use box-shadow/ring.
    // TODO(a11y): promote this warn to a hard assertion once every focusable
    // control ships a visible focus indicator — needs a local run to
    // enumerate the current offenders before it can be tightened.
    if (!hasFocusIndicator) {
      console.warn(
        '[a11y] First focused element may not have a visible focus indicator'
      );
    }
    const hasFocusedElement = await mainWindow.evaluate(() => {
      const activeElement = document.activeElement;
      return (
        activeElement !== null &&
        activeElement !== document.body &&
        activeElement !== document.documentElement
      );
    });
    expect
      .soft(hasFocusedElement, 'tab should move focus to a focusable element')
      .toBe(true);

    // ── Probe 4: tab navigation through the sidebar ─────────────────
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();
    const sidebarContainer = mainWindow
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first();
    await sidebarContainer.click();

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
    const nonNullFocused = focusedElements.filter(
      (el) => el !== 'none' && !el.startsWith('body')
    );
    expect
      .soft(
        nonNullFocused.length,
        'tabbing should find focusable sidebar elements'
      )
      .toBeGreaterThan(0);

    // ── Probe 5: focus survives route navigation ────────────────────
    await sidebar.navigateTo('contacts');
    await mainWindow.waitForTimeout(500);
    await sidebar.navigateTo('settings');
    await mainWindow.waitForTimeout(500);

    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.assertLoaded();

    await mainWindow.keyboard.press('Tab');
    // `document.activeElement !== null` is unfailable (it falls back to
    // <body>) — assert Tab actually moved focus onto a real element.
    const postNavFocus = await mainWindow.evaluate(() => {
      const ae = document.activeElement;
      return {
        tagName: ae?.tagName ?? null,
        isBody: ae?.tagName === 'BODY',
        isHtml: ae === document.documentElement,
      };
    });
    expect
      .soft(
        postNavFocus.isBody || postNavFocus.isHtml,
        `tab after route navigation should move focus off <body>, got <${postNavFocus.tagName}>`
      )
      .toBe(false);
  });
});
