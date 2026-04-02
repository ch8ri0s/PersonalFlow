/**
 * Responsive Layout Visual Regression Tests
 * Tests different window sizes for layout correctness.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SidebarPage } from '../pages';

test.describe('Responsive Layouts @regression @visual', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should render correctly at 1920x1080', async ({ mainWindow }) => {
    await mainWindow.setViewportSize({ width: 1920, height: 1080 });
    await mainWindow.waitForTimeout(500);

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow.waitForTimeout(500);

    await expect(mainWindow).toHaveScreenshot('layout-1920x1080.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should render correctly at 1280x720', async ({ mainWindow }) => {
    await mainWindow.setViewportSize({ width: 1280, height: 720 });
    await mainWindow.waitForTimeout(500);

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow.waitForTimeout(500);

    await expect(mainWindow).toHaveScreenshot('layout-1280x720.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should render correctly at 1024x768', async ({ mainWindow }) => {
    await mainWindow.setViewportSize({ width: 1024, height: 768 });
    await mainWindow.waitForTimeout(500);

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow.waitForTimeout(500);

    await expect(mainWindow).toHaveScreenshot('layout-1024x768.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should not have horizontal scrollbar at standard sizes', async ({
    mainWindow,
  }) => {
    const viewports = [
      { width: 1920, height: 1080, name: '1920x1080' },
      { width: 1280, height: 720, name: '1280x720' },
      { width: 1024, height: 768, name: '1024x768' },
    ];

    for (const viewport of viewports) {
      await mainWindow.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await mainWindow.waitForTimeout(300);

      const hasHorizontalOverflow = await mainWindow.evaluate(() => {
        return (
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
        );
      });

      if (hasHorizontalOverflow) {
        // Get details about which element is overflowing
        const overflowInfo = await mainWindow.evaluate(() => {
          const bodyWidth = document.body.scrollWidth;
          const viewportWidth = document.documentElement.clientWidth;
          return {
            bodyScrollWidth: bodyWidth,
            viewportWidth: viewportWidth,
            overflow: bodyWidth - viewportWidth,
          };
        });

        console.warn(
          `[visual] Horizontal overflow at ${viewport.name}: ${overflowInfo.overflow}px (body: ${overflowInfo.bodyScrollWidth}px, viewport: ${overflowInfo.viewportWidth}px)`
        );
      }

      expect(hasHorizontalOverflow).toBe(false);
    }
  });
});
