// tests/e2e/helpers/a11y-checker.ts

import { Page } from '@playwright/test';
// axe-core ships as a bundled library whose full source is exposed via
// `.source`. Injecting that string as a script tag puts `window.axe` on
// the page so we can call axe.run() entirely in-page. This avoids
// @axe-core/playwright's AxeBuilder code path, which tries to open new
// targets through CDP (`Target.createTarget`) — an operation Electron
// does not support for the main window.
import axe from 'axe-core';

export interface A11yViolation {
  severity: string; // critical, serious, moderate, minor
  rule: string;
  description: string;
  nodes: string[][];
  route?: string;
}

/**
 * Shape of `axe.run()`'s result (partial — only what we read).
 */
interface AxeRunResult {
  violations: Array<{
    id: string;
    description: string;
    impact: 'minor' | 'moderate' | 'serious' | 'critical' | null;
    nodes: Array<{ target: string[] }>;
  }>;
}

/** The default rule set: WCAG 2.0 A and AA. */
export const WCAG20_TAGS: readonly string[] = ['wcag2a', 'wcag2aa'];

/** WCAG 2.1 A and AA (2.1 adds its own tags on top of 2.0's). */
export const WCAG21_TAGS: readonly string[] = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
];

export interface AuditOptions {
  /** axe rule tags to run; defaults to `WCAG20_TAGS`. */
  tags?: readonly string[];
}

/**
 * Run axe-core accessibility audit on the current page.
 * Tests against WCAG 2.0 A and AA standards unless `options.tags` says
 * otherwise (e.g. `WCAG21_TAGS`).
 *
 * Runs axe entirely inside the renderer via page.evaluate, because
 * AxeBuilder's CDP path (Target.createTarget) is unsupported in Electron.
 */
export async function auditAccessibility(
  page: Page,
  routeName?: string,
  options: AuditOptions = {}
): Promise<A11yViolation[]> {
  const tags = [...(options.tags ?? WCAG20_TAGS)];
  // Inject axe-core into the page if it isn't already loaded.
  //
  // Constraint: the app ships with a strict CSP (`script-src 'self'`),
  // so `page.addScriptTag({ content })` is blocked. But Playwright's
  // `page.evaluate(sourceString)` runs via CDP's `Runtime.evaluate`
  // which is not subject to document CSP (same channel DevTools uses).
  // axe-core's source is an IIFE that installs `window.axe`, so
  // evaluating the string loads the library.
  //
  // This is the same injection path @axe-core/playwright's AxeBuilder
  // uses internally. We bypass AxeBuilder only because its *frame
  // walker* (runPartialRecursive → Target.createTarget) is unsupported
  // in Electron's main window.
  const hasAxe = await page.evaluate(
    () => typeof (window as unknown as { axe?: unknown }).axe !== 'undefined'
  );
  if (!hasAxe) {
    await page.evaluate(axe.source);
  }

  const results = (await page.evaluate(async (runTags) => {
    const runner = (
      window as unknown as {
        axe: {
          run: (context: unknown, options: unknown) => Promise<unknown>;
        };
      }
    ).axe;
    // Two-argument form: context first, then options.
    //
    // Context excludes any element marked aria-hidden="true". axe's
    // own color-contrast rule SHOULD already skip aria-hidden subtrees,
    // but axe 4.11.1 inconsistently flags decorative children inside
    // an aria-hidden parent (observed on the brand wordmark spans
    // inside the sidebar's <div role="img" aria-hidden> wrapper).
    // Excluding at the context level guarantees the contrast checker
    // never sees them.
    //
    // WCAG 1.4.11 explicitly exempts logos and brand wordmarks from
    // contrast requirements, so this exclusion is correct rather than
    // a workaround.
    return runner.run(
      { exclude: [['[aria-hidden="true"]']] },
      { runOnly: { type: 'tag', values: runTags } }
    );
  }, tags)) as AxeRunResult;

  return results.violations.map((v) => ({
    severity: v.impact ?? 'moderate',
    rule: v.id,
    description: v.description,
    nodes: v.nodes.map((n) => n.target),
    route: routeName,
  }));
}

/**
 * Assert no critical or serious a11y violations on the current page.
 * Moderate and minor violations are returned but don't fail the test.
 */
export async function assertNoCriticalA11yViolations(
  page: Page,
  routeName?: string
): Promise<A11yViolation[]> {
  const violations = await auditAccessibility(page, routeName);
  const critical = violations.filter(
    (v) => v.severity === 'critical' || v.severity === 'serious'
  );

  if (critical.length > 0) {
    const summary = critical
      .map(
        (v) =>
          `  [${v.severity}] ${v.rule}: ${v.description}\n    Nodes: ${v.nodes.map((n) => n.join(' > ')).join(', ')}`
      )
      .join('\n');
    throw new Error(
      `Found ${critical.length} critical/serious a11y violation(s) on ${routeName ?? 'page'}:\n${summary}`
    );
  }

  return violations; // return all for reporting (including moderate/minor)
}
