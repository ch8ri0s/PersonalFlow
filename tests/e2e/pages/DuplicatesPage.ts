/**
 * Duplicates Page Object
 * Handles the duplicate detection and merge history views.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class DuplicatesPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** Navigate to duplicates page. */
  async navigate(): Promise<void> {
    await this.clickNavLink('duplicates');
    await this.waitForLoaded('duplicates-page-container');
  }

  /** The page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="duplicates-page-container"]');
  }

  /** The duplicates tab. */
  get duplicatesTab(): Locator {
    return this.page.locator('[data-testid="duplicates-tab"]');
  }

  /** The merge history tab. */
  get historyTab(): Locator {
    return this.page.locator('[data-testid="history-tab"]');
  }

  /** Duplicates tab content. */
  get duplicatesContent(): Locator {
    return this.page.locator('[data-testid="duplicates-tab-content"]');
  }

  /** History tab content. */
  get historyContent(): Locator {
    return this.page.locator('[data-testid="history-tab-content"]');
  }

  /** Click the duplicates tab. */
  async clickDuplicatesTab(): Promise<void> {
    await this.duplicatesTab.click();
    await expect(this.duplicatesContent).toBeVisible({ timeout: 3000 });
  }

  /** Click the history tab. */
  async clickHistoryTab(): Promise<void> {
    await this.historyTab.click();
    await expect(this.historyContent).toBeVisible({ timeout: 3000 });
  }

  /** Assert the page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }
}
