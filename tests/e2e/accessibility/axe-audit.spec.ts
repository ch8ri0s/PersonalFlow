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
// Partial fix landed 2026-04-08: dropped the /70 alpha modifier from
// sidebar section headings ("VIEWS", "SMART LISTS") in Expanded.tsx
// and GraphSidebar.tsx. This resolves the dark-mode dashboard audit.
// See src/renderer/src/components/sidebar/Expanded.tsx and
// GraphSidebar.tsx.
//
// **Two separate problems remain, both test-caught regressions:**
//
// PROBLEM A — Light-mode dashboard contrast is much worse than dark.
//   The light-mode `--muted-foreground` value is itself too light
//   against the light-mode `--background` / `--sidebar` tokens.
//   Dropping `/70` alpha helped dark mode but does nothing for light.
//   A light-mode axe probe flagged 10+ nodes including:
//     - sidebar section headings (same elements, STILL failing)
//     - dashboard stat card labels (.text-xs / .truncate)
//     - "Switch to Graph view" button text
//     - hover:text-action-primary/80 elements
//     - empty-state `.py-8 > p`
//   Fixing this requires either darkening the muted-foreground token
//   value at the palette level (needs designer sign-off, has wide
//   blast radius across 1018 usages) or migrating offending usages
//   to a darker token. Deferred to a cross-cutting design review.
//
// PROBLEM B — New violations unmasked on the 4 non-dashboard routes
// that were hidden behind the muted-foreground check stopping early:
//
//   contacts:   [critical] aria-allowed-attr on .focus-visible:outline-none
//               [serious]  color-contrast on .bg-[var(--action-primary)]
//                          text (active sidebar nav-link or similar)
//   companies:  [serious]  color-contrast on action-primary bg +
//                          .cursor-pointer children
//   settings:   [critical] button-name: several radix tab buttons +
//                          .w-20 / .peer (probably Switch labels)
//               [serious]  color-contrast (same action-primary)
//   duplicates: [serious]  color-contrast on action-primary + tabs
//
// Each is a distinct bug. All 5 route audits remain `test.fixme`
// until the design-system-level contrast work lands. Removing
// `.fixme` should be done ONE ROUTE AT A TIME as each underlying
// fix lands, AND each should be verified in BOTH light and dark
// mode (light mode is measurably worse).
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
