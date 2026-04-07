/**
 * Meetings Page Object Model
 * Handles all meeting-related interactions
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export interface MeetingFormData {
  title: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  videoLink?: string;
  notes?: string;
  participants?: string[];
}

export class MeetingsPage extends BasePage {
  // Locators
  readonly addMeetingButton: Locator;
  readonly meetingTable: Locator;
  readonly searchInput: Locator;
  readonly meetingModal: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize locators
    this.addMeetingButton = page
      .locator(
        'button:has-text("Add Meeting"), button:has-text("New Meeting"), [data-testid="add-meeting"]'
      )
      .first();
    this.meetingTable = page.locator(
      'table, [data-testid="meetings-table"], .meetings-list'
    );
    this.searchInput = page
      .locator(
        'input[type="search"], input[placeholder*="search" i], [data-testid="meeting-search"]'
      )
      .first();
    this.meetingModal = page.locator(
      '[role="dialog"], .modal, [data-testid="meeting-modal"]'
    );
  }

  /**
   * Navigate to Meetings page
   */
  async navigateTo(): Promise<void> {
    const navLink = this.page.locator(
      'a:has-text("Meetings"), button:has-text("Meetings")'
    );
    if (await navLink.isVisible({ timeout: 2000 }).catch(() => false)) {
      await navLink.click();
      await this.page.waitForURL('**/meetings', { timeout: 5000 });
      await this.waitForLoad();
    }
  }

  /**
   * Open add meeting modal
   */
  async openAddMeetingModal(): Promise<void> {
    await this.clickElement(
      '[data-testid="add-meeting"], button:has-text("Add Meeting")'
    );
    await expect(this.meetingModal).toBeVisible({ timeout: 5000 });
  }

  /**
   * Fill meeting form (works for both create and edit)
   */
  async fillMeetingForm(data: MeetingFormData): Promise<void> {
    // Fill title
    const titleField = this.page
      .locator(
        'input[id="title"], input[name="title"], input[placeholder*="Meeting title" i]'
      )
      .first();
    await titleField.fill(data.title);

    // Fill date if provided
    if (data.date) {
      const dateField = this.page
        .locator(
          'input[type="date"], input[id="date"], input[placeholder*="date" i]'
        )
        .first();
      if (await dateField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await dateField.fill(data.date);
      }
    }

    // Fill start time if provided
    if (data.startTime) {
      const startTimeField = this.page
        .locator(
          'input[type="time"], input[id="startTime"], input[placeholder*="start" i]'
        )
        .first();
      if (
        await startTimeField.isVisible({ timeout: 1000 }).catch(() => false)
      ) {
        await startTimeField.fill(data.startTime);
      }
    }

    // Fill end time if provided
    if (data.endTime) {
      const endTimeField = this.page
        .locator(
          'input[type="time"], input[id="endTime"], input[placeholder*="end" i]'
        )
        .nth(1);
      if (await endTimeField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await endTimeField.fill(data.endTime);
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

    // Fill video link if provided
    if (data.videoLink) {
      const videoField = this.page
        .locator(
          'input[id="videoLink"], input[name="videoLink"], input[placeholder*="video" i]'
        )
        .first();
      if (await videoField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await videoField.fill(data.videoLink);
      }
    }

    // Fill notes if provided
    if (data.notes) {
      const notesField = this.page
        .locator(
          'textarea[id="notes"], textarea[name="notes"], textarea[placeholder*="notes" i]'
        )
        .first();
      if (await notesField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await notesField.fill(data.notes);
      }
    }
  }

  /**
   * Add participant to meeting
   */
  async addParticipant(participantName: string): Promise<void> {
    const addParticipantButton = this.page.locator(
      'button:has-text("Add Participant"), button:has-text("Add Contact")'
    );
    if (
      await addParticipantButton.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await addParticipantButton.click();

      // Search and select participant
      const searchField = this.page.locator(
        'input[placeholder*="search" i], input[placeholder*="participant" i]'
      );
      if (await searchField.isVisible({ timeout: 2000 }).catch(() => false)) {
        await searchField.fill(participantName);
        await this.page.waitForTimeout(300);

        // Click the matching participant option
        const participantOption = this.page.locator(
          `[role="option"]:has-text("${participantName}"), div:has-text("${participantName}")`
        );
        if (
          await participantOption
            .first()
            .isVisible({ timeout: 2000 })
            .catch(() => false)
        ) {
          await participantOption.first().click();
        }
      }
    }
  }

  /**
   * Submit the meeting form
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
   * Get meeting row by title
   */
  async getMeetingRow(meetingTitle: string): Promise<Locator> {
    return this.page.locator(
      `tr:has-text("${meetingTitle}"), div:has-text("${meetingTitle}")`
    );
  }

  /**
   * Click on meeting to view details
   */
  async viewMeetingDetails(meetingTitle: string): Promise<void> {
    const row = await this.getMeetingRow(meetingTitle);
    await row.first().click();
    await this.page.waitForURL('**/meetings/**', { timeout: 5000 });
    await this.waitForLoad();
  }

  /**
   * Delete meeting
   */
  async deleteMeeting(meetingTitle: string): Promise<void> {
    const row = await this.getMeetingRow(meetingTitle);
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
   * Edit meeting
   */
  async editMeeting(
    meetingTitle: string,
    updates: Partial<MeetingFormData>
  ): Promise<void> {
    const row = await this.getMeetingRow(meetingTitle);
    const editButton = row.locator(
      'button[aria-label="Edit"], button:has-text("Edit")'
    );
    await editButton.click();

    // Wait for modal to appear and update fields
    await expect(this.meetingModal).toBeVisible({ timeout: 5000 });
    await this.fillMeetingForm(updates as MeetingFormData);
    await this.submitForm();
  }

  /**
   * Search for meeting
   */
  async searchMeeting(query: string): Promise<void> {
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
   * Check if meeting is in list
   */
  async isMeetingInList(meetingTitle: string): Promise<boolean> {
    try {
      const row = await this.getMeetingRow(meetingTitle);
      return await row.first().isVisible({ timeout: 2000 });
    } catch {
      return false;
    }
  }

  /**
   * Get meeting count in list
   */
  async getMeetingCount(): Promise<number> {
    const rows = this.page.locator('[data-testid="meeting-row"], tbody tr');
    return await rows.count();
  }

  /**
   * Get meeting details from details page
   */
  async getMeetingDetails(): Promise<MeetingFormData> {
    return {
      title: await this.getText('h1, [data-testid="meeting-title"]'),
      date: await this.getText('[data-testid="meeting-date"], .date'),
      startTime: await this.getText(
        '[data-testid="meeting-start"], .start-time'
      ),
      endTime: await this.getText('[data-testid="meeting-end"], .end-time'),
      location: await this.getText(
        '[data-testid="meeting-location"], .location'
      ),
      videoLink: await this.getText(
        '[data-testid="meeting-video"], .video-link'
      ),
      notes: await this.getText('[data-testid="meeting-notes"], .notes'),
    };
  }

  /**
   * Get meeting participants count
   */
  async getParticipantsCount(): Promise<number> {
    const participants = this.page.locator(
      '[data-testid="participant"], .participant, [role="listitem"]:has-text("participant")'
    );
    return await participants.count();
  }
}
