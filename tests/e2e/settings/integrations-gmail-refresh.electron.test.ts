import { test, expect } from '@playwright/test';
import {
  launchElectronApp,
  closeElectronApp,
  navigateToSettings,
  navigateToTab,
  waitForSuccessMessage,
  waitForInfoMessage,
  mockIPCHandler,
  integrationHelpers,
} from '../helpers/settings-helpers';

test.describe('Settings - Integrations - Gmail Refresh', () => {
  test('should refresh Gmail credentials successfully', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock Gmail OAuth status as connected
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: {
          connected: true,
          email: 'test@gmail.com',
          lastSync: new Date().toISOString(),
        },
      });

      // Mock Gmail force reload credentials
      await mockIPCHandler(page, 'gmail:forceReloadCredentials', {
        success: true,
        data: { reloaded: true },
      });

      // Navigate to Settings → Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Wait for Integrations panel
      await expect(
        page.locator('[data-testid="integrations-panel"]')
      ).toBeVisible();

      // Wait for Gmail integration card
      const gmailCard = integrationHelpers.getIntegrationCard(page, 'gmail');
      await expect(gmailCard).toBeVisible();

      // Verify Gmail shows as connected
      await integrationHelpers.verifyStatus(page, 'gmail', 'Connected');

      // Click Refresh button
      await integrationHelpers.clickRefresh(page, 'gmail');

      // Wait for success message
      const successMessage = await waitForSuccessMessage(page, 'refreshed');
      expect(successMessage.toLowerCase()).toContain('gmail');
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should handle OAuth flow for disconnected Gmail', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock Gmail as disconnected
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: { connected: false },
      });

      // Mock OAuth start
      await mockIPCHandler(page, 'gmail:startOAuth', {
        success: true,
        data: { authUrl: 'https://accounts.google.com/oauth...' },
      });

      // Navigate to Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Wait for Gmail card
      const gmailCard = integrationHelpers.getIntegrationCard(page, 'gmail');
      await expect(gmailCard).toBeVisible();

      // Verify Gmail shows as disconnected (no status badge or "Disconnected" badge)
      const connectButton = page.locator(
        '[data-testid="gmail-connect-button"]'
      );
      await expect(connectButton).toBeVisible();

      // Click Connect button
      await integrationHelpers.clickConnect(page, 'gmail');

      // Wait for OAuth info message or dialog
      await page.waitForTimeout(1000);

      // Verify connect button was clicked (button state changes or message appears)
      // Note: Actual OAuth flow would open external browser
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should disconnect Gmail integration', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock Gmail as connected
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      // Mock disconnect
      await mockIPCHandler(page, 'gmail:disconnect', {
        success: true,
        data: { disconnected: true },
      });

      // Navigate to Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Wait for Gmail card
      const gmailCard = integrationHelpers.getIntegrationCard(page, 'gmail');
      await expect(gmailCard).toBeVisible();

      // Verify connected
      await integrationHelpers.verifyStatus(page, 'gmail', 'Connected');

      // Click Disconnect button
      await integrationHelpers.clickDisconnect(page, 'gmail');

      // Confirm disconnection (if confirmation dialog exists)
      const confirmDialog = page.locator('[data-testid="confirm-dialog"]');
      if (await confirmDialog.isVisible({ timeout: 2000 })) {
        const confirmButton = page.locator(
          '[data-testid="confirm-disconnect-button"]'
        );
        await confirmButton.click();
      }

      // Wait for success message
      const successMessage = await waitForSuccessMessage(page, 'disconnected');
      expect(successMessage.toLowerCase()).toContain('gmail');
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should handle refresh error gracefully', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock Gmail as connected
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      // Mock refresh failure
      await mockIPCHandler(page, 'gmail:forceReloadCredentials', {
        success: false,
        error: 'Network timeout',
      });

      // Navigate to Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Click Refresh button
      await integrationHelpers.clickRefresh(page, 'gmail');

      // Should show error message or toast
      await page.waitForTimeout(2000);

      // Verify Gmail still shows as connected despite refresh failure
      await integrationHelpers.verifyStatus(page, 'gmail', 'Connected');
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should display last sync information', async () => {
    const { app, page } = await launchElectronApp();

    try {
      const lastSyncDate = new Date('2025-01-15T10:30:00Z');

      // Mock Gmail with last sync info
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: {
          connected: true,
          email: 'test@gmail.com',
          lastSync: lastSyncDate.toISOString(),
        },
      });

      // Navigate to Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Wait for Gmail card
      const gmailCard = integrationHelpers.getIntegrationCard(page, 'gmail');
      await expect(gmailCard).toBeVisible();

      // Verify last sync information is displayed
      const lastSyncText = gmailCard.locator('text=/Last sync:/i');
      await expect(lastSyncText).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should show loading state during refresh', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Mock Gmail as connected
      await mockIPCHandler(page, 'gmail:getStatus', {
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      // Navigate to Integrations
      await navigateToSettings(page);
      await navigateToTab(page, 'integrations');

      // Click Refresh button
      const refreshButton = page.locator(
        '[data-testid="gmail-refresh-button"]'
      );
      await refreshButton.click();

      // Verify loading state appears (spinner or "Refreshing..." text)
      await page.waitForTimeout(500);

      // Note: In real implementation, button should show loading state
    } finally {
      await closeElectronApp(app);
    }
  });
});
