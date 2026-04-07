/**
 * Contacts List Page Object
 * Handles the contacts list view with table, search, and create button.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class ContactsListPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** Navigate to contacts page. */
  async navigate(): Promise<void> {
    await this.clickNavLink('contacts');
    await this.waitForLoaded('page-contacts');
  }

  /** The page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="page-contacts"]');
  }

  /** The loading indicator. */
  get loading(): Locator {
    return this.page.locator('[data-testid="page-contacts-loading"]');
  }

  /** The error state. */
  get error(): Locator {
    return this.page.locator('[data-testid="page-contacts-error"]');
  }

  /** The "Create Contact" button. */
  get createButton(): Locator {
    return this.page.locator('[data-testid="page-contacts-create-button"]');
  }

  /** The contacts table. */
  get table(): Locator {
    return this.page.locator('[data-testid="page-contacts-table"]');
  }

  /** The company filter dropdown. */
  get companyFilter(): Locator {
    return this.page.locator('[data-testid="contacts-company-filter"]');
  }

  /** Search input (may be inside the page or header). */
  get searchInput(): Locator {
    return this.page
      .locator(
        'input[type="search"], input[placeholder*="search" i], [data-testid="contacts-search"]'
      )
      .first();
  }

  /** Click the Create Contact button (opens the modal). */
  async clickCreateContact(): Promise<void> {
    await this.createButton.click();
    await this.page
      .locator('[data-testid="contact-modal-dialog"]')
      .waitFor({ timeout: 5000 });
  }

  /** Search for contacts. */
  async search(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await this.page.waitForTimeout(1000); // debounce
  }

  /** Clear the search. */
  async clearSearch(): Promise<void> {
    await this.searchInput.clear();
    await this.page.waitForTimeout(500);
  }

  /** Get a table row by contact name text. */
  getRow(name: string): Locator {
    return this.table.locator('tr').filter({ hasText: name });
  }

  /** Count visible contact rows. */
  async getRowCount(): Promise<number> {
    const rows = this.table.locator('tbody tr');
    return rows.count();
  }

  /** Click a contact to view details. */
  async clickContact(name: string): Promise<void> {
    await this.getRow(name).click();
    await this.page
      .locator('[data-testid="contact-detail-page"]')
      .waitFor({ timeout: 5000 });
  }

  /** Assert the page loaded without errors. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
    await expect(this.loading).not.toBeVisible();
    await expect(this.error).not.toBeVisible();
  }
}
