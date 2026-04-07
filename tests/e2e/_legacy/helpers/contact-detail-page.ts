import { Page, Locator, expect } from '@playwright/test';

/**
 * Page Object Model for Contact Detail Page
 * Provides reusable methods for interacting with contact detail page elements
 */
export class ContactDetailPage {
  readonly page: Page;

  // Header elements
  readonly backButton: Locator;
  readonly editButton: Locator;
  readonly deleteButton: Locator;
  readonly addNoteButton: Locator;
  readonly addTagButton: Locator;
  readonly previousButton: Locator;
  readonly nextButton: Locator;
  readonly contactAvatar: Locator;
  readonly contactName: Locator;

  // Tab elements
  readonly informationTab: Locator;
  readonly companyTab: Locator;
  readonly notesTab: Locator;

  // Information tab elements
  readonly contactInfoCard: Locator;
  readonly emailSection: Locator;
  readonly phoneSection: Locator;
  readonly videoConferenceSection: Locator;
  readonly locationSection: Locator;
  readonly bioSection: Locator;
  readonly tagsSection: Locator;
  readonly employmentHistoryCard: Locator;
  readonly interactionTimelineCard: Locator;
  readonly metadataCard: Locator;

  // Company tab elements
  readonly companyCard: Locator;
  readonly companyName: Locator;
  readonly viewCompanyButton: Locator;

  // Notes tab elements
  readonly notesContainer: Locator;
  readonly addNoteDialogButton: Locator;
  readonly notesList: Locator;

  constructor(page: Page) {
    this.page = page;

    // Header elements
    this.backButton = page.getByRole('button', { name: /back to contacts/i });
    this.editButton = page.getByRole('button', { name: /edit contact/i });
    this.deleteButton = page.getByRole('button', { name: /delete/i });
    this.addNoteButton = page.getByRole('button', { name: /add note/i });
    this.addTagButton = page.getByRole('button', { name: /add tag/i });
    this.previousButton = page.locator(
      '[data-testid="previous-button"], button[aria-label="Previous"]'
    );
    this.nextButton = page.locator(
      '[data-testid="next-button"], button[aria-label="Next"]'
    );
    this.contactAvatar = page.locator(
      '[role="img"], .avatar, [data-testid="contact-avatar"]'
    );
    this.contactName = page.locator('h1, [data-testid="contact-name"]');

    // Tab elements
    this.informationTab = page.getByRole('tab', { name: /information/i });
    this.companyTab = page.getByRole('tab', { name: /company/i });
    this.notesTab = page.getByRole('tab', { name: /notes/i });

    // Information tab elements
    this.contactInfoCard = page
      .locator('h2:has-text("Contact Information")')
      .locator('..');
    this.emailSection = page.locator('text=Email').locator('..');
    this.phoneSection = page.locator('text=Phone').locator('..');
    this.videoConferenceSection = page
      .locator('text=/Video Conference|Meeting ID/i')
      .locator('..');
    this.locationSection = page.locator('text=Location').locator('..');
    this.bioSection = page.locator('text=Bio').locator('..');
    this.tagsSection = page.locator('text=Tags').locator('..');
    this.employmentHistoryCard = page
      .locator('h2:has-text("Employment History")')
      .locator('..');
    this.interactionTimelineCard = page
      .locator('h2:has-text("Interaction Timeline")')
      .locator('..');
    this.metadataCard = page.locator('h2:has-text("Metadata")').locator('..');

    // Company tab elements
    this.companyCard = page
      .locator('h2:has-text("Company Details")')
      .locator('..');
    this.companyName = page.locator(
      '[data-testid="company-name"], .company-name'
    );
    this.viewCompanyButton = page.getByRole('button', {
      name: /view full profile/i,
    });

    // Notes tab elements
    this.notesContainer = page.locator(
      '[data-testid="notes-container"], .notes-list'
    );
    this.addNoteDialogButton = page.getByRole('button', { name: /add note/i });
    this.notesList = page.locator('[data-testid="note-item"]');
  }

  /**
   * Navigate to contact detail page by ID
   */
  async navigateToContact(contactId: string): Promise<void> {
    await this.page.goto(`/contacts/${contactId}`);
    await this.waitForPageLoad();
  }

