/**
 * Apple Contacts E2E Test Helpers
 *
 * Utility functions and patterns for Apple Contacts integration testing
 */

import { expect, Page, ElectronApplication } from '@playwright/test';
import { AppleContactsMockData } from '../../helpers/appleContactsMockData';
import { MacContactRecord } from '../../../src/electron/services/MacContactsBridge';

export interface AppleContactsTestContext {
  electronApp: ElectronApplication;
  page: Page;
  mockState: AppleContactsMockState;
}

export interface AppleContactsMockState {
  authorized: boolean;
  connected: boolean;
  contacts: MacContactRecord[];
  groups: Array<{ id: string; name: string; count: number }>;
  syncToken: string | null;
  syncInProgress: boolean;
  conflicts: any[];
  lastError: string | null;
}

/**
 * Initialize mock state for Apple Contacts testing
 */
export function createMockAppleContactsState(): AppleContactsMockState {
  return {
    authorized: false,
    connected: false,
    contacts: [],
    groups: [
      { id: 'work', name: 'Work', count: 0 },
      { id: 'personal', name: 'Personal', count: 0 },
      { id: 'family', name: 'Family', count: 0 },
    ],
    syncToken: null,
    syncInProgress: false,
    conflicts: [],
    lastError: null,
  };
}

/**
 * Set up Apple Contacts mock responses in the renderer process
 */
export async function setupAppleContactsMock(
  page: Page,
  mockState: AppleContactsMockState
): Promise<void> {
  await page.evaluate((state) => {
    // Store state for access in mock handlers
    (window as any).__APPLE_CONTACTS_MOCK_STATE__ = state;

    // Override electronAPI for testing
    window.electronAPI = {
      ...window.electronAPI,
      invoke: async (channel: string, ...args: any[]) => {
        const state = (window as any).__APPLE_CONTACTS_MOCK_STATE__;

        switch (channel) {
          // Permission and status handlers
          case 'contactsNative:getStatus':
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: state.authorized,
                connected: state.connected,
                error: state.lastError,
              },
            };

          case 'contactsNative:enable':
            state.authorized = true;
            state.connected = true;
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: true,
                connected: true,
              },
            };

          case 'contactsNative:disable':
            state.authorized = false;
            state.connected = false;
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: false,
                connected: false,
              },
            };

          // Import/export handlers
          case 'contactsNative:import':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [importParams] = args;
            const offset = importParams?.offset || 0;
            const limit = importParams?.limit || 50;
            const contacts = state.contacts.slice(offset, offset + limit);

            return {
              success: true,
              data: {
                contacts,
                total: state.contacts.length,
                hasMore: offset + limit < state.contacts.length,
              },
            };

          case 'contactsNative:export':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [contactsToExport] = args;
            return {
              success: true,
              data: {
                success: true,
                exported: contactsToExport.length,
                failed: 0,
                errors: [],
              },
            };

          case 'contactsNative:getGroups':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            return {
              success: true,
              data: state.groups,
            };

          case 'contactsNative:getChanges':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [sinceToken] = args;
            return {
              success: true,
              data: {
                contacts: sinceToken ? [] : state.contacts, // Return all if no token
                deletes: [],
                nextToken: 'mock_token_' + Date.now(),
              },
            };

          // CRUD operations
          case 'contactsNative:create':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [newContact] = args;
            const created = {
              ...newContact,
              id: 'mock_' + Date.now(),
            };
            state.contacts.push(created);
            return { success: true, data: created };

          case 'contactsNative:update':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [id, updates] = args;
            const contactIndex = state.contacts.findIndex((c) => c.id === id);
            if (contactIndex >= 0) {
              state.contacts[contactIndex] = {
                ...state.contacts[contactIndex],
                ...updates,
              };
              return { success: true, data: state.contacts[contactIndex] };
            }
            return { success: false, error: 'Contact not found' };

          case 'contactsNative:delete':
            if (!state.authorized) {
              return { success: false, error: 'Not authorized' };
            }
            const [deleteId] = args;
            const deleteIndex = state.contacts.findIndex(
              (c) => c.id === deleteId
            );
            if (deleteIndex >= 0) {
              state.contacts.splice(deleteIndex, 1);
              return { success: true, data: { success: true } };
            }
            return { success: false, error: 'Contact not found' };

          // Sync service handlers
          case 'sync:getStatus':
            return {
              success: true,
              data: {
                lastSyncTime: new Date(Date.now() - 3600000), // 1 hour ago
                syncInProgress: state.syncInProgress,
                totalContacts: state.contacts.length,
                syncedContacts: state.contacts.length,
                conflicts: state.conflicts.length,
                lastSyncToken: state.syncToken,
              },
            };

          case 'sync:performTwoWaySync':
            state.syncInProgress = true;
            // Simulate sync process
            setTimeout(() => {
              state.syncInProgress = false;
              state.syncToken = 'sync_' + Date.now();
            }, 1000);

            return {
              success: true,
              data: {
                imported: 5,
                exported: 3,
                updated: 2,
                conflicts: state.conflicts.length,
                errors: [],
                duration: 3000,
              },
            };

          case 'sync:getConflicts':
            return {
              success: true,
              data: state.conflicts,
            };

          case 'sync:resolveConflict':
            const [conflictId, resolution] = args;
            state.conflicts = state.conflicts.filter(
              (c) => c.id !== conflictId
            );
            return { success: true, data: undefined };

          // PersonalFlow contact operations (for testing integration)
          case 'contact:create':
            const [contactData] = args;
            return {
              success: true,
              data: {
                id: Date.now(),
                ...contactData,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
            };

          case 'contact:getAll':
            return {
              success: true,
              data: [], // Mock empty PersonalFlow contacts
            };

          case 'deduplication:check':
            const [checkData] = args;
            // Simple mock deduplication logic
            const duplicate = state.contacts.find(
              (c) =>
                c.first_name?.toLowerCase() ===
                  checkData.firstName?.toLowerCase() &&
                c.last_name?.toLowerCase() === checkData.lastName?.toLowerCase()
            );

            return {
              success: true,
              data: {
                hasDuplicates: !!duplicate,
                possibleDuplicates: duplicate
                  ? [
                      {
                        id: '1',
                        similarity: 0.95,
                        firstName: duplicate.first_name,
                        lastName: duplicate.last_name,
                      },
                    ]
                  : [],
                confidence: duplicate ? 0.95 : 0.1,
              },
            };

          default:
            console.warn(`Unhandled IPC channel in mock: ${channel}`);
            return { success: false, error: `Channel ${channel} not mocked` };
        }
      },
    };
  }, mockState);
}

