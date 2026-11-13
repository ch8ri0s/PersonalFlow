/**
 * The same rail in Graph mode (Story 87.10)
 *
 * A Classic ↔ Graph switch keeps the one sidebar in place (its x and width
 * do not change) with the same brand, pin and footer; in Graph mode the rail
 * content is a radiogroup of the two graph view modes (↑ / ↓ select them and
 * keep focus inside the group), nothing carries `data-rail-item` or
 * `aria-current`, and Tab runs AI toggle → pin → radiogroup (one stop) →
 * footer Settings → content, Shift+Tab in reverse.
 * @tags @regression @navigation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage, SidebarPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
  // Environmental: headless xvfb has no WebGL, and the auto-updater has no
  // network (the rail does not need the canvas).
  /WebGL context not available/,
  /ERR_TUNNEL_CONNECTION_FAILED/,
];

/** Where focus is: the focused element's test id, or `content` in <main>. */
async function focusedStop(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    if (el.closest('#shell-main')) return 'content';
    return el.getAttribute('data-testid');
  });
}

/**
 * The sidebar's box once it is at rest: its rail content has loaded and no
 * width transition is running (`data-sidebar-transitioning` absent).
 */
async function settledBox(
  page: Page,
  contentTestId: string
): Promise<{ x: number; y: number; width: number; height: number }> {
  const aside = page.getByTestId('sidebar');
  await expect(page.getByTestId(contentTestId)).toBeVisible({
    timeout: 15_000,
  });
  await expect(aside).not.toHaveAttribute('data-sidebar-transitioning');
  const box = await aside.boundingBox();
  if (!box) throw new Error('the sidebar has no box');
  return box;
}

async function enterGraph(page: Page): Promise<void> {
  await page.getByTestId('view-mode-graph').click();
  await expect(page.getByTestId('view-mode-graph')).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await expect(page.getByRole('radiogroup', { name: /graph/i })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('Graph-mode rail @regression @navigation', () => {
  test.beforeEach(async ({ mainWindow }) => {
    await mainWindow.setViewportSize({ width: 1440, height: 900 });
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
  });

  test.afterEach(async ({ mainWindow, consoleMonitor, logCapture }) => {
    const graph = mainWindow.getByTestId('view-mode-graph');
    if ((await graph.getAttribute('aria-checked')) === 'true') {
      await mainWindow.getByTestId('view-mode-classic').click();
      await expect(mainWindow.getByTestId('view-mode-classic')).toHaveAttribute(
        'aria-checked',
        'true'
      );
    }
    await new SidebarPage(mainWindow).unpin();
    await mainWindow.setViewportSize({ width: 1200, height: 800 });
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('a mode switch moves the sidebar by 0px and keeps brand, pin and footer', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.pin();
    await sidebar.movePointerAway();
    const aside = mainWindow.getByTestId('sidebar');
    const before = await settledBox(mainWindow, 'sidebar-groups');

    await enterGraph(mainWindow);
    // Measured once the Graph rail content is in and nothing is animating:
    // the whole box (position and size) is unchanged.
    expect(await settledBox(mainWindow, 'graph-rail')).toEqual(before);
    await expect(aside).toHaveAttribute('data-state', 'pinned');
    await expect(mainWindow.getByTestId('sidebar-brand')).toBeVisible();
    await expect(mainWindow.getByTestId('sidebar-pin')).toBeVisible();
    await expect(mainWindow.getByTestId('sidebar-footer')).toBeVisible();
    await expect(
      mainWindow.getByTestId('graph-sidebar-stat-nodes')
    ).toBeVisible();
    expect(await mainWindow.locator('[data-rail-item]').count()).toBe(0);
    expect(
      await aside.locator('[aria-current]').count(),
      'no aria-current in the Graph rail'
    ).toBe(0);
    await expect(
      mainWindow.getByTestId('sidebar-nav-link-network')
    ).toHaveCount(0);

    await mainWindow.getByTestId('view-mode-classic').click();
    expect(await settledBox(mainWindow, 'sidebar-groups')).toEqual(before);
  });

  test('↑ / ↓ switch the graph view and keep focus in the radiogroup', async ({
    mainWindow,
  }) => {
    await enterGraph(mainWindow);
    const work = mainWindow.getByTestId(
      'graph-sidebar-viewmode-workRelationships'
    );
    const tags = mainWindow.getByTestId('graph-sidebar-viewmode-tagLinked');
    await work.click();
    await expect(work).toHaveAttribute('aria-checked', 'true');

    await mainWindow.keyboard.press('ArrowDown');
    await expect(tags).toHaveAttribute('aria-checked', 'true');
    await expect(tags).toBeFocused();
    await expect(tags).toHaveAttribute('tabindex', '0');
    await expect(work).toHaveAttribute('tabindex', '-1');

    await mainWindow.keyboard.press('End');
    await expect(tags).toBeFocused();
    await mainWindow.keyboard.press('ArrowUp');
    await expect(work).toHaveAttribute('aria-checked', 'true');
    await expect(work).toBeFocused();
    await mainWindow.keyboard.press('Home');
    await expect(work).toBeFocused();
  });

  test('Tab: AI toggle → pin → radiogroup → Settings → content, and back', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.pin();
    await sidebar.movePointerAway();
    await enterGraph(mainWindow);
    await mainWindow
      .getByTestId('graph-sidebar-viewmode-workRelationships')
      .click();
    await mainWindow.getByTestId('topbar-ai-toggle').focus();

    const forward = [
      'sidebar-pin',
      'graph-sidebar-viewmode-workRelationships',
      'sidebar-nav-link-settings',
      'content',
    ];
    for (const stop of forward) {
      await mainWindow.keyboard.press('Tab');
      await expect.poll(() => focusedStop(mainWindow)).toBe(stop);
    }
    const backward = [
      'sidebar-nav-link-settings',
      'graph-sidebar-viewmode-workRelationships',
      'sidebar-pin',
      'topbar-ai-toggle',
    ];
    for (const stop of backward) {
      await mainWindow.keyboard.press('Shift+Tab');
      await expect.poll(() => focusedStop(mainWindow)).toBe(stop);
    }
  });
});
