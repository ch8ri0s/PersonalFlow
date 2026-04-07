import { Page, Locator, expect } from '@playwright/test';

/**
 * Page Object Model for Company Detail Page
 * Provides reusable methods for interacting with company detail page elements
 */
export class CompanyDetailPage {
  readonly page: Page;

  // Header elements
  readonly backButton: Locator;
  readonly editButton: Locator;
  readonly deleteButton: Locator;
  readonly addNoteButton: Locator;
  readonly addContactButton: Locator;
  readonly previousButton: Locator;
  readonly nextButton: Locator;
  readonly companyLogo: Locator;
  readonly companyName: Locator;

  // Tab elements
  readonly overviewTab: Locator;
  readonly contactsTab: Locator;
  readonly notesTab: Locator;

  // Overview tab elements
  readonly companyInfoCard: Locator;
  readonly websiteSection: Locator;
  readonly industrySection: Locator;
  readonly locationSection: Locator;
  readonly descriptionSection: Locator;
  readonly metadataCard: Locator;

  // Contacts tab elements
  readonly contactsListContainer: Locator;
  readonly contactsListItems: Locator;
  readonly noContactsMessage: Locator;

  // Notes tab elements
  readonly notesContainer: Locator;
  readonly addNoteDialogButton: Locator;
  readonly notesList: Locator;

  constructor(page: Page) {
    this.page = page;

    // Header elements
    this.backButton = page.getByRole('button', { name: /back to companies/i });
    this.editButton = page.getByRole('button', { name: /edit company/i });
    this.deleteButton = page.getByRole('button', { name: /delete/i });
    this.addNoteButton = page.getByRole('button', { name: /add note/i });
    this.addContactButton = page.getByRole('button', { name: /add contact/i });
    this.previousButton = page.locator(
      '[data-testid="previous-button"], button[aria-label="Previous"]'
    );
    this.nextButton = page.locator(
      '[data-testid="next-button"], button[aria-label="Next"]'
    );
    this.companyLogo = page.locator(
      '[role="img"], .logo, [data-testid="company-logo"]'
    );
    this.companyName = page.locator('h1, [data-testid="company-name"]');

    // Tab elements
    this.overviewTab = page.getByRole('tab', { name: /overview|information/i });
    this.contactsTab = page.getByRole('tab', { name: /contacts/i });
    this.notesTab = page.getByRole('tab', { name: /notes/i });

    // Overview tab elements
    this.companyInfoCard = page
      .locator('h2:has-text("Company Information")')
      .locator('..');
    this.websiteSection = page.locator('text=/Website|URL/i').locator('..');
    this.industrySection = page.locator('text=Industry').locator('..');
    this.locationSection = page.locator('text=Location').locator('..');
    this.descriptionSection = page
      .locator('text=/Description|About/i')
      .locator('..');
    this.metadataCard = page.locator('h2:has-text("Metadata")').locator('..');

    // Contacts tab elements
    this.contactsListContainer = page.locator(
      '[data-testid="contacts-list"], .contacts-list'
    );
    this.contactsListItems = page.locator(
      '[data-testid="contact-item"], .contact-row'
    );
    this.noContactsMessage = page.locator(
      'text=/no contacts|no associated contacts/i'
    );

    // Notes tab elements
    this.notesContainer = page.locator(
      '[data-testid="notes-container"], .notes-list'
    );
    this.addNoteDialogButton = page.getByRole('button', { name: /add note/i });
    this.notesList = page.locator('[data-testid="note-item"]');
  }

  /**
   * Navigate to company detail page by ID
   */
  async navigateToCompany(companyId: string): Promise<void> {
    await this.page.goto(`/companies/${companyId}`);
    await this.waitForPageLoad();
  }

  /**
   * Wait for company detail page to fully load
   */
  async waitForPageLoad(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.companyName.waitFor({ state: 'visible', timeout: 10000 });
  }

  /**
   * Get company display name
   */
  async getCompanyName(): Promise<string> {
    return (await this.companyName.textContent()) || '';
  }

  /**
   * Click on a specific tab
   */
  async switchToTab(tabName: 'overview' | 'contacts' | 'notes'): Promise<void> {
    const tabMap = {
      overview: this.overviewTab,
      contacts: this.contactsTab,
      notes: this.notesTab,
    };

    await tabMap[tabName].click();
    await this.page.waitForTimeout(500); // Wait for tab transition
  }

  /**
   * Verify overview tab content is visible
   */
  async verifyOverviewTabContent(): Promise<void> {
    await this.switchToTab('overview');
    await expect(this.companyInfoCard).toBeVisible();
  }

  /**
   * Verify contacts tab content
   */
  async verifyContactsTabContent(hasContacts: boolean = true): Promise<void> {
    await this.switchToTab('contacts');

    if (hasContacts) {
      await expect(this.contactsListContainer).toBeVisible();
    } else {
      await expect(this.noContactsMessage).toBeVisible();
    }
  }

  /**
   * Verify notes tab content
   */
  async verifyNotesTabContent(): Promise<void> {
    await this.switchToTab('notes');
    await expect(this.addNoteDialogButton).toBeVisible();
  }

