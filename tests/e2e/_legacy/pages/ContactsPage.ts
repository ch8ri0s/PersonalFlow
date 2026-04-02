/**
 * Contacts Page Object Model
 * Handles all contact-related interactions
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export interface ContactFormData {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  notes?: string;
}

export class ContactsPage extends BasePage {
  // Locators
  readonly addContactButton: Locator;
  readonly contactTable: Locator;
  readonly searchInput: Locator;
  readonly contactModal: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.addContactButton = page
      .locator(
        'button:has-text("Add Contact"), button:has-text("New Contact"), [data-testid="add-contact"]'
      )
      .first();
    this.contactTable = page
      .locator('table, [data-testid="contacts-table"], .contacts-list')
      .first();
    this.searchInput = page
      .locator(
        'input[type="search"], input[placeholder*="search" i], [data-testid="contact-search"]'
      )
      .first();
    this.contactModal = page
      .locator('[role="dialog"], .modal, [data-testid="contact-modal"]')
      .first();
  }

  /**
   * Open add contact modal
   */
  async openAddContactModal(): Promise<void> {
    await this.addContactButton.click();
    await expect(this.contactModal).toBeVisible({ timeout: 5000 });
  }

  /**
   * Fill contact form (works for both create and edit)
   */
  async fillContactForm(data: ContactFormData): Promise<void> {
    // Fill first name
    const firstNameField = this.page
      .locator(
        '#firstName, input[name="firstName"], input[placeholder*="First" i]'
      )
      .first();
    await firstNameField.fill(data.firstName);

    // Fill last name
    const lastNameField = this.page
      .locator(
        '#lastName, input[name="lastName"], input[placeholder*="Last" i]'
      )
      .first();
    await lastNameField.fill(data.lastName);

    // Fill email if provided
    if (data.email) {
      const emailField = this.page
        .locator('#email, input[type="email"], input[placeholder*="email" i]')
        .first();
      await emailField.fill(data.email);

      // Click add button to add email to list
      const addEmailButton = this.page
        .locator('button:has-text("Add")')
        .first();
      if (
        await addEmailButton.isVisible({ timeout: 1000 }).catch(() => false)
      ) {
        await addEmailButton.click();
      }
    }

    // Fill phone if provided
    if (data.phone) {
      const phoneField = this.page
        .locator('#phone, input[type="tel"], input[placeholder*="phone" i]')
        .first();
      if (await phoneField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await phoneField.fill(data.phone);

        // Click add button for phone
        const addPhoneButton = this.page
          .locator('button:has-text("Add")')
          .nth(1);
        if (
          await addPhoneButton.isVisible({ timeout: 1000 }).catch(() => false)
        ) {
          await addPhoneButton.click();
        }
      }
    }

    // Fill company if provided
    if (data.company) {
      const companyField = this.page
        .locator(
          '#company, input[name="company"], input[placeholder*="company" i]'
        )
        .first();
      if (await companyField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await companyField.fill(data.company);
      }
    }

    // Fill job title / description if provided
    if (data.jobTitle) {
      const jobTitleField = this.page
        .locator(
          '#jobTitle, input[name="jobTitle"], input[placeholder*="title" i], #description, textarea[placeholder*="description" i]'
        )
        .first();
      if (await jobTitleField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await jobTitleField.fill(data.jobTitle);
      }
    }

    // Fill notes if provided
    if (data.notes) {
      const notesField = this.page
        .locator(
          '#notes, textarea[name="notes"], textarea[placeholder*="notes" i]'
        )
        .first();
      if (await notesField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await notesField.fill(data.notes);
      }
    }
  }

  /**
   * Submit contact form
   */
  async submitContactForm(): Promise<void> {
    const submitButton = this.page
      .locator(
        '[role="dialog"] button[type="submit"], [role="dialog"] button:has-text("Create Contact"), [role="dialog"] button.bg-brand-600'
      )
      .first();

    await expect(submitButton).not.toBeDisabled({ timeout: 3000 });
    await submitButton.click();

    // Wait for modal to close
    await expect(this.contactModal).not.toBeVisible({ timeout: 10000 });
  }

  /**
   * Create a new contact (full workflow)
   */
  async createContact(data: ContactFormData): Promise<void> {
    await this.openAddContactModal();
    await this.fillContactForm(data);
    await this.submitContactForm();

    // Verify contact appears in list
    const fullName = `${data.firstName} ${data.lastName}`;
    await expect(this.page.locator(`text=${fullName}`)).toBeVisible({
      timeout: 5000,
    });
  }

  /**
   * Search for contacts
   */
  async searchContacts(query: string): Promise<void> {
    if (
      await this.searchInput.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await this.searchInput.fill(query);
      await this.page.waitForTimeout(1000); // Wait for debounced search
    }
  }

  /**
   * Clear search
   */
  async clearSearch(): Promise<void> {
    if (
      await this.searchInput.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await this.searchInput.clear();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Get contact row by name
   */
  getContactRow(contactName: string): Locator {
    return this.page
      .locator('tr')
      .filter({ has: this.page.locator(`text=${contactName}`) });
  }

  /**
   * Click on contact to view details
   */
  async viewContactDetails(contactName: string): Promise<void> {
    const contactRow = this.getContactRow(contactName);
    await contactRow.locator(`text=${contactName}`).click();

    // Wait for detail view to load
    await this.page.waitForTimeout(1000);
  }

  /**
   * Edit contact
   */
  async editContact(
    contactName: string,
    updates: Partial<ContactFormData>
  ): Promise<void> {
    const contactRow = this.getContactRow(contactName);

    // Click edit button
    const editButton = contactRow
      .locator('button:has-text("Edit"), [data-testid="edit-contact"]')
      .first();
    await editButton.click();

    // Wait for edit modal
    await expect(this.contactModal).toBeVisible({ timeout: 3000 });

    // Apply updates
    await this.fillContactForm(updates as ContactFormData);

    // Save changes
    const saveButton = this.page
      .locator('button:has-text("Save"), button:has-text("Update")')
      .first();
    await saveButton.click();

    // Wait for modal to close
    await expect(this.contactModal).not.toBeVisible({ timeout: 5000 });
  }

  /**
   * Delete contact
   */
  async deleteContact(
    contactName: string,
    confirm: boolean = true
  ): Promise<void> {
    const contactRow = this.getContactRow(contactName);

    // Click delete button
    const deleteButton = contactRow
      .locator('button:has-text("Delete"), [data-testid="delete-contact"]')
      .first();
    await deleteButton.click();

    // Handle confirmation dialog
    const confirmDialog = this.page.locator('[role="dialog"], .modal').last();
    await expect(confirmDialog).toBeVisible({ timeout: 3000 });

    if (confirm) {
      const confirmButton = this.page
        .locator('button:has-text("Delete"), button:has-text("Confirm")')
        .last();
      await confirmButton.click();

      // Wait for dialog to close
      await expect(confirmDialog).not.toBeVisible({ timeout: 5000 });

      // Verify contact is removed
      await expect(this.page.locator(`text=${contactName}`)).not.toBeVisible({
        timeout: 5000,
      });
    } else {
      const cancelButton = this.page
        .locator('button:has-text("Cancel")')
        .last();
      await cancelButton.click();

      // Verify contact still exists
      await expect(this.page.locator(`text=${contactName}`)).toBeVisible();
    }
  }

  /**
   * Get count of visible contacts
   */
  async getContactCount(): Promise<number> {
    const rows = this.page
      .locator('tr')
      .filter({ has: this.page.locator('td') });
    return await rows.count();
  }

  /**
   * Verify contact exists in list
   */
  async verifyContactExists(
    firstName: string,
    lastName: string,
    email?: string
  ): Promise<void> {
    const fullName = `${firstName} ${lastName}`;
    await expect(this.page.locator(`text=${fullName}`)).toBeVisible();

    if (email) {
      await expect(this.page.locator(`text=${email}`)).toBeVisible();
    }
  }

  /**
   * Verify contact does not exist
   */
  async verifyContactNotExists(
    firstName: string,
    lastName: string
  ): Promise<void> {
    const fullName = `${firstName} ${lastName}`;
    await expect(this.page.locator(`text=${fullName}`)).not.toBeVisible();
  }

  /**
   * Select multiple contacts (bulk operations)
   */
  async selectContacts(count: number): Promise<void> {
    const checkboxes = this.page.locator('tr input[type="checkbox"]');
    const availableCount = await checkboxes.count();
    const selectCount = Math.min(count, availableCount);

    for (let i = 0; i < selectCount; i++) {
      await checkboxes.nth(i).click();
    }
  }

  /**
   * Filter contacts by company
   */
  async filterByCompany(companyName: string): Promise<void> {
    const companyFilter = this.page
      .locator('[data-testid="company-filter"], select[name="company"]')
      .first();

    if (await companyFilter.isVisible({ timeout: 2000 }).catch(() => false)) {
      await companyFilter.selectOption({ label: companyName });
      await this.page.waitForTimeout(500);
    }
  }
}
