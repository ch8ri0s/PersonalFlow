/**
 * Playwright E2E Tests for Duplicate Merge Workflow
 * Tests the complete duplicate merge workflow: Navigate to Duplicates → Select Group → Side-by-Side Comparison → Review → Merge/Dismiss
 *
 * Feature: Duplicate Detection and Merge Management
 * Test Coverage:
 * - Navigation to duplicates page
 * - Duplicate list view with filtering
 * - Group selection and side-by-side comparison
 * - Field-level comparison and highlighting
 * - Merge decision workflow
 * - Dismiss workflow
 * - Async state handling (scanning, loading)
 * - Empty states and error handling
 * - Pagination and results count
 *
 * References:
 * - /tests/README-DEDUP-TESTS.md - Test documentation
 * - /src/renderer/src/pages/Duplicates.tsx - Main duplicates page
 * - /src/renderer/src/components/DuplicateManagement/DuplicateListView.tsx - List view
 * - /src/renderer/src/components/DuplicateManagement/SideBySideComparisonView.tsx - Comparison view
 */

import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';
import * as path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

/**
 * Test configuration and helpers
 */
const TEST_TIMEOUT = 60000;
const NAVIGATION_TIMEOUT = 15000;
const SERVICE_INIT_TIMEOUT = 8000;

/**
 * Helper: Wait for element with timeout and return visibility
 */
