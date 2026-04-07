/**
 * E2E Tests: Contact Intelligence Workflows
 * Tests AI features: duplicate detection, entity extraction, deduplication
 */
import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';
import { NavigationPage } from '../pages/NavigationPage';
import { ContactsPage } from '../pages/ContactsPage';
import { IntelligencePage } from '../pages/IntelligencePage';
import {
  generateTestContact,
  testContactFixtures,
  sampleLinkedInHTML,
} from '../fixtures/test-data';

let app: ElectronApplication;
let page: Page;
let navigation: NavigationPage;
let contactsPage: ContactsPage;
let intelligencePage: IntelligencePage;

test.describe('Contact Intelligence Workflows', () => {
  test.beforeAll(async () => {
    app = await electron.launch({
      args: ['.'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      },
      timeout: 30000,
    });

    page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000);

    navigation = new NavigationPage(page);
    contactsPage = new ContactsPage(page);
    intelligencePage = new IntelligencePage(page);

    await navigation.navigateToContacts();
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test('should display intelligence panel on contacts page', async () => {
    await navigation.navigateToContacts();

    // Check if AI/Intelligence panel is visible
    const aiPanel = page
      .locator(
        '[data-testid="ai-assistant-panel"], .ai-panel, text=Intelligence'
      )
      .first();

    await expect(aiPanel).toBeVisible({ timeout: 10000 });
  });

  test('should navigate to duplicates detection tab', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToDuplicates();

    // Verify duplicates interface is visible
    await expect(
      page.locator('text=Duplicate Detection, text=Duplicates')
    ).toBeVisible();
  });

  test('should trigger duplicate scan', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.triggerDuplicateScan();

    // Verify scanning completed
    await intelligencePage.verifyScannedContactsCount();
  });

  test('should detect duplicate contacts', async () => {
    await navigation.navigateToContacts();

    // Create duplicate contacts
    const duplicate1 = testContactFixtures.duplicate1;
    const duplicate2 = testContactFixtures.duplicate2;

    await contactsPage.createContact(duplicate1);
    await contactsPage.createContact(duplicate2);

    // Trigger duplicate scan
    await intelligencePage.triggerDuplicateScan();

    // Verify duplicates are found
    const duplicateCount = await intelligencePage.getDuplicateCount();
    expect(duplicateCount).toBeGreaterThan(0);
  });

  test('should preview duplicate merge', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToDuplicates();

    const duplicateCount = await intelligencePage.getDuplicateCount();

    if (duplicateCount > 0) {
      await intelligencePage.previewDuplicateMerge(0);

      // Verify merge preview modal is visible
      const mergeModal = page
        .locator('[data-testid="merge-modal"], text=Merge Preview')
        .first();
      await expect(mergeModal).toBeVisible();

      // Close modal
      const cancelButton = page.locator('button:has-text("Cancel")').last();
      if (await cancelButton.isVisible({ timeout: 1000 }).catch(() => false)) {
        await cancelButton.click();
      }
    } else {
      test.skip();
    }
  });

  test('should merge duplicate contacts', async () => {
    await navigation.navigateToContacts();

    // Create fresh duplicates for merging
    const mergeContact1 = generateTestContact('Merge1');
    const mergeContact2 = {
      ...generateTestContact('Merge1'), // Same first name
      email: `different.${mergeContact1.email}`,
    };

    await contactsPage.createContact(mergeContact1);
    await contactsPage.createContact(mergeContact2);

    // Trigger duplicate scan
    await intelligencePage.triggerDuplicateScan();

    const duplicateCount = await intelligencePage.getDuplicateCount();

    if (duplicateCount > 0) {
      const initialContactCount = await contactsPage.getContactCount();

      // Merge the duplicates
      await intelligencePage.mergeDuplicates(0, true);

      // Wait for merge to complete
      await page.waitForTimeout(2000);

      // Verify contact count decreased
      const finalContactCount = await contactsPage.getContactCount();
      expect(finalContactCount).toBeLessThan(initialContactCount);
    } else {
      test.skip();
    }
  });

  test('should dismiss duplicate suggestion', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToDuplicates();

    const duplicateCount = await intelligencePage.getDuplicateCount();

    if (duplicateCount > 0) {
      await intelligencePage.dismissDuplicate(0);

      // Verify duplicate was dismissed
      const newDuplicateCount = await intelligencePage.getDuplicateCount();
      expect(newDuplicateCount).toBe(duplicateCount - 1);
    } else {
      test.skip();
    }
  });

  test('should display confidence scores for duplicates', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToDuplicates();

    const duplicateCount = await intelligencePage.getDuplicateCount();

    if (duplicateCount > 0) {
      // Verify confidence badge exists
      const confidenceBadge = page
        .locator('[data-testid="confidence-badge"], text=/%\\s+match/')
        .first();
      await expect(confidenceBadge).toBeVisible();

      // Verify confidence is a reasonable percentage
      const badgeText = await confidenceBadge.textContent();
      expect(badgeText).toMatch(/\d+%/);
    } else {
      test.skip();
    }
  });

  test('should navigate to Gmail suggestions tab', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToGmailSuggestions();

    // Verify Gmail suggestions interface
    await expect(page.locator('text=Gmail, text=Suggestions')).toBeVisible();
  });

  test('should view Gmail contact suggestion details', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToGmailSuggestions();

    // Check if there are any Gmail suggestions
    const suggestionCount = await page
      .locator('[data-testid="gmail-suggestion-item"], .gmail-suggestion-card')
      .count();

    if (suggestionCount > 0) {
      await intelligencePage.viewGmailSuggestionDetails(0);

      // Verify Gmail contact modal is visible
      const modal = page
        .locator('[data-testid="gmail-contact-modal"], text=Gmail Contact')
        .first();
      await expect(modal).toBeVisible();

      // Close modal
      const closeButton = page.locator('button[aria-label="Close"]').last();
      if (await closeButton.isVisible({ timeout: 1000 }).catch(() => false)) {
        await closeButton.click();
      }
    } else {
      test.skip();
    }
  });

  test('should extract entities from LinkedIn HTML', async () => {
    await navigation.navigateToContacts();

    // This test assumes there's an "Import from LinkedIn" or "Extract" button
    const extractButton = page
      .locator(
        'button:has-text("Import from LinkedIn"), button:has-text("Extract")'
      )
      .first();

    if (await extractButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await intelligencePage.extractEntitiesFromHTML(
        sampleLinkedInHTML,
        'https://linkedin.com/in/johnsmith'
      );

      // Verify extraction created a contact
      await expect(page.locator('text=John Smith')).toBeVisible({
        timeout: 10000,
      });
    } else {
      test.skip();
    }
  });

  test('should handle empty duplicates state', async () => {
    await navigation.navigateToContacts();

    // Create a single unique contact
    const uniqueContact = generateTestContact('UniqueNoDup');
    await contactsPage.createContact(uniqueContact);

    await intelligencePage.triggerDuplicateScan();

    // After scan, if no duplicates found, should show empty state
    const duplicateCount = await intelligencePage.getDuplicateCount();

    if (duplicateCount === 0) {
      const emptyMessage = page
        .locator(
          'text=No duplicates found, text=No Duplicates, text=All contacts are unique'
        )
        .first();
      await expect(emptyMessage).toBeVisible();
    }
  });

  test('should maintain intelligence tab state when navigating', async () => {
    await navigation.navigateToContacts();

    // Go to duplicates tab
    await intelligencePage.navigateToDuplicates();
    await expect(page.locator('text=Duplicate Detection')).toBeVisible();

    // Switch to Gmail tab
    await intelligencePage.navigateToGmailSuggestions();
    await expect(page.locator('text=Gmail')).toBeVisible();

    // Switch back to duplicates
    await intelligencePage.navigateToDuplicates();
    await expect(page.locator('text=Duplicate Detection')).toBeVisible();
  });

  test('should show loading state during duplicate scan', async () => {
    await navigation.navigateToContacts();
    await intelligencePage.navigateToDuplicates();

    const rescanButton = page
      .locator('button:has-text("Rescan"), button:has-text("Refresh")')
      .first();

    if (await rescanButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await rescanButton.click();

      // Should show scanning/loading state
      const loadingIndicator = page
        .locator('text=Scanning, [data-testid="loading"], .spinner')
        .first();
      await expect(loadingIndicator).toBeVisible({ timeout: 2000 });

      // Wait for scanning to complete
      await page.waitForTimeout(3000);
    } else {
      test.skip();
    }
  });
});