/**
 * Update mock state during tests
 */
export async function updateMockState(
  page: Page,
  updates: Partial<AppleContactsMockState>
): Promise<void> {
  await page.evaluate((updates) => {
    const state = (window as any).__APPLE_CONTACTS_MOCK_STATE__;
    Object.assign(state, updates);
  }, updates);
}

/**
 * Simulate permission revocation
 */
export async function revokeAppleContactsPermission(page: Page): Promise<void> {
  await updateMockState(page, {
    authorized: false,
    connected: false,
    lastError: 'Permission revoked by user',
  });
}

/**
 * Add mock contacts to the Apple Contacts state
 */
export async function addMockAppleContacts(
  page: Page,
  contacts: MacContactRecord[]
): Promise<void> {
  await page.evaluate((newContacts) => {
    const state = (window as any).__APPLE_CONTACTS_MOCK_STATE__;
    state.contacts.push(...newContacts);
    // Update group counts
    state.groups.forEach((group) => {
      group.count = Math.floor(state.contacts.length / 3);
    });
  }, contacts);
}

/**
 * Create a sync conflict for testing
 */
export async function createSyncConflict(
  page: Page,
  conflict: {
    contactId: number;
    appleContactId: string;
    field: string;
    localValue: any;
    remoteValue: any;
  }
): Promise<void> {
  await page.evaluate((conflictData) => {
    const state = (window as any).__APPLE_CONTACTS_MOCK_STATE__;
    state.conflicts.push({
      id: 'conflict_' + Date.now(),
      ...conflictData,
      timestamp: new Date(),
      resolved: false,
    });
  }, conflict);
}

/**
 * Wait for Apple Contacts UI elements to appear
 */
export async function waitForAppleContactsUI(page: Page): Promise<void> {
  // Wait for main contacts interface
  await expect(
    page
      .locator('[data-testid="contacts-main"]')
      .or(page.locator('text=Contacts'))
  ).toBeVisible({ timeout: 10000 });
}

/**
 * Navigate to Apple Contacts integration
 */
export async function navigateToAppleContactsIntegration(
  page: Page
): Promise<void> {
  // First navigate to contacts
  await page.goto('/#/contacts');
  await waitForAppleContactsUI(page);

  // Look for Apple Contacts integration button
  const integrationButton = page
    .locator('[data-testid="apple-contacts-integration"]')
    .or(page.locator('button:has-text("Apple Contacts")'))
    .or(page.locator('text=Import from Apple Contacts'));

  await integrationButton.click();
}

/**
 * Verify permission status display
 */
export async function verifyPermissionStatus(
  page: Page,
  expectedStatus: 'authorized' | 'unauthorized' | 'error'
): Promise<void> {
  const statusIndicators = {
    authorized: ['Authorized', 'Connected', 'Permission Granted'],
    unauthorized: ['Not Authorized', 'Permission Denied', 'Unauthorized'],
    error: ['Service Error', 'Unable to connect', 'Error'],
  };

  const indicators = statusIndicators[expectedStatus];
  const statusElement = page.locator(
    indicators.map((text) => `text=${text}`).join(', ')
  );

  await expect(statusElement).toBeVisible({ timeout: 5000 });
}