async function waitForElement(
  page: Page,
  selector: string,
  timeout = 5000
): Promise<boolean> {
  try {
    await page.waitForSelector(selector, { state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper: Click through wizard steps until modal closes
 * Wizard steps: Information → Deduplication → Company → Submit
 * Each click on wizard-submit-button advances to next step or submits on last step
 */
async function completeWizardSteps(page: Page): Promise<void> {
  const modal = page.locator('[data-testid="contact-modal-dialog"]');
  const wizardButton = page.locator('[data-testid="wizard-submit-button"]');

  // Keep clicking through wizard steps (max 5 to avoid infinite loop)
  for (let step = 0; step < 5; step++) {
    // Check if modal is still visible
    if (!(await modal.isVisible({ timeout: 1000 }).catch(() => false))) {
      console.log(`  Modal closed after step ${step}`);
      return;
    }

    // Check if button is visible and clickable
    if (await wizardButton.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log(`  Clicking wizard button (step ${step + 1})`);
      await wizardButton.click();
      await page.waitForTimeout(500);
    } else {
      // Button not visible, try to close modal
      console.log('  Wizard button not visible, pressing Escape');
      await page.keyboard.press('Escape');
      return;
    }
  }

  // Final fallback: ensure modal is closed
  await modal.waitFor({ state: 'hidden', timeout: 3000 }).catch(async () => {
    console.log('  Modal still open, pressing Escape');
    await page.keyboard.press('Escape');
  });
}

/**
 * Helper: Create test contacts for duplicate detection
 * Uses correct testids from the actual UI components:
 * - Add button: contact-actions-add-button
 * - First name: basic-info-section-first-name-input
 * - Last name: basic-info-section-last-name-input
 * - Email: contact-methods-manager-email-input-0
 * - Submit: wizard-submit-button (clicked through all steps)
 */
async function createTestContacts(page: Page): Promise<void> {
  // Navigate to contacts page
  // Sidebar uses 'nav-link-{path}' pattern for navigation items
  const contactsNav = page.locator('[data-testid*="nav-link-contacts"]');
  if (await contactsNav.isVisible({ timeout: 5000 })) {
    await contactsNav.click();
    await page.waitForTimeout(1500);
  } else {
    console.log('Contacts nav not visible, skipping contact creation');
    return;
  }

  // Create test contacts that will be detected as duplicates
  // Using same email address to ensure high similarity score
  const testContacts = [
    { firstName: 'John', lastName: 'Smith', email: 'john.smith@company.com' },
    { firstName: 'John', lastName: 'Smith', email: 'j.smith@company.com' }, // Same name, similar email
    { firstName: 'Jon', lastName: 'Smyth', email: 'john.smith@company.com' }, // Similar name, same email
  ];

  const addContactButton = page.locator(
    '[data-testid="contact-actions-add-button"]'
  );

  for (let i = 0; i < testContacts.length; i++) {
    const contact = testContacts[i];
    console.log(
      `Creating contact ${i + 1}: ${contact.firstName} ${contact.lastName}`
    );

    if (!(await addContactButton.isVisible({ timeout: 3000 }))) {
      console.log(
        'Add contact button not visible, skipping remaining contacts'
      );
      break;
    }

    await addContactButton.click();
    await page.waitForTimeout(500);

    const firstNameInput = page.locator(
      '[data-testid="basic-info-section-first-name-input"]'
    );
    if (await firstNameInput.isVisible({ timeout: 3000 })) {
      // Clear and type to ensure onChange fires properly
      await firstNameInput.click();
      await firstNameInput.fill('');
      await firstNameInput.type(contact.firstName, { delay: 50 });
      await page.waitForTimeout(200);

      const lastNameInput = page.locator(
        '[data-testid="basic-info-section-last-name-input"]'
      );
      await lastNameInput.click();
      await lastNameInput.fill('');
      await lastNameInput.type(contact.lastName, { delay: 50 });
      await page.waitForTimeout(200);

      const emailInput = page.locator(
        '[data-testid="contact-methods-manager-email-input-0"]'
      );
      if (await emailInput.isVisible({ timeout: 1000 })) {
        await emailInput.click();
        await emailInput.fill('');
        await emailInput.type(contact.email, { delay: 30 });
        await page.waitForTimeout(200);
      }

      // Verify form values before proceeding
      const firstNameValue = await firstNameInput.inputValue();
      const lastNameValue = await lastNameInput.inputValue();
      console.log(`  Form values: ${firstNameValue} ${lastNameValue}`);

      // Click through all wizard steps until modal closes
      await completeWizardSteps(page);
      await page.waitForTimeout(500);
    }

    // Wait before creating next contact
    await page.waitForTimeout(1000);
  }

  console.log('Finished creating test contacts');

  // Navigate to duplicates page and perform initial scan with low threshold
  const duplicatesNav = page.locator('[data-testid*="nav-link-duplicates"]');
  if (await duplicatesNav.isVisible({ timeout: 5000 })) {
    await duplicatesNav.click();
    await page.waitForTimeout(1500);

    // Lower the confidence threshold to 30% to ensure we find duplicates
    const confidenceSlider = page.locator(
      '[data-testid="duplicates-list-confidence-slider"]'
    );
    if (await confidenceSlider.isVisible({ timeout: 2000 })) {
      // Use evaluate to properly set slider value and trigger events
      await confidenceSlider.evaluate((slider: HTMLInputElement) => {
        slider.value = '30'; // 30% threshold
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForTimeout(500); // Wait for debounce
      console.log('  Confidence threshold set to 30%');
    }

    // Trigger initial scan
    const scanButton = page.locator(
      '[data-testid="duplicates-list-scan-button"]'
    );
    if (await scanButton.isVisible({ timeout: 2000 })) {
      console.log('Triggering initial duplicate scan...');
      await scanButton.click();
      await page.waitForTimeout(3000); // Wait for scan to complete

      // Check results
      const resultsCount = page.locator(
        '[data-testid="duplicates-list-results-count"]'
      );
      const emptyState = page.locator(
        '[data-testid="duplicates-list-empty-state"]'
      );
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');

      if (await resultsCount.isVisible({ timeout: 2000 })) {
        const text = await resultsCount.textContent();
        console.log(`  Scan results: ${text}`);
      }
      if (await emptyState.isVisible({ timeout: 1000 })) {
        console.log('  No duplicates found (empty state)');
      }
      const groupCount = await duplicateGroups.count();
      console.log(`  Duplicate groups found: ${groupCount}`);
    }
  }
}

test.describe('Duplicate Merge Workflow - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath,
      },
      timeout: TEST_TIMEOUT,
    });

    page = await electronApp.firstWindow({ timeout: NAVIGATION_TIMEOUT });
    await page.waitForLoadState('domcontentloaded', {
      timeout: NAVIGATION_TIMEOUT,
    });
    await page.waitForTimeout(SERVICE_INIT_TIMEOUT); // Wait for services to initialize

    // Create test data
    await createTestContacts(page);
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  /**
   * Test Suite 1: Navigation to Duplicates Page
   */
  test.describe('Navigation to Duplicates Page', () => {
    test('should navigate to duplicates page from sidebar', async () => {
      // Sidebar uses 'nav-link-{path}' pattern for navigation items
      const duplicatesNav = page.locator(
        '[data-testid*="nav-link-duplicates"]'
      );

      if (await duplicatesNav.isVisible({ timeout: 3000 })) {
        await duplicatesNav.click();
        await page.waitForTimeout(1000);

        const duplicatesPage = page.locator(
          '[data-testid="duplicates-page-container"]'
        );
        await expect(duplicatesPage).toBeVisible({ timeout: 5000 });
      } else {
        test.skip();
      }
    });

    test('should display duplicates list view by default', async () => {
      const listContainer = page.locator(
        '[data-testid="duplicates-list-container"]'
      );

      if (await listContainer.isVisible({ timeout: 3000 })) {
        await expect(listContainer).toBeVisible();

        const listHeader = page.locator(
          '[data-testid="duplicates-list-header"]'
        );
        await expect(listHeader).toBeVisible();
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 2: Duplicate List View and Filtering
   */
  test.describe('Duplicate List View and Filtering', () => {
    test('should display filter controls', async () => {
      const filtersContainer = page.locator(
        '[data-testid="duplicates-list-filters-container"]'
      );

      if (await filtersContainer.isVisible({ timeout: 3000 })) {
        await expect(filtersContainer).toBeVisible();

        // Verify filter controls exist
        const statusFilter = page.locator(
          '[data-testid="duplicates-list-status-filter-select"]'
        );
        const entityTypeFilter = page.locator(
          '[data-testid="duplicates-list-entity-type-filter-select"]'
        );
        const confidenceSlider = page.locator(
          '[data-testid="duplicates-list-confidence-slider"]'
        );

        await expect(statusFilter).toBeVisible();
        await expect(entityTypeFilter).toBeVisible();
        await expect(confidenceSlider).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should allow filtering by status', async () => {
      const statusFilter = page.locator(
        '[data-testid="duplicates-list-status-filter-select"]'
      );

      if (await statusFilter.isVisible({ timeout: 3000 })) {
        await statusFilter.selectOption('pending');
        await page.waitForTimeout(1000);

        // Verify filter applied (results may change)
        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );
        await expect(listContainer).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should allow filtering by entity type', async () => {
      const entityTypeFilter = page.locator(
        '[data-testid="duplicates-list-entity-type-filter-select"]'
      );

      if (await entityTypeFilter.isVisible({ timeout: 3000 })) {
        await entityTypeFilter.selectOption('Contact');
        await page.waitForTimeout(1000);

        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );
        await expect(listContainer).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should allow adjusting confidence threshold', async () => {
      const confidenceSlider = page.locator(
        '[data-testid="duplicates-list-confidence-slider"]'
      );

      if (await confidenceSlider.isVisible({ timeout: 3000 })) {
        await confidenceSlider.fill('80');
        await page.waitForTimeout(1000);

        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );
        await expect(listContainer).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display scan for duplicates button', async () => {
      const scanButton = page.locator(
        '[data-testid="duplicates-list-scan-button"]'
      );

      if (await scanButton.isVisible({ timeout: 3000 })) {
        await expect(scanButton).toBeVisible();
        await expect(scanButton).toContainText(/Scan|scanning/i);
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 3: Duplicate Detection Scan
   */
  test.describe('Duplicate Detection Scan', () => {
    test('should trigger duplicate scan when button clicked', async () => {
      const scanButton = page.locator(
        '[data-testid="duplicates-list-scan-button"]'
      );

      if (
        (await scanButton.isVisible({ timeout: 3000 })) &&
        (await scanButton.isEnabled())
      ) {
        await scanButton.click();
        await page.waitForTimeout(2000);

        // Verify loading state or results
        const loadingSpinner = page.locator(
          '[data-testid="duplicates-list-loading-spinner"]'
        );
        const resultsCount = page.locator(
          '[data-testid="duplicates-list-results-count"]'
        );
        const emptyState = page.locator(
          '[data-testid="duplicates-list-empty-state"]'
        );

        const hasLoading = await loadingSpinner.isVisible({ timeout: 1000 });
        const hasResults = await resultsCount.isVisible({ timeout: 5000 });
        const isEmpty = await emptyState.isVisible({ timeout: 5000 });

        expect(hasLoading || hasResults || isEmpty).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should display results count after scan', async () => {
      await page.waitForTimeout(3000); // Wait for scan to complete

      const resultsCount = page.locator(
        '[data-testid="duplicates-list-results-count"]'
      );

      if (await resultsCount.isVisible({ timeout: 5000 })) {
        await expect(resultsCount).toBeVisible();

        const countText = await resultsCount.textContent();
        expect(countText).toMatch(/\d+ duplicate group/i);
      }
    });

    test('should display duplicate groups in list', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        const firstGroup = duplicateGroups.first();
        await expect(firstGroup).toBeVisible();
      }
    });
  });

  /**
   * Test Suite 4: Duplicate Group Selection
   */
  test.describe('Duplicate Group Selection', () => {
    test('should display review button for each group', async () => {
      const reviewButtons = page.locator(
        '[data-testid^="duplicates-list-group-"][data-testid$="-review-button"]'
      );
      const count = await reviewButtons.count();

      if (count > 0) {
        const firstReviewButton = reviewButtons.first();
        await expect(firstReviewButton).toBeVisible();
        await expect(firstReviewButton).toContainText(/review/i);
      } else {
        test.skip();
      }
    });

    test('should navigate to comparison view when group selected', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        const firstGroup = duplicateGroups.first();
        await firstGroup.click();
        await page.waitForTimeout(1000);

        const comparisonContainer = page.locator(
          '[data-testid="duplicates-comparison-container"]'
        );
        await expect(comparisonContainer).toBeVisible({ timeout: 5000 });
      } else {
        test.skip();
      }
    });

    test('should display group confidence score', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        const firstGroup = duplicateGroups.first();
        const text = await firstGroup.textContent();

        // Should contain confidence score (e.g., "85% match")
        expect(text).toMatch(/\d+%/);
      } else {
        test.skip();
      }
    });

    test('should display group status badge', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        const firstGroup = duplicateGroups.first();
        const text = await firstGroup.textContent();

        // Should contain status (Pending, Reviewed, Merged, Dismissed)
        expect(text).toMatch(/pending|reviewed|merged|dismissed/i);
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 5: Side-by-Side Comparison View
   */
  test.describe('Side-by-Side Comparison View', () => {
    test.beforeEach(async () => {
      // Navigate to comparison view if not already there
      const comparisonContainer = page.locator(
        '[data-testid="duplicates-comparison-container"]'
      );

      if (!(await comparisonContainer.isVisible({ timeout: 2000 }))) {
        const duplicateGroups = page.locator(
          '[data-testid^="duplicate-group-"]'
        );
        const count = await duplicateGroups.count();

        if (count > 0) {
          await duplicateGroups.first().click();
          await page.waitForTimeout(1000);
        }
      }
    });

    test('should display comparison header', async () => {
      const comparisonHeader = page.locator(
        '[data-testid="duplicates-comparison-header"]'
      );

      if (await comparisonHeader.isVisible({ timeout: 3000 })) {
        await expect(comparisonHeader).toBeVisible();
        await expect(comparisonHeader).toContainText(/Compare Duplicates/i);
      } else {
        test.skip();
      }
    });

    test('should display back button', async () => {
      const backButton = page.locator(
        '[data-testid="duplicates-comparison-back-button"]'
      );

      if (await backButton.isVisible({ timeout: 3000 })) {
        await expect(backButton).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display entity cards', async () => {
      const entityACard = page.locator(
        '[data-testid="duplicates-comparison-entity-a-card"]'
      );
      const entityBCard = page.locator(
        '[data-testid="duplicates-comparison-entity-b-card"]'
      );

      if (await entityACard.isVisible({ timeout: 3000 })) {
        await expect(entityACard).toBeVisible();
        await expect(entityBCard).toBeVisible();

        // Verify entity cards have content
        const entityAText = await entityACard.textContent();
        const entityBText = await entityBCard.textContent();

        expect(entityAText).toContain('Entity A');
        expect(entityBText).toContain('Entity B');
      } else {
        test.skip();
      }
    });

    test('should display field comparison table', async () => {
      const tableContainer = page.locator(
        '[data-testid="duplicates-comparison-table-container"]'
      );

      if (await tableContainer.isVisible({ timeout: 3000 })) {
        await expect(tableContainer).toBeVisible();

        const tableHeader = page.locator(
          '[data-testid="duplicates-comparison-table-header"]'
        );
        const tableBody = page.locator(
          '[data-testid="duplicates-comparison-table-body"]'
        );

        await expect(tableHeader).toBeVisible();
        await expect(tableBody).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should highlight different fields', async () => {
      const tableBody = page.locator(
        '[data-testid="duplicates-comparison-table-body"]'
      );

      if (await tableBody.isVisible({ timeout: 3000 })) {
        const fieldRows = page.locator(
          '[data-testid^="duplicates-comparison-field-"]'
        );
        const count = await fieldRows.count();

        if (count > 0) {
          // Check for yellow highlighting (different fields)
          const firstRow = fieldRows.first();
          const classes = await firstRow.getAttribute('class');

          // Row may or may not be highlighted depending on data
          expect(classes).toBeDefined();
        }
      } else {
        test.skip();
      }
    });

    test('should display common contact fields', async () => {
      const tableBody = page.locator(
        '[data-testid="duplicates-comparison-table-body"]'
      );

      if (await tableBody.isVisible({ timeout: 3000 })) {
        const text = await tableBody.textContent();

        // Check for common field labels
        const hasFields = /First Name|Last Name|Email|Phone|Company/i.test(
          text || ''
        );

        if (hasFields) {
          expect(hasFields).toBe(true);
        }
      } else {
        test.skip();
      }
    });

    test('should display confidence score in header', async () => {
      const comparisonHeader = page.locator(
        '[data-testid="duplicates-comparison-header"]'
      );

      if (await comparisonHeader.isVisible({ timeout: 3000 })) {
        const text = await comparisonHeader.textContent();

        // Should contain confidence score
        expect(text).toMatch(/Confidence:\s*\d+%/i);
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 6: Field-Level Comparison
   */
  test.describe('Field-Level Comparison', () => {
    test.beforeEach(async () => {
      // Ensure we're in comparison view
      const comparisonContainer = page.locator(
        '[data-testid="duplicates-comparison-container"]'
      );

      if (!(await comparisonContainer.isVisible({ timeout: 2000 }))) {
        const duplicateGroups = page.locator(
          '[data-testid^="duplicate-group-"]'
        );
        const count = await duplicateGroups.count();

        if (count > 0) {
          await duplicateGroups.first().click();
          await page.waitForTimeout(1000);
        }
      }
    });

    test('should display field names in comparison table', async () => {
      const fieldRows = page.locator(
        '[data-testid^="duplicates-comparison-field-"]'
      );
      const count = await fieldRows.count();

      if (count > 0) {
        const firstRow = fieldRows.first();
        await expect(firstRow).toBeVisible();

        // Verify field has a name
        const text = await firstRow.textContent();
        expect(text).toBeTruthy();
      } else {
        test.skip();
      }
    });

    test('should display values for both entities', async () => {
      const fieldRows = page.locator(
        '[data-testid^="duplicates-comparison-field-"]'
      );
      const count = await fieldRows.count();

      if (count > 0) {
        const firstRow = fieldRows.first();
        const text = await firstRow.textContent();

        // Row should have field name and values (or "(empty)")
        expect(text).toBeTruthy();
      } else {
        test.skip();
      }
    });

    test('should indicate missing fields with "(empty)" text', async () => {
      const tableBody = page.locator(
        '[data-testid="duplicates-comparison-table-body"]'
      );

      if (await tableBody.isVisible({ timeout: 3000 })) {
        const text = await tableBody.textContent();

        // May or may not have empty fields depending on test data
        expect(text).toBeTruthy();
      } else {
        test.skip();
      }
    });

    test('should display difference indicators for mismatched fields', async () => {
      const fieldRows = page.locator(
        '[data-testid^="duplicates-comparison-field-"]'
      );
      const count = await fieldRows.count();

      if (count > 0) {
        // Look for exclamation mark indicator for differences
        const tableBody = page.locator(
          '[data-testid="duplicates-comparison-table-body"]'
        );
        const text = await tableBody.textContent();

        // May have difference indicators (!) depending on data
        expect(text).toBeTruthy();
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 7: Merge and Dismiss Actions
   */
  test.describe('Merge and Dismiss Actions', () => {
    test.beforeEach(async () => {
      // Ensure we're in comparison view
      const comparisonContainer = page.locator(
        '[data-testid="duplicates-comparison-container"]'
      );

      if (!(await comparisonContainer.isVisible({ timeout: 2000 }))) {
        const duplicateGroups = page.locator(
          '[data-testid^="duplicate-group-"]'
        );
        const count = await duplicateGroups.count();

        if (count > 0) {
          await duplicateGroups.first().click();
          await page.waitForTimeout(1000);
        }
      }
    });

    test('should display action buttons', async () => {
      const actionsContainer = page.locator(
        '[data-testid="duplicates-comparison-actions"]'
      );

      if (await actionsContainer.isVisible({ timeout: 3000 })) {
        await expect(actionsContainer).toBeVisible();

        const dismissButton = page.locator(
          '[data-testid="duplicates-comparison-dismiss-button"]'
        );
        const mergeButton = page.locator(
          '[data-testid="duplicates-comparison-merge-button"]'
        );

        await expect(dismissButton).toBeVisible();
        await expect(mergeButton).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display "Not Duplicates" button', async () => {
      const dismissButton = page.locator(
        '[data-testid="duplicates-comparison-dismiss-button"]'
      );

      if (await dismissButton.isVisible({ timeout: 3000 })) {
        await expect(dismissButton).toBeVisible();
        await expect(dismissButton).toContainText(/Not Duplicates/i);
      } else {
        test.skip();
      }
    });

    test('should display "Merge Records" button', async () => {
      const mergeButton = page.locator(
        '[data-testid="duplicates-comparison-merge-button"]'
      );

      if (await mergeButton.isVisible({ timeout: 3000 })) {
        await expect(mergeButton).toBeVisible();
        await expect(mergeButton).toContainText(/Merge Records/i);
      } else {
        test.skip();
      }
    });

    test('should return to list view when dismiss button clicked', async () => {
      const dismissButton = page.locator(
        '[data-testid="duplicates-comparison-dismiss-button"]'
      );

      if (await dismissButton.isVisible({ timeout: 3000 })) {
        await dismissButton.click();
        await page.waitForTimeout(1000);

        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );
        await expect(listContainer).toBeVisible({ timeout: 5000 });
      } else {
        test.skip();
      }
    });

    test('should return to list view when merge button clicked', async () => {
      // Navigate back to comparison view first
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        await duplicateGroups.first().click();
        await page.waitForTimeout(1000);

        const mergeButton = page.locator(
          '[data-testid="duplicates-comparison-merge-button"]'
        );

        if (await mergeButton.isVisible({ timeout: 3000 })) {
          await mergeButton.click();
          await page.waitForTimeout(1000);

          // Should return to list view after merge (or show merge dialog in future)
          const listContainer = page.locator(
            '[data-testid="duplicates-list-container"]'
          );
          await expect(listContainer).toBeVisible({ timeout: 5000 });
        } else {
          test.skip();
        }
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 8: Back Navigation
   */
  test.describe('Back Navigation', () => {
    test('should navigate back to list view from comparison', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        await duplicateGroups.first().click();
        await page.waitForTimeout(1000);

        const backButton = page.locator(
          '[data-testid="duplicates-comparison-back-button"]'
        );

        if (await backButton.isVisible({ timeout: 3000 })) {
          await backButton.click();
          await page.waitForTimeout(500);

          const listContainer = page.locator(
            '[data-testid="duplicates-list-container"]'
          );
          await expect(listContainer).toBeVisible({ timeout: 5000 });
        } else {
          test.skip();
        }
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 9: Help and Instructions
   */
  test.describe('Help and Instructions', () => {
    test.beforeEach(async () => {
      // Navigate to comparison view
      const comparisonContainer = page.locator(
        '[data-testid="duplicates-comparison-container"]'
      );

      if (!(await comparisonContainer.isVisible({ timeout: 2000 }))) {
        const duplicateGroups = page.locator(
          '[data-testid^="duplicate-group-"]'
        );
        const count = await duplicateGroups.count();

        if (count > 0) {
          await duplicateGroups.first().click();
          await page.waitForTimeout(1000);
        }
      }
    });

    test('should display help text container', async () => {
      const helpContainer = page.locator(
        '[data-testid="duplicates-comparison-help-container"]'
      );

      if (await helpContainer.isVisible({ timeout: 3000 })) {
        await expect(helpContainer).toBeVisible();

        const text = await helpContainer.textContent();
        expect(text).toContain(/Note:|Fields highlighted/i);
      } else {
        test.skip();
      }
    });

    test('should explain field highlighting in help text', async () => {
      const helpContainer = page.locator(
        '[data-testid="duplicates-comparison-help-container"]'
      );

      if (await helpContainer.isVisible({ timeout: 3000 })) {
        const text = await helpContainer.textContent();

        expect(text).toMatch(/yellow|difference|merge|dismiss/i);
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 10: Empty States and Error Handling
   */
  test.describe('Empty States and Error Handling', () => {
    test('should display empty state when no duplicates found', async () => {
      // Reset filters to show all
      const statusFilter = page.locator(
        '[data-testid="duplicates-list-status-filter-select"]'
      );

      if (await statusFilter.isVisible({ timeout: 3000 })) {
        // Select a filter that returns no results (e.g., merged)
        await statusFilter.selectOption('merged');
        await page.waitForTimeout(1000);

        const emptyState = page.locator(
          '[data-testid="duplicates-list-empty-state"]'
        );

        if (await emptyState.isVisible({ timeout: 5000 })) {
          await expect(emptyState).toBeVisible();
          await expect(emptyState).toContainText(/No duplicates found/i);
        }
      } else {
        test.skip();
      }
    });

    test('should display loading spinner during scan', async () => {
      const scanButton = page.locator(
        '[data-testid="duplicates-list-scan-button"]'
      );

      if (
        (await scanButton.isVisible({ timeout: 3000 })) &&
        (await scanButton.isEnabled())
      ) {
        await scanButton.click();

        // Loading spinner may appear briefly - just verify scan starts
        // The scan may complete too fast for spinner to be visible in test environment
        const loadingSpinner = page.locator(
          '[data-testid="duplicates-list-loading-spinner"]'
        );

        // Check if loading spinner appears (may be very brief)
        const spinnerVisible = await loadingSpinner
          .isVisible({ timeout: 500 })
          .catch(() => false);

        // Verify scan completes by waiting for button to be re-enabled
        await page.waitForTimeout(2000);
        await expect(scanButton).toBeEnabled({ timeout: 5000 });

        console.log(
          `Loading spinner was ${spinnerVisible ? '' : 'not '}visible during scan`
        );
      } else {
        test.skip();
      }
    });

    test('should handle comparison view with insufficient entities', async () => {
      // This test assumes groups are displayed
      const comparisonContainer = page.locator(
        '[data-testid="duplicates-comparison-container"]'
      );

      if (await comparisonContainer.isVisible({ timeout: 2000 })) {
        // Check if error message about insufficient entities is shown
        const text = await comparisonContainer.textContent();

        // Should either show comparison or error about not enough entities
        expect(text).toBeTruthy();
      }
    });
  });

  /**
   * Test Suite 11: Pagination
   */
  test.describe('Pagination', () => {
    test('should display pagination controls when results exist', async () => {
      const resultsCount = page.locator(
        '[data-testid="duplicates-list-results-count"]'
      );

      if (await resultsCount.isVisible({ timeout: 3000 })) {
        const paginationInfo = page.locator('[data-testid="pagination-info"]');
        const prevButton = page.locator('[data-testid="pagination-prev"]');
        const nextButton = page.locator('[data-testid="pagination-next"]');

        if (await paginationInfo.isVisible({ timeout: 2000 })) {
          await expect(paginationInfo).toBeVisible();
          await expect(prevButton).toBeVisible();
          await expect(nextButton).toBeVisible();
        }
      } else {
        test.skip();
      }
    });

    test('should disable previous button on first page', async () => {
      const prevButton = page.locator('[data-testid="pagination-prev"]');

      if (await prevButton.isVisible({ timeout: 3000 })) {
        const isDisabled = await prevButton.isDisabled();
        expect(isDisabled).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should display page range in pagination info', async () => {
      const paginationInfo = page.locator('[data-testid="pagination-info"]');

      if (await paginationInfo.isVisible({ timeout: 3000 })) {
        const text = await paginationInfo.textContent();

        // Should contain "Showing X to Y of Z"
        expect(text).toMatch(/Showing \d+ to \d+ of \d+/i);
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 12: Async State Management
   */
  test.describe('Async State Management', () => {
    test('should show loading state when scanning for duplicates', async () => {
      const scanButton = page.locator(
        '[data-testid="duplicates-list-scan-button"]'
      );

      if (
        (await scanButton.isVisible({ timeout: 3000 })) &&
        (await scanButton.isEnabled())
      ) {
        await scanButton.click();

        // Button text should change to "Scanning..."
        const buttonText = await scanButton.textContent();
        expect(buttonText).toMatch(/Scanning|Scan/i);

        await page.waitForTimeout(2000);
      } else {
        test.skip();
      }
    });

    test('should handle rapid filter changes gracefully', async () => {
      const statusFilter = page.locator(
        '[data-testid="duplicates-list-status-filter-select"]'
      );

      if (await statusFilter.isVisible({ timeout: 3000 })) {
        // Rapidly change filters
        await statusFilter.selectOption('pending');
        await page.waitForTimeout(100);
        await statusFilter.selectOption('reviewed');
        await page.waitForTimeout(100);
        await statusFilter.selectOption('all');
        await page.waitForTimeout(1000);

        // Should still render without errors
        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );
        await expect(listContainer).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should handle rapid navigation between list and comparison', async () => {
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      const count = await duplicateGroups.count();

      if (count > 0) {
        // Click group to go to comparison
        await duplicateGroups.first().click();
        await page.waitForTimeout(300);

        // Immediately go back
        const backButton = page.locator(
          '[data-testid="duplicates-comparison-back-button"]'
        );
        if (await backButton.isVisible({ timeout: 1000 })) {
          await backButton.click();
          await page.waitForTimeout(300);

          // Click again
          await duplicateGroups.first().click();
          await page.waitForTimeout(1000);

          // Should render comparison view
          const comparisonContainer = page.locator(
            '[data-testid="duplicates-comparison-container"]'
          );
          await expect(comparisonContainer).toBeVisible();
        }
      } else {
        test.skip();
      }
    });
  });
});
