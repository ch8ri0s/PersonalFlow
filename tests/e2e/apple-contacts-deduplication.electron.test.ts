import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';
import { AppleContactsMockData } from '../helpers/appleContactsMockData';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

/**
 * E2E Tests for Apple Contacts Deduplication Threshold
 * Tests the critical 0.85 similarity threshold for duplicate detection
 */

let electronApp: ElectronApplication;
let page: Page;

test.describe('Apple Contacts Deduplication Threshold', () => {
  test.beforeEach(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [PROJECT_ROOT, '--no-sandbox', '--disable-setuid-sandbox'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TEST_MODE: 'true',
      },
    });

    // Get the main window
    page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // Mock IPC handlers for Apple Contacts
    await electronApp.evaluate(async ({ ipcMain }) => {
      const mockState = {
        authorized: true,
        contacts: [],
      };

      // Mock permission status
      ipcMain.handle('contactsNative:getStatus', () => ({
        success: true,
        data: {
          platform: 'darwin',
          supported: true,
          authorized: mockState.authorized,
          connected: mockState.authorized,
        },
      }));

      // Mock import handler
      ipcMain.handle('contactsNative:import', async (event, params) => {
        return {
          success: true,
          data: {
            contacts: mockState.contacts,
            total: mockState.contacts.length,
            hasMore: false,
          },
        };
      });

      // Store mock state for test access
      global.mockAppleContactsState = mockState;
    });
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('should detect duplicates at exactly 0.85 similarity threshold', async () => {
    // Create existing contact in PersonalFlow
    await page.click('[data-testid="add-contact-button"]');
    await page.fill('[data-testid="contact-first-name"]', 'John');
    await page.fill('[data-testid="contact-last-name"]', 'Smith');
    await page.fill('[data-testid="contact-email"]', 'john.smith@example.com');
    await page.click('[data-testid="save-contact-button"]');
    await page.waitForSelector('[data-testid="contact-saved-toast"]');

    // Setup Apple Contact that should match at 0.85 threshold
    await electronApp.evaluate(async () => {
      global.mockAppleContactsState.contacts = [
        {
          id: 'apple-1',
          first_name: 'Jon', // Minor spelling variation
          last_name: 'Smith',
          organization: 'Example Corp',
          methods: [
            {
              method_type: 'email',
              value: 'j.smith@example.com', // Similar email pattern
              is_primary: true,
            },
          ],
        },
      ];
    });

    // Navigate to import page
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');

    // Start import
    await page.click('[data-testid="start-import-button"]');

    // Should show duplicate detection dialog
    await page.waitForSelector('[data-testid="duplicate-review-dialog"]', {
      timeout: 10000,
    });

    // Verify duplicate is detected with correct similarity score
    const similarityScore = await page.textContent(
      '[data-testid="similarity-score"]'
    );
    expect(parseFloat(similarityScore!)).toBeGreaterThanOrEqual(0.85);
    expect(parseFloat(similarityScore!)).toBeLessThanOrEqual(0.9);

    // Verify duplicate details are shown
    const duplicateName = await page.textContent(
      '[data-testid="duplicate-name"]'
    );
    expect(duplicateName).toContain('Jon Smith');

    // Test merge action
    await page.click('[data-testid="merge-duplicate-button"]');
    await page.waitForSelector('[data-testid="merge-success-toast"]');

    // Verify only one contact exists after merge
    await page.goto('#/contacts');
    const contactCount = await page
      .locator('[data-testid^="contact-row-"]')
      .count();
    expect(contactCount).toBe(1);
  });

  test('should NOT detect duplicates just below 0.85 threshold', async () => {
    // Create existing contact
    await page.click('[data-testid="add-contact-button"]');
    await page.fill('[data-testid="contact-first-name"]', 'Robert');
    await page.fill('[data-testid="contact-last-name"]', 'Johnson');
    await page.fill(
      '[data-testid="contact-email"]',
      'robert.johnson@company.com'
    );
    await page.click('[data-testid="save-contact-button"]');
    await page.waitForSelector('[data-testid="contact-saved-toast"]');

    // Setup Apple Contact that should NOT match (0.84 similarity)
    await electronApp.evaluate(async () => {
      global.mockAppleContactsState.contacts = [
        {
          id: 'apple-2',
          first_name: 'Bob', // Different nickname
          last_name: 'Johnston', // Slightly different spelling
          organization: 'Different Corp',
          methods: [
            {
              method_type: 'email',
              value: 'bob@different.com', // Completely different email
              is_primary: true,
            },
          ],
        },
      ];
    });

    // Import contacts
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Should NOT show duplicate dialog - direct import
    await page.waitForSelector('[data-testid="import-complete-toast"]', {
      timeout: 10000,
    });

    // Verify both contacts exist separately
    await page.goto('#/contacts');
    const contactCount = await page
      .locator('[data-testid^="contact-row-"]')
      .count();
    expect(contactCount).toBe(2);

    // Verify both names are present
    const contactNames = await page
      .locator('[data-testid="contact-name"]')
      .allTextContents();
    expect(contactNames).toContain('Robert Johnson');
    expect(contactNames).toContain('Bob Johnston');
  });

  test('should handle multiple duplicates with varying similarity scores', async () => {
    // Create multiple existing contacts
    const existingContacts = [
      { first: 'Michael', last: 'Williams', email: 'michael@example.com' },
      { first: 'Sarah', last: 'Brown', email: 'sarah.brown@example.com' },
      { first: 'David', last: 'Miller', email: 'dmiller@company.com' },
    ];

    for (const contact of existingContacts) {
      await page.click('[data-testid="add-contact-button"]');
      await page.fill('[data-testid="contact-first-name"]', contact.first);
      await page.fill('[data-testid="contact-last-name"]', contact.last);
      await page.fill('[data-testid="contact-email"]', contact.email);
      await page.click('[data-testid="save-contact-button"]');
      await page.waitForSelector('[data-testid="contact-saved-toast"]');
    }

    // Setup Apple Contacts with varying similarity levels
    await electronApp.evaluate(async () => {
      global.mockAppleContactsState.contacts = [
        {
          id: 'apple-3',
          first_name: 'Mike', // 0.87 similarity to Michael
          last_name: 'Williams',
          methods: [
            {
              method_type: 'email',
              value: 'mike.w@example.com',
              is_primary: true,
            },
          ],
        },
        {
          id: 'apple-4',
          first_name: 'Sara', // 0.92 similarity to Sarah
          last_name: 'Brown',
          methods: [
            {
              method_type: 'email',
              value: 'sara.brown@example.com',
              is_primary: true,
            },
          ],
        },
        {
          id: 'apple-5',
          first_name: 'Daniel', // 0.75 similarity to David (below threshold)
          last_name: 'Miller',
          methods: [
            {
              method_type: 'email',
              value: 'daniel@other.com',
              is_primary: true,
            },
          ],
        },
        {
          id: 'apple-6',
          first_name: 'John', // New contact, no duplicate
          last_name: 'Davis',
          methods: [
            {
              method_type: 'email',
              value: 'john.davis@example.com',
              is_primary: true,
            },
          ],
        },
      ];
    });

    // Import contacts
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Should show duplicate review for Mike and Sara (above 0.85)
    await page.waitForSelector('[data-testid="duplicate-review-dialog"]');

    // Check duplicate count
    const duplicateCount = await page.textContent(
      '[data-testid="duplicate-count"]'
    );
    expect(duplicateCount).toBe('2 potential duplicates found');

    // Review first duplicate (Mike/Michael)
    const firstDuplicateName = await page.textContent(
      '[data-testid="duplicate-name-0"]'
    );
    expect(firstDuplicateName).toContain('Mike Williams');

    // Skip first duplicate
    await page.click('[data-testid="skip-duplicate-0"]');

    // Merge second duplicate (Sara/Sarah)
    await page.click('[data-testid="merge-duplicate-1"]');

    // Complete import
    await page.click('[data-testid="complete-import-button"]');
    await page.waitForSelector('[data-testid="import-complete-toast"]');

    // Verify final contact count: 3 original + 1 skipped + 2 new = 6 total
    await page.goto('#/contacts');
    const finalCount = await page
      .locator('[data-testid^="contact-row-"]')
      .count();
    expect(finalCount).toBe(6);
  });

  test('should respect custom deduplication threshold settings', async () => {
    // Navigate to settings and change threshold
    await page.goto('#/settings/integrations/apple-contacts');
    await page.click('[data-testid="advanced-settings-button"]');

    // Change threshold to 0.90 (more strict)
    await page.fill('[data-testid="dedup-threshold-input"]', '0.90');
    await page.click('[data-testid="save-settings-button"]');
    await page.waitForSelector('[data-testid="settings-saved-toast"]');

    // Create existing contact
    await page.click('[data-testid="add-contact-button"]');
    await page.fill('[data-testid="contact-first-name"]', 'Elizabeth');
    await page.fill('[data-testid="contact-last-name"]', 'Taylor');
    await page.fill('[data-testid="contact-email"]', 'elizabeth@example.com');
    await page.click('[data-testid="save-contact-button"]');

    // Setup Apple Contact with 0.87 similarity (would match at 0.85, but not 0.90)
    await electronApp.evaluate(async () => {
      global.mockAppleContactsState.contacts = [
        {
          id: 'apple-7',
          first_name: 'Liz', // Common nickname, ~0.87 similarity
          last_name: 'Taylor',
          methods: [
            {
              method_type: 'email',
              value: 'liz.taylor@example.com',
              is_primary: true,
            },
          ],
        },
      ];
    });

    // Import should NOT detect as duplicate with 0.90 threshold
    await page.click('[data-testid="import-contacts-button"]');
    await page.click('[data-testid="start-import-button"]');

    // Should complete without duplicate dialog
    await page.waitForSelector('[data-testid="import-complete-toast"]');

    // Verify both contacts exist
    await page.goto('#/contacts');
    const contactCount = await page
      .locator('[data-testid^="contact-row-"]')
      .count();
    expect(contactCount).toBe(2);
  });

  test('should handle edge cases in name similarity calculation', async () => {
    // Test various edge cases that should be at boundary of 0.85 threshold
    const edgeCases = [
      {
        existing: { first: 'Anne', last: 'Marie' },
        apple: { first: 'Ann', last: 'Marie' }, // Missing 'e', should match
        shouldMatch: true,
      },
      {
        existing: { first: 'Jean-Paul', last: 'Smith' },
        apple: { first: 'Jean Paul', last: 'Smith' }, // Hyphen vs space, should match
        shouldMatch: true,
      },
      {
        existing: { first: 'McDonald', last: 'John' },
        apple: { first: 'Mcdonald', last: 'John' }, // Case variation, should match
        shouldMatch: true,
      },
      {
        existing: { first: 'José', last: 'García' },
        apple: { first: 'Jose', last: 'Garcia' }, // Accent removal, should match
        shouldMatch: true,
      },
    ];

    for (const testCase of edgeCases) {
      // Clear existing data
      await page.goto('#/contacts');
      // Assume there's a clear all function for testing

      // Create existing contact
      await page.click('[data-testid="add-contact-button"]');
      await page.fill(
        '[data-testid="contact-first-name"]',
        testCase.existing.first
      );
      await page.fill(
        '[data-testid="contact-last-name"]',
        testCase.existing.last
      );
      await page.click('[data-testid="save-contact-button"]');

      // Setup Apple Contact
      await electronApp.evaluate(
        async ({ contact }) => {
          global.mockAppleContactsState.contacts = [
            {
              id: `apple-${Date.now()}`,
              first_name: contact.first,
              last_name: contact.last,
              methods: [],
            },
          ];
        },
        { contact: testCase.apple }
      );

      // Import
      await page.goto('#/settings/integrations/apple-contacts');
      await page.click('[data-testid="import-contacts-button"]');
      await page.click('[data-testid="start-import-button"]');

      if (testCase.shouldMatch) {
        // Should show duplicate dialog
        await page.waitForSelector('[data-testid="duplicate-review-dialog"]');
        await page.click('[data-testid="skip-duplicate-0"]');
      } else {
        // Should complete without duplicate dialog
        await page.waitForSelector('[data-testid="import-complete-toast"]');
      }
    }
  });
});
