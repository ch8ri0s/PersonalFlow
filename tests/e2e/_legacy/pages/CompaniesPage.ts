/**
 * Companies Page Object Model
 * Handles all company-related interactions
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export interface CompanyFormData {
  name: string;
  industry?: string;
  location?: string;
  website?: string;
  description?: string;
  size?: string;
}

export class CompaniesPage extends BasePage {
  // Locators
  readonly addCompanyButton: Locator;
  readonly companyTable: Locator;
  readonly searchInput: Locator;
  readonly companyModal: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.addCompanyButton = page
      .locator(
        'button:has-text("Add Company"), button:has-text("New Company"), [data-testid="add-company"]'
      )
      .first();
    this.companyTable = page.locator(
      'table, [data-testid="companies-table"], .companies-list'
    );
    this.searchInput = page
      .locator(
        'input[type="search"], input[placeholder*="search" i], [data-testid="company-search"]'
      )
      .first();
    this.companyModal = page.locator(
      '[role="dialog"], .modal, [data-testid="company-modal"]'
    );
  }

  /**
   * Navigate to Companies page
   */
  async navigateTo(): Promise<void> {
    await this.page.click(
      'a:has-text("Companies"), button:has-text("Companies")'
    );
    await this.page.waitForURL('**/companies', { timeout: 5000 });
    await this.waitForLoad();
  }

  /**
   * Open add company modal
   */
  async openAddCompanyModal(): Promise<void> {
    await this.clickElement(
      '[data-testid="add-company"], button:has-text("Add Company")'
    );
    await expect(this.companyModal).toBeVisible({ timeout: 5000 });
  }

  /**
   * Fill company form (works for both create and edit)
   */
  async fillCompanyForm(data: CompanyFormData): Promise<void> {
    // Fill company name
    const nameField = this.page
      .locator(
        'input[id="name"], input[name="name"], input[placeholder*="Company name" i]'
      )
      .first();
    await nameField.fill(data.name);

    // Fill industry if provided
    if (data.industry) {
      const industryField = this.page
        .locator(
          'input[id="industry"], input[name="industry"], input[placeholder*="industry" i]'
        )
        .first();
      if (await industryField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await industryField.fill(data.industry);
      }
    }

    // Fill location if provided
    if (data.location) {
      const locationField = this.page
        .locator(
          'input[id="location"], input[name="location"], input[placeholder*="location" i]'
        )
        .first();
      if (await locationField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await locationField.fill(data.location);
      }
    }

    // Fill website if provided
    if (data.website) {
      const websiteField = this.page
        .locator(
          'input[id="website"], input[name="website"], input[placeholder*="website" i]'
        )
        .first();
      if (await websiteField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await websiteField.fill(data.website);
      }
    }

    // Fill description if provided
    if (data.description) {
      const descField = this.page
        .locator(
          'textarea[id="description"], textarea[name="description"], textarea[placeholder*="description" i]'
        )
        .first();
      if (await descField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await descField.fill(data.description);
      }
    }

    // Fill company size if provided
    if (data.size) {
      const sizeField = this.page
        .locator(
          'select[id="size"], select[name="size"], [data-testid="company-size"]'
        )
        .first();
      if (await sizeField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await sizeField.selectOption(data.size);
      }
    }
  }

  /**
   * Submit the company form
   */
  async submitForm(): Promise<void> {
    const submitButton = this.page.locator(
      'button:has-text("Save"), button:has-text("Create"), [data-testid="submit-button"]'
    );
    await submitButton.click();
    // Wait for modal to close
    await this.page.waitForTimeout(500);
  }

  /**
   * Get company row by name
   */
  async getCompanyRow(companyName: string): Promise<Locator> {
    return this.page.locator(
      `tr:has-text("${companyName}"), div:has-text("${companyName}")`
    );
  }

  /**
   * Click on company to view details
   */
  async viewCompanyDetails(companyName: string): Promise<void> {
    const row = await this.getCompanyRow(companyName);
    await row.first().click();
    await this.page.waitForURL('**/companies/**', { timeout: 5000 });
    await this.waitForLoad();
  }

  /**
   * Delete company
   */
  async deleteCompany(companyName: string): Promise<void> {
    const row = await this.getCompanyRow(companyName);
    const deleteButton = row.locator(
      'button[aria-label="Delete"], button:has-text("Delete")'
    );
    await deleteButton.click();

    // Confirm deletion if dialog appears
    const confirmButton = this.page.locator(
      'button:has-text("Confirm"), button:has-text("Delete")'
    );
    if (await confirmButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await confirmButton.click();
    }

    await this.page.waitForTimeout(500);
  }

  /**
   * Search for company
   */
  async searchCompany(query: string): Promise<void> {
    await this.searchInput.fill(query);
    await this.page.waitForTimeout(500); // Wait for search results
  }

  /**
   * Clear search
   */
  async clearSearch(): Promise<void> {
    await this.searchInput.clear();
    await this.page.waitForTimeout(500);
  }

  /**
   * Check if company is in list
   */
  async isCompanyInList(companyName: string): Promise<boolean> {
    try {
      const row = await this.getCompanyRow(companyName);
      return await row.first().isVisible({ timeout: 2000 });
    } catch {
      return false;
    }
  }

  /**
   * Get company count in list
   */
  async getCompanyCount(): Promise<number> {
    const rows = this.page.locator('[data-testid="company-row"], tbody tr');
    return await rows.count();
  }

  /**
   * Click to add contact to company (in company details page)
   */
  async addContactToCompany(): Promise<void> {
    const addButton = this.page.locator(
      'button:has-text("Add Contact"), button:has-text("Add Member")'
    );
    if (await addButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await addButton.click();
    }
  }

  /**
   * Get company details from details page
   */
  async getCompanyDetails(): Promise<CompanyFormData> {
    return {
      name: await this.getText('h1, [data-testid="company-name"]'),
      industry: await this.getText(
        '[data-testid="company-industry"], .industry'
      ),
      location: await this.getText(
        '[data-testid="company-location"], .location'
      ),
      website: await this.getText('[data-testid="company-website"], .website'),
      description: await this.getText(
        '[data-testid="company-description"], .description'
      ),
    };
  }
}
