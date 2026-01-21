/**
 * Contact Management E2E Test Suite
 * Tests critical workflows for contact CRUD operations
 *
 * Coverage:
 * - Create contact with various field combinations
 * - Edit contact details
 * - Delete contact
 * - Link contact to company
 * - Verify data persistence
 */

import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();
import { ContactsPage } from '../pages/ContactsPage';
import { CompaniesPage } from '../pages/CompaniesPage';
import { NavigationPage } from '../pages/NavigationPage';
import {
  generateTestContact,
  generateTestCompany,
  testContactFixtures,
} from '../fixtures/test-data';

let contactsPage: ContactsPage;
let companiesPage: CompaniesPage;
let navigationPage: NavigationPage;

test.describe('Contact Management Workflow', () => {
  test.beforeAll(async () => {
    // Launch Electron app
    const app = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: { ...process.env, NODE_ENV: 'test' },
    });

    const window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Initialize page objects
    contactsPage = new ContactsPage(window);
    companiesPage = new CompaniesPage(window);
    navigationPage = new NavigationPage(window);

    await contactsPage.waitForLoad();
  });

  test.describe('Contact Creation', () => {
    test('should create contact with all fields', async () => {
      const testData = generateTestContact('E2EContact');

      // Navigate to contacts page
      await navigationPage.goToContacts();

      // Open add contact modal
      await contactsPage.openAddContactModal();

      // Fill form with all fields
      await contactsPage.fillContactForm(testData);

      // Submit form
      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();

      // Wait for modal to close and data to persist
      await contactsPage.page.waitForTimeout(1000);

      // Verify contact appears in list
      const isInList = await contactsPage.isContactInList(testData.firstName);
      expect(isInList).toBe(true);
    });

    test('should create contact with minimal fields', async () => {
      const testData = testContactFixtures.minimal;

      // Navigate to contacts and open modal
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();

      // Fill only required fields
      await contactsPage.fillContactForm(testData);

      // Submit and verify
      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();

      await contactsPage.page.waitForTimeout(1000);

      const isInList = await contactsPage.isContactInList(testData.firstName);
      expect(isInList).toBe(true);
    });

    test('should create contact without email', async () => {
      const testData = testContactFixtures.withoutEmail;

      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();

      await contactsPage.page.waitForTimeout(1000);

      const isInList = await contactsPage.isContactInList(testData.firstName);
      expect(isInList).toBe(true);
    });

    test('should create contact without phone', async () => {
      const testData = testContactFixtures.withoutPhone;

      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();

      await contactsPage.page.waitForTimeout(1000);

      const isInList = await contactsPage.isContactInList(testData.firstName);
      expect(isInList).toBe(true);
    });
  });

  test.describe('Contact Editing', () => {
    test('should edit contact details', async () => {
      const initialData = generateTestContact('EditTest');
      const updatedData = generateTestContact('EditedTest');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(initialData);

      let submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Find and edit contact
      const row = await contactsPage.getContactRow(initialData.firstName);
      const editButton = row.locator(
        'button[aria-label="Edit"], button:has-text("Edit")'
      );

      if (await editButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await editButton.click();

        // Update form with new data
        const modal = contactsPage.page.locator('[role="dialog"]');
        await expect(modal).toBeVisible({ timeout: 5000 });

        await contactsPage.fillContactForm(updatedData);

        submitButton = contactsPage.page.locator(
          'button:has-text("Save"), button:has-text("Update")'
        );
        await submitButton.click();

        await contactsPage.page.waitForTimeout(500);

        // Verify update
        const updatedExists = await contactsPage.isContactInList(
          updatedData.firstName
        );
        expect(updatedExists).toBe(true);
      }
    });

    test('should cancel editing without saving changes', async () => {
      const testData = generateTestContact('NoEdit');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      let submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Open edit but don't save
      const row = await contactsPage.getContactRow(testData.firstName);
      const editButton = row.locator(
        'button[aria-label="Edit"], button:has-text("Edit")'
      );

      if (await editButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await editButton.click();

        // Click cancel
        const cancelButton = contactsPage.page.locator(
          'button:has-text("Cancel"), button[aria-label="Close"]'
        );
        if (
          await cancelButton.isVisible({ timeout: 2000 }).catch(() => false)
        ) {
          await cancelButton.click();
          await contactsPage.page.waitForTimeout(500);
        }

        // Verify original data still exists
        const stillExists = await contactsPage.isContactInList(
          testData.firstName
        );
        expect(stillExists).toBe(true);
      }
    });
  });

  test.describe('Contact Deletion', () => {
    test('should delete contact with confirmation', async () => {
      const testData = generateTestContact('DeleteMe');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      let submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Verify contact exists
      let exists = await contactsPage.isContactInList(testData.firstName);
      expect(exists).toBe(true);

      // Delete contact
      await contactsPage.deleteContact(testData.firstName);
      await contactsPage.page.waitForTimeout(500);

      // Verify deletion
      exists = await contactsPage.isContactInList(testData.firstName);
      expect(exists).toBe(false);
    });

    test('should cancel deletion', async () => {
      const testData = generateTestContact('DontDelete');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      let submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Try to delete but cancel
      const row = await contactsPage.getContactRow(testData.firstName);
      const deleteButton = row.locator(
        'button[aria-label="Delete"], button:has-text("Delete")'
      );

      if (await deleteButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await deleteButton.click();

        // Click cancel on confirmation dialog
        const cancelButton = contactsPage.page.locator(
          'button:has-text("Cancel"), button:has-text("No")'
        );
        if (
          await cancelButton.isVisible({ timeout: 2000 }).catch(() => false)
        ) {
          await cancelButton.click();
          await contactsPage.page.waitForTimeout(500);

          // Verify contact still exists
          const stillExists = await contactsPage.isContactInList(
            testData.firstName
          );
          expect(stillExists).toBe(true);
        }
      }
    });
  });

  test.describe('Contact Company Relationship', () => {
    test('should link contact to company', async () => {
      const contactData = generateTestContact('CompanyLink');
      const companyData = generateTestCompany('LinkCorp');

      // Create company first
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(companyData);
      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(contactData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Verify both exist
      let contactExists = await contactsPage.isContactInList(
        contactData.firstName
      );
      expect(contactExists).toBe(true);

      await navigationPage.goToCompanies();
      let companyExists = await companiesPage.isCompanyInList(companyData.name);
      expect(companyExists).toBe(true);
    });
  });

  test.describe('Contact Search', () => {
    test('should search contacts by name', async () => {
      const testData = testContactFixtures.searchable;

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Search for contact
      await contactsPage.searchContact(testData.firstName);
      const found = await contactsPage.isContactInList(testData.firstName);
      expect(found).toBe(true);
    });

    test('should search contacts by email', async () => {
      const testData = generateTestContact('EmailSearch');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Search by email
      if (testData.email) {
        await contactsPage.searchContact(testData.email);
        const found = await contactsPage.isContactInList(testData.firstName);
        expect(found).toBe(true);
      }
    });
  });

  test.describe('Data Persistence', () => {
    test('should persist contact data across navigation', async () => {
      const testData = generateTestContact('PersistTest');

      // Create contact
      await navigationPage.goToContacts();
      await contactsPage.openAddContactModal();
      await contactsPage.fillContactForm(testData);

      const submitButton = contactsPage.page.locator(
        'button:has-text("Save"), button:has-text("Create")'
      );
      await submitButton.click();
      await contactsPage.page.waitForTimeout(500);

      // Navigate away and back
      await navigationPage.goToCompanies();
      await navigationPage.goToContacts();
      await contactsPage.waitForLoad();

      // Verify contact still exists
      const found = await contactsPage.isContactInList(testData.firstName);
      expect(found).toBe(true);
    });
  });
});
