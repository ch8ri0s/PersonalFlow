/**
 * E2E Tests: Contact Creation Workflow
 * Tests complete contact lifecycle: Create → View → Edit → Delete
 */
import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';
import path from 'path';
import { NavigationPage } from '../pages/NavigationPage';
import { ContactsPage } from '../pages/ContactsPage';
import { ContactDetailsPage } from '../pages/ContactDetailsPage';
import {
  generateTestContact,
  testContactFixtures,
} from '../fixtures/test-data';

let app: ElectronApplication;
let page: Page;
let navigation: NavigationPage;
let contactsPage: ContactsPage;
let detailsPage: ContactDetailsPage;

test.describe('Contact Creation Workflow', () => {
  test.beforeAll(async () => {
    // Launch Electron app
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

    // Initialize page objects
    navigation = new NavigationPage(page);
    contactsPage = new ContactsPage(page);
    detailsPage = new ContactDetailsPage(page);
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page before each test
    await navigation.navigateToContacts();
  });

  test('should create contact with minimal required fields', async () => {
    const contact = generateTestContact('Minimal');

    await contactsPage.createContact({
      firstName: contact.firstName,
      lastName: contact.lastName,
    });

    // Verify contact appears in list
    await contactsPage.verifyContactExists(contact.firstName, contact.lastName);
  });

  test('should create contact with all fields populated', async () => {
    const contact = generateTestContact('Complete');

    await contactsPage.createContact(contact);

    // Verify all contact details are visible
    await contactsPage.verifyContactExists(
      contact.firstName,
      contact.lastName,
      contact.email
    );
    await expect(page.locator(`text=${contact.company}`)).toBeVisible();
  });

  test('should create contact with email and verify email entity', async () => {
    const contact = generateTestContact('WithEmail');

    await contactsPage.createContact(contact);

    // Verify contact and email are both visible
    await contactsPage.verifyContactExists(
      contact.firstName,
      contact.lastName,
      contact.email
    );
  });

  test('should create contact with phone and verify phone entity', async () => {
    const contact = generateTestContact('WithPhone');

    await contactsPage.createContact(contact);

    // Verify contact is created
    await contactsPage.verifyContactExists(contact.firstName, contact.lastName);

    // Verify phone is visible
    if (contact.phone) {
      await expect(page.locator(`text=${contact.phone}`)).toBeVisible({
        timeout: 5000,
      });
    }
  });

  test('should link contact to company entity', async () => {
    const contact = generateTestContact('WithCompany');

    await contactsPage.createContact(contact);

    // Verify company is linked
    if (contact.company) {
      await expect(page.locator(`text=${contact.company}`)).toBeVisible();
    }
  });

  test('should view contact details', async () => {
    const contact = generateTestContact('ViewDetails');

    await contactsPage.createContact(contact);

    // Click on contact to view details
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await contactsPage.viewContactDetails(fullName);

    // Verify detail view is displayed
    await detailsPage.verifyContactDetails(contact);
  });

  test('should edit contact and persist changes', async () => {
    const contact = generateTestContact('EditTest');

    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;
    const updates = {
      email: `updated.${contact.email}`,
      jobTitle: 'Updated Job Title',
    };

    await contactsPage.editContact(fullName, updates);

    // Verify updates are visible
    if (updates.email) {
      await expect(page.locator(`text=${updates.email}`)).toBeVisible();
    }
  });

  test('should delete contact with confirmation', async () => {
    const contact = generateTestContact('DeleteTest');

    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;

    // Delete contact
    await contactsPage.deleteContact(fullName, true);

    // Verify contact is removed
    await contactsPage.verifyContactNotExists(
      contact.firstName,
      contact.lastName
    );
  });

  test('should cancel contact deletion', async () => {
    const contact = generateTestContact('CancelDelete');

    await contactsPage.createContact(contact);

    const fullName = `${contact.firstName} ${contact.lastName}`;

    // Attempt to delete but cancel
    await contactsPage.deleteContact(fullName, false);

    // Verify contact still exists
    await contactsPage.verifyContactExists(contact.firstName, contact.lastName);
  });

  test('should validate required fields on contact creation', async () => {
    await contactsPage.openAddContactModal();

    // Try to submit without filling required fields
    const submitButton = page
      .locator('[role="dialog"] button[type="submit"]')
      .first();

    // Should be disabled if firstName and lastName are required
    const isDisabled = await submitButton.isDisabled();
    expect(isDisabled).toBe(true);

    // Fill only first name
    await page
      .locator('#firstName, input[name="firstName"]')
      .first()
      .fill('OnlyFirst');

    // Submit button might still be disabled
    const stillDisabled = await submitButton.isDisabled();
    expect(stillDisabled).toBe(true);

    // Fill last name
    await page
      .locator('#lastName, input[name="lastName"]')
      .first()
      .fill('OnlyLast');

    // Now button should be enabled
    await expect(submitButton).not.toBeDisabled({ timeout: 2000 });

    // Close modal
    const cancelButton = page.locator('button:has-text("Cancel")').first();
    if (await cancelButton.isVisible({ timeout: 1000 }).catch(() => false)) {
      await cancelButton.click();
    }
  });

  test('should create multiple contacts sequentially', async () => {
    const contacts = [
      generateTestContact('Multi1'),
      generateTestContact('Multi2'),
      generateTestContact('Multi3'),
    ];

    for (const contact of contacts) {
      await contactsPage.createContact(contact);
      await contactsPage.verifyContactExists(
        contact.firstName,
        contact.lastName
      );
    }

    // Verify all contacts are in the list
    const contactCount = await contactsPage.getContactCount();
    expect(contactCount).toBeGreaterThanOrEqual(3);
  });

  test('should persist contact data across app restart', async () => {
    const contact = generateTestContact('Persist');

    await contactsPage.createContact(contact);

    // Close and reopen app
    await app.close();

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

    // Re-initialize page objects
    navigation = new NavigationPage(page);
    contactsPage = new ContactsPage(page);

    // Navigate to contacts
    await navigation.navigateToContacts();

    // Verify contact persisted
    await contactsPage.verifyContactExists(
      contact.firstName,
      contact.lastName,
      contact.email
    );
  });
});
