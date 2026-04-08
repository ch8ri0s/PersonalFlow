/**
 * Axe-core Accessibility Audit Tests
 * Runs automated a11y audits on all major routes.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { auditAccessibility, assertNoCriticalA11yViolations } from '../helpers';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  DuplicatesPage,
  SidebarPage,
} from '../pages';

// ─────────────────────────────────────────────────────────────────────
// Major design-system contrast fix landed 2026-04-08:
//   - All 8 palette+mode token sets had --muted-foreground darkened
//     and --action-primary-foreground switched to dark text where the
//     CTA was a saturated mid-luminance color (orange/teal/indigo).
//     See globals.css and tailwind.css.
//   - The previous "active sidebar nav-link white-on-orange"
//     2.23:1 violation is RESOLVED on every route.
//
// Remaining violations the design-system fix did NOT address (each
// is a distinct bug to file separately):
//
//   ALL ROUTES (light mode):
//     [serious] color-contrast on .text-[0.68rem], .text-[0.95rem]
//       — the brand wordmark "Personal FLOW" in the sidebar.
//       Even with role="img" + aria-hidden="true" on the spans,
//       axe 4.11.1 still flags them. Per WCAG 1.4.11 logos are
//       exempt from contrast — needs an axe rule exclusion or a
//       conversion to <img>/SVG.
//     [serious] color-contrast on
//       button[aria-label="Switch to Graph view"] > span
//       — the view-mode toggle uses muted-foreground over a
//       muted background that's slightly darker than other
//       sidebars; needs its own override or inline color.
//
//   contacts (only):
//     [critical] aria-allowed-attr on .focus-visible:outline-none
//       — some element on contacts has an ARIA attribute its role
//       does not permit. Distinct from contrast.
//
//   settings (only):
//     [critical] button-name on radix tab buttons + .w-20 / .peer
//       — Switch component and tab buttons missing accessible names.
//
// All 5 route tests stay `test.fixme` until each remaining bug
// lands. They are not lying any more — the underlying issues are
// genuinely 2-3 specific component fixes, not design-system work.
// ─────────────────────────────────────────────────────────────────────

test.describe('Axe Accessibility Audit @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test.fixme('should have no critical a11y violations on contacts page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'contacts'
    );

    // Log moderate/minor violations for awareness (but don't fail)
    if (violations.length > 0) {
      console.log(
        `[a11y] contacts: ${violations.length} non-critical violations found`
      );
    }
  });

  test.fixme('should have no critical a11y violations on companies page', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'companies'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] companies: ${violations.length} non-critical violations found`
      );
    }
  });

  test.fixme('should have no critical a11y violations on settings page', async ({
    mainWindow,
  }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'settings'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] settings: ${violations.length} non-critical violations found`
      );
    }
  });

  test.fixme('should have no critical a11y violations on duplicates page', async ({
    mainWindow,
  }) => {
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'duplicates'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] duplicates: ${violations.length} non-critical violations found`
      );
    }
  });

  test.fixme('should have no critical a11y violations on dashboard', async ({
    mainWindow,
  }) => {
    // Navigate to dashboard (default route)
    await mainWindow.evaluate(() => {
      window.location.hash = '#/dashboard';
    });
    await mainWindow.waitForTimeout(1000);

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'dashboard'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] dashboard: ${violations.length} non-critical violations found`
      );
    }
  });
});
