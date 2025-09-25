/**
 * Apple Contacts Two-Way Sync E2E Tests
 *
 * Tests the complete two-way synchronization flow including:
 * - Import from Apple → Modify in PersonalFlow → Export back
 * - Change detection and delta sync
 * - Conflict resolution scenarios
 * - Real-time sync monitoring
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

test.describe('Apple Contacts Two-Way Sync', () => {
  let electronApp: any;
  let mainWindow: any;
  let syncState: any = {};

  test.beforeEach(async () => {
    // Initialize sync state
    syncState = {
      personalFlowContacts: [],
      appleContacts: [],
      syncMappings: new Map(),
      lastSyncToken: null,
      conflicts: [],
    };

    electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
        MOCK_APPLE_CONTACTS: 'true',
        ENABLE_SYNC_SERVICE: 'true',
      },
      timeout: 60000,
    });

    await electronApp.waitForEvent('window', { timeout: 30000 });
    const windows = electronApp.windows();
    mainWindow = windows.find((w) => !w.url().includes('devtools://'));

    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.waitForTimeout(3000);
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('should perform complete two-way sync cycle', async () => {
    // Set up initial state with some existing contacts
    const existingContacts = AppleContactsMockData.generateAppleContactsBatch({
      count: 5,
    });
    const personalFlowContacts = [
      {
        id: 1,
        first_name: 'Local',
        last_name: 'Contact',
        email: 'local@example.com',
      },
      {
        id: 2,
        first_name: 'Updated',
        last_name: 'Contact',
        email: 'updated@example.com',
        company: 'New Company',
      },
    ];

    await mainWindow.evaluate(
      (data) => {
        const { existingContacts, personalFlowContacts } = data;
        let syncMappings = new Map();
        let nextId = 100;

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
            if (channel === 'sync:getStatus') {
              return {
                success: true,
                data: {
                  lastSyncTime: new Date(Date.now() - 3600000), // 1 hour ago
                  syncInProgress: false,
                  totalContacts:
                    existingContacts.length + personalFlowContacts.length,
                  syncedContacts: existingContacts.length,
                  conflicts: 0,
                },
              };
            }
            if (channel === 'sync:performTwoWaySync') {
              // Simulate two-way sync process
              return {
                success: true,
                data: {
                  imported: 2, // New Apple contacts
                  exported: 1, // New PersonalFlow contacts
                  updated: 1, // Updated existing contacts
                  conflicts: 1, // One conflict detected
                  errors: [],
                  duration: 5000,
                },
              };
            }
            if (channel === 'contactsNative:getChanges') {
              const [sinceToken] = args;
              // Simulate changes since last sync
              return {
                success: true,
                data: {
                  contacts: existingContacts.slice(0, 2), // 2 changed contacts
                  deletes: ['deleted_contact_1'],
                  nextToken: 'sync_token_' + Date.now(),
                },
              };
            }
            if (channel === 'entity:getByType') {
              return {
                success: true,
                data: personalFlowContacts,
              };
            }
            if (channel === 'sync:getConflicts') {
              return {
                success: true,
                data: [
                  {
                    id: 'conflict_1',
                    contactId: 2,
                    appleContactId: 'apple_contact_2',
                    field: 'company',
                    localValue: 'New Company',
                    remoteValue: 'Old Company',
                    timestamp: new Date(),
                    resolved: false,
                  },
                ],
              };
            }
            return { success: false, error: 'Not implemented in test' };
          },
        };
      },
      { existingContacts, personalFlowContacts }
    );

    await mainWindow.goto('/#/contacts');

    // Navigate to sync settings
    const syncButton = mainWindow
      .locator('[data-testid="sync-apple-contacts"]')
      .or(mainWindow.locator('button:has-text("Sync with Apple Contacts")'));

    await syncButton.click();

    // Should show sync status
    await expect(
      mainWindow
        .locator('[data-testid="sync-status"]')
        .or(mainWindow.locator('text=Last sync'))
    ).toBeVisible({ timeout: 5000 });

    // Start two-way sync
    const startSyncButton = mainWindow
      .locator('[data-testid="start-two-way-sync"]')
      .or(mainWindow.locator('button:has-text("Start Sync")'));

    await startSyncButton.click();

    // Should show sync progress
    await expect(
      mainWindow
        .locator('[data-testid="sync-progress"]')
        .or(mainWindow.locator('text=Synchronizing'))
    ).toBeVisible({ timeout: 2000 });

    // Should complete and show results
    await expect(mainWindow.locator('text=Sync completed')).toBeVisible({
      timeout: 15000,
    });

    // Should show sync summary
    await expect(mainWindow.locator('text=2 imported')).toBeVisible();
    await expect(mainWindow.locator('text=1 exported')).toBeVisible();
    await expect(mainWindow.locator('text=1 updated')).toBeVisible();

    // Should show conflicts that need resolution
    await expect(
      mainWindow
        .locator('text=1 conflict')
        .or(mainWindow.locator('[data-testid="conflicts-count"]'))
    ).toBeVisible();
  });

  test('should handle conflict resolution workflow', async () => {
    const conflictScenarios = AppleContactsTestPresets.conflictScenarios();

    await mainWindow.evaluate((scenarios) => {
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
          if (channel === 'sync:getConflicts') {
            return {
              success: true,
              data: scenarios.map((scenario, index) => ({
                id: `conflict_${index}`,
                contactId: scenario.personalFlowContact.id,
                appleContactId: scenario.appleContact.id,
                field: 'company',
                localValue: scenario.personalFlowContact.company,
                remoteValue: scenario.appleContact.organization,
                timestamp: new Date(),
                resolved: false,
              })),
            };
          }
          if (channel === 'sync:resolveConflict') {
            const [conflictId, resolution] = args;
            return {
              success: true,
              data: undefined,
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, conflictScenarios);

    await mainWindow.goto('/#/contacts');

    // Navigate to sync conflicts
    const conflictsButton = mainWindow
      .locator('[data-testid="view-sync-conflicts"]')
      .or(mainWindow.locator('button:has-text("View Conflicts")'));

    await conflictsButton.click();

    // Should show conflicts list
    await expect(
      mainWindow
        .locator('[data-testid="conflicts-list"]')
        .or(mainWindow.locator('text=Sync Conflicts'))
    ).toBeVisible({ timeout: 5000 });

    // Should show conflict details
    await expect(mainWindow.locator('text=field_mismatch')).toBeVisible();

    // Should show resolution options for first conflict
    const firstConflict = mainWindow
      .locator('[data-testid="conflict-0"]')
      .or(mainWindow.locator('.conflict-item').first());

    await firstConflict.click();

    // Should show detailed conflict information
    await expect(
      mainWindow.locator('[data-testid="conflict-details"]')
    ).toBeVisible({ timeout: 2000 });

    // Should show local vs remote values
    await expect(
      mainWindow
        .locator('text=Local:')
        .or(mainWindow.locator('[data-testid="local-value"]'))
    ).toBeVisible();

    await expect(
      mainWindow
        .locator('text=Remote:')
        .or(mainWindow.locator('[data-testid="remote-value"]'))
    ).toBeVisible();

    // Should offer resolution options
    const keepLocalButton = mainWindow
      .locator('button:has-text("Keep Local")')
      .or(mainWindow.locator('[data-testid="keep-local"]'));

    const keepRemoteButton = mainWindow
      .locator('button:has-text("Keep Remote")')
      .or(mainWindow.locator('[data-testid="keep-remote"]'));

    const mergeButton = mainWindow
      .locator('button:has-text("Merge")')
      .or(mainWindow.locator('[data-testid="merge-values"]'));

    await expect(keepLocalButton).toBeVisible();
    await expect(keepRemoteButton).toBeVisible();

    // Resolve conflict by keeping local value
    await keepLocalButton.click();

    // Should confirm resolution
    await expect(mainWindow.locator('text=Conflict resolved')).toBeVisible({
      timeout: 5000,
    });

    // Should remove conflict from list
    await expect(firstConflict).not.toBeVisible();
  });

  test('should handle delta sync efficiently', async () => {
    let changesSinceLastSync = AppleContactsMockData.generateAppleContactsBatch(
      { count: 3 }
    );

    await mainWindow.evaluate((changes) => {
      let lastSyncToken = 'token_123';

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
          if (channel === 'sync:getStatus') {
            return {
              success: true,
              data: {
                lastSyncToken,
                lastSyncTime: new Date(Date.now() - 1800000), // 30 minutes ago
                syncInProgress: false,
                totalContacts: 50,
                syncedContacts: 47,
              },
            };
          }
          if (channel === 'contactsNative:getChanges') {
            const [sinceToken] = args;
            if (sinceToken === lastSyncToken) {
              // Return only changes since last sync
              return {
                success: true,
                data: {
                  contacts: changes, // Only changed contacts
                  deletes: ['deleted_contact_1', 'deleted_contact_2'],
                  nextToken: 'token_456',
                },
              };
            } else {
              // Full sync if no token
              return {
                success: true,
                data: {
                  contacts: [
                    ...changes,
                    ...Array(47)
                      .fill(null)
                      .map((_, i) => ({
                        id: `existing_${i}`,
                        first_name: `Contact${i}`,
                        last_name: `User${i}`,
                      })),
                  ],
                  deletes: [],
                  nextToken: 'token_456',
                },
              };
            }
          }
          if (channel === 'sync:performTwoWaySync') {
            return {
              success: true,
              data: {
                imported: changes.length,
                exported: 0,
                updated: 1,
                conflicts: 0,
                errors: [],
                duration: 2000, // Much faster than full sync
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, changesSinceLastSync);

    await mainWindow.goto('/#/contacts');

    const syncButton = mainWindow.locator(
      'button:has-text("Sync with Apple Contacts")'
    );
    await syncButton.click();

    // Should show last sync time
    await expect(
      mainWindow
        .locator('text=30 minutes ago')
        .or(mainWindow.locator('[data-testid="last-sync-time"]'))
    ).toBeVisible({ timeout: 5000 });

    // Start delta sync
    const deltaSyncButton = mainWindow
      .locator('[data-testid="delta-sync"]')
      .or(mainWindow.locator('button:has-text("Sync Changes")'));

    await deltaSyncButton.click();

    // Should show it's a delta sync (fewer contacts)
    await expect(
      mainWindow
        .locator('text=3 changes detected')
        .or(mainWindow.locator('[data-testid="changes-detected"]'))
    ).toBeVisible({ timeout: 5000 });

    // Should complete quickly
    await expect(mainWindow.locator('text=Sync completed')).toBeVisible({
      timeout: 5000,
    });

    // Should show efficient sync results
    await expect(mainWindow.locator('text=3 imported')).toBeVisible();
    await expect(mainWindow.locator('text=2 deleted')).toBeVisible();

    // Should update sync token
    await expect(
      mainWindow
        .locator('text=just now')
        .or(mainWindow.locator('[data-testid="sync-updated"]'))
    ).toBeVisible();
  });

  test('should handle bidirectional changes correctly', async () => {
    // Scenario: Contact modified in both PersonalFlow and Apple Contacts
    const originalContact = AppleContactsMockData.generateAppleContact({
      id: 'shared_contact_1',
    });

    await mainWindow.evaluate((contact) => {
      let personalFlowVersion = {
        id: 1,
        first_name: contact.first_name,
        last_name: contact.last_name,
        email: 'updated-in-pf@example.com', // Changed in PersonalFlow
        company: contact.organization,
        updated_at: new Date(Date.now() - 900000), // 15 minutes ago
      };

      let appleVersion = {
        ...contact,
        organization: 'Updated in Apple Contacts', // Changed in Apple
        methods: [
          {
            method_type: 'email',
            value: contact.methods?.[0]?.value || 'original@example.com',
            is_primary: true,
          },
        ],
      };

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
          if (channel === 'sync:performTwoWaySync') {
            // Detect bidirectional conflict
            return {
              success: true,
              data: {
                imported: 0,
                exported: 0,
                updated: 0,
                conflicts: 1, // Bidirectional conflict
                errors: [],
                duration: 3000,
              },
            };
          }
          if (channel === 'sync:getConflicts') {
            return {
              success: true,
              data: [
                {
                  id: 'bidirectional_conflict',
                  contactId: personalFlowVersion.id,
                  appleContactId: appleVersion.id,
                  field: 'multiple',
                  localValue: JSON.stringify({
                    email: personalFlowVersion.email,
                    company: personalFlowVersion.company,
                  }),
                  remoteValue: JSON.stringify({
                    email: appleVersion.methods?.[0]?.value,
                    company: appleVersion.organization,
                  }),
                  timestamp: new Date(),
                  resolved: false,
                  type: 'bidirectional',
                },
              ],
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, originalContact);

    await mainWindow.goto('/#/contacts');

    // Start sync
    const syncButton = mainWindow.locator(
      'button:has-text("Sync with Apple Contacts")'
    );
    await syncButton.click();
    await mainWindow.locator('button:has-text("Start Sync")').click();

    // Should detect bidirectional conflict
    await expect(
      mainWindow
        .locator('text=Bidirectional conflict detected')
        .or(mainWindow.locator('[data-testid="bidirectional-conflict"]'))
    ).toBeVisible({ timeout: 10000 });

    // Should show both sets of changes
    await expect(
      mainWindow.locator('text=Changed in PersonalFlow')
    ).toBeVisible();
    await expect(
      mainWindow.locator('text=Changed in Apple Contacts')
    ).toBeVisible();

    // Should offer merge options
    const mergeButton = mainWindow
      .locator('button:has-text("Smart Merge")')
      .or(mainWindow.locator('[data-testid="smart-merge"]'));

    if (await mergeButton.isVisible()) {
      await mergeButton.click();

      // Should show merge preview
      await expect(
        mainWindow.locator('[data-testid="merge-preview"]')
      ).toBeVisible({ timeout: 5000 });

      // Should allow field-by-field selection
      await expect(
        mainWindow
          .locator('text=Email:')
          .and(mainWindow.locator('input[type="radio"]'))
      ).toBeVisible();

      await expect(
        mainWindow
          .locator('text=Company:')
          .and(mainWindow.locator('input[type="radio"]'))
      ).toBeVisible();
    }
  });

  test('should maintain sync integrity during interruptions', async () => {
    await mainWindow.evaluate(() => {
      let syncInterrupted = false;
      let syncResumed = false;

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
          if (channel === 'sync:performTwoWaySync') {
            if (!syncInterrupted) {
              syncInterrupted = true;
              // Simulate interruption during sync
              return {
                success: false,
                error: 'Sync interrupted by system sleep',
              };
            } else {
              syncResumed = true;
              // Successful resume
              return {
                success: true,
                data: {
                  imported: 5,
                  exported: 3,
                  updated: 2,
                  conflicts: 0,
                  errors: [],
                  duration: 4000,
                  resumed: true,
                },
              };
            }
          }
          if (channel === 'sync:getStatus') {
            return {
              success: true,
              data: {
                lastSyncTime: null,
                syncInProgress: syncInterrupted && !syncResumed,
                totalContacts: 50,
                syncedContacts: syncResumed ? 50 : 25, // Partial sync
                interrupted: syncInterrupted && !syncResumed,
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    const syncButton = mainWindow.locator(
      'button:has-text("Sync with Apple Contacts")'
    );
    await syncButton.click();

    // Start sync that will be interrupted
    await mainWindow.locator('button:has-text("Start Sync")').click();

    // Should detect interruption
    await expect(
      mainWindow
        .locator('text=Sync interrupted')
        .or(mainWindow.locator('[data-testid="sync-interrupted"]'))
    ).toBeVisible({ timeout: 10000 });

    // Should show recovery options
    await expect(
      mainWindow
        .locator('button:has-text("Resume Sync")')
        .or(mainWindow.locator('[data-testid="resume-sync"]'))
    ).toBeVisible();

    // Should show what was completed
    await expect(
      mainWindow.locator('text=25 of 50 contacts synced')
    ).toBeVisible();

    // Resume sync
    await mainWindow.locator('button:has-text("Resume Sync")').click();

    // Should complete successfully
    await expect(
      mainWindow.locator('text=Sync resumed and completed')
    ).toBeVisible({ timeout: 10000 });

    // Should show full sync results
    await expect(mainWindow.locator('text=50 contacts synced')).toBeVisible();
  });

  test('should handle sync scheduling and automation', async () => {
    await mainWindow.evaluate(() => {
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
          if (channel === 'sync:getSchedule') {
            return {
              success: true,
              data: {
                enabled: false,
                frequency: 'manual',
                lastScheduledSync: null,
                nextScheduledSync: null,
              },
            };
          }
          if (channel === 'sync:setSchedule') {
            const [schedule] = args;
            return {
              success: true,
              data: {
                enabled: schedule.enabled,
                frequency: schedule.frequency,
                nextScheduledSync: schedule.enabled
                  ? new Date(Date.now() + 3600000)
                  : null, // 1 hour from now
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    // Navigate to sync settings
    const syncSettingsButton = mainWindow
      .locator('[data-testid="sync-settings"]')
      .or(mainWindow.locator('button:has-text("Sync Settings")'));

    await syncSettingsButton.click();

    // Should show scheduling options
    await expect(
      mainWindow
        .locator('[data-testid="sync-schedule"]')
        .or(mainWindow.locator('text=Automatic Sync'))
    ).toBeVisible({ timeout: 5000 });

    // Enable automatic sync
    const enableAutoSync = mainWindow
      .locator('[data-testid="enable-auto-sync"]')
      .or(
        mainWindow.locator(
          'input[type="checkbox"]:near(text="Enable automatic sync")'
        )
      );

    await enableAutoSync.check();

    // Select frequency
    const frequencySelector = mainWindow
      .locator('[data-testid="sync-frequency"]')
      .or(mainWindow.locator('select:near(text="Frequency")'));

    await frequencySelector.selectOption('hourly');

    // Save settings
    const saveButton = mainWindow
      .locator('button:has-text("Save Settings")')
      .or(mainWindow.locator('[data-testid="save-sync-settings"]'));

    await saveButton.click();

    // Should confirm scheduling
    await expect(mainWindow.locator('text=Automatic sync enabled')).toBeVisible(
      { timeout: 5000 }
    );

    // Should show next sync time
    await expect(
      mainWindow
        .locator('text=Next sync:')
        .or(mainWindow.locator('[data-testid="next-sync-time"]'))
    ).toBeVisible();
  });

  test('should provide detailed sync monitoring and logs', async () => {
    const syncHistory = [
      {
        id: 1,
        timestamp: new Date(Date.now() - 3600000),
        type: 'two-way',
        status: 'completed',
        imported: 5,
        exported: 3,
        conflicts: 1,
        duration: 4500,
      },
      {
        id: 2,
        timestamp: new Date(Date.now() - 7200000),
        type: 'import',
        status: 'completed',
        imported: 12,
        exported: 0,
        conflicts: 0,
        duration: 2100,
      },
    ];

    await mainWindow.evaluate((history) => {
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
          if (channel === 'sync:getHistory') {
            return {
              success: true,
              data: history,
            };
          }
          if (channel === 'sync:getStatistics') {
            return {
              success: true,
              data: {
                totalSyncs: history.length,
                successfulSyncs: history.length,
                failedSyncs: 0,
                totalContactsImported: 17,
                totalContactsExported: 3,
                averageDuration: 3300,
                lastError: null,
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    }, syncHistory);

    await mainWindow.goto('/#/contacts');

    // Navigate to sync monitoring
    const syncMonitorButton = mainWindow
      .locator('[data-testid="sync-monitor"]')
      .or(mainWindow.locator('button:has-text("Sync History")'));

    await syncMonitorButton.click();

    // Should show sync history
    await expect(
      mainWindow
        .locator('[data-testid="sync-history"]')
        .or(mainWindow.locator('text=Sync History'))
    ).toBeVisible({ timeout: 5000 });

    // Should show recent syncs
    await expect(mainWindow.locator('text=1 hour ago')).toBeVisible();
    await expect(mainWindow.locator('text=2 hours ago')).toBeVisible();

    // Should show sync details
    await expect(
      mainWindow.locator('text=5 imported, 3 exported')
    ).toBeVisible();
    await expect(mainWindow.locator('text=12 imported')).toBeVisible();

    // Should show statistics
    const statsTab = mainWindow
      .locator('[data-testid="sync-stats"]')
      .or(mainWindow.locator('button:has-text("Statistics")'));

    if (await statsTab.isVisible()) {
      await statsTab.click();

      await expect(mainWindow.locator('text=Total syncs: 2')).toBeVisible();
      await expect(mainWindow.locator('text=Success rate: 100%')).toBeVisible();
      await expect(mainWindow.locator('text=Average duration:')).toBeVisible();
    }
  });
});