  /**
   * Wait for contact detail page to fully load
   */
  async waitForPageLoad(): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.contactName.waitFor({ state: 'visible', timeout: 10000 });
  }

  /**
   * Get contact display name
   */
  async getContactName(): Promise<string> {
    return (await this.contactName.textContent()) || '';
  }

  /**
   * Click on a specific tab
   */
  async switchToTab(
    tabName: 'information' | 'company' | 'notes'
  ): Promise<void> {
    const tabMap = {
      information: this.informationTab,
      company: this.companyTab,
      notes: this.notesTab,
    };

    await tabMap[tabName].click();
    await this.page.waitForTimeout(500); // Wait for tab transition
  }

  /**
   * Verify information tab content is visible
   */
  async verifyInformationTabContent(): Promise<void> {
    await this.switchToTab('information');
    await expect(this.contactInfoCard).toBeVisible();
  }

  /**
   * Verify company tab content
   */
  async verifyCompanyTabContent(hasCompany: boolean = true): Promise<void> {
    await this.switchToTab('company');

    if (hasCompany) {
      await expect(this.companyCard).toBeVisible();
      await expect(this.viewCompanyButton).toBeVisible();
    } else {
      await expect(
        this.page.locator('text=/no company associated/i')
      ).toBeVisible();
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
   * Get email addresses displayed
   */
  async getEmails(): Promise<string[]> {
    await this.switchToTab('information');
    const emailElements = await this.page
      .locator('text=/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i')
      .all();
    return Promise.all(emailElements.map((el) => el.textContent() || ''));
  }

  /**
   * Get phone numbers displayed
   */
  async getPhones(): Promise<string[]> {
    await this.switchToTab('information');
    const phoneElements = await this.page
      .locator('text=/[\+\d\-\(\)\s]+/')
      .filter({ hasText: /^\+?[\d\-\(\)\s]+$/ })
      .all();
    return Promise.all(phoneElements.map((el) => el.textContent() || ''));
  }

  /**
   * Verify video conference IDs are displayed
   */
  async verifyVideoConferenceIds(expectedPlatforms: string[]): Promise<void> {
    await this.switchToTab('information');

    for (const platform of expectedPlatforms) {
      await expect(
        this.page.locator(`text=/zoom|google meet|microsoft teams/i`)
      ).toBeVisible();
    }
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
      await this.page.waitForURL(/\/contacts$/, { timeout: 5000 });
    } else {
      await this.page.getByRole('button', { name: /cancel|no/i }).click();
      await expect(confirmDialog).not.toBeVisible();
    }
  }

  /**
   * Navigate to previous contact
   */
  async navigateToPrevious(): Promise<void> {
    await expect(this.previousButton).toBeEnabled();
    await this.previousButton.click();
    await this.waitForPageLoad();
  }

  /**
   * Navigate to next contact
   */
  async navigateToNext(): Promise<void> {
    await expect(this.nextButton).toBeEnabled();
    await this.nextButton.click();
    await this.waitForPageLoad();
  }

  /**
   * Add a note to the contact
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
    await this.switchToTab('information');
    await expect(this.metadataCard).toBeVisible();

    // Verify created date exists
    await expect(this.page.locator('text=Created')).toBeVisible();

    // Verify last updated date exists
    await expect(this.page.locator('text=Last Updated')).toBeVisible();
  }

  /**
   * Navigate back to contacts list
   */
  async navigateBack(): Promise<void> {
    await this.backButton.click();
    await this.page.waitForURL(/\/contacts$/, { timeout: 5000 });
  }

  /**
   * View full company profile from company tab
   */
  async viewCompanyProfile(): Promise<void> {
    await this.switchToTab('company');
    await this.viewCompanyButton.click();
    await this.page.waitForURL(/\/companies\/[a-zA-Z0-9-]+/, { timeout: 5000 });
  }

  /**
   * Add tag to contact
   */
  async addTag(tagName: string): Promise<void> {
    await this.addTagButton.click();

    // Wait for tag dialog/input
    const tagDialog = this.page.locator('[role="dialog"], .tag-input');
    await expect(tagDialog).toBeVisible();

    // Fill tag name
    await this.page
      .locator('input[placeholder*="tag"], input[name="tag"]')
      .fill(tagName);

    // Save tag
    await this.page.getByRole('button', { name: /add|save/i }).click();
  }

  /**
   * Verify tags are displayed
   */
  async verifyTags(expectedTags: string[]): Promise<void> {
    await this.switchToTab('information');

    for (const tag of expectedTags) {
      await expect(this.page.locator(`text=${tag}`)).toBeVisible();
    }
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
}
