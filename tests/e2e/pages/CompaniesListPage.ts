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

  /**
   * The companies table container rendered by VirtualizedCompaniesTable.
   *
   * Historical note: the `data-testid="page-companies-table"` prop
   * passed in Companies.tsx:247 is not forwarded to the DOM by
   * VirtualizedCompaniesTable (the prop is dropped, same pattern as
   * VirtualizedContactTable). The actual rendered container uses
   * `virtualized-companies-table-container`.
   */
  get table(): Locator {
    return this.page.locator(
      '[data-testid="virtualized-companies-table-container"]'
    );
  }

  /**
   * Unlike the contacts table, VirtualizedCompaniesTable DOES render a
   * single row-level container per company at
   * `virtualized-companies-table-row-{companyId}`. Use the prefix form
   * (not anchored) since Playwright's `^=` is enough to distinguish
   * row-level testids from child-cell testids that start with
   * `virtualized-companies-table-name-`, `-domain-`, etc.
   *
   * Safer anchor: require the row- segment specifically.
   */
  private readonly rowTestIdPrefix = 'virtualized-companies-table-row-';

  /** Click Create Company button. */
  async clickCreateCompany(): Promise<void> {
    await this.createButton.click();
    // Wait for modal
    await this.page
      .locator('[role="dialog"]')
      .first()
      .waitFor({ timeout: 5000 });
  }

  /** Get a company row by name. */
  getRow(name: string): Locator {
    return this.page
      .locator(`[data-testid^="${this.rowTestIdPrefix}"]`)
      .filter({ hasText: name });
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
    return this.page
      .locator(`[data-testid^="${this.rowTestIdPrefix}"]`)
      .count();
  }

  /**
   * The full table `<tr>` of a company. `getRow` only matches the name cell
   * (the `virtualized-companies-table-row-{id}` testid sits on `NameCell`), so
   * it cannot reach the select checkbox or the actions menu of the same row.
   */
  getTableRow(name: string): Locator {
    return this.page.locator('tr').filter({ has: this.getRow(name) });
  }

  /** Open the row's actions menu and pick "Delete" (opens the confirm dialog). */
  async openRowDelete(name: string): Promise<void> {
    await this.getTableRow(name)
      .locator('[data-testid^="virtualized-companies-table-actions-"]')
      .click();
    // Menu item only: the bulk "delete-selected-button" shares the prefix.
    await this.page
      .locator(
        '[role="menuitem"][data-testid^="virtualized-companies-table-delete-"]'
      )
      .click();
  }

  /** Tick the row's selection checkbox (bulk actions). */
  async selectRow(name: string): Promise<void> {
    await this.getTableRow(name)
      .locator('[data-testid^="virtualized-companies-table-select-"]')
      .check();
  }

  /** The bulk "Delete Selected" button (visible once rows are selected). */
  get deleteSelectedButton(): Locator {
    return this.page.locator(
      '[data-testid="virtualized-companies-table-delete-selected-button"]'
    );
  }

  /** The delete confirmation dialog shared by row, bulk and detail delete. */
  get deleteDialog(): Locator {
    return this.page.locator('[data-testid="company-delete-dialog"]');
  }

  /** Assert the page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }
}