/**
 * Start an import operation and wait for completion
 */
export async function startImportAndWaitForCompletion(
  page: Page,
  options: {
    expectSuccess?: boolean;
    timeout?: number;
  } = {}
): Promise<void> {
  const { expectSuccess = true, timeout = 15000 } = options;

  const importButton = page
    .locator('[data-testid="start-import"]')
    .or(page.locator('button:has-text("Start Import")'))
    .or(page.locator('button:has-text("Import")'));

  await importButton.click();

  if (expectSuccess) {
    await expect(
      page
        .locator('text=Import completed')
        .or(page.locator('text=contacts imported'))
    ).toBeVisible({ timeout });
  } else {
    await expect(
      page.locator('text=Import failed').or(page.locator('text=Error'))
    ).toBeVisible({ timeout });
  }
}

/**
 * Verify import results
 */
export async function verifyImportResults(
  page: Page,
  expected: {
    imported?: number;
    duplicates?: number;
    errors?: number;
  }
): Promise<void> {
  if (expected.imported !== undefined) {
    await expect(
      page
        .locator(`text=${expected.imported} imported`)
        .or(
          page.locator(
            `[data-testid="imported-count"]:has-text("${expected.imported}")`
          )
        )
    ).toBeVisible();
  }

  if (expected.duplicates !== undefined) {
    await expect(
      page
        .locator(`text=${expected.duplicates} duplicate`)
        .or(
          page.locator(
            `[data-testid="duplicates-count"]:has-text("${expected.duplicates}")`
          )
        )
    ).toBeVisible();
  }

  if (expected.errors !== undefined) {
    await expect(
      page
        .locator(`text=${expected.errors} error`)
        .or(
          page.locator(
            `[data-testid="errors-count"]:has-text("${expected.errors}")`
          )
        )
    ).toBeVisible();
  }
}

/**
 * Handle duplicate resolution dialog
 */
export async function resolveDuplicate(
  page: Page,
  action: 'keep-existing' | 'import-anyway' | 'merge'
): Promise<void> {
  // Wait for duplicate dialog
  await expect(
    page
      .locator('[data-testid="duplicate-detected"]')
      .or(page.locator('text=Duplicate detected'))
  ).toBeVisible({ timeout: 5000 });

  const actionButtons = {
    'keep-existing': ['Keep existing', 'Skip'],
    'import-anyway': ['Import anyway', 'Create new'],
    merge: ['Merge', 'Combine'],
  };

  const buttonTexts = actionButtons[action];
  const actionButton = page.locator(
    buttonTexts.map((text) => `button:has-text("${text}")`).join(', ')
  );

  await actionButton.click();
}

/**
 * Verify sync status and results
 */
export async function verifySyncResults(
  page: Page,
  expected: {
    imported?: number;
    exported?: number;
    updated?: number;
    conflicts?: number;
  }
): Promise<void> {
  // Wait for sync completion
  await expect(page.locator('text=Sync completed')).toBeVisible({
    timeout: 15000,
  });

  // Check individual metrics
  if (expected.imported !== undefined) {
    await expect(
      page.locator(`text=${expected.imported} imported`)
    ).toBeVisible();
  }

  if (expected.exported !== undefined) {
    await expect(
      page.locator(`text=${expected.exported} exported`)
    ).toBeVisible();
  }

  if (expected.updated !== undefined) {
    await expect(
      page.locator(`text=${expected.updated} updated`)
    ).toBeVisible();
  }

  if (expected.conflicts !== undefined) {
    await expect(
      page.locator(`text=${expected.conflicts} conflict`)
    ).toBeVisible();
  }
}

/**
 * Generate test data presets for common scenarios
 */
export const AppleContactsTestData = {
  // Small batch for basic testing
  smallBatch: () =>
    AppleContactsMockData.generateAppleContactsBatch({ count: 5 }),

  // Large batch for performance testing
  largeBatch: () => AppleContactsMockData.generateLargeContactsDataset(100),

  // Contacts with duplicates for deduplication testing
  withDuplicates: () =>
    AppleContactsMockData.generateAppleContactsBatch({
      count: 10,
      includeDuplicates: true,
    }),

  // Contacts with empty fields for edge case testing
  withEmptyFields: () =>
    AppleContactsMockData.generateAppleContactsBatch({
      count: 8,
      includeEmptyFields: true,
    }),

  // Invalid contacts for error testing
  withInvalidData: () =>
    AppleContactsMockData.generateAppleContactsBatch({
      count: 5,
      includeInvalidData: true,
    }),
};
