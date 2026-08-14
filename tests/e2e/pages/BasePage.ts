/**
 * Base Page Object Model
 * Provides common navigation, modal, and assertion helpers.
 */
import { Page } from '@playwright/test';
import { assertNoRawTranslationKeys } from '../helpers/i18n-scanner';

export abstract class BasePage {
  constructor(protected readonly page: Page) {}

  /** Navigate to a route via the sidebar link. */
  async clickNavLink(route: string): Promise<void> {
    // Sidebar nav links use pattern:
    //   sidebar-{expanded|collapsed}-content-nav-link-{route}
    // The `-content` segment comes from Sidebar/index.tsx passing
    // `data-testid={${dataTestId}-expanded-content}` to ExpandedSidebar,
    // which then cascades the prefix down to every nav item.
    const link = this.page
      .locator(
        `[data-testid="sidebar-expanded-content-nav-link-${route}"], [data-testid="sidebar-collapsed-content-nav-link-${route}"]`
      )
      .first();
    await link.click();
    // Hash URL is file://.../index.html#/contacts — the `#` is not
    // preceded by a path separator, so the glob `**/#/...` never
    // matches in Playwright's URL matcher. Use a regex.
    await this.page.waitForURL(new RegExp(`#/${route}(\\b|$)`), {
      timeout: 5000,
    });
  }

  /** Get the current hash route (e.g. "contacts", "settings"). */
  getCurrentRoute(): string {
    const hash = new URL(this.page.url()).hash;
    return hash.replace(/^#\/?/, '').split('/')[0] || 'dashboard';
  }

  /** Dismiss any open modals by pressing Escape. */
  async dismissModals(): Promise<void> {
    const dialog = this.page.locator('[role="dialog"]');
    if ((await dialog.count()) > 0) {
      await this.page.keyboard.press('Escape');
      await dialog
        .first()
        .waitFor({ state: 'hidden', timeout: 3000 })
        .catch(() => {});
    }
  }

  /** Assert no raw i18n keys are visible on the current page. */
  async assertNoI18nViolations(): Promise<void> {
    await assertNoRawTranslationKeys(this.page);
  }

  /** Wait for loading to complete (no loading indicators visible). */
  async waitForLoaded(testId: string, timeout = 10_000): Promise<void> {
    // Wait for the page container to exist
    await this.page.locator(`[data-testid="${testId}"]`).waitFor({ timeout });
    // Wait for any loading indicator to disappear. A zero-wait `count()`
    // here is a race: the container often mounts a frame BEFORE the page
    // kicks off its data fetch, so `count()` returns 0, the guard is
    // skipped, and the caller proceeds against a page that is about to
    // flip into its loading state. Instead, give the indicator a short
    // window to appear at all; only if it does appear do we wait for it
    // to go away ('hidden' also covers detached in Playwright semantics).
    const loading = this.page.locator(`[data-testid="${testId}-loading"]`);
    const appeared = await loading
      .waitFor({ state: 'attached', timeout: 500 })
      .then(() => true)
      .catch(() => false); // never appeared within the window — page rendered instantly
    if (appeared) {
      await loading.waitFor({ state: 'hidden', timeout });
    }
  }

  /** Take a quick screenshot for debugging. */
  async screenshot(name: string): Promise<void> {
    await this.page.screenshot({
      path: `tests/e2e-reports/screenshots/${name}.png`,
      fullPage: true,
    });
  }
}
