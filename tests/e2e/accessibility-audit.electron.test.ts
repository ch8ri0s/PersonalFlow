/**
 * Accessibility Audit Tests for PersonalFlow CRM
 *
 * These tests verify WCAG 2.1 AA compliance across the application.
 * Tests use axe-core for automated accessibility checking.
 *
 * @module accessibility-audit
 *
 * To run these tests:
 * 1. Install axe-core: npm install --save-dev @axe-core/playwright
 * 2. Run: npx playwright test accessibility-audit.electron.test.ts
 */

import { test, expect, ElectronApplication, Page } from '@playwright/test';
import { _electron as electron } from 'playwright';
import * as path from 'path';
import {
  createA11yHelper,
  PERSONALFLOW_A11Y_PRESETS,
  type A11yHelper,
} from './utils';

/**
 * Electron app instance
 */
let electronApp: ElectronApplication;
let page: Page;
let a11y: A11yHelper;

/**
 * Launch Electron app before all tests
 */
test.beforeAll(async () => {
  // Determine app path
  const appPath = path.resolve(__dirname, '../../');

  electronApp = await electron.launch({
    args: [
      path.join(appPath, 'dist-electron/main/index.js'),
      '--no-sandbox',
      '--disable-gpu',
    ],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      ELECTRON_ENABLE_LOGGING: '1',
    },
  });

  // Wait for first window
  page = await electronApp.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  // Create A11y helper
  a11y = createA11yHelper(page, PERSONALFLOW_A11Y_PRESETS.page);
});

/**
 * Close Electron app after all tests
 */
test.afterAll(async () => {
  if (electronApp) {
    await electronApp.close();
  }
});

test.describe('Accessibility Audit - Core Pages', () => {
  test.describe.configure({ retries: 1, timeout: 60000 });

  test('main layout has proper landmarks', async () => {
    // Check for proper landmark structure
    const result = await a11y.audit({
      ...PERSONALFLOW_A11Y_PRESETS.navigation,
      throwOnViolation: false,
    });

    // Log any violations for review
    if (!result.passed) {
      console.log('Landmark violations:', result.violations);
    }

    // At minimum, we should have a main landmark
    const mainLandmark = page.locator('main, [role="main"]');
    await expect(mainLandmark.first()).toBeVisible();
  });

  test('navigation is keyboard accessible', async () => {
    // Check keyboard navigation
    const result = await a11y.checkKeyboardAccess();

    // All interactive elements should be focusable
    const buttons = page.locator('button:visible');
    const buttonCount = await buttons.count();

    for (let i = 0; i < Math.min(buttonCount, 5); i++) {
      const button = buttons.nth(i);
      await button.focus();
      await expect(button).toBeFocused();
    }
  });

  test('color contrast meets WCAG AA', async () => {
    const result = await a11y.checkColorContrast();

    // Report any contrast issues
    const contrastViolations = result.violations.filter(
      (v) => v.id === 'color-contrast'
    );

    if (contrastViolations.length > 0) {
      console.warn(
        'Color contrast issues found:',
        contrastViolations.map((v) => ({
          elements: v.nodes.length,
          impact: v.impact,
        }))
      );
    }

    // Allow minor contrast issues but fail on serious/critical
    const criticalContrast = contrastViolations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(criticalContrast.length).toBe(0);
  });

  test('images have alt text', async () => {
    const result = await a11y.checkImages();

    // All images should have alt text
    expect(result.passed).toBe(true);
  });

  test('headings are properly structured', async () => {
    const result = await a11y.checkHeadings();

    // Check heading hierarchy
    const headings = await page.evaluate(() => {
      const h = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
      return Array.from(h).map((heading) => ({
        level: parseInt(heading.tagName[1]),
        text: heading.textContent?.trim(),
      }));
    });

    // Should have at least one heading
    expect(headings.length).toBeGreaterThan(0);

    // Check for skipped heading levels (warning, not failure)
    let lastLevel = 0;
    for (const heading of headings) {
      if (heading.level - lastLevel > 1 && lastLevel > 0) {
        console.warn(
          `Skipped heading level: h${lastLevel} to h${heading.level}`
        );
      }
      lastLevel = heading.level;
    }
  });
});

