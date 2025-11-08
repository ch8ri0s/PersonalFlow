/**
 * Apple Contacts Import and Deduplication E2E Tests
 *
 * Tests the complete import flow including bulk import, deduplication,
 * throttling, and error handling for large datasets.
 */

import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AppleContactsMockData,
  AppleContactsTestPresets,
} from '../helpers/appleContactsMockData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test.describe('Apple Contacts Import Flow', () => {
  let electronApp: any;
  let mainWindow: any;
  let mockContacts: any[] = [];

  test.beforeEach(async () => {
    // Generate test data
    mockContacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 25,
      includeEmptyFields: true,
      includeDuplicates: true,
    });

    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
        MOCK_APPLE_CONTACTS: 'true',
        DISABLE_AI_SERVICES: 'false', // Enable deduplication services
      },
      timeout: 60000,
    });

    // Get main window
    await electronApp.waitForEvent('window', { timeout: 30000 });
    const windows = electronApp.windows();
    mainWindow = windows.find((w) => !w.url().includes('devtools://'));

    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.waitForTimeout(3000); // Allow services to initialize
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('should import small batch of contacts successfully', async () => {
    // Mock authorized state and import responses
    await mainWindow.evaluate((testContacts) => {
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            return {
              success: true,
              data: {
                contacts: testContacts.slice(0, 10), // Return first 10 contacts
                total: testContacts.length,
                hasMore: testContacts.length > 10,
              },
            };
          }
          if (channel === 'entity:create') {
            // Mock successful contact creation
            const [contactData] = args;
            return {
              success: true,
              data: { id: Date.now(), ...contactData, created_at: new Date() },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, mockContacts);

    await mainWindow.goto('/#/contacts');

    // Start import process
    const importButton = mainWindow
      .locator('[data-testid="import-apple-contacts"]')
      .or(mainWindow.locator('button:has-text("Import from Apple Contacts")'));

    await importButton.click();

    // Should show import dialog
    await expect(
      mainWindow
        .locator('[data-testid="import-dialog"]')
        .or(mainWindow.locator('text=Import from Apple Contacts'))
    ).toBeVisible({ timeout: 5000 });

    // Configure import settings
    const startImportButton = mainWindow
      .locator('[data-testid="start-import"]')
      .or(mainWindow.locator('button:has-text("Start Import")'));

    await startImportButton.click();

    // Should show progress indicator
    await expect(
      mainWindow
        .locator('[data-testid="import-progress"]')
        .or(mainWindow.locator('text=Importing'))
    ).toBeVisible({ timeout: 2000 });

    // Should complete and show results
    await expect(
      mainWindow
        .locator('text=Import completed')
        .or(mainWindow.locator('text=contacts imported'))
    ).toBeVisible({ timeout: 10000 });

    // Should show import summary
    await expect(
      mainWindow
        .locator('text=10')
        .or(mainWindow.locator('[data-testid="imported-count"]'))
    ).toBeVisible();
  });

  test('should handle large dataset import with throttling', async () => {
    const largeDataset = AppleContactsTestPresets.largeDataset(150);

    await mainWindow.evaluate((testContacts) => {
      let currentOffset = 0;
      const batchSize = 50;

      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            const [params] = args;
            const offset = params?.offset || 0;
            const limit = params?.limit || batchSize;

            const batch = testContacts.slice(offset, offset + limit);
            const hasMore = offset + limit < testContacts.length;

            // Simulate processing delay
            await new Promise((resolve) => setTimeout(resolve, 100));

            return {
              success: true,
              data: {
                contacts: batch,
                total: testContacts.length,
                hasMore,
              },
            };
          }
          if (channel === 'entity:create') {
            const [contactData] = args;
            return {
              success: true,
              data: { id: Date.now() + Math.random(), ...contactData },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, largeDataset);

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow
      .locator('button:has-text("Import from Apple Contacts")')
      .or(mainWindow.locator('[data-testid="import-apple-contacts"]'));

    await importButton.click();

    // Configure for large import
    const batchSizeInput = mainWindow.locator('[data-testid="batch-size"]');
    if (await batchSizeInput.isVisible()) {
      await batchSizeInput.fill('50');
    }

    const throttleInput = mainWindow.locator('[data-testid="throttle-ms"]');
    if (await throttleInput.isVisible()) {
      await throttleInput.fill('500'); // 500ms between batches
    }

    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should show batch progress
    await expect(
      mainWindow
        .locator('[data-testid="batch-progress"]')
        .or(mainWindow.locator('text=Batch'))
    ).toBeVisible({ timeout: 5000 });

    // Should show progress bar or counter
    const progressIndicator = mainWindow
      .locator('[data-testid="progress-bar"]')
      .or(mainWindow.locator('[data-testid="progress-count"]'));

    await expect(progressIndicator).toBeVisible();

    // Wait for completion (should take time due to throttling)
    await expect(mainWindow.locator('text=Import completed')).toBeVisible({
      timeout: 30000,
    });

    // Should show final count
    await expect(
      mainWindow
        .locator('text=150')
        .or(mainWindow.locator('[data-testid="final-import-count"]'))
    ).toBeVisible();
  });

  test('should detect and handle duplicates during import', async () => {
    const duplicateContacts = AppleContactsTestPresets.duplicateContacts();

    await mainWindow.evaluate((testContacts) => {
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            return {
              success: true,
              data: {
                contacts: testContacts,
                total: testContacts.length,
                hasMore: false,
              },
            };
          }
          if (channel === 'deduplication:check') {
            const [contactData] = args;
            // Simulate duplicate detection for second contact
            const isDuplicate =
              contactData.firstName?.toLowerCase() ===
              testContacts[0].first_name?.toLowerCase();

            return {
              success: true,
              data: {
                hasDuplicates: isDuplicate,
                possibleDuplicates: isDuplicate
                  ? [
                      {
                        id: '1',
                        similarity: 0.92,
                        firstName: testContacts[0].first_name,
                        lastName: testContacts[0].last_name,
                      },
                    ]
                  : [],
                confidence: isDuplicate ? 0.92 : 0.1,
              },
            };
          }
          if (channel === 'entity:create') {
            const [contactData] = args;
            return {
              success: true,
              data: { id: Date.now(), ...contactData },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, duplicateContacts);

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow.locator(
      'button:has-text("Import from Apple Contacts")'
    );
    await importButton.click();

    // Enable deduplication
    const deduplicationCheckbox = mainWindow
      .locator('[data-testid="enable-deduplication"]')
      .or(
        mainWindow.locator(
          'input[type="checkbox"]:near(text="Check for duplicates")'
        )
      );

    if (await deduplicationCheckbox.isVisible()) {
      await deduplicationCheckbox.check();
    }

    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should detect duplicate and show merge dialog
    await expect(
      mainWindow
        .locator('[data-testid="duplicate-detected"]')
        .or(mainWindow.locator('text=Duplicate detected'))
    ).toBeVisible({ timeout: 10000 });

    // Should show similarity score
    await expect(
      mainWindow
        .locator('text=92%')
        .or(mainWindow.locator('[data-testid="similarity-score"]'))
    ).toBeVisible();

    // Should offer merge options
    const mergeOptions = mainWindow
      .locator('[data-testid="merge-options"]')
      .or(mainWindow.locator('text=Keep existing'))
      .or(mainWindow.locator('text=Import anyway'));

    await expect(mergeOptions).toBeVisible();

    // Choose to skip duplicate
    await mainWindow.locator('button:has-text("Keep existing")').click();

    // Should continue with import
    await expect(mainWindow.locator('text=Import completed')).toBeVisible({
      timeout: 10000,
    });

    // Should show deduplication statistics
    await expect(
      mainWindow
        .locator('text=1 duplicate skipped')
        .or(mainWindow.locator('[data-testid="duplicates-skipped"]'))
    ).toBeVisible();
  });

  test('should handle import errors gracefully', async () => {
    await mainWindow.evaluate(() => {
      let callCount = 0;

      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            callCount++;
            if (callCount === 1) {
              // First batch succeeds
              return {
                success: true,
                data: {
                  contacts: [
                    { id: 'contact_1', first_name: 'John', last_name: 'Doe' },
                  ],
                  total: 10,
                  hasMore: true,
                },
              };
            } else {
              // Second batch fails
              return {
                success: false,
                error: 'ContactsHelper crashed',
              };
            }
          }
          if (channel === 'entity:create') {
            const [contactData] = args;
            return {
              success: true,
              data: { id: Date.now(), ...contactData },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow.locator(
      'button:has-text("Import from Apple Contacts")'
    );
    await importButton.click();
    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should show partial success
    await expect(
      mainWindow
        .locator('text=Import partially completed')
        .or(mainWindow.locator('text=Some contacts failed to import'))
    ).toBeVisible({ timeout: 10000 });

    // Should show error details
    await expect(
      mainWindow
        .locator('text=ContactsHelper crashed')
        .or(mainWindow.locator('[data-testid="import-error"]'))
    ).toBeVisible();

    // Should offer retry option
    await expect(
      mainWindow
        .locator('button:has-text("Retry")')
        .or(mainWindow.locator('[data-testid="retry-import"]'))
    ).toBeVisible();

    // Should show what was imported successfully
    await expect(mainWindow.locator('text=1 contact imported')).toBeVisible();
  });

  test('should handle permission revocation during import', async () => {
    await mainWindow.evaluate(() => {
      let authorized = true;
      let importAttempted = false;

      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized,
                connected: authorized,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            if (!importAttempted) {
              importAttempted = true;
              // Simulate permission revocation during import
              authorized = false;
              return {
                success: false,
                error: 'Permission denied',
              };
            }
          }
          return { success: false, error: 'Not authorized' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow.locator(
      'button:has-text("Import from Apple Contacts")'
    );
    await importButton.click();
    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should detect permission loss and show appropriate error
    await expect(
      mainWindow
        .locator('text=Permission denied')
        .or(mainWindow.locator('text=Access to Apple Contacts was revoked'))
    ).toBeVisible({ timeout: 10000 });

    // Should offer to re-request permission
    await expect(
      mainWindow
        .locator('button:has-text("Request Permission Again")')
        .or(mainWindow.locator('[data-testid="reauthorize-button"]'))
    ).toBeVisible();
  });

  test('should allow import configuration and filtering', async () => {
    const testContacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 20,
    });

    await mainWindow.evaluate((contacts) => {
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:getGroups') {
            return {
              success: true,
              data: [
                { id: 'work', name: 'Work', count: 10 },
                { id: 'personal', name: 'Personal', count: 15 },
              ],
            };
          }
          if (channel === 'contactsNative:import') {
            const [params] = args;
            let filteredContacts = contacts;

            // Apply group filter if specified
            if (params?.groupId) {
              filteredContacts = contacts.slice(0, 10); // Simulate work group
            }

            return {
              success: true,
              data: {
                contacts: filteredContacts,
                total: filteredContacts.length,
                hasMore: false,
              },
            };
          }
          if (channel === 'entity:create') {
            const [contactData] = args;
            return {
              success: true,
              data: { id: Date.now(), ...contactData },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, testContacts);

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow.locator(
      'button:has-text("Import from Apple Contacts")'
    );
    await importButton.click();

    // Should show import configuration options
    await expect(
      mainWindow
        .locator('[data-testid="import-config"]')
        .or(mainWindow.locator('text=Import Options'))
    ).toBeVisible();

    // Should show group selection
    const groupSelector = mainWindow
      .locator('[data-testid="group-selector"]')
      .or(mainWindow.locator('select:near(text="Group")'));

    if (await groupSelector.isVisible()) {
      await groupSelector.selectOption('work');
    }

    // Should show field filtering options
    const fieldFilters = mainWindow
      .locator('[data-testid="field-filters"]')
      .or(mainWindow.locator('text=Include only'));

    if (await fieldFilters.isVisible()) {
      // Select only email contacts
      await mainWindow
        .locator('input[type="checkbox"]:near(text="Email")')
        .check();
    }

    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should import filtered contacts
    await expect(mainWindow.locator('text=Import completed')).toBeVisible({
      timeout: 10000,
    });

    // Should show filtered import count (less than total)
    await expect(
      mainWindow
        .locator('text=10')
        .or(mainWindow.locator('[data-testid="filtered-import-count"]'))
    ).toBeVisible();
  });

  test('should show detailed import progress for large datasets', async () => {
    const largeDataset = AppleContactsTestPresets.largeDataset(200);

    await mainWindow.evaluate((testContacts) => {
      let processedCount = 0;
      const batchSize = 25;

      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };
          }
          if (channel === 'contactsNative:import') {
            const [params] = args;
            const offset = params?.offset || 0;
            const limit = params?.limit || batchSize;

            const batch = testContacts.slice(offset, offset + limit);
            const hasMore = offset + limit < testContacts.length;

            // Simulate realistic processing time
            await new Promise((resolve) => setTimeout(resolve, 200));

            return {
              success: true,
              data: {
                contacts: batch,
                total: testContacts.length,
                hasMore,
              },
            };
          }
          if (channel === 'entity:create') {
            processedCount++;
            const [contactData] = args;
            return {
              success: true,
              data: { id: processedCount, ...contactData },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, largeDataset);

    await mainWindow.goto('/#/contacts');

    const importButton = mainWindow.locator(
      'button:has-text("Import from Apple Contacts")'
    );
    await importButton.click();
    await mainWindow.locator('button:has-text("Start Import")').click();

    // Should show detailed progress indicators
    await expect(
      mainWindow
        .locator('[data-testid="progress-bar"]')
        .or(mainWindow.locator('progress'))
    ).toBeVisible({ timeout: 5000 });

    // Should show current/total counts
    await expect(
      mainWindow
        .locator('text=/\\d+\\/\\d+/')
        .or(mainWindow.locator('[data-testid="progress-count"]'))
    ).toBeVisible();

    // Should show estimated time remaining
    const timeEstimate = mainWindow
      .locator('[data-testid="time-remaining"]')
      .or(mainWindow.locator('text=remaining'));

    if (await timeEstimate.isVisible()) {
      await expect(timeEstimate).toBeVisible();
    }

    // Should allow cancellation
    const cancelButton = mainWindow
      .locator('button:has-text("Cancel")')
      .or(mainWindow.locator('[data-testid="cancel-import"]'));

    await expect(cancelButton).toBeVisible();

    // Wait for completion
    await expect(mainWindow.locator('text=Import completed')).toBeVisible({
      timeout: 30000,
    });

    // Should show final statistics
    await expect(
      mainWindow.locator('text=200 contacts imported')
    ).toBeVisible();
  });
});
