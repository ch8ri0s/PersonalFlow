/**
 * Visual Regression Testing Utilities
 *
 * This module provides utilities for visual regression testing
 * including screenshot comparison, baseline management, and
 * component-specific visual assertions.
 *
 * @module visual-regression
 */

import { Page, Locator, expect } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';

/**
 * Visual comparison options
 */
export interface VisualComparisonOptions {
  /** Maximum allowed pixel difference (0-1) */
  threshold?: number;
  /** Maximum allowed different pixels (0-1 percentage) */
  maxDiffPixelRatio?: number;
  /** Mask regions to ignore (selectors or coordinates) */
  mask?: string[] | { x: number; y: number; width: number; height: number }[];
  /** Animation settling time in ms */
  animations?: 'disabled' | 'allow' | number;
  /** Scale factor for comparison */
  scale?: 'css' | 'device';
  /** Capture full page or viewport */
  fullPage?: boolean;
  /** Custom name for the snapshot */
  name?: string;
}

/**
 * Visual regression test result
 */
export interface VisualTestResult {
  passed: boolean;
  diffPixels?: number;
  diffPercentage?: number;
  baselinePath?: string;
  actualPath?: string;
  diffPath?: string;
}

/**
 * Component visual state for testing
 */
export type ComponentState =
  | 'default'
  | 'hover'
  | 'focus'
  | 'active'
  | 'disabled'
  | 'loading'
  | 'error'
  | 'empty'
  | 'populated';

/**
 * Default visual comparison thresholds
 */
export const DEFAULT_THRESHOLDS = {
  /** Strict threshold for pixel-perfect comparison */
  strict: 0,
  /** Standard threshold for minor anti-aliasing differences */
  standard: 0.1,
  /** Lenient threshold for dynamic content */
  lenient: 0.2,
  /** Very lenient for content with animations */
  dynamic: 0.3,
};

/**
 * Visual regression test helper class
 */
export class VisualRegressionHelper {
  private page: Page;
  private baselineDir: string;
  private actualDir: string;
  private diffDir: string;

