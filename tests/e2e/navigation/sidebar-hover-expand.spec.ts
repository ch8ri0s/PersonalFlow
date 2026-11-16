/**
 * Hover-expand pushes content (Story 87.6)
 *
 * At the 1200px e2e window on the rail, a pointer resting on the rail
 * expands it to 264px in flow: the content column (`<main id="shell-main">`)
 * shrinks and moves right by the same 200px instead of being covered, and the
 * sidebar collapses back to the 64px rail 300ms after the pointer leaves.
 * Pin / unpin are unaffected.
 * @tags @regression @navigation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { SidebarPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

async function mainBox(mainWindow: Page) {
  const box = await mainWindow.locator('#shell-main').boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

/** Move the pointer onto the middle of the rail (between rows). */
async function restOnRail(mainWindow: Page, sidebar: SidebarPage) {
  const rail = await sidebar.root.boundingBox();
  expect(rail).not.toBeNull();
  await mainWindow.mouse.move(
    rail!.x + rail!.width / 2,
    rail!.y + rail!.height / 2
  );
}

test.describe('Sidebar hover-expand @regression @navigation', () => {
  test.afterEach(async ({ mainWindow, consoleMonitor, logCapture }) => {
    await new SidebarPage(mainWindow).unpin();
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('resting on the rail pushes the content aside, and leaving collapses it', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();
    const before = await mainBox(mainWindow);

    // Rest on the rail, below the brand, between rows.
    const rail = await sidebar.root.boundingBox();
    await mainWindow.mouse.move(
      rail!.x + rail!.width / 2,
      rail!.y + rail!.height / 2
    );
    await expect(sidebar.hoverExpanded).toBeVisible();
    await sidebar.waitForWidth('hover-expanded');

    const expanded = await sidebar.root.boundingBox();
    const after = await mainBox(mainWindow);
    // Pushed, not covered: the content starts after the sidebar and is
    // exactly 200px narrower.
    expect(after.x).toBeGreaterThanOrEqual(expanded!.x + expanded!.width - 1);
    expect(Math.round(after.x - before.x)).toBe(200);
    expect(Math.round(before.width - after.width)).toBe(200);
    const overflow = await mainWindow.evaluate(() => {
      const shell = document.querySelector<HTMLElement>(
        '[data-testid="app-shell"]'
      );
      return shell ? shell.scrollWidth - shell.clientWidth : 0;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    // The labels show while hover-expanded.
    await expect(
      sidebar.getNavLink('contacts').getByText('Contacts', { exact: true })
    ).toBeVisible();

    // Leaving collapses after the 300ms leave delay.
    await sidebar.movePointerAway();
    await expect(sidebar.collapsed).toBeVisible();
    await sidebar.waitForWidth('rail');
    const restored = await mainBox(mainWindow);
    expect(Math.round(restored.x)).toBe(Math.round(before.x));
    expect(Math.round(restored.width)).toBe(Math.round(before.width));
  });

  test('pinning a hover-expanded rail keeps it open, unpinning away returns the rail', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await restOnRail(mainWindow, sidebar);
    await expect(sidebar.hoverExpanded).toBeVisible();

    // Hover-expanded right before the click: the pin turns it into pinned.
    await expect(sidebar.root).toHaveAttribute('data-state', 'hover-expanded');
    await sidebar.toggleButton.click();
    await expect(sidebar.expanded).toBeVisible();
    await sidebar.waitForWidth('pinned');
    await sidebar.unpin();
    await expect(sidebar.collapsed).toBeVisible();
  });

  test('a pointer that has not rested 150ms leaves the rail closed', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();
    await restOnRail(mainWindow, sidebar);
    await mainWindow.waitForTimeout(100);
    await expect(sidebar.root).toHaveAttribute('data-state', 'rail');
    await expect(sidebar.hoverExpanded).toBeVisible();
    await sidebar.movePointerAway();
  });

  test('Tab from the top bar expands the rail; Escape collapses it with focus kept', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();
    await sidebar.toggleButton.focus();

    const isInSidebar = () =>
      mainWindow.evaluate(
        () =>
          document
            .querySelector('[data-testid="sidebar"]')
            ?.contains(document.activeElement) ?? false
      );
    for (let presses = 0; presses < 20 && !(await isInSidebar()); presses++) {
      await mainWindow.keyboard.press('Tab');
    }
    expect(await isInSidebar()).toBe(true);
    await expect(sidebar.root).toHaveAttribute('data-state', 'hover-expanded');
    const focusedId = await mainWindow.evaluate(() =>
      document.activeElement?.getAttribute('data-testid')
    );
    expect(focusedId).toMatch(/^sidebar-nav-link-/);

    await mainWindow.keyboard.press('Escape');
    await expect(sidebar.root).toHaveAttribute('data-state', 'rail');
    await expect(
      mainWindow.locator(`[data-testid="${focusedId}"]`)
    ).toBeFocused();
    await mainWindow.locator('#shell-main').focus();
  });

  test('under reduced motion the width is 264 as soon as the state flips', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await mainWindow.emulateMedia({ reducedMotion: 'reduce' });
    try {
      await sidebar.unpin();
      await sidebar.movePointerAway();
      await restOnRail(mainWindow, sidebar);
      await expect(sidebar.hoverExpanded).toBeVisible();
      const width = await sidebar.root.evaluate(
        (root) => root.getBoundingClientRect().width
      );
      expect(Math.round(width)).toBe(264);
      await expect(sidebar.root).not.toHaveAttribute(
        'data-sidebar-transitioning'
      );
      await sidebar.movePointerAway();
      await expect(sidebar.collapsed).toBeVisible();
      const railWidth = await sidebar.root.evaluate(
        (root) => root.getBoundingClientRect().width
      );
      expect(Math.round(railWidth)).toBe(64);
      await expect(sidebar.root).not.toHaveAttribute(
        'data-sidebar-transitioning'
      );
    } finally {
      await mainWindow.emulateMedia({ reducedMotion: 'no-preference' });
    }
  });
});
