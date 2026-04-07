/**
 * Contact Details Page Object Model
 * Handles contact detail view and edit operations
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';
import { ContactFormData } from './ContactsPage';

export class ContactDetailsPage extends BasePage {
  // Locators
  readonly editButton: Locator;
  readonly deleteButton: Locator;
  readonly backButton: Locator;
  readonly contactName: Locator;
  readonly contactEmail: Locator;
  readonly contactPhone: Locator;
  readonly contactCompany: Locator;
  readonly notesSection: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.editButton = page
      .locator('button:has-text("Edit"), [data-testid="edit-contact"]')
      .first();
    this.deleteButton = page
      .locator('button:has-text("Delete"), [data-testid="delete-contact"]')
      .first();
    this.backButton = page
      .locator('button:has-text("Back"), [aria-label="Back"]')
      .first();
    this.contactName = page.locator('h1, [data-testid="contact-name"]').first();
    this.contactEmail = page
      .locator('[data-testid="contact-email"], a[href^="mailto:"]')
      .first();
    this.contactPhone = page
      .locator('[data-testid="contact-phone"], a[href^="tel:"]')
      .first();
    this.contactCompany = page
      .locator('[data-testid="contact-company"]')
      .first();
    this.notesSection = page
      .locator('[data-testid="contact-notes"], .notes-section')
      .first();
  }

  /**
   * Verify contact details are displayed
   */
  async verifyContactDetails(data: Partial<ContactFormData>): Promise<void> {
    if (data.firstName && data.lastName) {
      const fullName = `${data.firstName} ${data.lastName}`;
      await expect(this.contactName).toContainText(fullName);
    }

    if (data.email) {
      await expect(this.page.locator(`text=${data.email}`)).toBeVisible();
    }

    if (data.phone) {
      await expect(this.page.locator(`text=${data.phone}`)).toBeVisible();
    }

    if (data.company) {
      await expect(this.page.locator(`text=${data.company}`)).toBeVisible();
    }
  }

  /**
   * Edit contact from detail view
   */
  async editContact(updates: Partial<ContactFormData>): Promise<void> {
    await this.editButton.click();

    // Wait for edit modal
    const modal = this.page.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible({ timeout: 3000 });

    // Fill form fields
    if (updates.firstName) {
      await this.fillField(
        '#firstName, input[name="firstName"]',
        updates.firstName
      );
    }

    if (updates.lastName) {
      await this.fillField(
        '#lastName, input[name="lastName"]',
        updates.lastName
      );
    }

    if (updates.email) {
      await this.fillField('#email, input[type="email"]', updates.email);
    }

    // Save changes
    const saveButton = this.page
      .locator('button:has-text("Save"), button:has-text("Update")')
      .first();
    await saveButton.click();

    await expect(modal).not.toBeVisible({ timeout: 5000 });
  }

  /**
   * Delete contact from detail view
   */
  async deleteContact(confirm: boolean = true): Promise<void> {
    await this.deleteButton.click();

    const confirmDialog = this.page.locator('[role="dialog"]').last();
    await expect(confirmDialog).toBeVisible({ timeout: 3000 });

    if (confirm) {
      const confirmButton = this.page
        .locator('button:has-text("Delete"), button:has-text("Confirm")')
        .last();
      await confirmButton.click();

      await expect(confirmDialog).not.toBeVisible({ timeout: 5000 });
    } else {
      const cancelButton = this.page
        .locator('button:has-text("Cancel")')
        .last();
      await cancelButton.click();
    }
  }

  /**
   * Add note to contact
   */
  async addNote(noteText: string): Promise<void> {
    const addNoteButton = this.page
      .locator('button:has-text("Add Note")')
      .first();
    if (await addNoteButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await addNoteButton.click();

      const noteField = this.page
        .locator('textarea[placeholder*="note" i]')
        .first();
      await noteField.fill(noteText);

      const saveButton = this.page.locator('button:has-text("Save")').first();
      await saveButton.click();
    }
  }

  /**
   * Navigate back to contacts list
   */
  async goBack(): Promise<void> {
    await this.backButton.click();
    await this.page.waitForTimeout(500);
  }

  /**
   * Verify related contacts/relationships section
   */
  async verifyRelationshipsSection(): Promise<void> {
    const relationshipsSection = this.page
      .locator(
        '[data-testid="relationships"], .relationships-section, text=Relationships'
      )
      .first();
    await expect(relationshipsSection).toBeVisible({ timeout: 5000 });
  }

  /**
   * Verify activity history section
   */
  async verifyActivityHistory(): Promise<void> {
    const activitySection = this.page
      .locator(
        '[data-testid="activity-history"], .activity-section, text=Activity'
      )
      .first();
    await expect(activitySection).toBeVisible({ timeout: 5000 });
  }
}
