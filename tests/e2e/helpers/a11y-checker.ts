// tests/e2e/helpers/a11y-checker.ts

import { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export interface A11yViolation {
  severity: string; // critical, serious, moderate, minor
  rule: string;
  description: string;
  nodes: string[][];
  route?: string;
}

/**
 * Run axe-core accessibility audit on the current page.
 * Tests against WCAG 2.0 A and AA standards.
 */
export async function auditAccessibility(
  page: Page,
  routeName?: string
): Promise<A11yViolation[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();

  return results.violations.map((v) => ({
    severity: v.impact ?? 'moderate',
    rule: v.id,
    description: v.description,
    nodes: v.nodes.map((n) => n.target as string[]),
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
