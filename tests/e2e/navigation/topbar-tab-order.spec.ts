/**
 * The ordered top bar and its Tab order (Story 87.9)
 *
 * At 1440px, from the start of the shell, Tab visits: skip link → Menu
 * button → command pill → view-mode toggle (one stop) → theme →
 * notifications → AI toggle → pin (only while expanded) → nav roving set
 * (one stop) → content; Shift+Tab reverses. The rail asymmetry: forward Tab
 * skips the hidden pin and enters the nav (which expands it), while
 * Shift+Tab out of the expanded nav reaches the now-visible pin. Every
 * top-bar stop, the skip link and the pin show the global 2px outline with
 * a 2px offset. The pill opens the palette in Classic and Graph mode; the
 * skip link focuses `<main id="shell-main">`. Offsets and the drag region
 * branch on `window.electron.platform` (PR CI runs this on macOS).
 * @tags @regression @navigation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage, SidebarPage } from '../pages';
import { GraphModePage } from '../pages/GraphModePage';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
  // Environmental: headless xvfb has no WebGL, and the auto-updater has no
  // network (the graph tests here only need the canvas to mount).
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

/** The focused element's computed outline: `style width offset`. */
async function focusedOutline(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return '';
    const style = getComputedStyle(el);
    return [style.outlineStyle, style.outlineWidth, style.outlineOffset].join(
      ' '
    );
  });
}

/**
 * The nav items keep Story 87.4's box-shadow ring (out of 87.9's scope);
 * every other stop shows the global `:focus-visible` outline.
 */
async function expectFocusRing(page: Page, stop: string): Promise<void> {
  if (stop === NAV_STOP) {
    const ring = await page.evaluate(
      () => getComputedStyle(document.activeElement as HTMLElement).boxShadow
    );
    expect(ring, `${stop} shows its focus ring`).not.toBe('none');
    return;
  }
  expect(await focusedOutline(page), `${stop} shows the 2px outline`).toBe(
    'solid 2px 2px'
  );
}

async function platformOf(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      (window as unknown as { electron: { platform: string } }).electron
        .platform
  );
}

/**
 * Put the sequential-focus starting point before everything: a temporary
 * sentinel prepended to <body> takes focus and is removed once Tab has left
 * it, so the first Tab lands on the document's first focusable element.
 */
async function tabFromStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sentinel = document.createElement('button');
    sentinel.id = 'e2e-tab-start';
    sentinel.textContent = 'start';
    document.body.prepend(sentinel);
    sentinel.focus();
  });
  await page.keyboard.press('Tab');
  await page.evaluate(() => document.getElementById('e2e-tab-start')?.remove());
}

/** Press `key` and wait for focus to reach `expected`, ring visible. */
async function step(
  page: Page,
  key: 'Tab' | 'Shift+Tab',
  expected: string
): Promise<void> {
  await page.keyboard.press(key);
  await expect.poll(() => focusedStop(page)).toBe(expected);
  if (expected !== 'content') await expectFocusRing(page, expected);
}

const TOP_BAR = [
  'sidebar-toggle-btn',
  'topbar-command-pill',
  'view-mode-classic',
  'topbar-theme-toggle',
  'topbar-notifications',
  'topbar-ai-toggle',
];

const NAV_STOP = 'sidebar-nav-link-contacts';

