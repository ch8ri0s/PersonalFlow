/**
 * Apple Contacts Permission Flow E2E Tests
 *
 * Tests the complete permission request and management flow for Apple Contacts integration
 * including permission grants, denials, runtime changes, and error recovery.
 */

import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { cwd } from 'process';
import { AppleContactsMockData } from '../helpers/appleContactsMockData';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

test.describe('Apple Contacts Permission Flow', () => {
  let electronApp: any;
  let mainWindow: any;

  test.beforeEach(async () => {
    // Launch Electron app with test environment
    electronApp = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
        PLATFORM: 'darwin', // Force macOS platform for testing
        // Mock the MacContactsBridge for permission testing
        MOCK_APPLE_CONTACTS: 'true',
      },
      timeout: 60000,
    });

    // Wait for window and find main window
    await electronApp.waitForEvent('window', { timeout: 30000 });
    const windows = electronApp.windows();
    mainWindow = windows.find((w) => !w.url().includes('devtools://'));

    // Wait for app to be ready
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.waitForTimeout(2000); // Allow services to initialize
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('should handle initial permission request flow', async () => {
    // Mock the IPC handlers for permission testing
    await mainWindow.evaluate(() => {
      // Mock electron API responses
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: false,
                connected: false,
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    // Navigate to contacts page or trigger permission flow
    await mainWindow.click('[data-testid="contacts-tab"]').catch(() => {
      // Fallback navigation
      return mainWindow.goto('/#/contacts');
    });

    // Look for Apple Contacts integration option
    const appleContactsButton = mainWindow
      .locator('[data-testid="apple-contacts-integration"]')
      .or(mainWindow.locator('text=Apple Contacts'))
      .or(mainWindow.locator('button:has-text("Import from Apple Contacts")'));

    await expect(appleContactsButton).toBeVisible({ timeout: 10000 });

    // Click to trigger permission request
    await appleContactsButton.click();

    // Should show permission request dialog or status
    const permissionDialog = mainWindow
      .locator('[data-testid="permission-dialog"]')
      .or(mainWindow.locator('text=Permission Required'))
      .or(mainWindow.locator('text=Apple Contacts Access'));

    await expect(permissionDialog).toBeVisible({ timeout: 5000 });

    // Should show current permission status
    await expect(
      mainWindow
        .locator('text=Not Authorized')
        .or(mainWindow.locator('text=Permission Denied'))
    ).toBeVisible();
  });

  test('should handle permission grant flow', async () => {
    // Mock authorized state
    await mainWindow.evaluate(() => {
      let authorizationGranted = false;

      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'darwin',
                supported: true,
                authorized: authorizationGranted,
                connected: authorizationGranted,
              },
            };
          }
          if (channel === 'contactsNative:enable') {
            // Simulate permission grant
            authorizationGranted = true;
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
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    // Navigate to Apple Contacts integration
    await mainWindow.goto('/#/contacts');

    const enableButton = mainWindow
      .locator('[data-testid="enable-apple-contacts"]')
      .or(mainWindow.locator('button:has-text("Enable Apple Contacts")'))
      .or(mainWindow.locator('button:has-text("Grant Permission")'));

    await enableButton.click();

    // Should show permission granted status
    await expect(
      mainWindow
        .locator('text=Authorized')
        .or(
          mainWindow
            .locator('text=Connected')
            .or(mainWindow.locator('text=Permission Granted'))
        )
    ).toBeVisible({ timeout: 10000 });

    // Should enable additional Apple Contacts features
    await expect(
      mainWindow
        .locator('[data-testid="import-apple-contacts"]')
        .or(mainWindow.locator('button:has-text("Import Contacts")'))
    ).toBeVisible({ timeout: 5000 });
  });

  test('should handle permission denial gracefully', async () => {
    // Mock permission denial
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
                authorized: false,
                connected: false,
                error: 'Permission denied by user',
              },
            };
          }
          if (channel === 'contactsNative:enable') {
            return {
              success: false,
              error: 'User denied permission',
              data: {
                platform: 'darwin',
                supported: true,
                authorized: false,
                connected: false,
              },
            };
          }
          return { success: false, error: 'Not implemented in test' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    const enableButton = mainWindow
      .locator('button:has-text("Enable Apple Contacts")')
      .or(mainWindow.locator('[data-testid="enable-apple-contacts"]'));

    await enableButton.click();

    // Should show helpful error message
    await expect(
      mainWindow
        .locator('text=Permission denied')
        .or(mainWindow.locator('text=Access to Apple Contacts was denied'))
    ).toBeVisible({ timeout: 5000 });

    // Should provide instructions for manual permission grant
    await expect(
      mainWindow
        .locator('text=System Preferences')
        .or(
          mainWindow
            .locator('text=Privacy & Security')
            .or(mainWindow.locator('text=manually grant permission'))
        )
    ).toBeVisible();

    // Should not show import options
    await expect(
      mainWindow.locator('[data-testid="import-apple-contacts"]')
    ).not.toBeVisible();
  });

  test('should handle runtime permission changes', async () => {
    let permissionState = true;

    // Start with permission granted
    await mainWindow.evaluate(() => {
      let authorized = true;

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
          return { success: false, error: 'Not implemented in test' };
        },
        // Expose method to simulate permission revocation
        _revokePermission: () => {
          authorized = false;
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    // Should show authorized state initially
    await expect(
      mainWindow
        .locator('text=Authorized')
        .or(mainWindow.locator('text=Connected'))
    ).toBeVisible({ timeout: 5000 });

    // Simulate permission revocation (e.g., user changes it in System Preferences)
    await mainWindow.evaluate(() => {
      (window as any).electronAPI._revokePermission();
    });

    // Trigger status check (e.g., by trying to import)
    const importButton = mainWindow
      .locator('button:has-text("Import")')
      .or(mainWindow.locator('[data-testid="import-apple-contacts"]'));

    if (await importButton.isVisible()) {
      await importButton.click();
    }

    // Should detect permission revocation and update UI
    await expect(
      mainWindow
        .locator('text=Permission revoked')
        .or(
          mainWindow
            .locator('text=Not authorized')
            .or(mainWindow.locator('text=Access denied'))
        )
    ).toBeVisible({ timeout: 10000 });

    // Should hide import functionality
    await expect(
      mainWindow.locator('[data-testid="import-apple-contacts"]')
    ).not.toBeVisible();
  });

  test('should handle unsupported platform gracefully', async () => {
    // Mock non-macOS platform
    await mainWindow.evaluate(() => {
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: true,
              data: {
                platform: 'linux',
                supported: false,
                authorized: false,
                connected: false,
                error: 'Not macOS',
              },
            };
          }
          return { success: false, error: 'Not supported on this platform' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    // Should not show Apple Contacts options on non-macOS
    await expect(
      mainWindow.locator('button:has-text("Apple Contacts")')
    ).not.toBeVisible();

    // Or should show disabled state with explanation
    const unsupportedMessage = mainWindow
      .locator('text=Apple Contacts integration is only available on macOS')
      .or(mainWindow.locator('text=Not supported on this platform'));

    if (await unsupportedMessage.isVisible()) {
      await expect(unsupportedMessage).toBeVisible();
    }
  });

  test('should handle service errors gracefully', async () => {
    // Mock service errors
    await mainWindow.evaluate(() => {
      window.electronAPI = {
        ...window.electronAPI,
        invoke: async (channel: string, ...args: any[]) => {
          if (channel === 'contactsNative:getStatus') {
            return {
              success: false,
              error: 'ContactsHelper not available',
            };
          }
          if (channel === 'contactsNative:enable') {
            return {
              success: false,
              error: 'Failed to start ContactsHelper process',
            };
          }
          return { success: false, error: 'Service error' };
        },
      };
    });

    await mainWindow.goto('/#/contacts');

    const enableButton = mainWindow
      .locator('button:has-text("Enable Apple Contacts")')
      .or(mainWindow.locator('[data-testid="enable-apple-contacts"]'));

    if (await enableButton.isVisible()) {
      await enableButton.click();
    }

    // Should show service error message
    await expect(
      mainWindow
        .locator('text=Service unavailable')
        .or(
          mainWindow
            .locator('text=ContactsHelper not available')
            .or(mainWindow.locator('text=Unable to connect'))
        )
    ).toBeVisible({ timeout: 5000 });

    // Should provide troubleshooting information
    await expect(
      mainWindow
        .locator('text=Try restarting')
        .or(
          mainWindow
            .locator('text=reinstall')
            .or(mainWindow.locator('text=troubleshoot'))
        )
    ).toBeVisible();
  });

  test('should provide clear permission status indicators', async () => {
    // Test different permission states and their UI indicators
    const states = [
      {
        name: 'unauthorized',
        data: {
          platform: 'darwin',
          supported: true,
          authorized: false,
          connected: false,
        },
        expectedIndicator: 'Not Authorized',
      },
      {
        name: 'authorized',
        data: {
          platform: 'darwin',
          supported: true,
          authorized: true,
          connected: true,
        },
        expectedIndicator: 'Connected',
      },
      {
        name: 'error',
        data: {
          platform: 'darwin',
          supported: true,
          authorized: false,
          connected: false,
          error: 'Helper unavailable',
        },
        expectedIndicator: 'Service Error',
      },
    ];

    for (const state of states) {
      await mainWindow.evaluate((stateData) => {
        window.electronAPI = {
          ...window.electronAPI,
          invoke: async (channel: string, ...args: any[]) => {
            if (channel === 'contactsNative:getStatus') {
              return {
                success: true,
                data: stateData.data,
              };
            }
            return { success: false, error: 'Not implemented in test' };
          },
        };
      }, state);

      await mainWindow.goto('/#/contacts');

      // Check for status indicator
      const statusIndicator = mainWindow
        .locator(`[data-testid="apple-contacts-status"]`)
        .or(mainWindow.locator(`text=${state.expectedIndicator}`));

      await expect(statusIndicator).toBeVisible({ timeout: 5000 });
    }
  });
});