  /**
   * Get company website
   */
  async getWebsite(): Promise<string | null> {
    await this.switchToTab('overview');
    const websiteElement = await this.page.locator('a[href^="http"]').first();

    if (await websiteElement.isVisible({ timeout: 1000 }).catch(() => false)) {
      return await websiteElement.textContent();
    }

    return null;
  }

  /**
   * Get company industry
   */
  async getIndustry(): Promise<string | null> {
    await this.switchToTab('overview');
    const industryElement = this.industrySection
      .locator('text=/[A-Za-z]+/')
      .first();

    if (await industryElement.isVisible({ timeout: 1000 }).catch(() => false)) {
      return await industryElement.textContent();
    }

    return null;
  }

  /**
   * Get associated contacts count
   */
  async getContactsCount(): Promise<number> {
    await this.switchToTab('contacts');
    return await this.contactsListItems.count();
  }

  /**
   * Get list of associated contact names
   */
  async getContactNames(): Promise<string[]> {
    await this.switchToTab('contacts');
    const contactElements = await this.contactsListItems.all();
    return Promise.all(contactElements.map((el) => el.textContent() || ''));
  }

  /**
   * Click on a contact to view their detail page
   */
  async clickContact(contactName: string): Promise<void> {
    await this.switchToTab('contacts');
    await this.page.locator(`text=${contactName}`).first().click();
    await this.page.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });
  }

  /**
   * Click edit button and wait for edit modal
   */
  async clickEdit(): Promise<void> {
    await this.editButton.click();
    await this.page.waitForSelector('[role="dialog"]', { timeout: 3000 });
  }

  /**
   * Click delete button and handle confirmation
   */
  async clickDelete(confirm: boolean = true): Promise<void> {
    await this.deleteButton.click();

    // Wait for confirmation dialog
    const confirmDialog = this.page.locator('[role="dialog"], .confirm-dialog');
    await expect(confirmDialog).toBeVisible({ timeout: 3000 });

    if (confirm) {
      await this.page
        .getByRole('button', { name: /delete|confirm|yes/i })
        .click();
      await this.page.waitForURL(/\/companies$/, { timeout: 5000 });
    } else {
      await this.page.getByRole('button', { name: /cancel|no/i }).click();
      await expect(confirmDialog).not.toBeVisible();
    }
  }

  /**
   * Navigate to previous company
   */
  async navigateToPrevious(): Promise<void> {
    await expect(this.previousButton).toBeEnabled();
    await this.previousButton.click();
    await this.waitForPageLoad();
  }

  /**
   * Navigate to next company
   */
  async navigateToNext(): Promise<void> {
    await expect(this.nextButton).toBeEnabled();
    await this.nextButton.click();
    await this.waitForPageLoad();
  }

  /**
   * Add a note to the company
   */
  async addNote(noteContent: string): Promise<void> {
    await this.switchToTab('notes');
    await this.addNoteDialogButton.click();

    // Wait for note dialog
    const noteDialog = this.page.locator('[role="dialog"]');
    await expect(noteDialog).toBeVisible();

    // Fill note content
    await this.page
      .locator('textarea, [contenteditable="true"]')
      .fill(noteContent);

    // Save note
    await this.page.getByRole('button', { name: /save|add note/i }).click();

    // Wait for dialog to close
    await expect(noteDialog).not.toBeVisible();
  }

  /**
   * Get count of notes
   */
  async getNotesCount(): Promise<number> {
    await this.switchToTab('notes');
    return await this.notesList.count();
  }

  /**
   * Verify metadata section displays correct dates
   */
  async verifyMetadata(): Promise<void> {
    await this.switchToTab('overview');
    await expect(this.metadataCard).toBeVisible();

    // Verify created date exists
    await expect(this.page.locator('text=Created')).toBeVisible();

    // Verify last updated date exists
    await expect(this.page.locator('text=Last Updated')).toBeVisible();
  }

  /**
   * Navigate back to companies list
   */
  async navigateBack(): Promise<void> {
    await this.backButton.click();
    await this.page.waitForURL(/\/companies$/, { timeout: 5000 });
  }

  /**
   * Add contact to company
   */
  async addContact(): Promise<void> {
    await this.addContactButton.click();

    // Wait for add contact dialog
    const addContactDialog = this.page.locator('[role="dialog"]');
    await expect(addContactDialog).toBeVisible();
  }

  /**
   * Check if loading state is displayed
   */
  async isLoading(): Promise<boolean> {
    const loadingText = this.page.locator('text=/loading/i');
    return await loadingText.isVisible({ timeout: 1000 }).catch(() => false);
  }

  /**
   * Check if error state is displayed
   */
  async isErrorState(): Promise<boolean> {
    const errorText = this.page.locator('text=/error|not found|failed/i');
    return await errorText.isVisible({ timeout: 1000 }).catch(() => false);
  }

  /**
   * Verify company description is displayed
   */
  async verifyDescription(expectedDescription: string): Promise<void> {
    await this.switchToTab('overview');
    await expect(
      this.page.locator(`text=${expectedDescription}`)
    ).toBeVisible();
  }

  /**
   * Verify company location is displayed
   */
  async verifyLocation(expectedLocation: string): Promise<void> {
    await this.switchToTab('overview');
    await expect(this.page.locator(`text=${expectedLocation}`)).toBeVisible();
  }
}