test.describe('Top bar Tab order @regression @navigation', () => {
  test.beforeEach(async ({ mainWindow }) => {
    await mainWindow.setViewportSize({ width: 1440, height: 900 });
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
  });

  test.afterEach(async ({ mainWindow, consoleMonitor, logCapture }) => {
    await mainWindow.keyboard.press('Escape');
    // A test that left Graph mode must not leak it into the next.
    const graph = mainWindow.getByTestId('view-mode-graph');
    if ((await graph.getAttribute('aria-checked')) === 'true') {
      await mainWindow.getByTestId('view-mode-classic').click();
      await expect(mainWindow.getByTestId('view-mode-classic')).toHaveAttribute(
        'aria-checked',
        'true'
      );
    }
    await new SidebarPage(mainWindow).unpin();
    // The app is worker-scoped: restore the default 1200x800 window.
    await mainWindow.setViewportSize({ width: 1200, height: 800 });
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('pinned: forward and back through every stop, each with the ring', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.pin();
    await sidebar.movePointerAway();

    await tabFromStart(mainWindow);
    await expect.poll(() => focusedStop(mainWindow)).toBe('skip-to-content');
    await expectFocusRing(mainWindow, 'skip-to-content');

    const forward = [...TOP_BAR, 'sidebar-pin', NAV_STOP, 'content'];
    for (const stop of forward) await step(mainWindow, 'Tab', stop);

    const backward = [NAV_STOP, 'sidebar-pin', ...TOP_BAR.slice().reverse()];
    for (const stop of backward) await step(mainWindow, 'Shift+Tab', stop);
    await step(mainWindow, 'Shift+Tab', 'skip-to-content');
    await expect(sidebar.expanded).toBeVisible();
  });

  test('rail: forward Tab skips the hidden pin, Shift+Tab out of the nav reaches it', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();
    await expect(sidebar.collapsed).toBeVisible();

    await tabFromStart(mainWindow);
    await expect.poll(() => focusedStop(mainWindow)).toBe('skip-to-content');
    for (const stop of TOP_BAR) await step(mainWindow, 'Tab', stop);
    await expect(sidebar.collapsed).toBeVisible();

    // The pin is hidden on the rail: Tab enters the nav, which expands it.
    await step(mainWindow, 'Tab', NAV_STOP);
    await expect(sidebar.hoverExpanded).toBeVisible();
    await step(mainWindow, 'Tab', 'content');
    await expect(sidebar.collapsed).toBeVisible();

    // Back in: the nav expands, and Shift+Tab out of it reaches the pin.
    await step(mainWindow, 'Shift+Tab', NAV_STOP);
    await expect(sidebar.hoverExpanded).toBeVisible();
    await step(mainWindow, 'Shift+Tab', 'sidebar-pin');
    for (const stop of TOP_BAR.slice().reverse()) {
      await step(mainWindow, 'Shift+Tab', stop);
    }
    await expect(sidebar.collapsed).toBeVisible();
    await step(mainWindow, 'Shift+Tab', 'skip-to-content');
  });

  test('the skip link shows on focus and Enter focuses the content', async ({
    mainWindow,
  }) => {
    const skip = mainWindow.getByTestId('skip-to-content');
    const hiddenBox = await skip.boundingBox();
    expect(hiddenBox?.width ?? 0).toBeLessThanOrEqual(1);

    await tabFromStart(mainWindow);
    await expect(skip).toBeFocused();
    await expect(skip).toHaveText('Skip to content');
    await expect
      .poll(async () => (await skip.boundingBox())?.width ?? 0)
      .toBeGreaterThan(20);
    const box = await skip.boundingBox();
    const left = (await platformOf(mainWindow)) === 'darwin' ? 80 : 8;
    expect(Math.round(box!.y)).toBe(8);
    expect(Math.round(box!.x)).toBe(left);

    await mainWindow.keyboard.press('Enter');
    await expect(mainWindow.locator('#shell-main')).toBeFocused();
    expect(mainWindow.url()).toMatch(/#\/contacts/);
  });

  test('the bar is 52px, the pill + toggle cluster centred, the Menu button clears the traffic lights on macOS', async ({
    mainWindow,
  }) => {
    const menuLeft = (await platformOf(mainWindow)) === 'darwin' ? 80 : 16;
    const box = async (testId: string) => {
      const b = await mainWindow.getByTestId(testId).boundingBox();
      expect(b, testId).not.toBeNull();
      return b!;
    };
    const header = await box('topbar-container');
    expect(Math.round(header.height)).toBe(52);
    const menu = await box('sidebar-toggle-btn');
    expect(Math.round(menu.x - header.x)).toBe(menuLeft);
    expect(Math.round(menu.width)).toBe(32);
    const ai = await box('topbar-ai-toggle');
    expect(Math.round(header.x + header.width - (ai.x + ai.width))).toBe(16);
    const pill = await box('topbar-command-pill');
    const toggle = await box('view-mode-toggle');
    expect(Math.round(pill.height)).toBe(36);
    expect(pill.width).toBeLessThanOrEqual(420);
    expect(Math.round(toggle.x - (pill.x + pill.width))).toBe(8);
    const clusterCentre = (pill.x + toggle.x + toggle.width) / 2;
    expect(
      Math.abs(clusterCentre - (header.x + header.width / 2))
    ).toBeLessThanOrEqual(1);
  });

  test('the pill shrinks before the toggle does', async ({ mainWindow }) => {
    const widths = async () => ({
      pill: (await mainWindow.getByTestId('topbar-command-pill').boundingBox())!
        .width,
      toggle: (await mainWindow.getByTestId('view-mode-toggle').boundingBox())!
        .width,
    });
    const wide = await widths();
    expect(Math.round(wide.pill)).toBe(420);

    // At 900px the centre track still holds a full pill and the toggle.
    await mainWindow.setViewportSize({ width: 900, height: 800 });
    await expect
      .poll(async () => Math.round((await widths()).pill))
      .toBeLessThanOrEqual(420);
    const at900 = await widths();
    expect(at900.toggle).toBeCloseTo(wide.toggle, 0);

    // Narrower still, only the pill gives way.
    await mainWindow.setViewportSize({ width: 700, height: 800 });
    await expect.poll(async () => (await widths()).pill).toBeLessThan(420);
    const narrow = await widths();
    expect(narrow.toggle).toBeCloseTo(wide.toggle, 0);
    expect(narrow.pill).toBeGreaterThan(0);
  });

  test('the drag region is macOS only, and every control opts out', async ({
    mainWindow,
  }) => {
    const regions = await mainWindow.evaluate(() => {
      const region = (testId: string) => {
        const el = document.querySelector(`[data-testid="${testId}"]`);
        return el
          ? getComputedStyle(el).getPropertyValue('-webkit-app-region')
          : 'missing';
      };
      return {
        bar: region('topbar-container'),
        controls: [
          'sidebar-toggle-btn',
          'topbar-command-pill',
          'topbar-centre',
          'topbar-actions',
          'skip-to-content',
        ].map((testId) => [testId, region(testId)]),
      };
    });
    if ((await platformOf(mainWindow)) === 'darwin') {
      expect(regions.bar).toBe('drag');
      for (const [testId, region] of regions.controls) {
        expect(region, testId).toBe('no-drag');
      }
    } else {
      expect(regions.bar).not.toBe('drag');
      for (const [testId, region] of regions.controls) {
        expect(region, testId).not.toBe('drag');
        expect(region, testId).not.toBe('missing');
      }
    }
  });

  test('the view toggle is one stop; arrow keys switch modes and keep focus', async ({
    mainWindow,
  }) => {
    const classic = mainWindow.getByTestId('view-mode-classic');
    const graph = mainWindow.getByTestId('view-mode-graph');
    await classic.focus();
    await mainWindow.keyboard.press('ArrowRight');
    await expect(graph).toHaveAttribute('aria-checked', 'true');
    await expect(graph).toBeFocused();
    await expect(graph).toHaveAttribute('tabindex', '0');
    await expect(classic).toHaveAttribute('tabindex', '-1');
    await mainWindow
      .locator('[data-testid="graph-mode-canvas"]')
      .waitFor({ timeout: 15_000 });

    await mainWindow.keyboard.press('Home');
    await expect(classic).toHaveAttribute('aria-checked', 'true');
    await expect(classic).toBeFocused();
  });

  test('the AI toggle is aria-pressed and gets focus back when the panel closes', async ({
    mainWindow,
  }) => {
    const toggle = mainWindow.getByTestId('topbar-ai-toggle');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // Escape inside the panel closes it (Story 38.5).
    await expect
      .poll(() => focusedStop(mainWindow))
      .not.toBe('topbar-ai-toggle');
    await mainWindow.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toBeFocused();
  });

  test('the pill opens the palette in Classic and in Graph mode', async ({
    mainWindow,
  }) => {
    const pill = mainWindow.getByTestId('topbar-command-pill');
    const input = mainWindow.locator('[data-testid="command-palette-input"]');

    await pill.click();
    await expect(input).toBeVisible();
    await mainWindow.keyboard.press('Escape');
    await expect(input).not.toBeVisible();

    const graph = new GraphModePage(mainWindow);
    await graph.enter();
    await expect(pill).toBeVisible();
    await pill.focus();
    await mainWindow.keyboard.press('Enter');
    await expect(input).toBeVisible();
    await mainWindow.keyboard.press('Escape');
    await expect(input).not.toBeVisible();

    // Graph mode keeps the same top-bar order (the Graph segment is the stop).
    await tabFromStart(mainWindow);
    await expect.poll(() => focusedStop(mainWindow)).toBe('skip-to-content');
    for (const stop of TOP_BAR) {
      await step(
        mainWindow,
        'Tab',
        stop === 'view-mode-classic' ? 'view-mode-graph' : stop
      );
    }
    await graph.backToClassic();
  });
});
