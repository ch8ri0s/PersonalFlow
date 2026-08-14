/**
 * Axe-core Accessibility Audit Tests
 * Runs automated a11y audits on all major routes.
 *
 * Consolidation note: this previously launched Electron once per route
 * (contacts / companies / settings / duplicates / dashboard = 5 launches).
 * A single Electron launch is ~5-8s on CI, so the per-route split cost ~5x
 * that for zero added coverage — each route audit is independent and
 * read-only. We now audit every route inside ONE launched instance and
 * aggregate criticals per route, so a failure still names the exact route
 * (and every failing route is reported, not just the first).
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { auditAccessibility } from '../helpers';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  DuplicatesPage,
} from '../pages';
import type { Page } from '@playwright/test';

/**
 * Each route knows how to bring itself on-screen. `open` must leave the
 * route rendered and settled so axe audits the intended surface.
 */
interface AuditableRoute {
  name: string;
  open: (win: Page) => Promise<void>;
}

const ROUTES: AuditableRoute[] = [
  {
    name: 'contacts',
    open: async (win) => {
      const page = new ContactsListPage(win);
      await page.navigate();
      await page.assertLoaded();
    },
  },
  {
    name: 'companies',
    open: async (win) => {
      const page = new CompaniesListPage(win);
      await page.navigate();
      await page.assertLoaded();
    },
  },
  {
    name: 'settings',
    open: async (win) => {
      const page = new SettingsPage(win);
      await page.navigate();
      await page.assertLoaded();
    },
  },
  {
    name: 'duplicates',
    open: async (win) => {
      const page = new DuplicatesPage(win);
      await page.navigate();
      await page.assertLoaded();
    },
  },
  {
    name: 'dashboard',
    open: async (win) => {
      // Dashboard is the default route — navigate via hash. `window` inside
      // evaluate() is the browser global (evaluate does not capture Node
      // closure vars), not the `win` Page handle.
      await win.evaluate(() => {
        window.location.hash = '#/dashboard';
      });
      // Auto-waiting load signal instead of a fixed sleep: the stat cards
      // render only once the dashboard route has mounted and loaded.
      await expect(win.locator('[data-testid="stat-contacts"]')).toBeVisible({
        timeout: 10000,
      });
    },
  },
];

test.describe('Axe Accessibility Audit @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should have no critical a11y violations on any main route', async ({
    mainWindow,
  }) => {
    // Accumulate a human-readable line per critical/serious violation,
    // tagged with its route, so one launch reports EVERY failing route.
    const criticalFailures: string[] = [];

    for (const route of ROUTES) {
      await route.open(mainWindow);

      const violations = await auditAccessibility(mainWindow, route.name);
      const critical = violations.filter(
        (v) => v.severity === 'critical' || v.severity === 'serious'
      );

      for (const v of critical) {
        criticalFailures.push(
          `[${route.name}] [${v.severity}] ${v.rule}: ${v.description}\n    Nodes: ${v.nodes
            .map((n) => n.join(' > '))
            .join(', ')}`
        );
      }

      // Log moderate/minor violations for awareness (but don't fail).
      const nonCritical = violations.length - critical.length;
      if (nonCritical > 0) {
        console.log(
          `[a11y] ${route.name}: ${nonCritical} non-critical violation(s) found`
        );
      }
    }

    expect(
      criticalFailures,
      `Critical/serious a11y violations found:\n${criticalFailures.join('\n')}`
    ).toEqual([]);
  });
});
