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

  /** Assert the detail page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }
}
