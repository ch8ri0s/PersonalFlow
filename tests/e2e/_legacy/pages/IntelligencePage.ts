/**
 * Intelligence/AI Page Object Model
 * Handles AI features: duplicate detection, entity extraction, deduplication
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class IntelligencePage extends BasePage {
  // Locators
  readonly duplicatesTab: Locator;
  readonly gmailSuggestionsTab: Locator;
  readonly rescanButton: Locator;
  readonly duplicatesList: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.duplicatesTab = page
      .locator('button:has-text("Duplicates"), [data-testid="duplicates-tab"]')
      .first();
    this.gmailSuggestionsTab = page
      .locator(
        'button:has-text("Gmail Suggestions"), [data-testid="gmail-tab"]'
      )
      .first();
    this.rescanButton = page
      .locator('button:has-text("Rescan"), button:has-text("Refresh")')
      .first();
    this.duplicatesList = page
      .locator('[data-testid="duplicates-list"], .duplicates-list')
      .first();
  }

  /**
   * Navigate to duplicates tab
   */
  async navigateToDuplicates(): Promise<void> {
    if (
      await this.duplicatesTab.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await this.duplicatesTab.click();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Navigate to Gmail suggestions tab
   */
  async navigateToGmailSuggestions(): Promise<void> {
    if (
      await this.gmailSuggestionsTab
        .isVisible({ timeout: 2000 })
        .catch(() => false)
    ) {
      await this.gmailSuggestionsTab.click();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Trigger duplicate scan
   */
  async triggerDuplicateScan(): Promise<void> {
    await this.navigateToDuplicates();

    if (
      await this.rescanButton.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await this.rescanButton.click();

      // Wait for scanning to start
      await expect(this.page.locator('text=Scanning')).toBeVisible({
        timeout: 3000,
      });

      // Wait for scanning to complete
      await this.page.waitForFunction(
        () => {
          const scanningText = document.querySelector('text=Scanning');
          return (
            !scanningText || !scanningText.textContent?.includes('Scanning')
          );
        },
        { timeout: 15000 }
      );
    }
  }

  /**
   * Get duplicate count
   */
  async getDuplicateCount(): Promise<number> {
    await this.navigateToDuplicates();

    const duplicateItems = this.page.locator(
      '[data-testid="duplicate-item"], .duplicate-card'
    );
    return await duplicateItems.count();
  }

  /**
   * Preview duplicate merge
   */
  async previewDuplicateMerge(index: number = 0): Promise<void> {
    await this.navigateToDuplicates();

    const previewButtons = this.page.locator(
      'button[aria-label="Preview merge"], button:has-text("Preview")'
    );
    const count = await previewButtons.count();

    if (count > index) {
      await previewButtons.nth(index).click();

      // Wait for merge preview modal
      const mergeModal = this.page
        .locator('[data-testid="merge-modal"], .merge-modal, [role="dialog"]')
        .last();
      await expect(mergeModal).toBeVisible({ timeout: 5000 });
    }
  }

  /**
   * Merge duplicates
   */
  async mergeDuplicates(
    index: number = 0,
    confirm: boolean = true
  ): Promise<void> {
    await this.previewDuplicateMerge(index);

    if (confirm) {
      const mergeButton = this.page
        .locator('button:has-text("Merge"), button:has-text("Confirm")')
        .last();
      await mergeButton.click();

      // Wait for merge to complete
      await this.waitForToast('Merged successfully', 5000);
    } else {
      const cancelButton = this.page
        .locator('button:has-text("Cancel")')
        .last();
      await cancelButton.click();
    }

    // Wait for modal to close
    const mergeModal = this.page
      .locator('[data-testid="merge-modal"], .merge-modal')
      .last();
    await expect(mergeModal).not.toBeVisible({ timeout: 5000 });
  }

  /**
   * Dismiss duplicate suggestion
   */
  async dismissDuplicate(index: number = 0): Promise<void> {
    await this.navigateToDuplicates();

    const dismissButtons = this.page.locator(
      'button[aria-label="Dismiss"], button:has-text("Dismiss")'
    );
    const count = await dismissButtons.count();

    if (count > index) {
      await dismissButtons.nth(index).click();

      // Wait for item to be removed
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Extract entities from HTML (LinkedIn profile, etc.)
   */
  async extractEntitiesFromHTML(html: string, url?: string): Promise<void> {
    // This would typically be triggered via a button or paste action
    const extractButton = this.page
      .locator(
        'button:has-text("Extract"), button:has-text("Import from LinkedIn")'
      )
      .first();

    if (await extractButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await extractButton.click();

      // Wait for HTML input modal
      const modal = this.page.locator('[role="dialog"]').last();
      await expect(modal).toBeVisible({ timeout: 3000 });

      // Fill HTML textarea
      const htmlTextarea = this.page
        .locator('textarea[placeholder*="HTML" i]')
        .first();
      await htmlTextarea.fill(html);

      if (url) {
        const urlInput = this.page
          .locator('input[placeholder*="URL" i]')
          .first();
        if (await urlInput.isVisible({ timeout: 1000 }).catch(() => false)) {
          await urlInput.fill(url);
        }
      }

      // Submit extraction
      const submitButton = this.page
        .locator('button:has-text("Extract")')
        .last();
      await submitButton.click();

      // Wait for extraction to complete
      await this.waitForToast('Extraction complete', 10000);
    }
  }

  /**
   * Verify duplicate detection results
   */
  async verifyDuplicatesFound(expectedCount: number): Promise<void> {
    await this.navigateToDuplicates();

    const duplicateItems = this.page.locator(
      '[data-testid="duplicate-item"], .duplicate-card'
    );
    await expect(duplicateItems).toHaveCount(expectedCount);
  }

  /**
   * Verify duplicate confidence score
   */
  async verifyDuplicateConfidence(
    index: number,
    minConfidence: number
  ): Promise<void> {
    await this.navigateToDuplicates();

    const confidenceBadges = this.page.locator(
      '[data-testid="confidence-badge"], text=/%\\s+match/'
    );
    const badgeText = await confidenceBadges.nth(index).textContent();

    const confidenceMatch = badgeText?.match(/(\d+)%/);
    if (confidenceMatch) {
      const confidence = parseInt(confidenceMatch[1], 10);
      expect(confidence).toBeGreaterThanOrEqual(minConfidence);
    }
  }

  /**
   * View Gmail contact suggestion details
   */
  async viewGmailSuggestionDetails(index: number = 0): Promise<void> {
    await this.navigateToGmailSuggestions();

    const viewButtons = this.page.locator(
      'button[aria-label="View contact details"], button:has-text("View")'
    );
    const count = await viewButtons.count();

    if (count > index) {
      await viewButtons.nth(index).click();

      // Wait for Gmail contact modal
      const modal = this.page
        .locator('[data-testid="gmail-contact-modal"], [role="dialog"]')
        .last();
      await expect(modal).toBeVisible({ timeout: 5000 });
    }
  }

  /**
   * Import Gmail suggestion as contact
   */
  async importGmailSuggestion(index: number = 0): Promise<void> {
    await this.viewGmailSuggestionDetails(index);

    const importButton = this.page
      .locator('button:has-text("Import"), button:has-text("Add to Contacts")')
      .last();
    if (await importButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await importButton.click();
      await this.waitForToast('Contact imported', 5000);
    }

    // Close modal
    const closeButton = this.page.locator('button[aria-label="Close"]').last();
    if (await closeButton.isVisible({ timeout: 1000 }).catch(() => false)) {
      await closeButton.click();
    }
  }

  /**
   * Verify scanned contacts count
   */
  async verifyScannedContactsCount(): Promise<void> {
    await this.navigateToDuplicates();

    const scannedText = this.page.locator('text=/Scanned \\d+ contacts/');
    await expect(scannedText).toBeVisible({ timeout: 5000 });

    const text = await scannedText.textContent();
    const countMatch = text?.match(/Scanned (\d+) contacts/);

    if (countMatch) {
      const count = parseInt(countMatch[1], 10);
      expect(count).toBeGreaterThan(0);
    }
  }
}
