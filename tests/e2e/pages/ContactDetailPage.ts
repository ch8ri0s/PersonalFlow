/**
 * Contact Detail Page Object
 * Handles the contact detail view with tabs, edit, and delete.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class ContactDetailPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** The detail page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="contact-detail-page"]');
  }

  /** The contact header area. */
  get header(): Locator {
    return this.page.locator('[data-testid="contact-detail-header"]');
  }

  /** Tab: Information. */
  get informationTab(): Locator {
    return this.page.locator('[data-testid="contact-tab-information"]');
  }

  /** Tab: Company. */
  get companyTab(): Locator {
    return this.page.locator('[data-testid="contact-tab-company"]');
  }

  /** Tab: Notes. */
  get notesTab(): Locator {
    return this.page.locator('[data-testid="contact-tab-notes"]');
  }

  /** Edit button. */
  get editButton(): Locator {
    return this.page.locator('[data-testid="contact-edit-button"]');
  }

  /** Delete button. */
  get deleteButton(): Locator {
    return this.page.locator('[data-testid="contact-delete-button"]');
  }

  /** Delete confirmation dialog. */
  get deleteDialog(): Locator {
    return this.page.locator('[data-testid="contact-delete-dialog"]');
  }

  /** Delete confirm button inside dialog. */
  get deleteConfirmButton(): Locator {
    return this.page.locator('[data-testid="contact-delete-confirm"]');
  }

  /** Delete cancel button inside dialog. */
  get deleteCancelButton(): Locator {
    return this.page.locator('[data-testid="contact-delete-cancel"]');
  }

  /** Click a tab. */
  async clickTab(tab: 'information' | 'company' | 'notes'): Promise<void> {
    const locator = this.page.locator(`[data-testid="contact-tab-${tab}"]`);
    await locator.click();
    await this.page.waitForTimeout(300);
  }

  /** Click edit to open edit modal. */
  async clickEdit(): Promise<void> {
    await this.editButton.click();
    await this.page
      .locator('[data-testid="contact-modal-dialog"]')
      .waitFor({ timeout: 5000 });
  }

  /** Delete this contact with confirmation. */
  async deleteContact(): Promise<void> {
    await this.deleteButton.click();
    await expect(this.deleteDialog).toBeVisible({ timeout: 3000 });
    await this.deleteConfirmButton.click();
    await expect(this.deleteDialog).not.toBeVisible({ timeout: 5000 });
  }

  /** Cancel deleting this contact. */
  async cancelDelete(): Promise<void> {
    await this.deleteButton.click();
    await expect(this.deleteDialog).toBeVisible({ timeout: 3000 });
    await this.deleteCancelButton.click();
    await expect(this.deleteDialog).not.toBeVisible({ timeout: 5000 });
  }

  /** Assert the detail page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
    await expect(this.header).toBeVisible();
  }

  /** Assert contact name is displayed. */
  async assertName(firstName: string, lastName: string): Promise<void> {
    await expect(this.header).toContainText(firstName);
    await expect(this.header).toContainText(lastName);
  }
}
