/**
 * The first-run rail hint never appears in e2e (Story 87.11)
 *
 * The e2e fixture's context init script sets `window.__E2E__ = true` before
 * app scripts run, so `RailHint`'s first-mount gate fails: the hint is never
 * rendered, even on the 1200px rail with `expandOnHover` on and nothing
 * stored, and `railHintSeen` is written.
 * @tags @regression @navigation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';
import { navLinkSelector } from '../pages/SidebarPage';

test.describe('First-run rail hint @regression @navigation', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('an e2e session sets window.__E2E__ and never shows the hint', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await expect(sidebar.collapsed).toBeVisible();
    // The lazy rail content (and so the hint's anchor) has rendered.
    await expect(
      mainWindow.locator(navLinkSelector('dashboard'))
    ).toBeVisible();

    expect(
      await mainWindow.evaluate(
        () => (globalThis as unknown as { __E2E__?: boolean }).__E2E__
      )
    ).toBe(true);
    await expect(mainWindow.getByTestId('rail-hint')).toHaveCount(0);
    expect(
      await mainWindow.evaluate(() =>
        localStorage.getItem('personalflow:railHintSeen')
      )
    ).toBe('true');
  });
});
