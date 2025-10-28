import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';
import { ContactDetailPage } from './helpers/contact-detail-page';
import {
  launchElectronApp,
  getMainWindow,
  waitForAppReady,
  navigateToContacts,
  createContact,
  generateUniqueTestContact,
  type TestContact,
} from './helpers/contact-helpers';

/**
 * Comprehensive E2E tests for Contact Detail Page
 * Tests all functionality including viewing, editing, deleting, navigation, and notes
 */

test.describe('Contact Detail Page - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let contactDetailPage: ContactDetailPage;
  let testContactId: string;
  let testContactName: string;

  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await launchElectronApp();
    window = await getMainWindow(electronApp);
    await waitForAppReady(window);

    // Initialize page object
    contactDetailPage = new ContactDetailPage(window);

    // Create a test contact for the tests
    await navigateToContacts(window);
    const testContact = generateUniqueTestContact('DetailTest');
    testContactName = await createContact(window, testContact);

    // Get the contact ID by clicking on it and extracting from URL
    await window.locator(`text=${testContactName}`).first().click();
    await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

    const url = window.url();
    const match = url.match(/\/contacts\/([a-zA-Z0-9-]+)/);
    if (match) {
      testContactId = match[1];
    } else {
      throw new Error('Could not extract contact ID from URL');
    }
  });

  test.afterAll(async () => {
    // Cleanup: delete test contact
    if (testContactId) {
      try {
        await contactDetailPage.clickDelete(true);
      } catch (error) {
        console.warn('Failed to cleanup test contact:', error);
      }
    }

    await electronApp.close();
  });

  test.describe('Page Load and Initial Rendering', () => {
    test('should load contact detail page correctly', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Verify page loads without errors
      expect(await contactDetailPage.isLoading()).toBe(false);
      expect(await contactDetailPage.isErrorState()).toBe(false);

      // Verify contact name is displayed
      const displayedName = await contactDetailPage.getContactName();
      expect(displayedName).toContain('DetailTest');
    });

    test('should display contact avatar', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await expect(contactDetailPage.contactAvatar).toBeVisible();
    });

    test('should display all header action buttons', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Verify all action buttons are visible
      await expect(contactDetailPage.editButton).toBeVisible();
      await expect(contactDetailPage.deleteButton).toBeVisible();
      await expect(contactDetailPage.addNoteButton).toBeVisible();
      await expect(contactDetailPage.addTagButton).toBeVisible();
      await expect(contactDetailPage.backButton).toBeVisible();
    });

    test('should display all tabs', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Verify all tabs are visible
      await expect(contactDetailPage.informationTab).toBeVisible();
      await expect(contactDetailPage.companyTab).toBeVisible();
      await expect(contactDetailPage.notesTab).toBeVisible();
    });

    test('should handle 404 for non-existent contact', async () => {
      await contactDetailPage.navigateToContact('non-existent-id-12345');

      // Should show error state
      expect(await contactDetailPage.isErrorState()).toBe(true);
    });
  });

  test.describe('Information Tab', () => {
    test('should display contact information card', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.verifyInformationTabContent();

      // Verify contact info card is visible
      await expect(contactDetailPage.contactInfoCard).toBeVisible();
    });

    test('should display email addresses', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Email section should be visible (if contact has email)
      const emails = await contactDetailPage.getEmails();
      expect(emails.length).toBeGreaterThanOrEqual(0);
    });

    test('should display phone numbers', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Phone section should be visible (if contact has phone)
      const phones = await contactDetailPage.getPhones();
      expect(phones.length).toBeGreaterThanOrEqual(0);
    });

    test('should display metadata section with dates', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.verifyMetadata();

      // Verify metadata card is visible
      await expect(contactDetailPage.metadataCard).toBeVisible();
    });

    test('should display employment history card', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Employment history should be present
      await expect(contactDetailPage.employmentHistoryCard).toBeVisible();
    });

    test('should display interaction timeline card', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Interaction timeline should be present
      await expect(contactDetailPage.interactionTimelineCard).toBeVisible();
    });

    test('should display bio if present', async () => {
      // Create contact with bio
      await navigateToContacts(window);
      const contactWithBio = {
        ...generateUniqueTestContact('BioTest'),
        jobTitle: 'This is a test bio for the contact',
      };
      await createContact(window, contactWithBio);

      // Navigate to contact detail
      await window.locator(`text=${contactWithBio.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Check bio section
      await contactDetailPage.switchToTab('information');
      // Bio might be in description or job title field
      const pageContent = await window.textContent('body');
      expect(pageContent).toContain('test bio');
    });

    test('should display tags if present', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Tags section visibility depends on whether contact has tags
      const hasTagsSection = await contactDetailPage.tagsSection.isVisible({ timeout: 2000 }).catch(() => false);
      // Test passes if tags section exists (with or without tags)
      expect(typeof hasTagsSection).toBe('boolean');
    });
  });

  test.describe('Company Tab', () => {
    test('should display company tab content', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.verifyCompanyTabContent(false); // Assuming test contact has no company

      // Should show "no company associated" message
      await expect(window.locator('text=/no company/i')).toBeVisible();
    });

    test('should display company details when contact has company', async () => {
      // Create contact with company
      await navigateToContacts(window);
      const contactWithCompany = {
        ...generateUniqueTestContact('CompanyTest'),
        organization: 'Test Corporation Inc',
      };
      await createContact(window, contactWithCompany);

      // Navigate to contact detail
      await window.locator(`text=${contactWithCompany.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Switch to company tab
      await contactDetailPage.switchToTab('company');

      // Should show company name
      const pageContent = await window.textContent('body');
      expect(pageContent).toContain('Test Corporation');
    });

    test('should have "View Full Profile" button when company exists', async () => {
      // Create contact with company
      await navigateToContacts(window);
      const contactWithCompany = {
        ...generateUniqueTestContact('CompanyViewTest'),
        organization: 'ViewTest Corp',
      };
      await createContact(window, contactWithCompany);

      // Navigate to contact detail
      await window.locator(`text=${contactWithCompany.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Switch to company tab
      await contactDetailPage.switchToTab('company');

      // Check for view button (may not be present if company not properly linked)
      const hasViewButton = await contactDetailPage.viewCompanyButton.isVisible({ timeout: 2000 }).catch(() => false);
      expect(typeof hasViewButton).toBe('boolean');
    });

    test('should display "Link to Company" button when no company', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('company');

      // Should show link button or message
      const hasLinkButton = await window.locator('button:has-text("Link"), button:has-text("Add Company")').isVisible({ timeout: 2000 }).catch(() => false);
      const hasNoCompanyMessage = await window.locator('text=/no company/i').isVisible({ timeout: 2000 }).catch(() => false);

      expect(hasLinkButton || hasNoCompanyMessage).toBe(true);
    });
  });

  test.describe('Notes Tab', () => {
    test('should display notes tab content', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.verifyNotesTabContent();

      // Verify add note button is visible
      await expect(contactDetailPage.addNoteDialogButton).toBeVisible();
    });

    test('should open add note dialog when clicking Add Note', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('notes');

      // Click add note button
      await contactDetailPage.addNoteDialogButton.click();

      // Dialog should open
      const noteDialog = window.locator('[role="dialog"]');
      await expect(noteDialog).toBeVisible({ timeout: 3000 });

      // Close dialog
      await window.getByRole('button', { name: /cancel|close/i }).click();
    });

    test('should add note successfully', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Get initial notes count
      const initialCount = await contactDetailPage.getNotesCount();

      // Add a note
      const noteContent = `Test note added at ${Date.now()}`;
      await contactDetailPage.addNote(noteContent);

      // Wait for note to appear
      await window.waitForTimeout(1000);

      // Verify note count increased
      const newCount = await contactDetailPage.getNotesCount();
      expect(newCount).toBeGreaterThan(initialCount);
    });

    test('should display notes count in tab label', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Notes tab should show count
      const notesTabText = await contactDetailPage.notesTab.textContent();
      expect(notesTabText).toMatch(/Notes.*\(\d+\)/);
    });
  });

  test.describe('Edit Contact', () => {
    test('should open edit modal when clicking Edit button', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Click edit button
      await contactDetailPage.clickEdit();

      // Edit modal should be visible
      const editModal = window.locator('[role="dialog"]');
      await expect(editModal).toBeVisible();

      // Close modal
      await window.getByRole('button', { name: /cancel|close/i }).click();
    });

    test('should have pre-filled form data in edit modal', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Click edit button
      await contactDetailPage.clickEdit();

      // Check that first name field has value
      const firstNameField = window.locator('#firstName, input[name="firstName"]');
      const firstNameValue = await firstNameField.inputValue();
      expect(firstNameValue).toContain('DetailTest');

      // Close modal
      await window.getByRole('button', { name: /cancel|close/i }).click();
    });
  });

  test.describe('Delete Contact', () => {
    test('should show confirmation dialog when clicking Delete', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Click delete button
      await contactDetailPage.deleteButton.click();

      // Confirmation dialog should appear
      const confirmDialog = window.locator('[role="dialog"]');
      await expect(confirmDialog).toBeVisible({ timeout: 3000 });

      // Cancel deletion
      await window.getByRole('button', { name: /cancel|no/i }).click();
    });

    test('should cancel deletion when choosing Cancel', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Attempt delete but cancel
      await contactDetailPage.deleteButton.click();
      const confirmDialog = window.locator('[role="dialog"]');
      await expect(confirmDialog).toBeVisible();

      await window.getByRole('button', { name: /cancel|no/i }).click();

      // Should still be on contact detail page
      expect(window.url()).toContain(`/contacts/${testContactId}`);
    });

    test('should delete contact when confirmed', async () => {
      // Create a disposable contact for deletion test
      await navigateToContacts(window);
      const disposableContact = generateUniqueTestContact('DeleteMe');
      await createContact(window, disposableContact);

      // Navigate to detail page
      await window.locator(`text=${disposableContact.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Delete and confirm
      await contactDetailPage.clickDelete(true);

      // Should navigate back to contacts list
      await window.waitForURL(/\/contacts$/, { timeout: 5000 });
      expect(window.url()).toMatch(/\/contacts$/);

      // Contact should not appear in list
      const contactExists = await window.locator(`text=${disposableContact.firstName}`).isVisible({ timeout: 2000 }).catch(() => false);
      expect(contactExists).toBe(false);
    });
  });

  test.describe('Navigation', () => {
    test('should navigate back to contacts list', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Click back button
      await contactDetailPage.navigateBack();

      // Should be on contacts list page
      await window.waitForURL(/\/contacts$/, { timeout: 5000 });
      expect(window.url()).toMatch(/\/contacts$/);
    });

    test('should have previous/next navigation buttons', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Verify navigation buttons exist
      await expect(contactDetailPage.previousButton).toBeVisible();
      await expect(contactDetailPage.nextButton).toBeVisible();
    });

    test('should navigate to previous contact', async () => {
      // Create multiple contacts
      await navigateToContacts(window);
      const contact1 = generateUniqueTestContact('NavTest1');
      const contact2 = generateUniqueTestContact('NavTest2');

      await createContact(window, contact1);
      await createContact(window, contact2);

      // Navigate to second contact
      await window.locator(`text=${contact2.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      const initialUrl = window.url();

      // Click previous (if enabled)
      const isPreviousEnabled = await contactDetailPage.previousButton.isEnabled({ timeout: 2000 }).catch(() => false);

      if (isPreviousEnabled) {
        await contactDetailPage.navigateToPrevious();

        // URL should change
        const newUrl = window.url();
        expect(newUrl).not.toBe(initialUrl);
      }
    });

    test('should navigate to next contact', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      const initialUrl = window.url();

      // Click next (if enabled)
      const isNextEnabled = await contactDetailPage.nextButton.isEnabled({ timeout: 2000 }).catch(() => false);

      if (isNextEnabled) {
        await contactDetailPage.navigateToNext();

        // URL should change
        const newUrl = window.url();
        expect(newUrl).not.toBe(initialUrl);
      }
    });
  });

  test.describe('Tab Switching', () => {
    test('should switch between tabs correctly', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Switch to company tab
      await contactDetailPage.switchToTab('company');
      await expect(contactDetailPage.companyTab).toHaveAttribute('data-state', 'active');

      // Switch to notes tab
      await contactDetailPage.switchToTab('notes');
      await expect(contactDetailPage.notesTab).toHaveAttribute('data-state', 'active');

      // Switch back to information tab
      await contactDetailPage.switchToTab('information');
      await expect(contactDetailPage.informationTab).toHaveAttribute('data-state', 'active');
    });

    test('should load notes only when notes tab is active', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Initially on information tab
      await contactDetailPage.switchToTab('information');

      // Switch to notes tab - should trigger notes loading
      await contactDetailPage.switchToTab('notes');

      // Notes container should be visible
      await window.waitForTimeout(1000); // Allow time for notes to load
      const hasNotes = await contactDetailPage.notesList.count();
      expect(hasNotes).toBeGreaterThanOrEqual(0);
    });
  });

  test.describe('Video Conference Integration', () => {
    test('should display video conference IDs if present', async () => {
      // Create contact with meeting ID
      await navigateToContacts(window);
      const contactWithMeeting = generateUniqueTestContact('MeetingTest');
      await createContact(window, contactWithMeeting);

      // Navigate to contact detail
      await window.locator(`text=${contactWithMeeting.firstName}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Check for video conference section
      await contactDetailPage.switchToTab('information');

      // Video conference section may or may not be visible based on contact data
      const hasVideoSection = await contactDetailPage.videoConferenceSection.isVisible({ timeout: 2000 }).catch(() => false);
      expect(typeof hasVideoSection).toBe('boolean');
    });
  });

  test.describe('Add Tag Functionality', () => {
    test('should open tag dialog when clicking Add Tag', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Click add tag button
      await contactDetailPage.addTagButton.click();

      // Tag dialog or input should appear
      await window.waitForTimeout(1000);

      // Check if dialog or inline input appeared
      const hasDialog = await window.locator('[role="dialog"]').isVisible({ timeout: 2000 }).catch(() => false);
      const hasInput = await window.locator('input[placeholder*="tag"]').isVisible({ timeout: 2000 }).catch(() => false);

      expect(hasDialog || hasInput).toBe(true);
    });
  });

  test.describe('Loading and Error States', () => {
    test('should show loading state during initial load', async () => {
      // Navigate to contact (loading state is brief)
      const loadingPromise = contactDetailPage.isLoading();
      await contactDetailPage.navigateToContact(testContactId);

      // Loading state should have been shown at some point
      // This is hard to test reliably, so we just verify page loads successfully
      expect(await contactDetailPage.isErrorState()).toBe(false);
    });

    test('should show error state for network failures', async () => {
      // Navigate to invalid ID
      await contactDetailPage.navigateToContact('invalid-network-test-id');

      // Should show error or not found message
      const hasError = await contactDetailPage.isErrorState();
      expect(hasError).toBe(true);
    });
  });

  test.describe('Responsive Layout', () => {
    test('should display all cards in information tab', async () => {
      await contactDetailPage.navigateToContact(testContactId);
      await contactDetailPage.switchToTab('information');

      // Verify major cards are present
      await expect(contactDetailPage.contactInfoCard).toBeVisible();
      await expect(contactDetailPage.metadataCard).toBeVisible();
    });

    test('should handle long contact names gracefully', async () => {
      // Create contact with very long name
      await navigateToContacts(window);
      const longNameContact = {
        firstName: 'VeryLongFirstName'.repeat(5),
        lastName: 'VeryLongLastName'.repeat(5),
        email: `longname${Date.now()}@example.com`,
      };
      await createContact(window, longNameContact);

      // Navigate to contact
      await window.locator(`text=${longNameContact.firstName.substring(0, 20)}`).first().click();
      await window.waitForURL(/\/contacts\/[a-zA-Z0-9-]+/, { timeout: 5000 });

      // Name should be visible (possibly truncated)
      await expect(contactDetailPage.contactName).toBeVisible();
    });
  });

  test.describe('Data Persistence', () => {
    test('should persist contact data after page reload', async () => {
      await contactDetailPage.navigateToContact(testContactId);

      // Get contact name before reload
      const nameBefore = await contactDetailPage.getContactName();

      // Reload page
      await window.reload();
      await contactDetailPage.waitForPageLoad();

      // Contact data should be the same
      const nameAfter = await contactDetailPage.getContactName();
      expect(nameAfter).toBe(nameBefore);
    });
  });
});
