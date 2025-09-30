/**
 * E2E Test for Consent Management System
 * Tests the complete flow from privacy settings UI to conditional logging
 */

import { test, expect } from '@playwright/test';
import { createTestApp, cleanupTestApp } from '../helpers/electron-test-utils';

test.describe('Consent Management E2E', () => {
  let electronApp: any;

  test.beforeEach(async () => {
    electronApp = await createTestApp();
  });

  test.afterEach(async () => {
    if (electronApp) {
      await cleanupTestApp(electronApp);
    }
  });

  test('should manage consent through privacy settings and affect logging', async ({
    page,
  }) => {
    // Navigate to privacy settings
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Initially, debug traces should be off
    const debugTracesToggle = page.locator(
      '[data-testid="debug-traces-toggle"]'
    );
    await expect(debugTracesToggle).not.toBeChecked();

    // Enable debug traces (this should grant consent)
    await debugTracesToggle.click();
    await expect(debugTracesToggle).toBeChecked();

    // Wait for consent to be processed
    await page.waitForTimeout(500);

    // Verify consent entities were created in Knowledge Graph
    const consentStatus = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:getStatus');
      return result;
    });

    expect(consentStatus.success).toBe(true);
    expect(consentStatus.data.hasConsent).toBe(true);

    // Test that logging is now enabled by triggering a trackable event
    const trackingResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:track', {
        event: 'test_consent_logging',
        properties: { source: 'e2e_test' },
      });
      return result;
    });

    expect(trackingResult.success).toBe(true);
    expect(trackingResult.data.tracked).toBe(true);

    // Now disable debug traces (revoke consent)
    await debugTracesToggle.click();
    await expect(debugTracesToggle).not.toBeChecked();

    // Wait for consent revocation to be processed
    await page.waitForTimeout(500);

    // Verify consent was revoked
    const revokedConsentStatus = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:getStatus');
      return result;
    });

    expect(revokedConsentStatus.success).toBe(true);
    expect(revokedConsentStatus.data.hasConsent).toBe(false);

    // Test that logging is now disabled
    const noTrackingResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:track', {
        event: 'test_no_consent_logging',
        properties: { source: 'e2e_test' },
      });
      return result;
    });

    expect(noTrackingResult.success).toBe(true);
    expect(noTrackingResult.data.tracked).toBe(false);
    expect(noTrackingResult.data.reason).toBe('No consent');
  });

  test('should create consent entities with proper timestamps', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    const startTime = new Date();

    // Enable debug traces
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    // Query the consent entities directly from the Knowledge Graph
    const consentEntities = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('entity:query', {
        type: 'Consent',
        properties: { privacy_settings_linked: true },
      });
      return result;
    });

    expect(consentEntities.success).toBe(true);
    expect(consentEntities.data.length).toBeGreaterThan(0);

    // Verify consent entity structure
    const consent = consentEntities.data[0];
    expect(consent.type).toBe('Consent');
    expect(consent.properties.granted).toBe(true);
    expect(consent.properties.privacy_settings_linked).toBe(true);
    expect(consent.properties.granted_at).toBeDefined();

    // Verify timestamp is recent
    const grantedAt = new Date(consent.properties.granted_at);
    const timeDiff = grantedAt.getTime() - startTime.getTime();
    expect(Math.abs(timeDiff)).toBeLessThan(5000); // Within 5 seconds
  });

  test('should handle granular consent preferences', async ({ page }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Test granular consent through analytics API
    const consentResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke(
        'analytics:requestConsent',
        {
          analyticsEnabled: true,
          allowErrorReporting: true,
          allowUsageMetrics: false,
        }
      );
      return result;
    });

    expect(consentResult.success).toBe(true);
    expect(consentResult.data.analyticsEnabled).toBe(true);
    expect(consentResult.data.allowErrorReporting).toBe(true);
    expect(consentResult.data.allowUsageMetrics).toBe(false);
    expect(consentResult.data.timestamp).toBeDefined();

    // Verify PostHog consent was granted (analytics + error reporting)
    const postHogConsent = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('entity:query', {
        type: 'Consent',
        properties: { consent_type: 'posthog_analytics', granted: true },
      });
      return result;
    });

    expect(postHogConsent.success).toBe(true);
    expect(postHogConsent.data.length).toBeGreaterThan(0);

    // Verify Opik consent was granted (error reporting)
    const opikConsent = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('entity:query', {
        type: 'Consent',
        properties: { consent_type: 'opik_observability', granted: true },
      });
      return result;
    });

    expect(opikConsent.success).toBe(true);
    expect(opikConsent.data.length).toBeGreaterThan(0);
  });

  test('should persist consent across app restarts', async ({ page }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Grant consent
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    // Simulate app restart by reloading and checking consent persistence
    await page.reload();
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Verify toggle state is preserved
    const debugTracesToggle = page.locator(
      '[data-testid="debug-traces-toggle"]'
    );
    await expect(debugTracesToggle).toBeChecked();

    // Verify consent is still active
    const consentStatus = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:getStatus');
      return result;
    });

    expect(consentStatus.success).toBe(true);
    expect(consentStatus.data.hasConsent).toBe(true);
  });

  test('should validate conditional logging behavior', async ({ page }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Initially no consent - logging should be disabled
    let trackingResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:track', {
        event: 'test_no_initial_consent',
        properties: { test: true },
      });
      return result;
    });

    expect(trackingResult.data.tracked).toBe(false);

    // Grant consent
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    // Now logging should work
    trackingResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:track', {
        event: 'test_with_consent',
        properties: { test: true },
      });
      return result;
    });

    expect(trackingResult.data.tracked).toBe(true);

    // Revoke consent
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    // Logging should be disabled again
    trackingResult = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:track', {
        event: 'test_consent_revoked',
        properties: { test: true },
      });
      return result;
    });

    expect(trackingResult.data.tracked).toBe(false);
    expect(trackingResult.data.reason).toBe('No consent');
  });

  test('should show consent information in privacy settings UI', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Enable debug traces
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(1000); // Wait for analytics status to load

    // Check that consent information is displayed
    const consentInfo = page.locator('[data-testid="analytics-consent-info"]');
    await expect(consentInfo).toBeVisible();

    // Verify consent date is shown
    const consentDate = page.locator('[data-testid="consent-date"]');
    await expect(consentDate).toBeVisible();
    await expect(consentDate).not.toHaveText('None');

    // Verify data categories are listed
    const dataCategories = page.locator('[data-testid="data-categories"]');
    await expect(dataCategories).toBeVisible();
    await expect(dataCategories).toContainText('analytics');
  });

  test('should handle consent entity edge cases', async ({ page }) => {
    // Test multiple rapid consent changes
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    const debugTracesToggle = page.locator(
      '[data-testid="debug-traces-toggle"]'
    );

    // Rapidly toggle consent multiple times
    for (let i = 0; i < 5; i++) {
      await debugTracesToggle.click();
      await page.waitForTimeout(100);
    }

    await page.waitForTimeout(1000);

    // Verify final state is consistent
    const finalConsentStatus = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('analytics:getStatus');
      return result;
    });

    expect(finalConsentStatus.success).toBe(true);
    // The final state should match the toggle state
    const isToggleChecked = await debugTracesToggle.isChecked();
    expect(finalConsentStatus.data.hasConsent).toBe(isToggleChecked);
  });

  test('should enforce privacy compliance in consent management', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page.click('[data-testid="privacy-settings-tab"]');

    // Grant consent
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    // Verify that consent entities contain proper privacy notices
    const consentEntities = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('entity:query', {
        type: 'Consent',
        properties: { privacy_settings_linked: true },
      });
      return result;
    });

    expect(consentEntities.success).toBe(true);
    const consent = consentEntities.data[0];

    // Verify privacy compliance fields
    expect(consent.properties.revocable).toBe(true);
    expect(consent.properties.purpose).toBeDefined();
    expect(consent.properties.notice).toBeDefined();
    expect(consent.properties.notice).toContain('privacy settings');

    // Verify that consent can be revoked
    await page.click('[data-testid="debug-traces-toggle"]');
    await page.waitForTimeout(500);

    const revokedConsent = await page.evaluate(async () => {
      const result = await (window as any).api.invoke('entity:query', {
        type: 'Consent',
        properties: { consent_type: 'posthog_analytics' },
      });
      return result;
    });

    expect(revokedConsent.success).toBe(true);
    const revokedEntity = revokedConsent.data.find(
      (c) => c.properties.granted === false
    );
    expect(revokedEntity).toBeDefined();
    expect(revokedEntity.properties.revoked_at).toBeDefined();
    expect(revokedEntity.properties.revoked_reason).toContain(
      'privacy settings'
    );
  });
});