  constructor(
    page: Page,
    options: {
      baselineDir?: string;
      actualDir?: string;
      diffDir?: string;
    } = {}
  ) {
    this.page = page;
    this.baselineDir =
      options.baselineDir ||
      path.join(process.cwd(), 'tests/e2e/visual-baselines');
    this.actualDir =
      options.actualDir ||
      path.join(process.cwd(), 'tests/e2e-results/visual-actual');
    this.diffDir =
      options.diffDir ||
      path.join(process.cwd(), 'tests/e2e-results/visual-diff');

    // Ensure directories exist
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    [this.baselineDir, this.actualDir, this.diffDir].forEach((dir) => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  /**
   * Take a full page screenshot and compare with baseline
   *
   * @param name - Unique name for this visual test
   * @param options - Comparison options
   */
  async compareFullPage(
    name: string,
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    const snapshotName = `${name}-full-page`;
    await this.prepareForScreenshot(options);

    const animationsSetting =
      typeof options.animations === 'number'
        ? 'disabled'
        : (options.animations ?? 'disabled');

    await expect(this.page).toHaveScreenshot(`${snapshotName}.png`, {
      threshold: options.threshold ?? DEFAULT_THRESHOLDS.standard,
      maxDiffPixelRatio: options.maxDiffPixelRatio ?? 0.01,
      fullPage: options.fullPage ?? true,
      mask: await this.resolveSelectors(options.mask),
      animations: animationsSetting,
      scale: options.scale ?? 'css',
    });
  }

  /**
   * Take an element screenshot and compare with baseline
   *
   * @param locator - Element locator
   * @param name - Unique name for this visual test
   * @param options - Comparison options
   */
  async compareElement(
    locator: Locator,
    name: string,
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    await this.prepareForScreenshot(options);

    const animationsSetting =
      typeof options.animations === 'number'
        ? 'disabled'
        : (options.animations ?? 'disabled');

    await expect(locator).toHaveScreenshot(`${name}.png`, {
      threshold: options.threshold ?? DEFAULT_THRESHOLDS.standard,
      maxDiffPixelRatio: options.maxDiffPixelRatio ?? 0.01,
      mask: await this.resolveSelectors(options.mask),
      animations: animationsSetting,
      scale: options.scale ?? 'css',
    });
  }

  /**
   * Compare a component in multiple states
   *
   * @param selector - Component selector
   * @param name - Base name for visual tests
   * @param states - States to capture
   * @param options - Comparison options
   */
  async compareComponentStates(
    selector: string,
    name: string,
    states: ComponentState[],
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    const element = this.page.locator(selector).first();
    await element.waitFor({ state: 'visible' });

    for (const state of states) {
      const stateName = `${name}-${state}`;

      switch (state) {
        case 'hover':
          await element.hover();
          break;
        case 'focus':
          await element.focus();
          break;
        case 'active':
          await element.hover();
          await this.page.mouse.down();
          break;
        default:
          // Default, disabled, loading, error, empty, populated
          // These should be set up by the test before calling
          break;
      }

      await this.compareElement(element, stateName, options);

      // Reset state
      if (state === 'active') {
        await this.page.mouse.up();
      }
      if (state === 'hover' || state === 'focus') {
        await this.page.mouse.move(0, 0);
        await this.page.locator('body').click({ position: { x: 0, y: 0 } });
      }
    }
  }

  /**
   * Compare a responsive component at multiple viewport sizes
   *
   * @param selector - Component selector
   * @param name - Base name for visual tests
   * @param viewports - Viewports to test
   * @param options - Comparison options
   */
  async compareResponsive(
    selector: string,
    name: string,
    viewports: { name: string; width: number; height: number }[] = [
      { name: 'mobile', width: 375, height: 667 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'desktop', width: 1280, height: 720 },
      { name: 'wide', width: 1920, height: 1080 },
    ],
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    const originalViewport = this.page.viewportSize();
    const element = this.page.locator(selector).first();

    for (const viewport of viewports) {
      await this.page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      // Wait for layout to stabilize
      await this.page.waitForTimeout(200);

      const viewportName = `${name}-${viewport.name}`;
      await this.compareElement(element, viewportName, options);
    }

    // Restore original viewport
    if (originalViewport) {
      await this.page.setViewportSize(originalViewport);
    }
  }

  /**
   * Take a snapshot with masked dynamic content
   *
   * @param name - Snapshot name
   * @param dynamicSelectors - Selectors for dynamic content to mask
   * @param options - Additional options
   */
  async compareWithMaskedDynamicContent(
    name: string,
    dynamicSelectors: string[],
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    const masks = [
      ...(options.mask || []),
      ...dynamicSelectors,
    ] as VisualComparisonOptions['mask'];

    await this.compareFullPage(name, {
      ...options,
      mask: masks,
    });
  }

  /**
   * Compare theme variants (light/dark mode)
   *
   * @param name - Base name for visual tests
   * @param selector - Optional element selector (full page if not provided)
   * @param options - Comparison options
   */
  async compareThemeVariants(
    name: string,
    selector?: string,
    options: VisualComparisonOptions = {}
  ): Promise<void> {
    // Capture light mode
    await this.page.emulateMedia({ colorScheme: 'light' });
    await this.page.waitForTimeout(100);

    if (selector) {
      await this.compareElement(
        this.page.locator(selector).first(),
        `${name}-light`,
        options
      );
    } else {
      await this.compareFullPage(`${name}-light`, options);
    }

    // Capture dark mode
    await this.page.emulateMedia({ colorScheme: 'dark' });
    await this.page.waitForTimeout(100);

    if (selector) {
      await this.compareElement(
        this.page.locator(selector).first(),
        `${name}-dark`,
        options
      );
    } else {
      await this.compareFullPage(`${name}-dark`, options);
    }
  }

  /**
   * Prepare page for consistent screenshots
   */
  private async prepareForScreenshot(
    options: VisualComparisonOptions
  ): Promise<void> {
    // Wait for animations to complete (if not disabled)
    if (options.animations === 'allow') {
      await this.page.waitForTimeout(500);
    } else if (typeof options.animations === 'number') {
      await this.page.waitForTimeout(options.animations);
    } else {
      // Disable animations for consistent screenshots
      await this.page.addStyleTag({
        content: `
          *, *::before, *::after {
            animation-duration: 0s !important;
            animation-delay: 0s !important;
            transition-duration: 0s !important;
            transition-delay: 0s !important;
          }
        `,
      });
    }

    // Wait for fonts to load
    await this.page.evaluate(() => document.fonts.ready);

    // Wait for images to load
    await this.page.evaluate(async () => {
      const images = Array.from(document.images);
      await Promise.all(
        images
          .filter((img) => !img.complete)
          .map(
            (img) =>
              new Promise((resolve) => {
                img.onload = img.onerror = resolve;
              })
          )
      );
    });

    // Small delay for rendering to stabilize
    await this.page.waitForTimeout(100);
  }

  /**
   * Resolve selector strings to locators for masking
   */
  private async resolveSelectors(
    masks?: VisualComparisonOptions['mask']
  ): Promise<Locator[] | undefined> {
    if (!masks || masks.length === 0) {
      return undefined;
    }

    const result: Locator[] = [];
    for (const mask of masks) {
      if (typeof mask === 'string') {
        result.push(this.page.locator(mask));
      }
      // Coordinate-based masks are handled by Playwright directly
    }

    return result.length > 0 ? result : undefined;
  }

  /**
   * Update baselines for a specific test or pattern
   * Only use when intentionally updating baselines
   */
  async updateBaseline(name: string): Promise<void> {
    const actualPath = path.join(this.actualDir, `${name}.png`);
    const baselinePath = path.join(this.baselineDir, `${name}.png`);

    if (fs.existsSync(actualPath)) {
      fs.copyFileSync(actualPath, baselinePath);
    }
  }
}

/**
 * Common selectors for dynamic content that should be masked
 */
export const DYNAMIC_CONTENT_SELECTORS = {
  /** Timestamps and dates */
  timestamps: [
    '[data-testid*="timestamp"]',
    '[data-testid*="date"]',
    'time',
    '.timestamp',
    '.date',
  ],
  /** User avatars (may vary) */
  avatars: ['[data-testid*="avatar"]', '.avatar', 'img[alt*="avatar"]'],
  /** Loading indicators */
  loading: [
    '[data-testid*="loading"]',
    '[data-testid*="spinner"]',
    '.loading',
    '.spinner',
    '[role="progressbar"]',
  ],
  /** Random IDs or generated content */
  generatedIds: ['[data-testid*="id-"]', '.entity-id', '.record-id'],
  /** Charts and graphs (often have animations) */
  charts: [
    'canvas',
    'svg.chart',
    '[data-testid*="chart"]',
    '.recharts-wrapper',
  ],
};

/**
 * Create a new visual regression helper for a page
 */
export function createVisualHelper(page: Page): VisualRegressionHelper {
  return new VisualRegressionHelper(page);
}

/**
 * Standard visual test for PersonalFlow components
 */
export async function standardVisualTest(
  page: Page,
  componentName: string,
  selector: string,
  options: {
    states?: ComponentState[];
    responsive?: boolean;
    themes?: boolean;
    mask?: string[];
  } = {}
): Promise<void> {
  const helper = createVisualHelper(page);
  const baseOptions: VisualComparisonOptions = {
    threshold: DEFAULT_THRESHOLDS.standard,
    mask: options.mask,
  };

  // Default state
  await helper.compareElement(
    page.locator(selector).first(),
    componentName,
    baseOptions
  );

  // Multiple states
  if (options.states && options.states.length > 0) {
    await helper.compareComponentStates(
      selector,
      componentName,
      options.states,
      baseOptions
    );
  }

  // Responsive variants
  if (options.responsive) {
    await helper.compareResponsive(
      selector,
      componentName,
      undefined,
      baseOptions
    );
  }

  // Theme variants
  if (options.themes) {
    await helper.compareThemeVariants(componentName, selector, baseOptions);
  }
}
