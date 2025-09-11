/**
 * End-to-End Tests for Clerk Authentication Workflows
 * 
 * Tests complete authentication flows from the user interface perspective,
 * including sign in, sign up, feature gating, and subscription management.
 */

import { test, expect, Page } from '@playwright/test';
import { ElectronApplication, electron } from '@playwright/test';
import path from 'path';

let electronApp: ElectronApplication;
let page: Page;

const TEST_USER = {
  email: 'test.user@personalflow.test',
  password: 'SecureTestPassword123!',
  firstName: 'Test',
  lastName: 'User'
};

const PREMIUM_USER = {
  email: 'premium.user@personalflow.test',
  password: 'PremiumTestPassword123!',
  firstName: 'Premium',
  lastName: 'User'
};

test.describe('Clerk Authentication E2E Tests', () => {
  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(__dirname, '../../dist-electron/main/index.js')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        CLERK_PUBLISHABLE_KEY: 'pk_test_mock_key_for_testing',
        CLERK_SECRET_KEY: 'sk_test_mock_key_for_testing',
        DISABLE_REAL_CLERK: 'true' // Use mock Clerk for E2E tests
      }
    });

    // Get the first window
    page = await electronApp.firstWindow();
    
    // Wait for app to load
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000); // Allow services to initialize
  });

  test.afterAll(async () => {
    await electronApp.close();
  });

  test.beforeEach(async () => {
    // Reset authentication state before each test
    await page.evaluate(() => {
      return window.electronAPI.invoke('clerk:sign-out');
    });
    
    // Wait for state to reset
    await page.waitForTimeout(500);
  });

  test.describe('Sign Up Flow', () => {
    test('should complete new user registration successfully', async () => {
      // Navigate to sign up
      await page.click('[data-testid="auth-sign-up-button"]');
      
      // Verify sign up modal opens
      await expect(page.locator('[data-testid="sign-up-modal"]')).toBeVisible();
      
      // Fill out registration form
      await page.fill('[data-testid="signup-email"]', TEST_USER.email);
      await page.fill('[data-testid="signup-password"]', TEST_USER.password);
      await page.fill('[data-testid="signup-firstName"]', TEST_USER.firstName);
      await page.fill('[data-testid="signup-lastName"]', TEST_USER.lastName);
      
      // Check required consents
      await page.check('[data-testid="privacy-consent"]');
      await page.check('[data-testid="terms-acceptance"]');
      
      // Submit registration
      await page.click('[data-testid="signup-submit"]');
      
      // Verify email verification message
      await expect(page.locator('[data-testid="email-verification-message"]')).toBeVisible();
      await expect(page.locator('[data-testid="email-verification-message"]'))
        .toContainText('Please check your email');
      
      // Verify user is signed in (with pending verification)
      await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
      await expect(page.locator('[data-testid="verification-banner"]')).toBeVisible();
    });

    test('should validate required fields during registration', async () => {
      await page.click('[data-testid="auth-sign-up-button"]');
      
      // Try to submit without filling required fields
      await page.click('[data-testid="signup-submit"]');
      
      // Verify validation errors
      await expect(page.locator('[data-testid="email-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="password-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="consent-error"]')).toBeVisible();
    });

    test('should handle duplicate email registration', async () => {
      await page.click('[data-testid="auth-sign-up-button"]');
      
      // Fill form with existing user email
      await page.fill('[data-testid="signup-email"]', 'existing@personalflow.test');
      await page.fill('[data-testid="signup-password"]', TEST_USER.password);
      await page.fill('[data-testid="signup-firstName"]', TEST_USER.firstName);
      await page.fill('[data-testid="signup-lastName"]', TEST_USER.lastName);
      await page.check('[data-testid="privacy-consent"]');
      await page.check('[data-testid="terms-acceptance"]');
      
      await page.click('[data-testid="signup-submit"]');
      
      // Verify error message
      await expect(page.locator('[data-testid="signup-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="signup-error"]'))
        .toContainText('already exists');
    });

    test('should show privacy information clearly', async () => {
      await page.click('[data-testid="auth-sign-up-button"]');
      
      // Verify privacy information is visible
      await expect(page.locator('[data-testid="privacy-info"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-processing-info"]')).toBeVisible();
      
      // Click privacy policy link
      await page.click('[data-testid="privacy-policy-link"]');
      
      // Verify privacy details modal
      await expect(page.locator('[data-testid="privacy-details-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="local-first-explanation"]')).toBeVisible();
    });
  });

  test.describe('Sign In Flow', () => {
    test('should sign in existing user successfully', async () => {
      // Navigate to sign in
      await page.click('[data-testid="auth-sign-in-button"]');
      
      await expect(page.locator('[data-testid="sign-in-modal"]')).toBeVisible();
      
      // Fill credentials
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.fill('[data-testid="signin-password"]', TEST_USER.password);
      
      // Submit
      await page.click('[data-testid="signin-submit"]');
      
      // Verify successful sign in
      await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
      await expect(page.locator('[data-testid="welcome-message"]')).toBeVisible();
      
      // Verify user info in menu
      await page.click('[data-testid="user-menu"]');
      await expect(page.locator('[data-testid="user-email"]'))
        .toContainText(TEST_USER.email);
    });

    test('should handle invalid credentials', async () => {
      await page.click('[data-testid="auth-sign-in-button"]');
      
      await page.fill('[data-testid="signin-email"]', 'wrong@email.com');
      await page.fill('[data-testid="signin-password"]', 'wrongpassword');
      
      await page.click('[data-testid="signin-submit"]');
      
      // Verify error message
      await expect(page.locator('[data-testid="signin-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="signin-error"]'))
        .toContainText('Invalid credentials');
    });

    test('should support biometric authentication', async () => {
      // Mock biometric availability
      await page.evaluate(() => {
        window.mockBiometricAvailable = true;
      });
      
      await page.click('[data-testid="auth-sign-in-button"]');
      
      // Verify biometric option is available
      await expect(page.locator('[data-testid="biometric-signin"]')).toBeVisible();
      
      // Fill email and try biometric
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.click('[data-testid="biometric-signin"]');
      
      // Mock successful biometric authentication
      await page.evaluate(() => {
        window.mockBiometricSuccess = true;
      });
      
      // Verify successful sign in
      await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
    });

    test('should remember user preference', async () => {
      await page.click('[data-testid="auth-sign-in-button"]');
      
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.fill('[data-testid="signin-password"]', TEST_USER.password);
      await page.check('[data-testid="remember-me"]');
      
      await page.click('[data-testid="signin-submit"]');
      
      // Sign out and verify remember me works
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="sign-out"]');
      
      await page.click('[data-testid="auth-sign-in-button"]');
      
      // Email should be pre-filled
      await expect(page.locator('[data-testid="signin-email"]'))
        .toHaveValue(TEST_USER.email);
    });
  });

  test.describe('Feature Gating', () => {
    test('should show upgrade prompt for premium features', async () => {
      // Sign in as free user
      await signInUser(page, TEST_USER);
      
      // Try to access premium feature
      await page.click('[data-testid="ai-company-intelligence"]');
      
      // Verify feature gate modal
      await expect(page.locator('[data-testid="feature-gate-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="upgrade-prompt"]')).toBeVisible();
      
      // Check upgrade messaging
      await expect(page.locator('[data-testid="feature-title"]'))
        .toContainText('AI Company Intelligence');
      await expect(page.locator('[data-testid="upgrade-description"]'))
        .toContainText('Premium');
      
      // Verify privacy information
      await expect(page.locator('[data-testid="privacy-info"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-processing-notice"]')).toBeVisible();
    });

    test('should provide fallback options for restricted features', async () => {
      await signInUser(page, TEST_USER);
      
      await page.click('[data-testid="advanced-analytics"]');
      
      await expect(page.locator('[data-testid="feature-gate-modal"]')).toBeVisible();
      
      // Verify fallback options are shown
      await expect(page.locator('[data-testid="fallback-options"]')).toBeVisible();
      await expect(page.locator('[data-testid="basic-analytics-fallback"]')).toBeVisible();
      
      // Try fallback option
      await page.click('[data-testid="basic-analytics-fallback"]');
      
      // Verify basic analytics loads
      await expect(page.locator('[data-testid="basic-analytics-view"]')).toBeVisible();
    });

    test('should allow premium features for subscribed users', async () => {
      // Sign in as premium user
      await signInUser(page, PREMIUM_USER);
      
      // Access premium feature
      await page.click('[data-testid="ai-company-intelligence"]');
      
      // Should access feature directly (no gate)
      await expect(page.locator('[data-testid="ai-intelligence-view"]')).toBeVisible();
      await expect(page.locator('[data-testid="feature-gate-modal"]')).not.toBeVisible();
    });

    test('should handle data processing consent for AI features', async () => {
      await signInUser(page, PREMIUM_USER);
      
      // Mock user without data processing consent
      await page.evaluate(() => {
        window.mockDataProcessingConsent = false;
      });
      
      await page.click('[data-testid="ai-company-intelligence"]');
      
      // Verify consent modal
      await expect(page.locator('[data-testid="consent-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-processing-explanation"]')).toBeVisible();
      
      // Grant consent
      await page.check('[data-testid="data-processing-consent"]');
      await page.click('[data-testid="grant-consent"]');
      
      // Verify feature access granted
      await expect(page.locator('[data-testid="ai-intelligence-view"]')).toBeVisible();
    });
  });

  test.describe('Subscription Management', () => {
    test('should display current subscription status', async () => {
      await signInUser(page, TEST_USER);
      
      // Navigate to subscription settings
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="subscription-settings"]');
      
      // Verify subscription info
      await expect(page.locator('[data-testid="current-tier"]')).toContainText('Free');
      await expect(page.locator('[data-testid="features-list"]')).toBeVisible();
      await expect(page.locator('[data-testid="usage-statistics"]')).toBeVisible();
    });

    test('should show upgrade options', async () => {
      await signInUser(page, TEST_USER);
      
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="subscription-settings"]');
      
      // Check upgrade options
      await expect(page.locator('[data-testid="premium-plan"]')).toBeVisible();
      await expect(page.locator('[data-testid="enterprise-plan"]')).toBeVisible();
      
      // Click upgrade to premium
      await page.click('[data-testid="upgrade-to-premium"]');
      
      // Verify upgrade flow starts
      await expect(page.locator('[data-testid="upgrade-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="premium-features-list"]')).toBeVisible();
    });

    test('should display usage statistics for premium users', async () => {
      await signInUser(page, PREMIUM_USER);
      
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="subscription-settings"]');
      
      // Verify premium subscription details
      await expect(page.locator('[data-testid="current-tier"]')).toContainText('Premium');
      
      // Check usage statistics
      await expect(page.locator('[data-testid="ai-usage-chart"]')).toBeVisible();
      await expect(page.locator('[data-testid="feature-usage-breakdown"]')).toBeVisible();
      
      // Verify usage limits
      await expect(page.locator('[data-testid="usage-limits"]')).toBeVisible();
      await expect(page.locator('[data-testid="usage-progress"]')).toBeVisible();
    });

    test('should handle subscription cancellation', async () => {
      await signInUser(page, PREMIUM_USER);
      
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="subscription-settings"]');
      
      // Click cancel subscription
      await page.click('[data-testid="cancel-subscription"]');
      
      // Verify cancellation flow
      await expect(page.locator('[data-testid="cancellation-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="cancellation-consequences"]')).toBeVisible();
      
      // Confirm cancellation
      await page.check('[data-testid="confirm-cancellation"]');
      await page.click('[data-testid="proceed-cancellation"]');
      
      // Verify cancellation success
      await expect(page.locator('[data-testid="cancellation-success"]')).toBeVisible();
      await expect(page.locator('[data-testid="access-until-date"]')).toBeVisible();
    });
  });

  test.describe('Privacy and Security', () => {
    test('should show clear privacy indicators', async () => {
      await signInUser(page, TEST_USER);
      
      // Check privacy indicators throughout app
      await expect(page.locator('[data-testid="local-data-indicator"]')).toBeVisible();
      await expect(page.locator('[data-testid="privacy-status"]')).toBeVisible();
      
      // Check privacy settings
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="privacy-settings"]');
      
      await expect(page.locator('[data-testid="data-processing-controls"]')).toBeVisible();
      await expect(page.locator('[data-testid="consent-management"]')).toBeVisible();
    });

    test('should handle session expiration gracefully', async () => {
      await signInUser(page, TEST_USER);
      
      // Mock session expiration
      await page.evaluate(() => {
        window.electronAPI.invoke('clerk:expire-session');
      });
      
      // Try to access protected feature
      await page.click('[data-testid="contacts"]');
      
      // Should redirect to sign in
      await expect(page.locator('[data-testid="session-expired-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="sign-in-modal"]')).toBeVisible();
    });

    test('should support secure sign out', async () => {
      await signInUser(page, TEST_USER);
      
      // Sign out
      await page.click('[data-testid="user-menu"]');
      await page.click('[data-testid="sign-out"]');
      
      // Verify complete sign out
      await expect(page.locator('[data-testid="user-menu"]')).not.toBeVisible();
      await expect(page.locator('[data-testid="auth-sign-in-button"]')).toBeVisible();
      
      // Verify sensitive data is cleared
      await page.evaluate(() => {
        // Check that no user data remains in localStorage
        const hasUserData = Object.keys(localStorage).some(key => 
          key.includes('user') || key.includes('session')
        );
        return hasUserData;
      }).then(hasUserData => {
        expect(hasUserData).toBe(false);
      });
    });
  });

  test.describe('Offline Mode', () => {
    test('should handle offline authentication gracefully', async () => {
      // Mock offline mode
      await page.evaluate(() => {
        window.mockOfflineMode = true;
      });
      
      await page.click('[data-testid="auth-sign-in-button"]');
      
      // Verify offline indicator
      await expect(page.locator('[data-testid="offline-indicator"]')).toBeVisible();
      
      // Try to sign in
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.fill('[data-testid="signin-password"]', TEST_USER.password);
      await page.click('[data-testid="signin-submit"]');
      
      // Should work with cached credentials
      await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
      await expect(page.locator('[data-testid="offline-mode-notice"]')).toBeVisible();
    });

    test('should show appropriate messaging for unavailable features in offline mode', async () => {
      await page.evaluate(() => {
        window.mockOfflineMode = true;
      });
      
      await signInUser(page, TEST_USER);
      
      // Try to access premium feature requiring online connection
      await page.click('[data-testid="cloud-backup"]');
      
      // Verify offline limitation message
      await expect(page.locator('[data-testid="offline-limitation-modal"]')).toBeVisible();
      await expect(page.locator('[data-testid="reconnect-suggestion"]')).toBeVisible();
    });
  });

  test.describe('Error Handling', () => {
    test('should handle network errors gracefully', async () => {
      // Mock network error
      await page.route('**/api/**', route => route.abort('failed'));
      
      await page.click('[data-testid="auth-sign-in-button"]');
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.fill('[data-testid="signin-password"]', TEST_USER.password);
      await page.click('[data-testid="signin-submit"]');
      
      // Should show appropriate error message
      await expect(page.locator('[data-testid="network-error"]')).toBeVisible();
      await expect(page.locator('[data-testid="retry-option"]')).toBeVisible();
    });

    test('should handle service unavailable errors', async () => {
      // Mock service unavailable
      await page.route('**/api/**', route => route.fulfill({ 
        status: 503, 
        body: 'Service Unavailable' 
      }));
      
      await page.click('[data-testid="auth-sign-in-button"]');
      await page.fill('[data-testid="signin-email"]', TEST_USER.email);
      await page.fill('[data-testid="signin-password"]', TEST_USER.password);
      await page.click('[data-testid="signin-submit"]');
      
      // Should provide fallback options
      await expect(page.locator('[data-testid="service-unavailable"]')).toBeVisible();
      await expect(page.locator('[data-testid="offline-mode-option"]')).toBeVisible();
    });
  });
});

// Helper function to sign in a user
async function signInUser(page: Page, user: typeof TEST_USER) {
  await page.click('[data-testid="auth-sign-in-button"]');
  await page.fill('[data-testid="signin-email"]', user.email);
  await page.fill('[data-testid="signin-password"]', user.password);
  await page.click('[data-testid="signin-submit"]');
  await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
}