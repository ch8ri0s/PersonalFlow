/**
 * E2E Tests for Privacy Settings
 * Tests privacy settings persistence and UI updates
 */

import { test, expect } from '@playwright/test';

test.describe('Privacy Settings', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to settings page
    await page.goto('/');
    await page.click('[data-testid="settings-button"]');
    await page.waitForSelector('[data-testid="settings-page"]');

    // Go to Privacy tab
    await page.click('text=Privacy');
    await page.waitForSelector('[data-testid="privacy-panel"]');
  });

  test('should display privacy settings panel', async ({ page }) => {
    // Check that privacy panel is visible
    const privacyPanel = page.locator('[data-testid="privacy-panel"]');
    await expect(privacyPanel).toBeVisible();

    // Check for debug traces toggle
    await expect(
      page.locator('text=Send Debug Traces & Analytics')
    ).toBeVisible();

    // Check for Opik toggle
    await expect(
      page.locator('text=Enable LLM Observability (Opik)')
    ).toBeVisible();
  });

  test('should toggle debugTraces setting on and off', async ({ page }) => {
    // Find the debug traces switch
    const debugSwitch = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    // Get initial state
    const initialState = await debugSwitch.getAttribute('data-state');

    // Toggle it
    await debugSwitch.click();

    // Wait for save
    await page.waitForTimeout(500);

    // State should have changed
    const newState = await debugSwitch.getAttribute('data-state');
    expect(newState).not.toBe(initialState);

    // Reload page to verify persistence
    await page.reload();
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('text=Privacy');

    // Verify state is persisted
    const debugSwitchAfterReload = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    const persistedState = await debugSwitchAfterReload.getAttribute(
      'data-state'
    );
    expect(persistedState).toBe(newState);
  });

  test('should toggle opikEnabled setting on and off', async ({ page }) => {
    // Find the Opik switch
    const opikSwitch = page
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    // Get initial state
    const initialState = await opikSwitch.getAttribute('data-state');

    // Toggle it
    await opikSwitch.click();

    // Wait for save
    await page.waitForTimeout(500);

    // State should have changed
    const newState = await opikSwitch.getAttribute('data-state');
    expect(newState).not.toBe(initialState);

    // Reload page to verify persistence
    await page.reload();
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('text=Privacy');

    // Verify state is persisted
    const opikSwitchAfterReload = page
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    const persistedState = await opikSwitchAfterReload.getAttribute(
      'data-state'
    );
    expect(persistedState).toBe(newState);
  });

  test('should show analytics status when debugTraces is enabled', async ({
    page,
  }) => {
    // Find and enable debug traces
    const debugSwitch = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    // Make sure it's enabled
    const currentState = await debugSwitch.getAttribute('data-state');
    if (currentState !== 'checked') {
      await debugSwitch.click();
      await page.waitForTimeout(500);
    }

    // Should see analytics info
    await expect(page.locator('text=Data being collected:')).toBeVisible();
    await expect(
      page.locator('text=Anonymous usage patterns')
    ).toBeVisible();
    await expect(page.locator('text=LLM performance metrics')).toBeVisible();
    await expect(
      page.locator('text=No personal contact data is ever sent externally')
    ).toBeVisible();
  });

  test('should hide analytics status when debugTraces is disabled', async ({
    page,
  }) => {
    // Find and disable debug traces
    const debugSwitch = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    // Make sure it's disabled
    const currentState = await debugSwitch.getAttribute('data-state');
    if (currentState === 'checked') {
      await debugSwitch.click();
      await page.waitForTimeout(500);
    }

    // Should not see analytics info
    await expect(
      page.locator('text=Data being collected:')
    ).not.toBeVisible();
  });

  test('should persist both privacy settings independently', async ({
    page,
  }) => {
    // Enable debugTraces
    const debugSwitch = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    await debugSwitch.click();
    await page.waitForTimeout(500);

    // Disable Opik
    const opikSwitch = page
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    const opikState = await opikSwitch.getAttribute('data-state');
    if (opikState === 'checked') {
      await opikSwitch.click();
      await page.waitForTimeout(500);
    }

    // Reload and verify both settings
    await page.reload();
    await page.waitForSelector('[data-testid="settings-page"]');
    await page.click('text=Privacy');

    const debugSwitchAfter = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    const opikSwitchAfter = page
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    expect(await debugSwitchAfter.getAttribute('data-state')).toBe('checked');
    expect(await opikSwitchAfter.getAttribute('data-state')).toBe('unchecked');
  });

  test('should show delete all data button', async ({ page }) => {
    const deleteButton = page.locator(
      '[data-testid="delete-all-data-button"]'
    );
    await expect(deleteButton).toBeVisible();
    await expect(deleteButton).toHaveText('Delete All Data');
  });

  test('should show confirmation dialog when deleting all data', async ({
    page,
  }) => {
    // Click delete button
    await page.click('[data-testid="delete-all-data-button"]');

    // Should show confirmation dialog
    const dialog = page.locator('[data-testid="confirm-dialog"]');
    await expect(dialog).toBeVisible();

    // Should have warning message
    await expect(
      page.locator('text=This action cannot be undone')
    ).toBeVisible();

    // Should have cancel and confirm buttons
    await expect(
      page.locator('[data-testid="cancel-delete-button"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="confirm-delete-button"]')
    ).toBeVisible();
  });

  test('should cancel data deletion when clicking cancel', async ({ page }) => {
    // Click delete button
    await page.click('[data-testid="delete-all-data-button"]');

    // Wait for dialog
    await page.waitForSelector('[data-testid="confirm-dialog"]');

    // Click cancel
    await page.click('[data-testid="cancel-delete-button"]');

    // Dialog should close
    await expect(
      page.locator('[data-testid="confirm-dialog"]')
    ).not.toBeVisible();

    // Privacy panel should still be visible (no data deleted)
    await expect(page.locator('[data-testid="privacy-panel"]')).toBeVisible();
  });

  test('should show privacy notice', async ({ page }) => {
    // Check for privacy notice
    await expect(
      page.locator('text=PersonalFlow respects your privacy')
    ).toBeVisible();
    await expect(
      page.locator('text=All your contacts and personal data remain encrypted')
    ).toBeVisible();
  });

  test('should persist privacy settings across app restarts', async ({
    page,
    context,
  }) => {
    // Enable both settings
    const debugSwitch = page
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    const opikSwitch = page
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    await debugSwitch.click();
    await opikSwitch.click();
    await page.waitForTimeout(1000);

    // Close and reopen
    await page.close();
    const newPage = await context.newPage();
    await newPage.goto('/');
    await newPage.click('[data-testid="settings-button"]');
    await newPage.waitForSelector('[data-testid="settings-page"]');
    await newPage.click('text=Privacy');

    // Verify both are still enabled
    const debugSwitchNew = newPage
      .locator('text=Send Debug Traces & Analytics')
      .locator('..')
      .locator('button[role="switch"]');

    const opikSwitchNew = newPage
      .locator('text=Enable LLM Observability (Opik)')
      .locator('..')
      .locator('button[role="switch"]');

    expect(await debugSwitchNew.getAttribute('data-state')).toBe('checked');
    expect(await opikSwitchNew.getAttribute('data-state')).toBe('checked');
  });
});
