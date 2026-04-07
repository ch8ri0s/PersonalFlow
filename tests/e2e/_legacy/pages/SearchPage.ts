/**
 * Search Page Object Model
 * Handles unified search functionality across PersonalFlow
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export interface SearchFilters {
  type?: 'contact' | 'company' | 'meeting' | 'email' | 'phone';
  dateRange?: { start: string; end: string };
  tags?: string[];
}

export class SearchPage extends BasePage {
  // Locators
  readonly globalSearchInput: Locator;
  readonly searchResultsList: Locator;
  readonly filterButton: Locator;
  readonly typeFilter: Locator;
  readonly searchResultCount: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.globalSearchInput = page.locator(
      '[data-testid="global-search"], input[placeholder*="search" i], input[role="searchbox"]'
    );
    this.searchResultsList = page.locator(
      '[data-testid="search-results"], .search-results, ul[role="list"]'
    );
    this.filterButton = page.locator(
      'button:has-text("Filter"), [data-testid="filter-button"]'
    );
    this.typeFilter = page.locator(
      'select[name="type"], [data-testid="type-filter"], [role="combobox"]'
    );
    this.searchResultCount = page.locator(
      '[data-testid="result-count"], .result-count'
    );
  }

  /**
   * Open global search (usually via keyboard shortcut or search button)
   */
  async openGlobalSearch(): Promise<void> {
    const searchButton = this.page.locator(
      'button[aria-label="Search"], [data-testid="search-button"]'
    );
    if (await searchButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await searchButton.click();
      await expect(this.globalSearchInput).toBeVisible({ timeout: 5000 });
    }
  }

  /**
   * Search for contacts by name
   */
  async searchByContactName(name: string): Promise<void> {
    await this.globalSearchInput.fill(name);
    await this.page.waitForTimeout(500); // Wait for search to complete
  }

  /**
   * Search for contacts by email
   */
  async searchByEmail(email: string): Promise<void> {
    await this.globalSearchInput.fill(email);
    await this.page.waitForTimeout(500); // Wait for search to complete
  }

  /**
   * Search for companies
   */
  async searchByCompanyName(company: string): Promise<void> {
    await this.globalSearchInput.fill(company);
    await this.page.waitForTimeout(500); // Wait for search to complete
  }

  /**
   * Search with query
   */
  async search(query: string): Promise<void> {
    await this.globalSearchInput.fill(query);
    await this.page.waitForTimeout(500); // Wait for search to complete
  }

  /**
   * Clear search
   */
  async clearSearch(): Promise<void> {
    await this.globalSearchInput.clear();
    await this.page.waitForTimeout(500);
  }

  /**
   * Get search result count
   */
  async getResultCount(): Promise<number> {
    try {
      const countText = await this.searchResultCount.textContent();
      if (countText) {
        const match = countText.match(/\d+/);
        if (match) {
          return parseInt(match[0], 10);
        }
      }

      // Fallback: count visible result rows
      const results = this.page.locator(
        '[data-testid="search-result"], .search-result, [role="listitem"]'
      );
      return await results.count();
    } catch {
      return 0;
    }
  }

  /**
   * Click on search result by name
   */
  async clickSearchResult(name: string): Promise<void> {
    const result = this.page.locator(
      `[data-testid="search-result"]:has-text("${name}"), .search-result:has-text("${name}"), [role="listitem"]:has-text("${name}")`
    );
    await result.first().click();
    await this.page.waitForTimeout(500);
  }

  /**
   * Get search result item by index
   */
  async getSearchResultItem(index: number): Promise<Locator> {
    return this.page
      .locator(
        '[data-testid="search-result"], .search-result, [role="listitem"]'
      )
      .nth(index);
  }

  /**
   * Check if search result exists
   */
  async hasSearchResult(name: string): Promise<boolean> {
    try {
      const result = this.page.locator(
        `[data-testid="search-result"]:has-text("${name}"), .search-result:has-text("${name}"), [role="listitem"]:has-text("${name}")`
      );
      return await result.first().isVisible({ timeout: 2000 });
    } catch {
      return false;
    }
  }

  /**
   * Open filter panel
   */
  async openFilters(): Promise<void> {
    const isOpen = await this.page
      .locator('[data-testid="filter-panel"], .filter-panel')
      .isVisible({ timeout: 1000 })
      .catch(() => false);

    if (!isOpen) {
      await this.filterButton.click();
      await this.page.waitForTimeout(300);
    }
  }

  /**
   * Apply type filter
   */
  async filterByType(
    type: 'contact' | 'company' | 'meeting' | 'email' | 'phone'
  ): Promise<void> {
    await this.openFilters();

    const typeSelect = this.page.locator(
      'select[name="type"], [data-testid="type-filter"]'
    );
    if (await typeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await typeSelect.selectOption(type);
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Apply tag filter
   */
  async filterByTag(tag: string): Promise<void> {
    await this.openFilters();

    const tagCheckbox = this.page.locator(
      `input[type="checkbox"][value="${tag}"], label:has-text("${tag}") input`
    );
    if (await tagCheckbox.isVisible({ timeout: 2000 }).catch(() => false)) {
      await tagCheckbox.check();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Clear all filters
   */
  async clearFilters(): Promise<void> {
    const clearButton = this.page.locator(
      'button:has-text("Clear Filters"), [data-testid="clear-filters"]'
    );
    if (await clearButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await clearButton.click();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Get results by type
   */
  async getResultsByType(type: string): Promise<string[]> {
    const results = this.page.locator(
      `[data-testid="search-result"][data-type="${type}"], [data-type="${type}"]`
    );
    const count = await results.count();
    const items: string[] = [];

    for (let i = 0; i < count; i++) {
      const text = await results.nth(i).textContent();
      if (text) {
        items.push(text.trim());
      }
    }

    return items;
  }

  /**
   * Get all results
   */
  async getAllResults(): Promise<string[]> {
    const results = this.page.locator(
      '[data-testid="search-result"], .search-result, [role="listitem"]'
    );
    const count = await results.count();
    const items: string[] = [];

    for (let i = 0; i < count; i++) {
      const text = await results.nth(i).textContent();
      if (text) {
        items.push(text.trim());
      }
    }

    return items;
  }

  /**
   * Check if there are any results
   */
  async hasResults(): Promise<boolean> {
    const results = this.page.locator(
      '[data-testid="search-result"], .search-result, [role="listitem"]'
    );
    return (await results.count()) > 0;
  }

  /**
   * Check if "no results" message is shown
   */
  async isNoResultsMessageShown(): Promise<boolean> {
    try {
      const noResultsMsg = this.page.locator(
        '[data-testid="no-results"], .no-results:has-text("No results")'
      );
      return await noResultsMsg.isVisible({ timeout: 2000 });
    } catch {
      return false;
    }
  }

  /**
   * Get result type badge for a result (e.g., "Contact", "Company")
   */
  async getResultType(resultName: string): Promise<string> {
    const result = this.page.locator(
      `[data-testid="search-result"]:has-text("${resultName}"), .search-result:has-text("${resultName}")`
    );
    const typeElement = result.locator(
      '[data-testid="result-type"], .type-badge, .badge'
    );
    try {
      return (await typeElement.first().textContent()) || '';
    } catch {
      return '';
    }
  }

  /**
   * Wait for search to complete
   */
  async waitForSearchComplete(): Promise<void> {
    // Wait for loading spinner to disappear
    const spinner = this.page.locator(
      '[data-testid="loading"], .spinner, [role="status"]'
    );
    if (await spinner.isVisible({ timeout: 1000 }).catch(() => false)) {
      await spinner.waitFor({ state: 'hidden', timeout: 5000 });
    }
    await this.page.waitForTimeout(300);
  }

  /**
   * Perform advanced search with multiple criteria
   */
  async advancedSearch(query: string, filters: SearchFilters): Promise<void> {
    // Enter search query
    await this.search(query);
    await this.waitForSearchComplete();

    // Apply filters
    if (filters.type) {
      await this.filterByType(filters.type);
    }

    if (filters.tags && filters.tags.length > 0) {
      for (const tag of filters.tags) {
        await this.filterByTag(tag);
      }
    }

    await this.waitForSearchComplete();
  }
}
