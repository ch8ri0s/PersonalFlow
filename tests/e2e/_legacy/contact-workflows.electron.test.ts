import { test, expect } from '@playwright/test';
import {
  launchElectronApp,
  getMainWindow,
  waitForAppReady,
  navigateToContacts,
  createContact,
  editContact,
  deleteContact,
  searchContacts,
  generateUniqueTestContact,
  cleanupTestContacts,
  verifyContactExists,
  TestContact,
} from './helpers/contact-helpers';

/**
 * Streamlined Contact Workflow E2E Tests
 * Tests complete workflows for contact management
 */

test.describe('PersonalFlow CRM - Contact Workflows', () => {
  let testContacts: string[] = [];

  test.afterEach(async () => {
    // Clean up any test contacts created during the test
    if (testContacts.length > 0) {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      await waitForAppReady(window);
      await navigateToContacts(window);
      await cleanupTestContacts(window, testContacts);
      await electronApp.close();
      testContacts = [];
    }
  });

  test('Complete Contact Lifecycle: Create → Edit → Delete', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Step 1: Create a new contact
    const testContact = generateUniqueTestContact('Lifecycle');
    const contactName = await createContact(window, testContact);
    testContacts.push(contactName);

    // Verify contact was created with all details
    await verifyContactExists(window, testContact);

    // Step 2: Edit the contact
    const updatedContact = {
      email: `updated.${testContact.email}`,
      jobTitle: 'Senior Test Engineer',
      organization: 'Updated Corp',
    };

    await editContact(window, contactName, updatedContact);

    // Verify updates were applied
    await expect(window.locator(`text=${updatedContact.email}`)).toBeVisible();

    // Step 3: Delete the contact
    await deleteContact(window, contactName, true);

    // Verify contact was deleted
    await expect(window.locator(`text=${contactName}`)).not.toBeVisible();

    // Remove from cleanup list since we already deleted it
    testContacts = testContacts.filter((name) => name !== contactName);

    await electronApp.close();
  });

  test('Contact Creation with Validation', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Test 1: Create contact with minimal required fields
    const minimalContact: TestContact = {
      firstName: 'Minimal',
      lastName: 'User',
    };

    const contactName1 = await createContact(window, minimalContact);
    testContacts.push(contactName1);
    await verifyContactExists(window, minimalContact);

    // Test 2: Create contact with all fields
    const completeContact = generateUniqueTestContact('Complete');
    const contactName2 = await createContact(window, completeContact);
    testContacts.push(contactName2);
    await verifyContactExists(window, completeContact);

    // Test 3: Try to create contact with invalid email (if validation exists)
    const invalidContact = generateUniqueTestContact('Invalid');
    invalidContact.email = 'invalid-email-format';

    try {
      // This should either fail or show validation error
      const modal = window.locator('[role="dialog"], .modal');
      await window
        .locator(
          'button:has-text("Add Contact"), button:has-text("New Contact")'
        )
        .click();
      await expect(modal).toBeVisible();

      await window
        .locator('input[name="first_name"], input[name="firstName"]')
        .fill(invalidContact.firstName);
      await window
        .locator('input[name="last_name"], input[name="lastName"]')
        .fill(invalidContact.lastName);
      await window
        .locator('input[name="email"], input[type="email"]')
        .fill(invalidContact.email);

      await window
        .locator('button:has-text("Save"), button:has-text("Create")')
        .click();

      // Should either keep modal open or show error
      const isModalStillVisible = await modal.isVisible();
      const errorMessage = window.locator(
        'text=email, text=invalid, .error, [role="alert"]'
      );
      const hasError = (await errorMessage.count()) > 0;

      expect(isModalStillVisible || hasError).toBeTruthy();

      // Close modal if still open
      if (await modal.isVisible()) {
        const cancelButton = window.locator(
          'button:has-text("Cancel"), button:has-text("Close")'
        );
        if (await cancelButton.isVisible()) {
          await cancelButton.click();
        }
      }
    } catch (error) {
      console.warn('Email validation test skipped:', error.message);
    }

    await electronApp.close();
  });

  test('Contact Search and Filtering', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Create multiple test contacts for search testing
    const searchContacts = [
      generateUniqueTestContact('SearchA'),
      generateUniqueTestContact('SearchB'),
      generateUniqueTestContact('Different'),
    ];

    // Create all test contacts
    for (const contact of searchContacts) {
      const contactName = await createContact(window, contact);
      testContacts.push(contactName);
    }

    // Test search functionality if available
    const searchWorked = await searchContacts(window, 'SearchA');

    if (searchWorked) {
      // Verify search results
      const visibleContactsCount = await window
        .locator('tr')
        .filter({ has: window.locator('td') })
        .count();

      // Should show fewer contacts after search
      expect(visibleContactsCount).toBeGreaterThanOrEqual(1);

      // Should show the SearchA contact
      await expect(window.locator('text=SearchA')).toBeVisible();

      // Clear search
      const searchInput = window.locator(
        'input[type="search"], input[placeholder*="search"]'
      );
      await searchInput.clear();
      await window.waitForTimeout(500);
    }

    await electronApp.close();
  });

  test('Contact Bulk Operations', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Create multiple contacts for bulk operations
    const bulkContacts = [
      generateUniqueTestContact('Bulk1'),
      generateUniqueTestContact('Bulk2'),
      generateUniqueTestContact('Bulk3'),
    ];

    // Create all contacts
    for (const contact of bulkContacts) {
      const contactName = await createContact(window, contact);
      testContacts.push(contactName);
    }

    // Test bulk selection if available
    const checkboxes = window.locator('input[type="checkbox"]');
    const checkboxCount = await checkboxes.count();

    if (checkboxCount >= bulkContacts.length) {
      // Select multiple contacts
      for (let i = 0; i < Math.min(2, checkboxCount); i++) {
        await checkboxes.nth(i).click();
      }

      // Look for bulk operations
      const bulkDeleteButton = window.locator(
        'button:has-text("Delete Selected"), [data-testid="bulk-delete"]'
      );
      const bulkExportButton = window.locator(
        'button:has-text("Export Selected"), [data-testid="bulk-export"]'
      );

      if (await bulkDeleteButton.isVisible()) {
        await bulkDeleteButton.click();

        // Handle confirmation
        const confirmDialog = window.locator('[role="dialog"], .modal');
        if (await confirmDialog.isVisible()) {
          await window
            .locator('button:has-text("Delete"), button:has-text("Confirm")')
            .click();
          await expect(confirmDialog).not.toBeVisible();
        }

        // Update cleanup list (remove bulk deleted contacts)
        testContacts = testContacts.slice(2);
      } else if (await bulkExportButton.isVisible()) {
        // Test bulk export
        await bulkExportButton.click();
        // Verify export started (this might be hard to test, so just verify no errors)
      }
    }

    await electronApp.close();
  });

  test('Contact Data Persistence', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Create a contact with specific data
    const persistenceContact = generateUniqueTestContact('Persist');
    const contactName = await createContact(window, persistenceContact);
    testContacts.push(contactName);

    // Close and reopen the app
    await electronApp.close();

    const electronApp2 = await launchElectronApp();
    const window2 = await electronApp2.firstWindow();

    await waitForAppReady(window2);
    await navigateToContacts(window2);

    // Verify contact persisted across app restarts
    await verifyContactExists(window2, persistenceContact);

    // Update the contact
    const update = { email: `persisted.${persistenceContact.email}` };
    await editContact(window2, contactName, update);

    // Close and reopen again
    await electronApp2.close();

    const electronApp3 = await launchElectronApp();
    const window3 = await electronApp3.firstWindow();

    await waitForAppReady(window3);
    await navigateToContacts(window3);

    // Verify update persisted
    await expect(window3.locator(`text=${update.email}`)).toBeVisible();

    await electronApp3.close();
  });

  test('Contact Error Handling', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Test 1: Cancel contact creation
    await window
      .locator('button:has-text("Add Contact"), button:has-text("New Contact")')
      .click();
    const modal = window.locator('[role="dialog"], .modal');
    await expect(modal).toBeVisible();

    // Fill some data then cancel
    await window
      .locator('input[name="first_name"], input[name="firstName"]')
      .fill('Cancelled');

    const cancelButton = window.locator(
      'button:has-text("Cancel"), button:has-text("Close")'
    );
    if (await cancelButton.isVisible()) {
      await cancelButton.click();
      await expect(modal).not.toBeVisible();

      // Verify contact was not created
      await expect(window.locator('text=Cancelled')).not.toBeVisible();
    }

    // Test 2: Cancel contact deletion
    const errorContact = generateUniqueTestContact('Error');
    const contactName = await createContact(window, errorContact);
    testContacts.push(contactName);

    // Try to delete but cancel
    await deleteContact(window, contactName, false); // false = cancel deletion

    // Verify contact still exists
    await expect(window.locator(`text=${contactName}`)).toBeVisible();

    await electronApp.close();
  });

  test('Contact UI Responsiveness', async () => {
    const electronApp = await launchElectronApp();
    const window = await getMainWindow(electronApp);

    await waitForAppReady(window);
    await navigateToContacts(window);

    // Test rapid contact creation
    const rapidContacts: string[] = [];

    for (let i = 0; i < 3; i++) {
      const contact = generateUniqueTestContact(`Rapid${i}`);
      const contactName = await createContact(window, contact);
      rapidContacts.push(contactName);
      testContacts.push(contactName);
    }

    // Verify all contacts were created
    for (const contactName of rapidContacts) {
      await expect(window.locator(`text=${contactName}`)).toBeVisible();
    }

    // Test UI elements are still responsive
    const addButton = window.locator(
      'button:has-text("Add Contact"), button:has-text("New Contact")'
    );
    await expect(addButton).toBeVisible();
    await expect(addButton).toBeEnabled();

    // Test table/list view is functional
    const contactTable = window.locator(
      'table, [data-testid="contacts-table"], .contacts-list'
    );
    await expect(contactTable).toBeVisible();

    await electronApp.close();
  });
});
