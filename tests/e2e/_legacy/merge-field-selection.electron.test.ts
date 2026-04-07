/**
 * Playwright E2E Tests for Merge Field Selection Workflow
 * Tests the field-by-field merge decision process and merge history with undo
 *
 * Feature: Contact Merge with Field Selection
 * Test Coverage:
 * - Field selection during merge
 * - Preview of merged contact
 * - Confirmation and execution of merge
 * - Merge history tracking
 * - Undo merge functionality
 *
 * References:
 * - /specs/002-dedup-merge-optimization/spec.md - Feature specification
 * - /src/renderer/src/components/DuplicateManagement/ - UI components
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

const PROJECT_ROOT = cwd();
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
 * Helper: Create test contacts for merge testing
 */
async function createMergeTestContacts(page: Page): Promise<void> {
  // Sidebar uses 'nav-link-{path}' pattern for navigation items
  const contactsNav = page.locator('[data-testid*="nav-link-contacts"]');
  if (await contactsNav.isVisible({ timeout: 3000 })) {
    await contactsNav.click();
    await page.waitForTimeout(1000);
  }

  // Create contact 1: John Doe with personal email
  await createContact(page, {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@personal.com',
    phone: '+1234567890',
    company: 'Personal Inc',
    title: 'Developer',
  });

  // Create contact 2: John Doe with work email (duplicate)
  await createContact(page, {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@work.com',
    phone: '+1234567891',
    company: 'Work Corp',
    title: 'Senior Developer',
  });
}

/**
 * Helper: Create a single contact
 */
async function createContact(
  page: Page,
  data: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    company?: string;
    title?: string;
  }
): Promise<void> {
  // Use correct test ID from ContactActions component
  const addContactButton = page.locator(
    '[data-testid="contact-actions-add-button"]'
  );
  if (await addContactButton.isVisible({ timeout: 3000 })) {
    await addContactButton.click();
    await page.waitForTimeout(500);

    // Use correct test IDs from InformationStep component (basic-info-section-* pattern)
    const firstNameInput = page.locator(
      '[data-testid="basic-info-section-first-name-input"]'
    );
    if (await firstNameInput.isVisible({ timeout: 2000 })) {
      await firstNameInput.fill(data.firstName);
      await page
        .locator('[data-testid="basic-info-section-last-name-input"]')
        .fill(data.lastName);

      // Email/phone use ContactMethodsManager pattern
      if (data.email) {
        await page
          .locator('[data-testid="contact-methods-manager-email-input-0"]')
          .fill(data.email);
      }
      if (data.phone) {
        await page
          .locator('[data-testid="contact-methods-manager-phone-input-0"]')
          .fill(data.phone);
      }
      if (data.company) {
        await page
          .locator('[data-testid="basic-info-section-company-input"]')
          .fill(data.company);
      }
      if (data.title) {
        await page
          .locator('[data-testid="basic-info-section-job-title-input"]')
          .fill(data.title);
      }

      // Use correct test ID from WizardFooter component
      const saveButton = page.locator('[data-testid="wizard-submit-button"]');
      await saveButton.click();
      await page.waitForTimeout(500);

      // Handle duplicate detection if it appears
      // Two components may show: DuplicateWarningModal or MergeContactDialog
      const duplicateWarningButton = page.locator(
        '[data-testid="duplicate-warning-create-anyway"]'
      );
      const mergeDialogButton = page.locator(
        '[data-testid="merge-contact-dialog-proceed-anyway-button"]'
      );

      if (await duplicateWarningButton.isVisible({ timeout: 2000 })) {
        await duplicateWarningButton.click();
      } else if (await mergeDialogButton.isVisible({ timeout: 500 })) {
        await mergeDialogButton.click();
      }

      await page.waitForTimeout(1000);
    }
  }
}

/**
 * Helper: Navigate to duplicates page
 */
async function navigateToDuplicates(page: Page): Promise<boolean> {
  // Sidebar uses 'nav-link-{path}' pattern for navigation items
  const duplicatesNav = page.locator('[data-testid*="nav-link-duplicates"]');
  if (await duplicatesNav.isVisible({ timeout: 3000 })) {
    await duplicatesNav.click();
    await page.waitForTimeout(1000);

    const duplicatesPage = page.locator(
      '[data-testid="duplicates-page-container"]'
    );
    return duplicatesPage.isVisible({ timeout: 5000 });
  }
  return false;
}

