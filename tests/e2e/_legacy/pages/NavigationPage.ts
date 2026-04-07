/**
 * Navigation Page Object Model
 * Handles sidebar navigation and routing
 */
import { Page, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class NavigationPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /**
   * Navigate to Contacts page
   */
  async navigateToContacts(): Promise<void> {
    // Try data-testid first
    const contactsLink = this.page
      .locator(
        '[data-testid="nav-contacts"], a[href="/contacts"], nav a:has-text("Contacts")'
      )
      .first();
    await contactsLink.click();

    // Wait for contacts page header
    await expect(
      this.page.locator('h1:has-text("Contacts"), main h1').first()
    ).toBeVisible({ timeout: 10000 });
  }

  /**
   * Navigate to Dashboard page
   */
  async navigateToDashboard(): Promise<void> {
    const dashboardLink = this.page
      .locator(
        '[data-testid="nav-dashboard"], a[href="/dashboard"], nav a:has-text("Dashboard")'
      )
      .first();
    await dashboardLink.click();

    await expect(
      this.page.locator('h1:has-text("Dashboard"), main h1').first()
    ).toBeVisible({ timeout: 10000 });
  }

  /**
   * Navigate to Companies page
   */
  async navigateToCompanies(): Promise<void> {
    const companiesLink = this.page
      .locator(
        '[data-testid="nav-companies"], a[href="/companies"], nav a:has-text("Companies")'
      )
      .first();
    await companiesLink.click();

    await expect(
      this.page.locator('h1:has-text("Companies"), main h1').first()
    ).toBeVisible({ timeout: 10000 });
  }

  /**
   * Navigate to Settings page
   */
  async navigateToSettings(): Promise<void> {
    const settingsLink = this.page
      .locator(
        '[data-testid="nav-settings"], a[href="/settings"], nav a:has-text("Settings")'
      )
      .first();
    await settingsLink.click();

    await expect(
      this.page.locator('h1:has-text("Settings"), main h1').first()
    ).toBeVisible({ timeout: 10000 });
  }

  /**
   * Navigate to Network page
   */
  async navigateToNetwork(): Promise<void> {
    const networkLink = this.page
      .locator(
        '[data-testid="nav-network"], a[href="/network"], nav a:has-text("Network")'
      )
      .first();
    await networkLink.click();

    await expect(
      this.page.locator('h1:has-text("Network"), main h1').first()
    ).toBeVisible({ timeout: 10000 });
  }

  /**
   * Verify current page by URL
   */
  async verifyCurrentPage(expectedPath: string): Promise<void> {
    const url = this.page.url();
    expect(url).toContain(expectedPath);
  }

  /**
   * Verify sidebar is visible
   */
  async verifySidebarVisible(): Promise<void> {
    const sidebar = this.page
      .locator('[data-testid="sidebar"], nav, aside')
      .first();
    await expect(sidebar).toBeVisible();
  }
}
