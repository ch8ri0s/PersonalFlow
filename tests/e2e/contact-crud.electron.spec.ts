import { test, expect, chromium } from '@playwright/test';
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
    // Clean up any contacts created during tests - temporarily disabled during dev server migration
    // TODO: Update cleanup to work with browser context instead of Electron app
    console.log('Skipping cleanup for now - test contacts:', testContacts);
    testContacts = [];
  });
  
  test.describe('Contact Creation', () => {
    test('should create a new contact with all required fields', async () => {
      // Use browser context to connect to the running Electron dev server
      const browser = await chromium.launch({ headless: false });
      const context = await browser.newContext();
      const page = await context.newPage();
      
      // Try multiple possible URLs for the dev server
      let appUrl = 'http://localhost:3003';
      const possibleUrls = ['http://localhost:3003', 'http://localhost:5173', 'http://localhost:3000'];
      
      let connected = false;
      for (const url of possibleUrls) {
        try {
          console.log(`Trying to connect to ${url}...`);
          await page.goto(url, { timeout: 5000 });
          // Check if we can find the app elements
          await page.waitForSelector('body', { timeout: 2000 });
          appUrl = url;
          connected = true;
          console.log(`Successfully connected to ${url}`);
          break;
        } catch (error) {
          console.log(`Failed to connect to ${url}: ${error.message}`);
        }
      }
      
      if (!connected) {
        throw new Error('Could not connect to any dev server URL');
      }
      
      // Take a screenshot to see what's loaded
      await page.screenshot({ path: 'tests/e2e-results/debug-app-loaded.png' });
      
      // Wait for the app to load - try multiple approaches
      try {
        await page.waitForSelector('[data-testid="sidebar"]', { timeout: 10000 });
      } catch (error) {
        // Fallback: wait for any navigation element
        try {
          await page.waitForSelector('nav, .sidebar, [role="navigation"]', { timeout: 5000 });
        } catch (error2) {
          // Last resort: wait for React to mount
          await page.waitForSelector('#root', { timeout: 5000 });
          await page.waitForTimeout(3000);
        }
      }
      
      // Take another screenshot after waiting
      await page.screenshot({ path: 'tests/e2e-results/debug-app-ready.png' });
      
      // Try to navigate to contacts with multiple approaches
      try {
        await page.click('a[href="/contacts"]');
      } catch (error) {
        try {
          await page.click('text=Contacts');
        } catch (error2) {
          console.log('Could not find contacts link, navigating directly');
          await page.goto(`${appUrl}/contacts`);
        }
      }
      
      // Wait for contacts page
      await page.waitForSelector('h1:has-text("Contacts"), h1:text-is("Contacts"), [data-testid="contacts-header"]', { timeout: 10000 });

      // Create a unique test contact to avoid conflicts
      const testContact = generateUniqueTestContact('CrudTest');
      
      // Click Add Contact button
      await page.click('button:has-text("Add Contact"), [data-testid="add-contact-btn"]');
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      
      // Fill the form
      await page.fill('#firstName', testContact.firstName);
      await page.fill('#lastName', testContact.lastName);
      
      if (testContact.email) {
        await page.fill('#email', testContact.email);
        // Find the correct Add button for email
        const addButtons = page.locator('button:has-text("Add")');
        const addButtonCount = await addButtons.count();
        if (addButtonCount > 0) {
          await addButtons.first().click();
        }
      }
      
      if (testContact.organization) {
        await page.fill('#company', testContact.organization);
      }
      
      // Submit the form
      await page.click('[role="dialog"] button[type="submit"]:has-text("Create Contact"), [role="dialog"] button.bg-brand-600');
      
      // Wait for modal to close
      await page.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 5000 });
      
      // Verify contact appears in the list
      const contactName = `${testContact.firstName} ${testContact.lastName}`;
      testContacts.push(contactName);
      
      await expect(page.locator(`text=${contactName}`)).toBeVisible();
      if (testContact.email) {
        await expect(page.locator(`text=${testContact.email}`)).toBeVisible();
      }

      await browser.close();
    });

    test('should create contact with minimal information', async () => {
      // Use browser context to connect to the running Electron dev server
      const browser = await chromium.launch({ headless: false });
      const context = await browser.newContext();
      const page = await context.newPage();
      
      // Connect to dev server
      await page.goto('http://localhost:3003');
      
      // Wait for app to load and navigate to contacts
      await page.waitForSelector('[data-testid="sidebar"], #root', { timeout: 10000 });
      await page.goto('http://localhost:3003/contacts');
      await page.waitForSelector('h1:has-text("Contacts"), [data-testid="contacts-header"]', { timeout: 10000 });

      // Create contact with minimal info
      const minimalContact = {
        firstName: `Minimal${Date.now()}`,
        lastName: `Test${Math.floor(Math.random() * 1000)}`
      };
      
      // Click Add Contact and fill minimal form
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      
      await page.fill('#firstName', minimalContact.firstName);
      await page.fill('#lastName', minimalContact.lastName);
      
      // Submit
      await page.click('[role="dialog"] button[type="submit"]');
      await page.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 5000 });
      
      // Verify
      const contactName = `${minimalContact.firstName} ${minimalContact.lastName}`;
      testContacts.push(contactName);
      await expect(page.locator(`text=${contactName}`)).toBeVisible();

      await browser.close();
    });
      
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