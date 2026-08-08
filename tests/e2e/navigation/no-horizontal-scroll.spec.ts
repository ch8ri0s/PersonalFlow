/**
 * Horizontal Overflow Guard
 * Functional layout check (no screenshot baseline): the app must never
 * grow a horizontal scrollbar at standard window sizes.
 *
 * Relocated from tests/e2e/visual/responsive-layouts.spec.ts — the check
 * needs no visual baseline, so it must not hide behind the @visual tag
 * (test:e2e:ci grep-inverts @visual and would never run it).
 */
import { test, expect } from '../fixtures/electron-app.fixture';

test.describe('Horizontal Overflow @regression @navigation', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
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
      // Let layout settle for the new viewport: two animation frames cover
      // the resize-triggered reflow without a fixed sleep.
      await mainWindow.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          })
      );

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
          `[layout] Horizontal overflow at ${viewport.name}: ${overflowInfo.overflow}px (body: ${overflowInfo.bodyScrollWidth}px, viewport: ${overflowInfo.viewportWidth}px)`
        );
      }

      expect(hasHorizontalOverflow).toBe(false);
    }
  });
});
