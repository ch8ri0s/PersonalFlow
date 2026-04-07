import { test, expect, chromium } from '@playwright/test';

/**
 * Comprehensive E2E tests for Contact CRUD operations in PersonalFlow CRM
 * Uses browser context to connect to running dev server
 */

let testContacts: string[] = [];

// Helper function to connect to dev server
async function connectToApp() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Connect to dev server
  await page.goto('http://localhost:3003');

  // Wait for app to load
  await page.waitForSelector('[data-testid="sidebar"], #root', {
    timeout: 15000,
  });

  return { browser, page };
}

// Helper function to navigate to contacts
async function navigateToContacts(page: any) {
  await page.goto('http://localhost:3003/contacts');
  await page.waitForSelector(
    'h1:has-text("Contacts"), [data-testid="contacts-header"]',
    { timeout: 10000 }
  );
}

// Generate unique test contact
function generateUniqueTestContact(prefix: string = 'Test') {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000);

  return {
    firstName: `${prefix}${timestamp}`,
    lastName: `User${random}`,
    email: `${prefix.toLowerCase()}${timestamp}.user${random}@example.com`,
    organization: `${prefix} Corp ${random}`,
  };
}

test.describe('PersonalFlow CRM - Contact CRUD Operations', () => {
  test.afterEach(async () => {
    console.log('Test contacts created:', testContacts);
    testContacts = [];
  });

  test.describe('Contact Creation', () => {
    test('should create a new contact with all required fields', async () => {
      const { browser, page } = await connectToApp();

      try {
        await navigateToContacts(page);

        // Create a unique test contact
        const testContact = generateUniqueTestContact('CrudTest');

        // Click Add Contact button
        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

        // Fill the form
        await page.fill('#firstName', testContact.firstName);
        await page.fill('#lastName', testContact.lastName);

        if (testContact.email) {
          await page.fill('#email', testContact.email);
          // Add email to the list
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
        await page.click('[role="dialog"] button[type="submit"]');

        // Wait for modal to close
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        // Verify contact appears in the list
        const contactName = `${testContact.firstName} ${testContact.lastName}`;
        testContacts.push(contactName);

        await expect(page.locator(`text=${contactName}`)).toBeVisible();
        if (testContact.email) {
          await expect(page.locator(`text=${testContact.email}`)).toBeVisible();
        }
      } finally {
        await browser.close();
      }
    });

    test('should create contact with minimal information', async () => {
      const { browser, page } = await connectToApp();

      try {
        await navigateToContacts(page);

        // Create contact with minimal info
        const minimalContact = {
          firstName: `Minimal${Date.now()}`,
          lastName: `Test${Math.floor(Math.random() * 1000)}`,
        };

        // Click Add Contact and fill minimal form
        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

        await page.fill('#firstName', minimalContact.firstName);
        await page.fill('#lastName', minimalContact.lastName);

        // Submit
        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        // Verify
        const contactName = `${minimalContact.firstName} ${minimalContact.lastName}`;
        testContacts.push(contactName);
        await expect(page.locator(`text=${contactName}`)).toBeVisible();
      } finally {
        await browser.close();
      }
    });
  });

  test.describe('Contact Modification', () => {
    test('should edit contact information', async () => {
      const { browser, page } = await connectToApp();

      try {
        await navigateToContacts(page);

        // First create a contact to edit
        const originalContact = generateUniqueTestContact('EditTest');

        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

        await page.fill('#firstName', originalContact.firstName);
        await page.fill('#lastName', originalContact.lastName);

        if (originalContact.email) {
          await page.fill('#email', originalContact.email);
          await page.click('button:has-text("Add")');
        }

        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        const originalName = `${originalContact.firstName} ${originalContact.lastName}`;

        // Now edit the contact
        const contactRow = page
          .locator('tr')
          .filter({ has: page.locator(`text=${originalName}`) });
        await contactRow
          .locator('button:has-text("Edit"), [title*="edit"]')
          .first()
          .click();

        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

        // Update the last name
        const newLastName = `Updated${Math.floor(Math.random() * 1000)}`;
        await page.fill('#lastName', newLastName);

        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        // Verify the update
        const newName = `${originalContact.firstName} ${newLastName}`;
        testContacts.push(newName);
        await expect(page.locator(`text=${newName}`)).toBeVisible();
      } finally {
        await browser.close();
      }
    });
  });

  test.describe('Contact Deletion', () => {
    test('should delete contact and confirm removal', async () => {
      const { browser, page } = await connectToApp();

      try {
        await navigateToContacts(page);

        // Create a contact to delete
        const testContact = generateUniqueTestContact('DeleteTest');

        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

        await page.fill('#firstName', testContact.firstName);
        await page.fill('#lastName', testContact.lastName);

        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        const contactName = `${testContact.firstName} ${testContact.lastName}`;

        // Delete the contact
        const contactRow = page
          .locator('tr')
          .filter({ has: page.locator(`text=${contactName}`) });
        await contactRow
          .locator('button:has-text("Delete"), [title*="delete"]')
          .first()
          .click();

        // Confirm deletion if there's a confirmation dialog
        try {
          await page.waitForSelector('[role="dialog"]', { timeout: 3000 });
          await page.click(
            'button:has-text("Delete"), button:has-text("Confirm")'
          );
          await page.waitForSelector('[role="dialog"]', {
            state: 'hidden',
            timeout: 5000,
          });
        } catch (error) {
          // No confirmation dialog, deletion was immediate
        }

        // Verify contact is removed
        await expect(page.locator(`text=${contactName}`)).not.toBeVisible();
      } finally {
        await browser.close();
      }
    });
  });

  test.describe('Contact Search', () => {
    test('should search contacts by name', async () => {
      const { browser, page } = await connectToApp();

      try {
        await navigateToContacts(page);

        // Create two contacts
        const contact1 = generateUniqueTestContact('SearchAbc');
        const contact2 = generateUniqueTestContact('SearchXyz');

        // Create first contact
        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
        await page.fill('#firstName', contact1.firstName);
        await page.fill('#lastName', contact1.lastName);
        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        // Create second contact
        await page.click('button:has-text("Add Contact")');
        await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
        await page.fill('#firstName', contact2.firstName);
        await page.fill('#lastName', contact2.lastName);
        await page.click('[role="dialog"] button[type="submit"]');
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 5000,
        });

        const name1 = `${contact1.firstName} ${contact1.lastName}`;
        const name2 = `${contact2.firstName} ${contact2.lastName}`;
        testContacts.push(name1, name2);

        // Search for first contact
        const searchInput = page.locator(
          'input[type="search"], input[placeholder*="search"]'
        );
        if ((await searchInput.count()) > 0) {
          await searchInput.fill(contact1.firstName);
          await page.waitForTimeout(1000); // Wait for search to filter

          // Should show first contact
          await expect(page.locator(`text=${name1}`)).toBeVisible();

          // Should hide second contact
          await expect(page.locator(`text=${name2}`)).not.toBeVisible();

          // Clear search
          await searchInput.fill('');
          await page.waitForTimeout(1000);

          // Both should be visible again
          await expect(page.locator(`text=${name1}`)).toBeVisible();
          await expect(page.locator(`text=${name2}`)).toBeVisible();
        }
      } finally {
        await browser.close();
      }
    });
  });
});
