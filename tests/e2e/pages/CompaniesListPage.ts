/**
 * Companies List Page Object
 * Handles the companies list view.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class CompaniesListPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** Navigate to companies page. */
  async navigate(): Promise<void> {
    await this.clickNavLink('companies');
    await this.waitForLoaded('page-companies');
  }

  /** The page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="page-companies"]');
  }

  /** The "Create Company" button. */
  get createButton(): Locator {
    return this.page.locator('[data-testid="page-companies-create-button"]');
  }

  /** The companies table. */
  get table(): Locator {
    return this.page.locator('[data-testid="page-companies-table"]');
  }

  /** Click Create Company button. */
  async clickCreateCompany(): Promise<void> {
    await this.createButton.click();
    // Wait for modal
    await this.page
      .locator('[role="dialog"]')
      .first()
      .waitFor({ timeout: 5000 });
  }

  /** Get a table row by company name. */
  getRow(name: string): Locator {
    return this.table.locator('tr').filter({ hasText: name });
  }

  /** Click a company to view details. */
  async clickCompany(name: string): Promise<void> {
    await this.getRow(name).click();
    await this.page
      .locator('[data-testid="page-company-detail"]')
      .waitFor({ timeout: 5000 });
  }

  /** Count visible company rows. */
  async getRowCount(): Promise<number> {
    return this.table.locator('tbody tr').count();
  }

  /** Assert the page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }
}