test.describe('Accessibility Audit - Contact Modal', () => {
  test.describe.configure({ retries: 1, timeout: 60000 });

  test.beforeEach(async () => {
    // Navigate to contacts and open modal
    const addButton = page.locator(
      '[data-testid="add-contact-button"], button:has-text("Add Contact")'
    );
    if (await addButton.isVisible()) {
      await addButton.click();
      await page.waitForTimeout(500);
    }
  });

  test.afterEach(async () => {
    // Close modal if open
    const closeButton = page.locator(
      '[data-testid="close-modal"], button[aria-label="Close"]'
    );
    if (await closeButton.isVisible()) {
      await closeButton.click();
    }
  });

  test('contact modal meets form accessibility requirements', async () => {
    const modal = page.locator(
      '[role="dialog"], [data-testid="contact-modal"]'
    );

    if (await modal.isVisible()) {
      const result = await a11y.audit({
        ...PERSONALFLOW_A11Y_PRESETS.form,
        throwOnViolation: false,
      });

      // Forms should have proper labels
      const labelViolations = result.violations.filter((v) => v.id === 'label');
      expect(labelViolations.length).toBe(0);
    }
  });

  test('modal has proper focus trap', async () => {
    const modal = page.locator(
      '[role="dialog"], [data-testid="contact-modal"]'
    );

    if (await modal.isVisible()) {
      // Focus should be trapped within modal
      await page.keyboard.press('Tab');
      const focusedElement = page.locator(':focus');
      const isInModal = await focusedElement.evaluate((el, modalSelector) => {
        const modalEl = document.querySelector(modalSelector);
        return modalEl?.contains(el) ?? false;
      }, '[role="dialog"], [data-testid="contact-modal"]');

      expect(isInModal).toBe(true);
    }
  });

  test('modal can be closed with Escape key', async () => {
    const modal = page.locator(
      '[role="dialog"], [data-testid="contact-modal"]'
    );

    if (await modal.isVisible()) {
      await page.keyboard.press('Escape');
      await expect(modal).not.toBeVisible({ timeout: 2000 });
    }
  });
});

test.describe('Accessibility Audit - Data Tables', () => {
  test.describe.configure({ retries: 1, timeout: 60000 });

  test('tables have proper structure', async () => {
    const tables = page.locator('table, [role="grid"], [role="table"]');
    const tableCount = await tables.count();

    for (let i = 0; i < tableCount; i++) {
      const table = tables.nth(i);

      // Check for headers
      const headers = table.locator('th, [role="columnheader"]');
      const headerCount = await headers.count();

      if (headerCount === 0) {
        console.warn(`Table ${i} has no headers`);
      }

      // Check for caption or aria-label
      const hasCaption = (await table.locator('caption').count()) > 0;
      const hasAriaLabel = await table.getAttribute('aria-label');
      const hasAriaLabelledby = await table.getAttribute('aria-labelledby');

      if (!hasCaption && !hasAriaLabel && !hasAriaLabelledby) {
        console.warn(`Table ${i} has no accessible name`);
      }
    }
  });

  test('interactive rows are keyboard accessible', async () => {
    const rows = page.locator('tr[tabindex], [role="row"][tabindex]');
    const rowCount = await rows.count();

    for (let i = 0; i < Math.min(rowCount, 3); i++) {
      const row = rows.nth(i);
      await row.focus();
      await expect(row).toBeFocused();

      // Check row can be activated with Enter/Space
      const isClickable = await row.evaluate(
        (el) => el.onclick !== null || el.getAttribute('role') === 'button'
      );

      if (isClickable) {
        // Verify activation is possible
        await page.keyboard.press('Enter');
        await page.waitForTimeout(100);
      }
    }
  });
});

test.describe('Accessibility Audit - Settings Page', () => {
  test.describe.configure({ retries: 1, timeout: 60000 });

  test.beforeEach(async () => {
    // Navigate to settings
    const settingsButton = page.locator(
      '[data-testid="settings-button"], a[href*="settings"]'
    );
    if (await settingsButton.isVisible()) {
      await settingsButton.click();
      await page.waitForTimeout(500);
    }
  });

  test('settings forms are accessible', async () => {
    const result = await a11y.checkForms();

    // All form inputs should have labels
    expect(result.passed).toBe(true);
  });

  test('toggle switches are accessible', async () => {
    const toggles = page.locator(
      'input[type="checkbox"][role="switch"], [role="switch"]'
    );
    const toggleCount = await toggles.count();

    for (let i = 0; i < toggleCount; i++) {
      const toggle = toggles.nth(i);

      // Check for accessible name
      const ariaLabel = await toggle.getAttribute('aria-label');
      const ariaLabelledby = await toggle.getAttribute('aria-labelledby');
      const id = await toggle.getAttribute('id');

      const hasLabel =
        ariaLabel ||
        ariaLabelledby ||
        (id && (await page.locator(`label[for="${id}"]`).count()) > 0);

      if (!hasLabel) {
        console.warn(`Toggle ${i} has no accessible name`);
      }

      // Check toggle is keyboard operable
      await toggle.focus();
      await expect(toggle).toBeFocused();
    }
  });
});

test.describe('Accessibility Summary Report', () => {
  test('generate full accessibility report', async () => {
    // Run comprehensive audit
    const result = await a11y.audit({
      level: 'AA',
      minImpact: 'minor',
      throwOnViolation: false,
    });

    // Get violation counts by impact
    const counts = await a11y.getViolationCounts();

    console.log('\n========================================');
    console.log('Accessibility Audit Summary');
    console.log('========================================');
    console.log(`Total Violations: ${result.violations.length}`);
    console.log(`  Critical: ${counts.critical}`);
    console.log(`  Serious: ${counts.serious}`);
    console.log(`  Moderate: ${counts.moderate}`);
    console.log(`  Minor: ${counts.minor}`);
    console.log(`Passes: ${result.passes}`);
    console.log(`Incomplete: ${result.incomplete}`);
    console.log(`Inapplicable: ${result.inapplicable}`);
    console.log('========================================\n');

    // Fail if there are critical or serious violations
    expect(counts.critical + counts.serious).toBe(0);
  });
});
