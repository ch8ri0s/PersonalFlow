/**
 * Accessibility Testing Utilities for PersonalFlow CRM
 *
 * This module provides utilities for accessibility (a11y) testing
 * using axe-core with Playwright. Supports WCAG 2.1 AA compliance
 * and provides detailed violation reporting.
 *
 * @module accessibility
 *
 * Installation (if not already installed):
 * npm install --save-dev @axe-core/playwright
 *
 * @example
 * ```typescript
 * import { injectAxe, checkA11y, A11yHelper } from './utils/accessibility';
 *
 * test('contacts page is accessible', async ({ page }) => {
 *   await page.goto('/contacts');
 *   await injectAxe(page);
 *   await checkA11y(page);
 * });
 * ```
 */

import { Page, Locator, expect } from '@playwright/test';

/**
 * WCAG 2.1 conformance levels
 */
export type WCAGLevel = 'A' | 'AA' | 'AAA';

/**
 * Axe impact levels
 */
export type ImpactLevel = 'minor' | 'moderate' | 'serious' | 'critical';

/**
 * Accessibility violation from axe-core
 */
export interface A11yViolation {
  id: string;
  impact: ImpactLevel;
  description: string;
  help: string;
  helpUrl: string;
  nodes: {
    html: string;
    target: string[];
    failureSummary: string;
  }[];
  tags: string[];
}

/**
 * Accessibility audit result
 */
export interface A11yAuditResult {
  passed: boolean;
  violations: A11yViolation[];
  passes: number;
  incomplete: number;
  inapplicable: number;
}

/**
 * Accessibility check options
 */
export interface A11yCheckOptions {
  /** WCAG conformance level */
  level?: WCAGLevel;
  /** Specific rules to run (empty = all rules) */
  runOnly?: string[];
  /** Rules to exclude */
  exclude?: string[];
  /** Element selectors to include in audit */
  includeSelectors?: string[];
  /** Element selectors to exclude from audit */
  excludeSelectors?: string[];
  /** Minimum impact level to report as failure */
  minImpact?: ImpactLevel;
  /** Whether to throw on violations */
  throwOnViolation?: boolean;
}

/**
 * Default accessibility check options
 */
export const DEFAULT_A11Y_OPTIONS: A11yCheckOptions = {
  level: 'AA',
  minImpact: 'serious',
  throwOnViolation: true,
  excludeSelectors: [
    // Exclude known third-party components
    '[data-radix-portal]', // Radix UI portals
    '.monaco-editor', // Monaco editor if used
  ],
};

/**
 * WCAG 2.1 rule tags by level
 */
const WCAG_TAGS: Record<WCAGLevel, string[]> = {
  A: ['wcag2a', 'wcag21a'],
  AA: ['wcag2a', 'wcag21a', 'wcag2aa', 'wcag21aa'],
  AAA: ['wcag2a', 'wcag21a', 'wcag2aa', 'wcag21aa', 'wcag2aaa', 'wcag21aaa'],
};

/**
 * Impact level severity order
 */
const IMPACT_ORDER: ImpactLevel[] = [
  'minor',
  'moderate',
  'serious',
  'critical',
];

/**
 * Inject axe-core into the page
 *
 * @param page - Playwright page
 */
export async function injectAxe(page: Page): Promise<void> {
  try {
    // Check if axe-core/playwright is installed by trying to require it
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const axePlaywright = require('@axe-core/playwright');
    await axePlaywright.injectAxe(page);
  } catch {
    // Fallback: inject axe-core from CDN
    await page.addScriptTag({
      url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.8.3/axe.min.js',
    });
    // Wait for axe to be available
    await page.waitForFunction(
      () => typeof (window as any).axe !== 'undefined'
    );
  }
}

/**
 * Run accessibility audit on the page
 *
 * @param page - Playwright page
 * @param options - Audit options
 * @returns Audit result
 */
export async function checkA11y(
  page: Page,
  options: A11yCheckOptions = {}
): Promise<A11yAuditResult> {
  const opts = { ...DEFAULT_A11Y_OPTIONS, ...options };

  try {
    // Try to use @axe-core/playwright if available
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const axePlaywright = require('@axe-core/playwright');
    const results = await axePlaywright.checkA11y(page, undefined, {
      detailedReport: true,
      detailedReportOptions: {
        html: true,
      },
    });

    // Filter violations by impact level
    const filteredViolations = filterViolationsByImpact(
      results.violations || [],
      opts.minImpact || 'serious'
    );

    const result: A11yAuditResult = {
      passed: filteredViolations.length === 0,
      violations: filteredViolations,
      passes: results.passes?.length || 0,
      incomplete: results.incomplete?.length || 0,
      inapplicable: results.inapplicable?.length || 0,
    };

    if (opts.throwOnViolation && !result.passed) {
      throw new A11yError(result.violations);
    }

    return result;
  } catch (error) {
    if (error instanceof A11yError) {
      throw error;
    }

    // Fallback to direct axe.run() if @axe-core/playwright is not available
    return await runAxeDirectly(page, opts);
  }
}

