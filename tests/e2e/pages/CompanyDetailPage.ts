/**
 * Company Detail Page Object
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class CompanyDetailPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** The detail page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="page-company-detail"]');
  }

  /** Delete orphans dialog. */
  get deleteOrphansDialog(): Locator {
    return this.page.locator('[data-testid="delete-orphans-dialog"]');
  }

  /** Delete orphans confirm button. */
  get deleteOrphansConfirm(): Locator {
    return this.page.locator('[data-testid="delete-orphans-confirm"]');
  }

  /** Delete orphans cancel button. */
  get deleteOrphansCancel(): Locator {
    return this.page.locator('[data-testid="delete-orphans-cancel"]');
  }

  /** Assert the detail page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }
}
