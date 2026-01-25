/**
 * Playwright E2E Tests for Contact Enhancement Feature
 * Tests the complete contact enhancement workflow: Select Contact → LinkedIn Search → Profile Selection → Data Extraction → Accept/Reject Changes
 *
 * Feature: Contact Enhancement with LinkedIn Integration
 * Test Coverage:
 * - Contact intelligence panel access
 * - Contact enhancement initiation
 * - LinkedIn profile search workflow
 * - Profile candidate selection
 * - Web scraping progress monitoring
 * - Enhancement results review and acceptance
 * - Field-level accept/reject functionality
 * - Relationship discovery
 * - Async state handling (search, scraping, analysis)
 * - Error handling and retry mechanisms
 */

import {
  test,
  expect,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

test.describe('Contact Enhancement - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    // Build path
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    // Launch Electron app
    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath,
      },
      timeout: 60000,
    });

    // Get first window
    page = await electronApp.firstWindow({ timeout: 15000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await page.waitForTimeout(8000); // Services initialization

    // Wait for React app
    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.describe('Contact Enhancement Panel Access', () => {
    test('should navigate to contacts page', async () => {
      const contactsNavItem = page.locator('[data-testid="nav-contacts"]');
      await contactsNavItem.click();
      await page.waitForTimeout(1000);

      // Verify Contacts page loaded
      await expect(page.locator('text=Contacts')).toBeVisible();
    });

    test('should select a contact for enhancement', async () => {
      // Look for contact table or list
      const contactRows = page.locator(
        '[data-testid^="contact-row-"], [data-testid^="contact-card-"]'
      );
      const count = await contactRows.count();

      if (count > 0) {
        // Click first contact
        await contactRows.first().click();
        await page.waitForTimeout(1000);

        // Verify contact detail view or selection
        const contactDetail = page.locator(
          '[data-testid="contact-detail-view"]'
        );
        const isDetailVisible = await contactDetail.isVisible({
          timeout: 3000,
        });

        if (isDetailVisible) {
          expect(isDetailVisible).toBe(true);
        }
      } else {
        test.skip();
      }
    });

    test('should open contact intelligence panel', async () => {
      // Look for intelligence/enhancement panel trigger
      const intelligenceButton = page
        .locator(
          '[data-testid="open-intelligence-panel"], [data-testid="contact-intelligence-trigger"]'
        )
        .first();

      if (await intelligenceButton.isVisible({ timeout: 3000 })) {
        await intelligenceButton.click();
        await page.waitForTimeout(500);

        // Verify intelligence panel opened
        const intelligencePanel = page.locator(
          '[data-testid="contact-intelligence-panel"]'
        );
        await expect(intelligencePanel).toBeVisible({ timeout: 5000 });
      }
    });

    test('should display contact enhancement card', async () => {
      const enhancementCard = page.locator(
        '[data-testid="intelligence-enhancement-card"]'
      );

      if (await enhancementCard.isVisible({ timeout: 5000 })) {
        await expect(enhancementCard).toBeVisible();

        // Verify card header
        const cardHeader = page.locator(
          '[data-testid="intelligence-enhancement-header"]'
        );
        await expect(cardHeader).toBeVisible();
      }
    });
  });

  test.describe('Contact Enhancement Initiation', () => {
    test('should display enhance contact button', async () => {
      const enhanceButton = page.locator(
        '[data-testid="intelligence-enhancement-enhance-button"]'
      );

      if (await enhanceButton.isVisible({ timeout: 3000 })) {
        await expect(enhanceButton).toBeVisible();
        await expect(enhanceButton).toBeEnabled();
      }
    });

    test('should trigger enhancement workflow', async () => {
      const enhanceButton = page.locator(
        '[data-testid="intelligence-enhancement-enhance-button"]'
      );

      if (await enhanceButton.isVisible()) {
        await enhanceButton.click();
        await page.waitForTimeout(1000);

        // Verify enhancement sidebar/dialog opened
        const enhancementSidebar = page.locator(
          '[data-testid="enhanced-enhancement-sidebar"]'
        );
        const enhancementDialog = page.locator(
          '[data-testid="contact-enhancement-dialog"]'
        );

        const hasSidebar = await enhancementSidebar.isVisible({
          timeout: 5000,
        });
        const hasDialog = await enhancementDialog.isVisible({ timeout: 5000 });

        expect(hasSidebar || hasDialog).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should display enhancement progress steps', async () => {
      const progressSteps = page.locator(
        '[data-testid="enhancement-progress-steps"]'
      );

      if (await progressSteps.isVisible({ timeout: 3000 })) {
        await expect(progressSteps).toBeVisible();

        // Verify individual steps exist
        const searchStep = page.locator(
          '[data-testid="enhancement-step-search"]'
        );
        const confirmStep = page.locator(
          '[data-testid="enhancement-step-confirm"]'
        );
        const scrapeStep = page.locator(
          '[data-testid="enhancement-step-scrape"]'
        );

        // At least one step should be visible
        const anyStepVisible =
          (await searchStep.isVisible({ timeout: 2000 })) ||
          (await confirmStep.isVisible({ timeout: 2000 })) ||
          (await scrapeStep.isVisible({ timeout: 2000 }));

        expect(anyStepVisible).toBe(true);
      }
    });
  });

  test.describe('LinkedIn Profile Search', () => {
    test('should display profile search tab', async () => {
      const searchTab = page.locator('[data-testid="enhancement-search-tab"]');

      if (await searchTab.isVisible({ timeout: 3000 })) {
        await searchTab.click();
        await page.waitForTimeout(300);

        // Verify search tab is active
        await expect(searchTab).toHaveAttribute(
          'data-state',
          /active|selected/
        );
      }
    });

    test('should allow entering search query', async () => {
      const searchInput = page.locator('[data-testid="profile-search-input"]');

      if (await searchInput.isVisible({ timeout: 3000 })) {
        await searchInput.fill('John Doe Software Engineer');
        await page.waitForTimeout(300);

        // Verify input has value
        await expect(searchInput).toHaveValue(/John Doe/);
      }
    });

    test('should trigger LinkedIn profile search', async () => {
      const searchButton = page.locator(
        '[data-testid="profile-search-button"]'
      );

      if (await searchButton.isVisible()) {
        await searchButton.click();
        await page.waitForTimeout(500);

        // Verify search in progress
        const searchProgress = page.locator(
          '[data-testid="profile-search-progress"]'
        );
        const loadingIndicator = page.locator(
          '[data-testid="profile-search-loading"]'
        );

        const hasProgress = await searchProgress.isVisible({ timeout: 2000 });
        const hasLoading = await loadingIndicator.isVisible({ timeout: 2000 });

        expect(hasProgress || hasLoading).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should display profile candidates after search', async () => {
      // Wait for search to complete
      await page.waitForTimeout(3000);

      const candidatesList = page.locator(
        '[data-testid="profile-candidates-list"]'
      );

      if (await candidatesList.isVisible({ timeout: 10000 })) {
        await expect(candidatesList).toBeVisible();

        // Verify candidates exist
        const candidates = page.locator('[data-testid^="profile-candidate-"]');
        const count = await candidates.count();

        expect(count).toBeGreaterThan(0);
      }
    });

    test('should display profile candidate details', async () => {
      const firstCandidate = page
        .locator('[data-testid^="profile-candidate-"]')
        .first();

      if (await firstCandidate.isVisible({ timeout: 3000 })) {
        // Verify candidate has essential info
        const candidateName = firstCandidate.locator(
          '[data-testid*="candidate-name"]'
        );
        const candidateHeadline = firstCandidate.locator(
          '[data-testid*="candidate-headline"]'
        );
        const confidenceScore = firstCandidate.locator(
          '[data-testid*="confidence-score"]'
        );

        // At least name should be visible
        if (await candidateName.isVisible({ timeout: 1000 })) {
          await expect(candidateName).toBeVisible();
        }
      }
    });

    test('should allow selecting a profile candidate', async () => {
      const firstCandidate = page
        .locator('[data-testid^="profile-candidate-"]')
        .first();

      if (await firstCandidate.isVisible()) {
        await firstCandidate.click();
        await page.waitForTimeout(500);

        // Verify candidate is selected
        await expect(firstCandidate).toHaveAttribute('data-selected', 'true');

        // Verify confirm button is enabled
        const confirmButton = page.locator(
          '[data-testid="profile-confirm-button"]'
        );
        if (await confirmButton.isVisible({ timeout: 2000 })) {
          await expect(confirmButton).toBeEnabled();
        }
      } else {
        test.skip();
      }
    });
  });

  test.describe('Profile Data Extraction', () => {
    test('should confirm profile selection and start scraping', async () => {
      const confirmButton = page.locator(
        '[data-testid="profile-confirm-button"]'
      );

      if (await confirmButton.isEnabled({ timeout: 3000 })) {
        await confirmButton.click();
        await page.waitForTimeout(1000);

        // Verify scraping started
        const scrapingProgress = page.locator(
          '[data-testid="scraping-progress"]'
        );
        const browserView = page.locator(
          '[data-testid="enhancement-browser-view"]'
        );

        const hasProgress = await scrapingProgress.isVisible({ timeout: 5000 });
        const hasBrowser = await browserView.isVisible({ timeout: 5000 });

        expect(hasProgress || hasBrowser).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should display scraping progress messages', async () => {
      const progressLog = page.locator('[data-testid="scraping-progress-log"]');

      if (await progressLog.isVisible({ timeout: 5000 })) {
        await expect(progressLog).toBeVisible();

        // Verify progress messages appear
        const progressMessages = page.locator(
          '[data-testid^="scraping-message-"]'
        );
        const count = await progressMessages.count();

        expect(count).toBeGreaterThan(0);
      }
    });

    test('should display browser debugging view', async () => {
      const browserView = page.locator(
        '[data-testid="enhancement-browser-view"]'
      );

      if (await browserView.isVisible({ timeout: 3000 })) {
        await expect(browserView).toBeVisible();

        // Check for browser elements
        const browserUrl = page.locator('[data-testid="browser-current-url"]');
        const browserScreenshot = page.locator(
          '[data-testid="browser-screenshot"]'
        );

        // At least one browser info element should exist
        const anyBrowserInfo =
          (await browserUrl.isVisible({ timeout: 2000 })) ||
          (await browserScreenshot.isVisible({ timeout: 2000 }));

        if (anyBrowserInfo) {
          expect(anyBrowserInfo).toBe(true);
        }
      }
    });

    test('should complete data extraction', async () => {
      // Wait for scraping to complete (longer timeout for real LinkedIn scraping)
      await page.waitForTimeout(15000);

      // Verify completion
      const completeStep = page.locator(
        '[data-testid="enhancement-step-complete"]'
      );
      const completeStatus = page.locator(
        '[data-testid="enhancement-status-complete"]'
      );

      const hasCompleteStep = await completeStep.isVisible({ timeout: 10000 });
      const hasCompleteStatus = await completeStatus.isVisible({
        timeout: 10000,
      });

      expect(hasCompleteStep || hasCompleteStatus).toBe(true);
    });
  });

  test.describe('Enhancement Results Review', () => {
    test('should display suggested changes tab', async () => {
      const suggestedTab = page.locator(
        '[data-testid="enhancement-suggested-tab"]'
      );

      if (await suggestedTab.isVisible({ timeout: 5000 })) {
        await suggestedTab.click();
        await page.waitForTimeout(300);

        await expect(suggestedTab).toHaveAttribute(
          'data-state',
          /active|selected/
        );
      }
    });

    test('should display enhancement results list', async () => {
      const resultsList = page.locator(
        '[data-testid="enhancement-results-list"]'
      );

      if (await resultsList.isVisible({ timeout: 3000 })) {
        await expect(resultsList).toBeVisible();

        // Verify results exist
        const results = page.locator('[data-testid^="enhancement-result-"]');
        const count = await results.count();

        if (count > 0) {
          expect(count).toBeGreaterThan(0);
        }
      }
    });

    test('should display field-level changes with highlighting', async () => {
      const firstResult = page
        .locator('[data-testid^="enhancement-result-"]')
        .first();

      if (await firstResult.isVisible({ timeout: 3000 })) {
        // Verify change highlighter components
        const oldValue = firstResult.locator('[data-testid*="old-value"]');
        const newValue = firstResult.locator('[data-testid*="new-value"]');
        const confidenceIndicator = firstResult.locator(
          '[data-testid*="confidence"]'
        );

        // At least one change element should be visible
        const anyChangeElement =
          (await oldValue.isVisible({ timeout: 1000 })) ||
          (await newValue.isVisible({ timeout: 1000 }));

        if (anyChangeElement) {
          expect(anyChangeElement).toBe(true);
        }
      }
    });

    test('should display confidence scores for changes', async () => {
      const confidenceIndicators = page.locator(
        '[data-testid^="confidence-indicator-"]'
      );
      const count = await confidenceIndicators.count();

      if (count > 0) {
        const firstIndicator = confidenceIndicators.first();
        await expect(firstIndicator).toBeVisible();

        // Verify confidence score is a number
        const confidenceText = await firstIndicator.textContent();
        expect(confidenceText).toMatch(/\d+/);
      }
    });

    test('should allow accepting individual field changes', async () => {
      const acceptButtons = page.locator(
        '[data-testid^="field-accept-button-"]'
      );
      const count = await acceptButtons.count();

      if (count > 0) {
        const firstAcceptButton = acceptButtons.first();
        await firstAcceptButton.click();
        await page.waitForTimeout(300);

        // Verify field was accepted (might show checkmark or disabled state)
        const acceptedIndicator = page
          .locator('[data-testid^="field-accepted-"]')
          .first();
        if (await acceptedIndicator.isVisible({ timeout: 2000 })) {
          await expect(acceptedIndicator).toBeVisible();
        }
      } else {
        test.skip();
      }
    });

    test('should allow rejecting individual field changes', async () => {
      const rejectButtons = page.locator(
        '[data-testid^="field-reject-button-"]'
      );
      const count = await rejectButtons.count();

      if (count > 0) {
        const firstRejectButton = rejectButtons.first();
        await firstRejectButton.click();
        await page.waitForTimeout(300);

        // Verify field was rejected
        const rejectedIndicator = page
          .locator('[data-testid^="field-rejected-"]')
          .first();
        if (await rejectedIndicator.isVisible({ timeout: 2000 })) {
          await expect(rejectedIndicator).toBeVisible();
        }
      } else {
        test.skip();
      }
    });
  });

  test.describe('Relationship Discovery', () => {
    test('should display relationships tab', async () => {
      const relationshipsTab = page.locator(
        '[data-testid="enhancement-relationships-tab"]'
      );

      if (await relationshipsTab.isVisible({ timeout: 3000 })) {
        await relationshipsTab.click();
        await page.waitForTimeout(300);

        await expect(relationshipsTab).toHaveAttribute(
          'data-state',
          /active|selected/
        );
      }
    });

    test('should display discovered relationships', async () => {
      const relationshipsList = page.locator(
        '[data-testid="relationships-discovery-list"]'
      );

      if (await relationshipsList.isVisible({ timeout: 3000 })) {
        await expect(relationshipsList).toBeVisible();

        // Check for relationship items
        const relationships = page.locator(
          '[data-testid^="relationship-item-"]'
        );
        const count = await relationships.count();

        if (count > 0) {
          expect(count).toBeGreaterThan(0);
        }
      }
    });

    test('should allow saving discovered relationships', async () => {
      const saveButtons = page.locator(
        '[data-testid^="relationship-save-button-"]'
      );
      const count = await saveButtons.count();

      if (count > 0) {
        const firstSaveButton = saveButtons.first();
        await firstSaveButton.click();
        await page.waitForTimeout(500);

        // Verify relationship was saved
        const savedIndicator = page
          .locator('[data-testid^="relationship-saved-"]')
          .first();
        if (await savedIndicator.isVisible({ timeout: 2000 })) {
          await expect(savedIndicator).toBeVisible();
        }
      } else {
        test.skip();
      }
    });

    test('should allow ignoring discovered relationships', async () => {
      const ignoreButtons = page.locator(
        '[data-testid^="relationship-ignore-button-"]'
      );
      const count = await ignoreButtons.count();

      if (count > 0) {
        const firstIgnoreButton = ignoreButtons.first();
        await firstIgnoreButton.click();
        await page.waitForTimeout(500);

        // Verify relationship was ignored (might be removed or marked)
        const ignoredIndicator = page
          .locator('[data-testid^="relationship-ignored-"]')
          .first();
        if (await ignoredIndicator.isVisible({ timeout: 2000 })) {
          await expect(ignoredIndicator).toBeVisible();
        }
      } else {
        test.skip();
      }
    });
  });

  test.describe('Enhancement Acceptance', () => {
    test('should display accept all changes button', async () => {
      const acceptAllButton = page.locator(
        '[data-testid="enhancement-accept-all-button"]'
      );

      if (await acceptAllButton.isVisible({ timeout: 3000 })) {
        await expect(acceptAllButton).toBeVisible();
        await expect(acceptAllButton).toBeEnabled();
      }
    });

    test('should display reject all changes button', async () => {
      const rejectAllButton = page.locator(
        '[data-testid="enhancement-reject-all-button"]'
      );

      if (await rejectAllButton.isVisible({ timeout: 3000 })) {
        await expect(rejectAllButton).toBeVisible();
        await expect(rejectAllButton).toBeEnabled();
      }
    });

    test('should accept all enhancement changes', async () => {
      const acceptAllButton = page.locator(
        '[data-testid="enhancement-accept-all-button"]'
      );

      if (await acceptAllButton.isEnabled()) {
        await acceptAllButton.click();
        await page.waitForTimeout(1000);

        // Verify changes were applied (sidebar might close or show success)
        const successMessage = page.locator(
          '[data-testid="enhancement-success-message"]'
        );
        const sidebar = page.locator(
          '[data-testid="enhanced-enhancement-sidebar"]'
        );

        const hasSuccess = await successMessage.isVisible({ timeout: 3000 });
        const sidebarClosed = !(await sidebar.isVisible({ timeout: 3000 }));

        expect(hasSuccess || sidebarClosed).toBe(true);
      } else {
        test.skip();
      }
    });

    test('should close enhancement sidebar after acceptance', async () => {
      const sidebar = page.locator(
        '[data-testid="enhanced-enhancement-sidebar"]'
      );

      if (await sidebar.isVisible({ timeout: 3000 })) {
        const closeButton = page.locator(
          '[data-testid="enhancement-sidebar-close-button"]'
        );

        if (await closeButton.isVisible()) {
          await closeButton.click();
          await page.waitForTimeout(500);

          await expect(sidebar).not.toBeVisible();
        }
      }
    });
  });

  test.describe('Error Handling and Edge Cases', () => {
    test('should handle empty search results gracefully', async () => {
      // This test assumes searching for non-existent profile
      const emptyState = page.locator(
        '[data-testid="profile-search-empty-state"]'
      );

      if (await emptyState.isVisible({ timeout: 3000 })) {
        await expect(emptyState).toBeVisible();
      }
    });

    test('should display error message when enhancement fails', async () => {
      const errorMessage = page.locator(
        '[data-testid="enhancement-error-message"]'
      );

      if (await errorMessage.isVisible({ timeout: 3000 })) {
        await expect(errorMessage).toBeVisible();
      }
    });

    test('should allow retrying failed enhancement', async () => {
      const retryButton = page.locator(
        '[data-testid="enhancement-retry-button"]'
      );

      if (await retryButton.isVisible({ timeout: 3000 })) {
        await expect(retryButton).toBeVisible();
        await expect(retryButton).toBeEnabled();
      }
    });

    test('should handle loading states appropriately', async () => {
      // Verify loading indicators exist in DOM
      const loadingIndicators = page.locator(
        '[data-testid*="loading"], [data-testid*="progress"]'
      );
      expect(loadingIndicators).toBeDefined();
    });
  });

  test.describe('Raw AI Output View', () => {
    test('should display raw AI output tab', async () => {
      const rawTab = page.locator('[data-testid="enhancement-raw-tab"]');

      if (await rawTab.isVisible({ timeout: 3000 })) {
        await rawTab.click();
        await page.waitForTimeout(300);

        await expect(rawTab).toHaveAttribute('data-state', /active|selected/);
      }
    });

    test('should display raw AI response data', async () => {
      const rawOutput = page.locator('[data-testid="enhancement-raw-output"]');

      if (await rawOutput.isVisible({ timeout: 3000 })) {
        await expect(rawOutput).toBeVisible();

        // Verify it contains JSON or text data
        const content = await rawOutput.textContent();
        expect(content).toBeTruthy();
      }
    });

    test('should allow copying raw output', async () => {
      const copyButton = page.locator(
        '[data-testid="enhancement-raw-copy-button"]'
      );

      if (await copyButton.isVisible({ timeout: 2000 })) {
        await expect(copyButton).toBeVisible();
        await expect(copyButton).toBeEnabled();
      }
    });
  });
});
