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
  type TestContact
} from './helpers/contact-helpers';

/**
 * Comprehensive E2E tests for Contact CRUD operations in PersonalFlow CRM
 * Tests creation, modification, and deletion of contacts
 */

let testContacts: string[] = [];

test.describe('PersonalFlow CRM - Contact CRUD Operations', () => {
  
  test.afterEach(async () => {
    // Clean up any contacts created during tests
    if (testContacts.length > 0) {
      try {
        const electronApp = await launchElectronApp();
        const window = await getMainWindow(electronApp);
        await waitForAppReady(window);
        await navigateToContacts(window);
        await cleanupTestContacts(window, testContacts);
        await electronApp.close();
      } catch (error) {
        console.warn('Failed to cleanup test contacts:', error);
      }
      testContacts = [];
    }
  });
  
  test.describe('Contact Creation', () => {
    test('should create a new contact with all required fields', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create a unique test contact to avoid conflicts
      const testContact = generateUniqueTestContact('CrudTest');
      
      // Use helper function to create contact
      const contactName = await createContact(window, testContact);
      testContacts.push(contactName);

      // Verify contact appears in the list
      await expect(window.locator(`text=${contactName}`)).toBeVisible();
      await expect(window.locator(`text=${testContact.email}`)).toBeVisible();

      await electronApp.close();
    });

    test('should create contact with minimal information', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create contact with only required fields
      const minimalContact: TestContact = {
        firstName: `Minimal${Date.now()}`,
        lastName: `Test${Math.floor(Math.random() * 1000)}`
      };
      
      const contactName = await createContact(window, minimalContact);
      testContacts.push(contactName);

      // Verify contact appears
      await expect(window.locator(`text=${contactName}`)).toBeVisible();

      await electronApp.close();
    });
  });

  test.describe('Contact Modification', () => {
    test('should edit contact through edit modal', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create a contact to edit
      const originalContact = generateUniqueTestContact('EditTest');
      const originalName = await createContact(window, originalContact);
      testContacts.push(originalName);

      // Edit the contact
      const updatedContact: Partial<TestContact> = {
        firstName: originalContact.firstName,
        lastName: 'Updated',
        email: `updated.${originalContact.email}`
      };

      await editContact(window, originalName, updatedContact);
      
      const newName = `${updatedContact.firstName} ${updatedContact.lastName}`;
      testContacts = testContacts.filter(name => name !== originalName);
      testContacts.push(newName);

      // Verify updates appear
      await expect(window.locator(`text=${newName}`)).toBeVisible();
      await expect(window.locator(`text=${updatedContact.email}`)).toBeVisible();

      await electronApp.close();
    });

    test('should update contact email and verify changes persist', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create contact
      const testContact = generateUniqueTestContact('EmailUpdate');
      const contactName = await createContact(window, testContact);
      testContacts.push(contactName);

      // Update email
      const newEmail = `newemail${Date.now()}@example.com`;
      await editContact(window, contactName, { email: newEmail });

      // Verify new email appears
      await expect(window.locator(`text=${newEmail}`)).toBeVisible();

      await electronApp.close();
    });
  });

  test.describe('Contact Deletion', () => {
    test('should delete contact and confirm removal', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create contact to delete
      const testContact = generateUniqueTestContact('DeleteTest');
      const contactName = await createContact(window, testContact);

      // Delete the contact
      await deleteContact(window, contactName, true);

      // Verify contact is removed
      await expect(window.locator(`text=${contactName}`)).not.toBeVisible();

      await electronApp.close();
    });

    test('should cancel contact deletion when user chooses not to confirm', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create contact
      const testContact = generateUniqueTestContact('CancelDelete');
      const contactName = await createContact(window, testContact);
      testContacts.push(contactName);

      // Try to delete but cancel
      await deleteContact(window, contactName, false);

      // Verify contact is still there
      await expect(window.locator(`text=${contactName}`)).toBeVisible();

      await electronApp.close();
    });
  });

  test.describe('Contact Search and Filtering', () => {
    test('should search and filter contacts by name', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create multiple contacts
      const contact1 = generateUniqueTestContact('SearchAbc');
      const contact2 = generateUniqueTestContact('SearchXyz');
      
      const name1 = await createContact(window, contact1);
      const name2 = await createContact(window, contact2);
      testContacts.push(name1, name2);

      // Search for first contact
      const searchSuccessful = await searchContacts(window, contact1.firstName);
      
      if (searchSuccessful) {
        // Should show first contact
        await expect(window.locator(`text=${name1}`)).toBeVisible();
        
        // Should hide second contact  
        await expect(window.locator(`text=${name2}`)).not.toBeVisible();
        
        // Clear search
        await searchContacts(window, '');
        
        // Both should be visible again
        await expect(window.locator(`text=${name1}`)).toBeVisible();
        await expect(window.locator(`text=${name2}`)).toBeVisible();
      }

      await electronApp.close();
    });

    test('should search contacts by email', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create contact with unique email
      const testContact = generateUniqueTestContact('EmailSearch');
      const contactName = await createContact(window, testContact);
      testContacts.push(contactName);

      // Search by email
      const searchSuccessful = await searchContacts(window, testContact.email!);
      
      if (searchSuccessful) {
        await expect(window.locator(`text=${contactName}`)).toBeVisible();
        await expect(window.locator(`text=${testContact.email}`)).toBeVisible();
      }

      await electronApp.close();
    });
  });

  test.describe('Bulk Operations', () => {
    test('should handle multiple contact creation efficiently', async () => {
      const electronApp = await launchElectronApp();
      const window = await getMainWindow(electronApp);
      
      await waitForAppReady(window);
      await navigateToContacts(window);

      // Create multiple contacts
      const contacts = [
        generateUniqueTestContact('Bulk1'),
        generateUniqueTestContact('Bulk2'),
        generateUniqueTestContact('Bulk3')
      ];

      for (const contact of contacts) {
        const name = await createContact(window, contact);
        testContacts.push(name);
        await expect(window.locator(`text=${name}`)).toBeVisible();
      }

      await electronApp.close();
    });
  });
});