/**
 * Run axe-core directly in the page
 */
async function runAxeDirectly(
  page: Page,
  options: A11yCheckOptions
): Promise<A11yAuditResult> {
  // Ensure axe is injected
  const axeExists = await page.evaluate(
    () => typeof (window as any).axe !== 'undefined'
  );
  if (!axeExists) {
    await injectAxe(page);
  }

  // Build axe configuration
  const axeOptions: Record<string, any> = {};

  if (options.level) {
    axeOptions.runOnly = {
      type: 'tag',
      values: WCAG_TAGS[options.level],
    };
  }

  if (options.runOnly && options.runOnly.length > 0) {
    axeOptions.runOnly = {
      type: 'rule',
      values: options.runOnly,
    };
  }

  if (options.exclude && options.exclude.length > 0) {
    axeOptions.rules = options.exclude.reduce(
      (acc, rule) => {
        acc[rule] = { enabled: false };
        return acc;
      },
      {} as Record<string, { enabled: boolean }>
    );
  }

  // Run axe
  const results = await page.evaluate(async (opts) => {
    return await (window as any).axe.run(document, opts);
  }, axeOptions);

  // Filter violations by impact level
  const filteredViolations = filterViolationsByImpact(
    results.violations || [],
    options.minImpact || 'serious'
  );

  const result: A11yAuditResult = {
    passed: filteredViolations.length === 0,
    violations: filteredViolations,
    passes: results.passes?.length || 0,
    incomplete: results.incomplete?.length || 0,
    inapplicable: results.inapplicable?.length || 0,
  };

  if (options.throwOnViolation && !result.passed) {
    throw new A11yError(result.violations);
  }

  return result;
}

/**
 * Filter violations by minimum impact level
 */
function filterViolationsByImpact(
  violations: A11yViolation[],
  minImpact: ImpactLevel
): A11yViolation[] {
  const minIndex = IMPACT_ORDER.indexOf(minImpact);
  return violations.filter((v) => {
    const violationIndex = IMPACT_ORDER.indexOf(v.impact);
    return violationIndex >= minIndex;
  });
}

/**
 * Check accessibility of a specific element
 *
 * @param locator - Playwright locator
 * @param options - Audit options
 */
export async function checkElementA11y(
  locator: Locator,
  options: A11yCheckOptions = {}
): Promise<A11yAuditResult> {
  const page = locator.page();
  await injectAxe(page);

  // Get element selector
  const selector = await locator.evaluate((el) => {
    if (el.id) return `#${el.id}`;
    if (el.className) return `.${el.className.split(' ').join('.')}`;
    return el.tagName.toLowerCase();
  });

  const opts = {
    ...DEFAULT_A11Y_OPTIONS,
    ...options,
    includeSelectors: [selector],
  };
  return checkA11y(page, opts);
}

/**
 * Custom error for accessibility violations
 */
export class A11yError extends Error {
  violations: A11yViolation[];

  constructor(violations: A11yViolation[]) {
    const message = formatViolations(violations);
    super(`Accessibility violations found:\n${message}`);
    this.name = 'A11yError';
    this.violations = violations;
  }
}

/**
 * Format violations for readable output
 */
export function formatViolations(violations: A11yViolation[]): string {
  return violations
    .map((v, i) => {
      const nodes = v.nodes
        .slice(0, 3)
        .map((n) => `    - ${n.target.join(' > ')}\n      ${n.failureSummary}`)
        .join('\n');

      const moreNodes =
        v.nodes.length > 3 ? `\n    ... and ${v.nodes.length - 3} more` : '';

      return `
${i + 1}. [${v.impact.toUpperCase()}] ${v.id}: ${v.description}
   Help: ${v.help}
   More info: ${v.helpUrl}
   Affected elements:
${nodes}${moreNodes}`;
    })
    .join('\n');
}

/**
 * Accessibility helper class for page-level testing
 */
export class A11yHelper {
  private page: Page;
  private options: A11yCheckOptions;
  private injected: boolean = false;

  constructor(page: Page, options: A11yCheckOptions = {}) {
    this.page = page;
    this.options = { ...DEFAULT_A11Y_OPTIONS, ...options };
  }

  /**
   * Inject axe-core (call once per page load)
   */
  async inject(): Promise<void> {
    if (!this.injected) {
      await injectAxe(this.page);
      this.injected = true;
    }
  }

  /**
   * Run full page audit
   */
  async audit(options?: A11yCheckOptions): Promise<A11yAuditResult> {
    await this.inject();
    return checkA11y(this.page, { ...this.options, ...options });
  }

