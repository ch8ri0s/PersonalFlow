/**
 * Pin the sidebar with ⌘B / Ctrl+B (Story 87.8)
 *
 * At the 1200px e2e window on the rail, the platform shortcut (Ctrl+B on
 * Linux and Windows, ⌘B on macOS) pins the sidebar, and the Menu button
 * (`sidebar-toggle-btn`) follows through `aria-pressed` and its name;
 * pressing it again unpins.
 * @tags @regression @navigation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

test.describe('Sidebar pin shortcut @regression @navigation', () => {
  test.afterEach(async ({ mainWindow, consoleMonitor, logCapture }) => {
    await new SidebarPage(mainWindow).unpin();
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('the shortcut pins and unpins; the Menu button reads pressed', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();
    await expect(sidebar.collapsed).toBeVisible();

    const menu = sidebar.toggleButton;
    await expect(menu).toHaveAttribute('aria-pressed', 'false');
    await expect(menu).toHaveAccessibleName('Pin sidebar');

    const platform = await mainWindow.evaluate(
      () =>
        (window as unknown as { electron: { platform: string } }).electron
          .platform
    );
    const shortcut = platform === 'darwin' ? 'Meta+b' : 'Control+b';

    // Focus the content so the keydown starts outside any text field.
    await mainWindow.locator('#shell-main').focus();
    await mainWindow.keyboard.press(shortcut);
    await expect(sidebar.expanded).toBeVisible();
    await sidebar.waitForWidth('pinned');
    await expect(menu).toHaveAttribute('aria-pressed', 'true');
    await expect(menu).toHaveAccessibleName('Unpin sidebar');
    await expect(mainWindow.getByTestId('sidebar-pin')).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await mainWindow.keyboard.press(shortcut);
    await expect(sidebar.collapsed).toBeVisible();
    await sidebar.waitForWidth('rail');
    await expect(menu).toHaveAttribute('aria-pressed', 'false');
  });

  test('the Menu button pins and unpins, and the flyout pin follows', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.unpin();
    await sidebar.movePointerAway();

    await sidebar.toggle();
    await expect(sidebar.expanded).toBeVisible();
    await expect(sidebar.toggleButton).toHaveAttribute('aria-pressed', 'true');
    const pin = mainWindow.getByTestId('sidebar-pin');
    await expect(pin).toBeVisible();

    await pin.click();
    await sidebar.movePointerAway();
    await expect(sidebar.collapsed).toBeVisible();
    await expect(sidebar.toggleButton).toHaveAttribute('aria-pressed', 'false');
  });
});
