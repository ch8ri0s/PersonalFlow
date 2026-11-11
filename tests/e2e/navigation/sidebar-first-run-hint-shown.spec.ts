/**
 * The first-run rail hint shows once on a fresh profile (Story 87.11, AC 1)
 *
 * A dedicated launch WITHOUT the e2e init script (`e2eFlag: false`), so it is
 * isolated from every other spec, which keep `window.__E2E__`. Fresh profile,
 * the 1200px window, Classic mode, nothing stored (localStorage is cleared
 * first, since it can outlive the isolated userData dir): the hint shows beside the
 * first rail item (Dashboard); Esc dismisses it, `personalflow:railHintSeen`
 * is stored, and after a reload it never shows again.
 * @tags @regression @navigation
 */
import { test, expect } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import {
  bypassOnboarding,
  getMainWindow,
  launchElectronApp,
  waitForAppReady,
  waitForMainShell,
} from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';
import { navLinkSelector } from '../pages/SidebarPage';

const SEEN_KEY = 'personalflow:railHintSeen';

const readSeen = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SEEN_KEY);

test.describe('First-run rail hint on a fresh profile @regression @navigation', () => {
  let app: ElectronApplication;
  let cleanup: () => Promise<void>;
  let page: Page;

  test.beforeAll(async () => {
    ({ app, cleanup } = await launchElectronApp({ e2eFlag: false }));
    page = await getMainWindow(app);
    await waitForAppReady(page);
    // Renderer localStorage can outlive the isolated userData dir between
    // launches, so make the profile fresh: nothing stored. The onboarding
    // bypass then pins Classic mode and reloads into the shell.
    await page.evaluate(() => localStorage.clear());
    await bypassOnboarding(page);
  });

  test.afterAll(async () => {
    await cleanup?.();
  });

  test('shows once beside Dashboard, Esc dismisses it, and it never returns', async () => {
    // Keep the pointer over the content so nothing hover-expands the rail.
    const { width, height } = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
    }));
    await page.mouse.move(width - 40, height / 2);

    expect(
      await page.evaluate(
        () => (globalThis as unknown as { __E2E__?: boolean }).__E2E__
      )
    ).toBeUndefined();
    const sidebar = new SidebarPage(page);
    await expect(sidebar.root).toHaveAttribute('data-state', 'rail');

    const dashboard = page.locator(navLinkSelector('dashboard'));
    const hint = page.getByTestId('rail-hint');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText(/Pin with (Ctrl\+B|⌘B)/);
    expect(await readSeen(page)).toBeNull();

    // Anchored 10px right of the first rail item, centred on it.
    const itemBox = await dashboard.boundingBox();
    const hintBox = await hint.boundingBox();
    expect(itemBox).not.toBeNull();
    expect(hintBox).not.toBeNull();
    expect(
      Math.round(hintBox!.x - (itemBox!.x + itemBox!.width))
    ).toBeGreaterThanOrEqual(9);
    expect(
      Math.round(hintBox!.x - (itemBox!.x + itemBox!.width))
    ).toBeLessThanOrEqual(11);
    expect(
      Math.abs(
        hintBox!.y + hintBox!.height / 2 - (itemBox!.y + itemBox!.height / 2)
      )
    ).toBeLessThanOrEqual(2);
    await expect(dashboard).toHaveAttribute(
      'aria-describedby',
      new RegExp(
        (await hint.getAttribute('id'))!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      )
    );

    await page.keyboard.press('Escape');
    await expect(hint).toHaveCount(0);
    expect(await readSeen(page)).toBe('true');

    // Never again: a reload mounts the shell with the hint already seen.
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await waitForMainShell(page);
    await expect(dashboard).toBeVisible();
    // The hint would mount once the rail item is anchored: let the renderer
    // paint two frames past the item's arrival before asserting absence.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        })
    );
    await expect(hint).toHaveCount(0);
    expect(await readSeen(page)).toBe('true');
  });
});