  /**
   * Audit a specific region
   */
  async auditRegion(
    selector: string,
    options?: A11yCheckOptions
  ): Promise<A11yAuditResult> {
    await this.inject();
    const locator = this.page.locator(selector).first();
    await locator.waitFor({ state: 'visible' });
    return checkElementA11y(locator, { ...this.options, ...options });
  }

  /**
   * Assert no critical/serious violations
   */
  async assertAccessible(options?: A11yCheckOptions): Promise<void> {
    const result = await this.audit({
      ...options,
      throwOnViolation: true,
    });
    expect(result.passed).toBe(true);
  }

  /**
   * Get violation count by impact level
   */
  async getViolationCounts(): Promise<Record<ImpactLevel, number>> {
    const result = await this.audit({ throwOnViolation: false });
    const counts: Record<ImpactLevel, number> = {
      minor: 0,
      moderate: 0,
      serious: 0,
      critical: 0,
    };

    for (const violation of result.violations) {
      counts[violation.impact]++;
    }

    return counts;
  }

  /**
   * Check color contrast compliance
   */
  async checkColorContrast(
    options?: A11yCheckOptions
  ): Promise<A11yAuditResult> {
    return this.audit({
      ...options,
      runOnly: ['color-contrast'],
    });
  }

  /**
   * Check keyboard navigation
   */
  async checkKeyboardAccess(
    options?: A11yCheckOptions
  ): Promise<A11yAuditResult> {
    return this.audit({
      ...options,
      runOnly: ['focus-visible', 'keyboard', 'tabindex', 'skip-link'],
    });
  }

  /**
   * Check form accessibility
   */
  async checkForms(options?: A11yCheckOptions): Promise<A11yAuditResult> {
    return this.audit({
      ...options,
      runOnly: [
        'autocomplete-valid',
        'form-field-multiple-labels',
        'label',
        'label-content-name-mismatch',
        'label-title-only',
        'select-name',
      ],
    });
  }

  /**
   * Check image accessibility
   */
  async checkImages(options?: A11yCheckOptions): Promise<A11yAuditResult> {
    return this.audit({
      ...options,
      runOnly: [
        'image-alt',
        'image-redundant-alt',
        'input-image-alt',
        'role-img-alt',
        'svg-img-alt',
      ],
    });
  }

  /**
   * Check heading structure
   */
  async checkHeadings(options?: A11yCheckOptions): Promise<A11yAuditResult> {
    return this.audit({
      ...options,
      runOnly: ['empty-heading', 'heading-order', 'page-has-heading-one'],
    });
  }
}

/**
 * Create an A11y helper for a page
 */
export function createA11yHelper(
  page: Page,
  options?: A11yCheckOptions
): A11yHelper {
  return new A11yHelper(page, options);
}

/**
 * Common selectors to exclude from accessibility checks
 */
export const COMMON_EXCLUSIONS = {
  /** Third-party widgets */
  thirdParty: [
    '[data-radix-portal]',
    '.monaco-editor',
    'iframe',
    '[data-testid="third-party"]',
  ],
  /** Loading states (often have accessibility issues during loading) */
  loading: ['[data-loading="true"]', '.skeleton', '[role="progressbar"]'],
  /** Charts and graphs (complex accessibility) */
  charts: ['canvas', '.recharts-wrapper', '[data-testid*="chart"]'],
};

/**
 * PersonalFlow-specific accessibility presets
 */
export const PERSONALFLOW_A11Y_PRESETS = {
  /** Standard page audit */
  page: {
    level: 'AA' as WCAGLevel,
    minImpact: 'serious' as ImpactLevel,
    excludeSelectors: [
      ...COMMON_EXCLUSIONS.thirdParty,
      ...COMMON_EXCLUSIONS.loading,
    ],
  },
  /** Form-focused audit */
  form: {
    level: 'AA' as WCAGLevel,
    minImpact: 'moderate' as ImpactLevel,
    runOnly: [
      'label',
      'aria-required-attr',
      'aria-valid-attr',
      'button-name',
      'duplicate-id',
      'form-field-multiple-labels',
      'input-button-name',
      'input-image-alt',
    ],
  },
  /** Modal dialog audit */
  modal: {
    level: 'AA' as WCAGLevel,
    minImpact: 'serious' as ImpactLevel,
    runOnly: ['aria-dialog-name', 'focus-trap', 'button-name', 'label'],
  },
  /** Navigation audit */
  navigation: {
    level: 'AA' as WCAGLevel,
    minImpact: 'moderate' as ImpactLevel,
    runOnly: [
      'landmark-banner-is-top-level',
      'landmark-contentinfo-is-top-level',
      'landmark-main-is-top-level',
      'landmark-one-main',
      'landmark-unique',
      'region',
      'skip-link',
    ],
  },
};