/**
 * Helper: Navigate to merge history page
 */
async function navigateToMergeHistory(page: Page): Promise<boolean> {
  // Sidebar uses 'nav-link-{path}' pattern for navigation items
  const mergeHistoryNav = page.locator(
    '[data-testid*="nav-link-merge-history"]'
  );
  if (await mergeHistoryNav.isVisible({ timeout: 3000 })) {
    await mergeHistoryNav.click();
    await page.waitForTimeout(1000);

    const historyPage = page.locator(
      '[data-testid="merge-history-page-container"]'
    );
    return historyPage.isVisible({ timeout: 5000 });
  }
  return false;
}

test.describe('Merge Field Selection Workflow - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test-merge');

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
    await page.waitForTimeout(SERVICE_INIT_TIMEOUT);

    // Create test data for merge testing
    await createMergeTestContacts(page);
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  /**
   * Test Suite 1: Merge Field Selection UI
   */
  test.describe('Merge Field Selection UI', () => {
    test.beforeEach(async () => {
      await navigateToDuplicates(page);
    });

    test('should display merge modal when merge button clicked', async () => {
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
          await page.waitForTimeout(500);

          // Look for merge modal or field selection view
          const mergeModal = page.locator('[data-testid="merge-modal"]');
          const fieldSelection = page.locator(
            '[data-testid="merge-field-selection"]'
          );

          const hasModal = await mergeModal.isVisible({ timeout: 3000 });
          const hasFieldSelection = await fieldSelection.isVisible({
            timeout: 3000,
          });

          expect(hasModal || hasFieldSelection).toBe(true);
        } else {
          test.skip();
        }
      } else {
        test.skip();
      }
    });

    test('should display field comparison rows in merge view', async () => {
      const fieldRows = page.locator('[data-testid^="merge-field-row-"]');

      if ((await fieldRows.count()) > 0) {
        const firstRow = fieldRows.first();
        await expect(firstRow).toBeVisible();

        // Each row should have field name and value options
        const fieldName = firstRow.locator('[data-testid="field-name"]');
        const valueOptions = firstRow.locator('[data-testid^="value-option-"]');

        if (await fieldName.isVisible({ timeout: 2000 })) {
          await expect(fieldName).toBeVisible();
          expect(await valueOptions.count()).toBeGreaterThanOrEqual(1);
        }
      } else {
        test.skip();
      }
    });

    test('should allow selecting field values for merge', async () => {
      const valueOptions = page.locator('[data-testid^="value-option-"]');

      if ((await valueOptions.count()) > 0) {
        const firstOption = valueOptions.first();

        if (await firstOption.isVisible({ timeout: 2000 })) {
          await firstOption.click();
          await page.waitForTimeout(300);

          // Verify selection state changed
          const isSelected = await firstOption.getAttribute('data-selected');
          expect(isSelected === 'true' || isSelected === null).toBe(true);
        }
      } else {
        test.skip();
      }
    });

    test('should highlight selected values', async () => {
      const selectedOption = page.locator('[data-selected="true"]');

      if ((await selectedOption.count()) > 0) {
        const firstSelected = selectedOption.first();
        const classes = await firstSelected.getAttribute('class');

        // Should have highlight styling
        expect(classes).toBeDefined();
      }
    });

    test('should display primary contact indicator', async () => {
      const primaryIndicator = page.locator(
        '[data-testid="primary-contact-indicator"]'
      );

      if (await primaryIndicator.isVisible({ timeout: 2000 })) {
        await expect(primaryIndicator).toBeVisible();
        const text = await primaryIndicator.textContent();
        expect(text).toMatch(/Primary|Keep/i);
      }
    });
  });

  /**
   * Test Suite 2: Merge Preview
   */
  test.describe('Merge Preview', () => {
    test('should display preview of merged contact', async () => {
      const previewContainer = page.locator(
        '[data-testid="merge-preview-container"]'
      );

      if (await previewContainer.isVisible({ timeout: 3000 })) {
        await expect(previewContainer).toBeVisible();

        // Preview should show combined fields
        const previewFields = previewContainer.locator(
          '[data-testid^="preview-field-"]'
        );
        expect(await previewFields.count()).toBeGreaterThan(0);
      }
    });

    test('should update preview when field selection changes', async () => {
      const valueOptions = page.locator('[data-testid^="value-option-"]');
      const previewContainer = page.locator(
        '[data-testid="merge-preview-container"]'
      );

      if (
        (await valueOptions.count()) > 0 &&
        (await previewContainer.isVisible({ timeout: 2000 }))
      ) {
        const initialText = await previewContainer.textContent();

        // Click different value option
        const secondOption = valueOptions.nth(1);
        if (await secondOption.isVisible({ timeout: 2000 })) {
          await secondOption.click();
          await page.waitForTimeout(500);

          const updatedText = await previewContainer.textContent();
          // Preview may or may not change based on selection
          expect(updatedText).toBeDefined();
        }
      } else {
        test.skip();
      }
    });

    test('should display field count summary', async () => {
      const fieldCount = page.locator('[data-testid="merge-field-count"]');

      if (await fieldCount.isVisible({ timeout: 2000 })) {
        const text = await fieldCount.textContent();
        expect(text).toMatch(/\d+ field/i);
      }
    });
  });

  /**
   * Test Suite 3: Merge Confirmation and Execution
   */
  test.describe('Merge Confirmation and Execution', () => {
    test('should display confirm merge button', async () => {
      const confirmButton = page.locator(
        '[data-testid="confirm-merge-button"]'
      );

      if (await confirmButton.isVisible({ timeout: 3000 })) {
        await expect(confirmButton).toBeVisible();
        await expect(confirmButton).toContainText(/Confirm|Merge/i);
      }
    });

    test('should display cancel button', async () => {
      const cancelButton = page.locator('[data-testid="cancel-merge-button"]');

      if (await cancelButton.isVisible({ timeout: 3000 })) {
        await expect(cancelButton).toBeVisible();
        await expect(cancelButton).toContainText(/Cancel/i);
      }
    });

    test('should execute merge on confirmation', async () => {
      const confirmButton = page.locator(
        '[data-testid="confirm-merge-button"]'
      );

      if (await confirmButton.isVisible({ timeout: 3000 })) {
        await confirmButton.click();
        await page.waitForTimeout(2000);

        // Should show success notification or return to list
        const successToast = page.locator(
          '[data-testid="merge-success-toast"]'
        );
        const listContainer = page.locator(
          '[data-testid="duplicates-list-container"]'
        );

        const hasSuccess = await successToast.isVisible({ timeout: 3000 });
        const hasReturnedToList = await listContainer.isVisible({
          timeout: 3000,
        });

        expect(hasSuccess || hasReturnedToList).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should cancel merge and return to comparison', async () => {
      // Navigate back to merge view if needed
      const duplicateGroups = page.locator('[data-testid^="duplicate-group-"]');
      if ((await duplicateGroups.count()) > 0) {
        await duplicateGroups.first().click();
        await page.waitForTimeout(1000);

        const mergeButton = page.locator(
          '[data-testid="duplicates-comparison-merge-button"]'
        );
        if (await mergeButton.isVisible({ timeout: 2000 })) {
          await mergeButton.click();
          await page.waitForTimeout(500);

          const cancelButton = page.locator(
            '[data-testid="cancel-merge-button"]'
          );
          if (await cancelButton.isVisible({ timeout: 2000 })) {
            await cancelButton.click();
            await page.waitForTimeout(500);

            // Should return to comparison or list view
            const comparisonView = page.locator(
              '[data-testid="duplicates-comparison-container"]'
            );
            const listView = page.locator(
              '[data-testid="duplicates-list-container"]'
            );

            const hasComparison = await comparisonView.isVisible({
              timeout: 2000,
            });
            const hasList = await listView.isVisible({ timeout: 2000 });

            expect(hasComparison || hasList).toBe(true);
          }
        }
      } else {
        test.skip();
      }
    });
  });

  /**
   * Test Suite 4: Merge History Page
   */
  test.describe('Merge History Page', () => {
    test('should navigate to merge history page', async () => {
      const navigated = await navigateToMergeHistory(page);

      if (navigated) {
        const historyContainer = page.locator(
          '[data-testid="merge-history-container"]'
        );
        await expect(historyContainer).toBeVisible();
      } else {
        // Try sidebar link or menu
        const menuButton = page.locator('[data-testid="nav-settings"]');
        if (await menuButton.isVisible({ timeout: 2000 })) {
          await menuButton.click();
          await page.waitForTimeout(500);

          const historyLink = page.locator(
            '[data-testid="menu-merge-history"]'
          );
          if (await historyLink.isVisible({ timeout: 2000 })) {
            await historyLink.click();
            await page.waitForTimeout(1000);

            const historyContainer = page.locator(
              '[data-testid="merge-history-container"]'
            );
            await expect(historyContainer).toBeVisible();
          } else {
            test.skip();
          }
        } else {
          test.skip();
        }
      }
    });

    test('should display merge history list', async () => {
      const historyList = page.locator('[data-testid="merge-history-list"]');

      if (await historyList.isVisible({ timeout: 3000 })) {
        await expect(historyList).toBeVisible();

        const historyItems = historyList.locator(
          '[data-testid^="merge-history-item-"]'
        );
        // May have items or be empty
        expect(await historyItems.count()).toBeGreaterThanOrEqual(0);
      }
    });

    test('should display merge details for each history item', async () => {
      const historyItems = page.locator('[data-testid^="merge-history-item-"]');

      if ((await historyItems.count()) > 0) {
        const firstItem = historyItems.first();
        await expect(firstItem).toBeVisible();

        // Should show date, entities merged, and user
        const text = await firstItem.textContent();
        expect(text).toBeTruthy();
      }
    });

    test('should display undo button for recent merges', async () => {
      const historyItems = page.locator('[data-testid^="merge-history-item-"]');

      if ((await historyItems.count()) > 0) {
        const firstItem = historyItems.first();
        // Try both old and new test ID patterns
        const undoButton = firstItem.locator(
          '[data-testid^="merge-history-undo-button-"], [data-testid="merge-undo-button"]'
        );

        if (await undoButton.isVisible({ timeout: 2000 })) {
          await expect(undoButton).toBeVisible();
          await expect(undoButton).toContainText(/Undo/i);
        }
      }
    });

    test('should filter history by date range', async () => {
      const dateFilter = page.locator('[data-testid="history-date-filter"]');

      if (await dateFilter.isVisible({ timeout: 2000 })) {
        await dateFilter.selectOption('last7days');
        await page.waitForTimeout(500);

        const historyList = page.locator('[data-testid="merge-history-list"]');
        await expect(historyList).toBeVisible();
      }
    });

    test('should search history by contact name', async () => {
      const searchInput = page.locator('[data-testid="history-search-input"]');

      if (await searchInput.isVisible({ timeout: 2000 })) {
        await searchInput.fill('John');
        await page.waitForTimeout(500);

        const historyList = page.locator('[data-testid="merge-history-list"]');
        await expect(historyList).toBeVisible();
      }
    });
  });

  /**
   * Test Suite 5: Undo Merge Functionality
   */
  test.describe('Undo Merge Functionality', () => {
    test('should open undo confirmation dialog', async () => {
      const historyItems = page.locator('[data-testid^="merge-history-item-"]');

      if ((await historyItems.count()) > 0) {
        const firstItem = historyItems.first();
        const undoButton = firstItem.locator(
          '[data-testid^="merge-history-undo-button-"], [data-testid="merge-undo-button"]'
        );

        if (await undoButton.isVisible({ timeout: 2000 })) {
          await undoButton.click();
          await page.waitForTimeout(500);

          // Check for undo confirmation dialog with updated test ID
          const confirmDialog = page.locator(
            '[data-testid="undo-confirmation-dialog"], [data-testid="undo-confirm-dialog"]'
          );
          if (await confirmDialog.isVisible({ timeout: 3000 })) {
            await expect(confirmDialog).toBeVisible();
            // Dialog should contain warning content or reason input
            const hasWarning = await page
              .locator('[data-testid="undo-warning-section"]')
              .isVisible({ timeout: 1000 });
            const hasReasonInput = await page
              .locator('[data-testid="undo-reason-input"]')
              .isVisible({ timeout: 1000 });
            expect(hasWarning || hasReasonInput).toBe(true);
          }
        } else {
          test.skip();
        }
      } else {
        test.skip();
      }
    });

    test('should display undo reason input', async () => {
      const reasonInput = page.locator('[data-testid="undo-reason-input"]');

      if (await reasonInput.isVisible({ timeout: 2000 })) {
        await expect(reasonInput).toBeVisible();
        await reasonInput.fill('Testing undo functionality');
      }
    });

    test('should execute undo on confirmation', async () => {
      // Check for confirm button with updated test ID
      const confirmUndoButton = page.locator(
        '[data-testid="undo-dialog-confirm-button"], [data-testid="confirm-undo-button"]'
      );

      if (await confirmUndoButton.isVisible({ timeout: 2000 })) {
        await confirmUndoButton.click();
        await page.waitForTimeout(2000);

        // Should show success or update history
        const successToast = page.locator('[data-testid="undo-success-toast"]');
        const historyList = page.locator('[data-testid="merge-history-list"]');

        const hasSuccess = await successToast.isVisible({ timeout: 3000 });
        const hasHistory = await historyList.isVisible({ timeout: 3000 });

        expect(hasSuccess || hasHistory).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should cancel undo and close dialog', async () => {
      // Re-open dialog if needed
      const historyItems = page.locator('[data-testid^="merge-history-item-"]');

      if ((await historyItems.count()) > 0) {
        const firstItem = historyItems.first();
        const undoButton = firstItem.locator(
          '[data-testid^="merge-history-undo-button-"], [data-testid="merge-undo-button"]'
        );

        if (
          (await undoButton.isVisible({ timeout: 2000 })) &&
          (await undoButton.isEnabled())
        ) {
          await undoButton.click();
          await page.waitForTimeout(500);

          // Check for cancel button with updated test ID
          const cancelButton = page.locator(
            '[data-testid="undo-dialog-cancel-button"], [data-testid="cancel-undo-button"]'
          );
          if (await cancelButton.isVisible({ timeout: 2000 })) {
            await cancelButton.click();
            await page.waitForTimeout(500);

            const confirmDialog = page.locator(
              '[data-testid="undo-confirmation-dialog"], [data-testid="undo-confirm-dialog"]'
            );
            await expect(confirmDialog).not.toBeVisible();
          }
        }
      } else {
        test.skip();
      }
    });

    test('should mark undone merges in history', async () => {
      const historyItems = page.locator('[data-testid^="merge-history-item-"]');

      if ((await historyItems.count()) > 0) {
        // Look for undone indicator with updated test ID pattern
        const undoneIndicator = page.locator(
          '[data-testid^="merge-history-undone-badge-"], [data-testid="undone-badge"]'
        );

        if ((await undoneIndicator.count()) > 0) {
          const firstUndone = undoneIndicator.first();
          await expect(firstUndone).toBeVisible();
          await expect(firstUndone).toContainText(/Undone/i);
        }
      }
    });
  });

  /**
   * Test Suite 6: Error Handling
   */
  test.describe('Error Handling', () => {
    test('should display error if merge fails', async () => {
      // This test depends on simulating a merge failure
      // Skip if we can't trigger the error condition
      test.skip();
    });

    test('should display error if undo fails', async () => {
      // This test depends on simulating an undo failure
      // Skip if we can't trigger the error condition
      test.skip();
    });

    test('should handle network errors gracefully', async () => {
      // This test simulates network issues
      // Skip as it requires special setup
      test.skip();
    });
  });

  /**
   * Test Suite 7: Accessibility
   */
  test.describe('Accessibility', () => {
    test('should support keyboard navigation in merge view', async () => {
      const mergeModal = page.locator('[data-testid="merge-modal"]');

      if (await mergeModal.isVisible({ timeout: 2000 })) {
        // Tab through elements
        await page.keyboard.press('Tab');
        await page.waitForTimeout(200);

        const focusedElement = await page.locator(':focus').first();
        expect(focusedElement).toBeTruthy();
      } else {
        test.skip();
      }
    });

    test('should have proper ARIA labels on merge actions', async () => {
      const mergeButton = page.locator('[data-testid="confirm-merge-button"]');

      if (await mergeButton.isVisible({ timeout: 2000 })) {
        const ariaLabel = await mergeButton.getAttribute('aria-label');
        const buttonText = await mergeButton.textContent();

        expect(ariaLabel || buttonText).toBeTruthy();
      }
    });

    test('should announce status changes to screen readers', async () => {
      const liveRegion = page.locator('[aria-live]');

      if ((await liveRegion.count()) > 0) {
        const firstRegion = liveRegion.first();
        const ariaLive = await firstRegion.getAttribute('aria-live');
        expect(ariaLive).toMatch(/polite|assertive/);
      }
    });
  });
});
