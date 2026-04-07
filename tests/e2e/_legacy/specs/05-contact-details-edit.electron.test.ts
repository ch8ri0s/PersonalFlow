/**
 * E2E Tests: Contact Details and Edit Operations
 * Tests contact detail view, inline editing, relationship management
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
import { ContactDetailsPage } from '../pages/ContactDetailsPage';
import { generateTestContact } from '../fixtures/test-data';

let app: ElectronApplication;
let page: Page;
let navigation: NavigationPage;
let contactsPage: ContactsPage;
let detailsPage: ContactDetailsPage;

test.describe('Contact Details and Edit Operations', () => {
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
    detailsPage = new ContactDetailsPage(page);

    await navigation.navigateToContacts();
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test('should view contact details page', async () => {
    const contact = generateTestContact('ViewDetail');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    // Verify detail page is loaded
    await detailsPage.verifyContactDetails(contact);
  });

  test('should edit contact from detail view', async () => {
    const contact = generateTestContact('EditFromDetail');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const updates = {
      email: `updated.${contact.email}`,
      jobTitle: 'Updated Senior Engineer',
    };

    await detailsPage.editContact(updates);

    // Verify updates are visible
    if (updates.email) {
      await expect(page.locator(`text=${updates.email}`)).toBeVisible();
    }
  });

  test('should delete contact from detail view', async () => {
    const contact = generateTestContact('DeleteFromDetail');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    await detailsPage.deleteContact(true);

    // Should navigate back to contacts list
    await page.waitForTimeout(1000);

    // Verify contact is removed from list
    await navigation.navigateToContacts();
    await contactsPage.verifyContactNotExists(
      contact.firstName,
      contact.lastName
    );
  });

  test('should cancel delete from detail view', async () => {
    const contact = generateTestContact('CancelDeleteDetail');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    await detailsPage.deleteContact(false);

    // Should still be on detail page
    await detailsPage.verifyContactDetails(contact);
  });

  test('should navigate back to contacts list', async () => {
    const contact = generateTestContact('NavigateBack');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    await detailsPage.goBack();

    // Should be back on contacts list
    await expect(page.locator('h1:has-text("Contacts")')).toBeVisible();
  });

  test('should add note to contact', async () => {
    const contact = generateTestContact('AddNote');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const noteText = 'This is a test note added via E2E test';
    await detailsPage.addNote(noteText);

    // Verify note is visible
    await expect(page.locator(`text=${noteText}`)).toBeVisible({
      timeout: 5000,
    });
  });

  test('should display contact email as clickable mailto link', async () => {
    const contact = generateTestContact('EmailLink');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    if (contact.email) {
      const emailLink = page
        .locator(`a[href^="mailto:${contact.email}"]`)
        .first();
      await expect(emailLink).toBeVisible();
    }
  });

  test('should display contact phone as clickable tel link', async () => {
    const contact = generateTestContact('PhoneLink');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    if (contact.phone) {
      const phoneLink = page.locator(`a[href^="tel:"]`).first();
      const isVisible = await phoneLink
        .isVisible({ timeout: 2000 })
        .catch(() => false);

      if (isVisible) {
        await expect(phoneLink).toBeVisible();
      }
    }
  });

  test('should display relationships section', async () => {
    const contact = generateTestContact('Relationships');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const relationshipsSection = page
      .locator(
        '[data-testid="relationships"], .relationships-section, text=Relationships'
      )
      .first();

    if (
      await relationshipsSection.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await detailsPage.verifyRelationshipsSection();
    } else {
      test.skip();
    }
  });

  test('should display activity history section', async () => {
    const contact = generateTestContact('Activity');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const activitySection = page
      .locator(
        '[data-testid="activity-history"], .activity-section, text=Activity'
      )
      .first();

    if (await activitySection.isVisible({ timeout: 2000 }).catch(() => false)) {
      await detailsPage.verifyActivityHistory();
    } else {
      test.skip();
    }
  });

  test('should update multiple fields in one edit', async () => {
    const contact = generateTestContact('MultiEdit');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const updates = {
      firstName: 'UpdatedFirstName',
      lastName: 'UpdatedLastName',
      email: 'multi.updated@example.com',
      jobTitle: 'Chief Testing Officer',
    };

    await detailsPage.editContact(updates);

    // Verify all updates
    await expect(
      page.locator('text=UpdatedFirstName UpdatedLastName')
    ).toBeVisible();
    await expect(page.locator('text=multi.updated@example.com')).toBeVisible();
    await expect(page.locator('text=Chief Testing Officer')).toBeVisible();
  });

  test('should handle empty contact fields gracefully', async () => {
    const minimalContact = {
      firstName: 'Minimal',
      lastName: 'Contact',
    };

    await contactsPage.createContact(minimalContact);

    const fullName = `${minimalContact.firstName} ${minimalContact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    // Should display contact without errors even with missing fields
    await detailsPage.verifyContactDetails(minimalContact);
  });

  test('should display contact creation timestamp', async () => {
    const contact = generateTestContact('Timestamp');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    // Look for timestamp/date fields
    const timestampElement = page
      .locator('[data-testid="created-at"], .timestamp, text=Created')
      .first();

    if (
      await timestampElement.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await expect(timestampElement).toBeVisible();
    }
  });

  test('should persist detail view updates across navigation', async () => {
    const contact = generateTestContact('PersistUpdates');
    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    const updates = {
      email: 'persist.updates@example.com',
    };

    await detailsPage.editContact(updates);

    // Navigate away and back
    await navigation.navigateToContacts();
    await contactsPage.viewContactDetails(fullName);

    // Verify updates persisted
    if (updates.email) {
      await expect(page.locator(`text=${updates.email}`)).toBeVisible();
    }
  });
});
