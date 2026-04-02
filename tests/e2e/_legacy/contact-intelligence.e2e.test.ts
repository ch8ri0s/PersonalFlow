/**
 * End-to-end tests for Contact Intelligence features
 * Tests the complete workflow from UI interaction to database operations
 */

import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

let app: ElectronApplication;
let page: Page;

test.describe('Contact Intelligence E2E Tests', () => {
  test.beforeAll(async () => {
    // Launch Electron app
    app = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      timeout: 30000,
    });

    // Get the main window
    page = await app.firstWindow();

    // Wait for app to load
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000);
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page
    try {
      await page.click('[data-testid="nav-contacts"]', { timeout: 5000 });
    } catch {
      // Fallback: try to find contacts navigation by text
      await page.click('text=Contacts', { timeout: 5000 });
    }

    await page.waitForTimeout(1000);
  });

  test('should display Contact Intelligence panel when on contacts page', async () => {
    // Check if AI Assistant panel is visible
    const aiPanel = page
      .locator('[data-testid="ai-assistant-panel"]')
      .or(page.locator('.ai-assistant-panel'))
      .or(page.locator('text=Contact Management'));

    await expect(aiPanel).toBeVisible({ timeout: 10000 });

    // Check for Intelligence tab or mode
    const intelligenceTab = page
      .locator('text=Intelligence')
      .or(page.locator('text=Duplicates'));

    await expect(intelligenceTab).toBeVisible({ timeout: 5000 });
  });

  test('should show duplicate detection interface', async () => {
    // Look for duplicate detection elements
    const duplicatesTab = page.locator('text=Duplicates').first();

    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
    }

    // Check for duplicate detection UI elements
    await expect(page.locator('text=Duplicate Detection')).toBeVisible({
      timeout: 5000,
    });

    // Check for rescan button
    const rescanButton = page
      .locator('button:has-text("Rescan")')
      .or(page.locator('button:has-text("Refresh")'));
    await expect(rescanButton).toBeVisible();
  });

  test('should show scanned contacts count after refresh', async () => {
    // Navigate to duplicates tab if not already there
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(500);
    }

    // Click rescan button
    const rescanButton = page
      .locator('button:has-text("Rescan")')
      .or(page.locator('button:has-text("Refresh")'));

    await rescanButton.click();

    // Wait for scanning to complete
    await page.waitForFunction(
      () => {
        const scanningText = document.querySelector('text=Scanning...');
        return !scanningText || !scanningText.textContent?.includes('Scanning');
      },
      { timeout: 10000 }
    );

    // Check for scanned contacts count
    const scannedText = page.locator('text=/Scanned \\d+ contacts/');
    await expect(scannedText).toBeVisible({ timeout: 5000 });
  });

  test('should display Gmail suggestions tab', async () => {
    // Look for Gmail suggestions tab
    const gmailTab = page
      .locator('text=Gmail Suggestions')
      .or(page.locator('text=Gmail'));

    await expect(gmailTab).toBeVisible({ timeout: 5000 });

    // Click Gmail tab
    await gmailTab.click();
    await page.waitForTimeout(500);

    // Should show Gmail suggestions interface
    await expect(page.locator('text=Gmail Contact Suggestions')).toBeVisible({
      timeout: 5000,
    });
  });

  test('should handle duplicate merge preview', async () => {
    // Navigate to duplicates tab
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(1000);
    }

    // Look for any duplicate entries
    const previewButton = page
      .locator('button[aria-label="Preview merge"]')
      .or(page.locator('button:has-text("Preview")'))
      .or(page.locator('svg[data-testid="eye-icon"]').locator('xpath=..'));

    if (await previewButton.first().isVisible()) {
      // Click preview button
      await previewButton.first().click();

      // Wait for merge modal to appear
      const mergeModal = page
        .locator('[data-testid="merge-modal"]')
        .or(page.locator('.merge-modal'))
        .or(page.locator('text=Merge Preview'));

      await expect(mergeModal).toBeVisible({ timeout: 5000 });

      // Check for merge preview content
      await expect(page.locator('text=Primary Contact')).toBeVisible();
      await expect(page.locator('text=Duplicate Contact')).toBeVisible();

      // Close modal
      const closeButton = page
        .locator('button[aria-label="Close"]')
        .or(page.locator('button:has-text("Cancel")'))
        .or(page.locator('svg[data-testid="x-icon"]').locator('xpath=..'));

      if (await closeButton.isVisible()) {
        await closeButton.click();
      }
    }
  });

  test('should handle Gmail contact detail view', async () => {
    // Navigate to Gmail suggestions tab
    const gmailTab = page
      .locator('text=Gmail Suggestions')
      .or(page.locator('text=Gmail'));

    if (await gmailTab.isVisible()) {
      await gmailTab.click();
      await page.waitForTimeout(1000);
    }

    // Look for Gmail contact suggestions
    const contactPreviewButton = page
      .locator('button[aria-label="View contact details"]')
      .or(page.locator('button:has-text("View")'))
      .or(page.locator('svg[data-testid="eye-icon"]').locator('xpath=..'));

    if (await contactPreviewButton.first().isVisible()) {
      // Click contact preview button
      await contactPreviewButton.first().click();

      // Wait for Gmail contact modal to appear
      const gmailModal = page
        .locator('[data-testid="gmail-contact-modal"]')
        .or(page.locator('.gmail-contact-modal'))
        .or(page.locator('text=Gmail Contact Details'));

      await expect(gmailModal).toBeVisible({ timeout: 5000 });

      // Check for contact detail content
      await expect(page.locator('text=Interaction History')).toBeVisible();

      // Close modal
      const closeButton = page
        .locator('button[aria-label="Close"]')
        .or(page.locator('button:has-text("Cancel")'))
        .or(page.locator('svg[data-testid="x-icon"]').locator('xpath=..'));

      if (await closeButton.isVisible()) {
        await closeButton.click();
      }
    }
  });

  test('should maintain tab state when switching between duplicates and Gmail', async () => {
    // Start with duplicates tab
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(500);
    }

    // Verify duplicates content is visible
    await expect(page.locator('text=Duplicate Detection')).toBeVisible();

    // Switch to Gmail tab
    const gmailTab = page
      .locator('text=Gmail Suggestions')
      .or(page.locator('text=Gmail'));
    await gmailTab.click();
    await page.waitForTimeout(500);

    // Verify Gmail content is visible
    await expect(page.locator('text=Gmail Contact Suggestions')).toBeVisible();

    // Switch back to duplicates
    await duplicatesTab.click();
    await page.waitForTimeout(500);

    // Verify duplicates content is visible again
    await expect(page.locator('text=Duplicate Detection')).toBeVisible();
  });

  test('should show loading states during operations', async () => {
    // Navigate to duplicates tab
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(500);
    }

    // Click rescan button and check for loading state
    const rescanButton = page.locator('button:has-text("Rescan")');
    if (await rescanButton.isVisible()) {
      await rescanButton.click();

      // Should show scanning state
      const scanningText = page.locator('text=Scanning...');
      await expect(scanningText).toBeVisible({ timeout: 2000 });

      // Wait for scanning to complete
      await page.waitForFunction(
        () => {
          const scanning = document.querySelector('text=Scanning...');
          return !scanning || !scanning.textContent?.includes('Scanning');
        },
        { timeout: 10000 }
      );
    }
  });

  test('should handle empty states appropriately', async () => {
    // Check duplicates empty state
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(1000);
    }

    // Look for either duplicates or empty state message
    const hasDuplicates =
      (await page
        .locator('.duplicate-card')
        .or(page.locator('[data-testid="duplicate-item"]'))
        .count()) > 0;

    if (!hasDuplicates) {
      // Should show "no duplicates" message
      const noDuplicatesMessage = page
        .locator('text=No Duplicates Found')
        .or(page.locator('text=No duplicates'));
      await expect(noDuplicatesMessage).toBeVisible();
    }

    // Check Gmail suggestions empty state
    const gmailTab = page.locator('text=Gmail Suggestions');
    if (await gmailTab.isVisible()) {
      await gmailTab.click();
      await page.waitForTimeout(1000);
    }

    const hasGmailSuggestions =
      (await page
        .locator('.gmail-suggestion-card')
        .or(page.locator('[data-testid="gmail-suggestion-item"]'))
        .count()) > 0;

    if (!hasGmailSuggestions) {
      // Should show "no suggestions" message
      const noSuggestionsMessage = page
        .locator('text=No New Contacts Found')
        .or(page.locator('text=No suggestions'));
      await expect(noSuggestionsMessage).toBeVisible();
    }
  });

  test('should display confidence badges for duplicates', async () => {
    // Navigate to duplicates tab
    const duplicatesTab = page.locator('text=Duplicates');
    if (await duplicatesTab.isVisible()) {
      await duplicatesTab.click();
      await page.waitForTimeout(1000);
    }

    // Look for duplicate items with confidence badges
    const confidenceBadges = page
      .locator('text=/%\\s+match/')
      .or(page.locator('[data-testid="confidence-badge"]'));

    const badgeCount = await confidenceBadges.count();

    if (badgeCount > 0) {
      // Should show confidence percentage
      await expect(confidenceBadges.first()).toBeVisible();

      // Confidence should be a reasonable percentage
      const badgeText = await confidenceBadges.first().textContent();
      expect(badgeText).toMatch(/\d+%/);
    }
  });

  test('should display frequency indicators for Gmail suggestions', async () => {
    // Navigate to Gmail suggestions tab
    const gmailTab = page.locator('text=Gmail Suggestions');
    if (await gmailTab.isVisible()) {
      await gmailTab.click();
      await page.waitForTimeout(1000);
    }

    // Look for frequency badges (High, Medium, Low)
    const frequencyBadges = page
      .locator('text=High')
      .or(page.locator('text=Medium'))
      .or(page.locator('text=Low'));

    const badgeCount = await frequencyBadges.count();

    if (badgeCount > 0) {
      await expect(frequencyBadges.first()).toBeVisible();
    }

    // Look for interaction counts
    const interactionCounts = page.locator('text=/\\d+ interactions/');
    const countElements = await interactionCounts.count();

    if (countElements > 0) {
      await expect(interactionCounts.first()).toBeVisible();
    }
  });
});
