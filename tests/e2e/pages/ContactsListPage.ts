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

  /**
   * The contacts table container rendered by VirtualizedContactTable.
   *
   * Historical note: the `data-testid="page-contacts-table"` prop
   * passed in contacts/index.tsx line 223 is not forwarded to the DOM
   * by VirtualizedContactTable (the prop is dropped, not rendered).
   * The actual rendered container uses `virtualized-contact-table` or
   * `virtualized-contact-table-container`.
   */
  get table(): Locator {
    return this.page.locator(
      '[data-testid="virtualized-contact-table-container"]'
    );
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
  async search(
    query: string,
    options?: { expectedChange?: (rowCount: number) => boolean }
  ): Promise<void> {
    await this.searchInput.fill(query);
    await this.waitForResultsSettled(options);
  }

  /** Clear the search. */
  async clearSearch(options?: {
    expectedChange?: (rowCount: number) => boolean;
  }): Promise<void> {
    await this.searchInput.clear();
    await this.waitForResultsSettled(options);
  }

  /**
   * Wait for the (debounced) search results to settle instead of sleeping a
   * fixed 1s. `useContactTextSearch` debounces at 100ms and then runs an async
   * query, so we wait the debounce interval and then poll until the row count
   * stops changing — an observable condition rather than a guess.
   *
   * Two equal consecutive reads are NOT enough on their own: both reads can
   * land while the async query is still in flight and observe the same STALE
   * pre-change row count (stale-equal-reads hole). Two defenses:
   *
   * 1. The settled condition must hold across several consecutive reads
   *    spread over a few hundred ms, not just two back-to-back reads.
   * 2. Callers that KNOW what the change should look like can pass
   *    `expectedChange` — settling then additionally requires the row count
   *    to satisfy the predicate, so a stale-but-stable pre-change count can
   *    never be mistaken for "settled".
   *
   * Calling with no arguments keeps the old behavior (backward compatible),
   * just with the stricter stability window.
   */
  async waitForResultsSettled(options?: {
    expectedChange?: (rowCount: number) => boolean;
  }): Promise<void> {
    await this.page.waitForTimeout(120); // 100ms search debounce + margin
    const expectedChange = options?.expectedChange;
    let prev = -1;
    let stableReads = 0;
    await expect
      .poll(
        async () => {
          const count = await this.getRowCount();
          stableReads = count === prev ? stableReads + 1 : 0;
          prev = count;
          if (expectedChange && !expectedChange(count)) {
            // Still showing a count the caller says is pre-change — even a
            // stable one is stale, keep polling.
            stableReads = 0;
            return false;
          }
          // 3 consecutive equal reads over the interval schedule below spans
          // ~350ms+ — long enough to outlive an in-flight query re-render.
          return stableReads >= 3;
        },
        { timeout: 5000, intervals: [100, 100, 150, 150, 250] }
      )
      .toBe(true);
  }

  /**
   * VirtualizedContactTable does not wrap rows in a single element with
   * a row-level testid. Instead, each cell carries its own testid of
   * the form `virtualized-contact-table-{field}-{contactId}`. The
   * `name` cell is guaranteed to be rendered for every row, so we use
   * it as the row-count proxy and as the row-level anchor for text
   * filtering.
   *
   * Historical note: an older `ContactTableRow` component with
   * `contact-table-row-{id}` testids still exists under
   * `components/ContactTable/components/`, but it is unused by the
   * current virtualized table (as of 2026-04-07). Do not chase that
   * selector.
   */
  private readonly rowNameTestIdPrefix = 'virtualized-contact-table-name-';

  /** Get a table row by contact name text. */
  getRow(name: string): Locator {
    return this.page
      .locator(`[data-testid^="${this.rowNameTestIdPrefix}"]`)
      .filter({ hasText: name });
  }

  /** Count visible contact rows. */
  async getRowCount(): Promise<number> {
    return this.page
      .locator(`[data-testid^="${this.rowNameTestIdPrefix}"]`)
      .count();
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
