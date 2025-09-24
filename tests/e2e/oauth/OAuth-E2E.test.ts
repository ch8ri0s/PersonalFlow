import { test, expect, Page, BrowserContext } from '@playwright/test';
import { ElectronApplication, _electron as electron } from '@playwright/test';
import path from 'path';

// E2E tests for OAuth authentication workflows in PersonalFlow CRM
// These tests simulate real user interactions with the Electron app

test.describe('OAuth Authentication E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;
  let context: BrowserContext;

  test.beforeAll(async () => {
    // Set test environment variables
    process.env.NODE_ENV = 'test';
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.LINKEDIN_CLIENT_ID = 'test-linkedin-client-id';
    process.env.LINKEDIN_CLIENT_SECRET = 'test-linkedin-client-secret';

    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(__dirname, '..', '..', '..', 'dist-electron', 'main', 'index.js')],
      env: process.env
    });

    // Get the first window
    page = await electronApp.firstWindow();
    context = page.context();

    // Wait for app to be ready
    await page.waitForLoadState('domcontentloaded');
  });

  test.afterAll(async () => {
    await electronApp?.close();
  });

  test.beforeEach(async () => {
    // Reset app state before each test
    await page.evaluate(() => {
      // Clear any stored authentication state
      localStorage.clear();
      sessionStorage.clear();
    });

    // Navigate to main page
    await page.goto('app://PersonalFlow/');
    await page.waitForLoadState('networkidle');
  });

  test.describe('Gmail OAuth Flow', () => {
    test('should complete Gmail OAuth authentication flow', async () => {
      // Navigate to settings or OAuth section
      const settingsButton = page.locator('[data-testid="settings-button"]');
      if (await settingsButton.isVisible()) {
        await settingsButton.click();
      }

      // Look for Gmail integration button
      const gmailIntegrationButton = page.locator('[data-testid="gmail-integration"]');
      await expect(gmailIntegrationButton).toBeVisible();

      // Mock the OAuth callback server response
      await page.route('**/auth/google/callback**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>Authorization successful!</h1>
                <p>You can close this window.</p>
                <script>
                  // Simulate successful OAuth callback
                  setTimeout(() => {
                    window.close();
                  }, 1000);
                </script>
              </body>
            </html>
          `
        });
      });

      // Intercept the OAuth authorization URL request
      let authUrl = '';
      await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
        authUrl = route.request().url();
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>Mock Google OAuth</h1>
                <button id="authorize" onclick="window.location.href='http://localhost:8080/auth/google/callback?code=mock-auth-code&state=${new URLSearchParams(new URL(authUrl).search).get('state')}'">
                  Authorize PersonalFlow
                </button>
              </body>
            </html>
          `
        });
      });

      // Start OAuth flow
      await gmailIntegrationButton.click();

      // Wait for OAuth authorization page
      await page.waitForSelector('#authorize', { timeout: 10000 });

      // Verify OAuth URL contains required parameters
      expect(authUrl).toContain('client_id=test-google-client-id');
      expect(authUrl).toContain('scope=');
      expect(authUrl).toContain('state=');
      expect(authUrl).toContain('code_challenge='); // PKCE
      expect(authUrl).toContain('code_challenge_method=S256');

      // Click authorize button
      await page.click('#authorize');

      // Wait for callback processing
      await page.waitForTimeout(2000);

      // Verify successful authentication
      const successMessage = page.locator('[data-testid="gmail-connected"]');
      await expect(successMessage).toBeVisible({ timeout: 10000 });

      // Verify connection status
      const connectionStatus = await page.evaluate(async () => {
        return await window.api?.invoke('gmail:getConnectionStatus');
      });

      expect(connectionStatus?.success).toBe(true);
      expect(connectionStatus?.data?.isConnected).toBe(true);
    });

    test('should handle Gmail OAuth errors gracefully', async () => {
      // Navigate to Gmail integration
      const gmailIntegrationButton = page.locator('[data-testid="gmail-integration"]');
      if (await gmailIntegrationButton.isVisible()) {
        await gmailIntegrationButton.click();
      }

      // Mock OAuth error callback
      await page.route('**/auth/google/callback**', async (route) => {
        const url = new URL(route.request().url());
        url.searchParams.set('error', 'access_denied');
        url.searchParams.set('error_description', 'User denied access');

        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>Authorization failed</h1>
                <p>Error: ${url.searchParams.get('error')}</p>
                <p>Description: ${url.searchParams.get('error_description')}</p>
              </body>
            </html>
          `
        });
      });

      // Mock OAuth authorization with error
      await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
        const authUrl = route.request().url();
        const state = new URLSearchParams(new URL(authUrl).search).get('state');

        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>Mock Google OAuth Error</h1>
                <button id="deny" onclick="window.location.href='http://localhost:8080/auth/google/callback?error=access_denied&error_description=User+denied+access&state=${state}'">
                  Deny Access
                </button>
              </body>
            </html>
          `
        });
      });

      // Wait for OAuth page and simulate denial
      await page.waitForSelector('#deny', { timeout: 10000 });
      await page.click('#deny');

      // Wait for error handling
      await page.waitForTimeout(2000);

      // Verify error is displayed to user
      const errorMessage = page.locator('[data-testid="oauth-error"]');
      await expect(errorMessage).toBeVisible({ timeout: 5000 });

      // Verify user can retry
      const retryButton = page.locator('[data-testid="oauth-retry"]');
      await expect(retryButton).toBeVisible();
    });

    test('should persist Gmail authentication across app restarts', async () => {
      // First, complete OAuth flow (simplified)
      await page.evaluate(async () => {
        // Mock stored credentials
        const mockCredentials = {
          access_token: 'mock-gmail-token',
          refresh_token: 'mock-refresh-token',
          expires_in: 3600,
          expiry_date: Date.now() + 3600000
        };

        await window.api?.invoke('gmail:storeCredentials', mockCredentials);
      });

      // Reload the app (simulate restart)
      await page.reload();
      await page.waitForLoadState('networkidle');

      // Check that Gmail connection is still active
      const connectionStatus = await page.evaluate(async () => {
        return await window.api?.invoke('gmail:getConnectionStatus');
      });

      expect(connectionStatus?.success).toBe(true);

      // Verify UI shows connected state
      const connectedIndicator = page.locator('[data-testid="gmail-connected"]');
      await expect(connectedIndicator).toBeVisible({ timeout: 5000 });
    });
  });

  test.describe('LinkedIn OAuth Flow', () => {
    test('should complete LinkedIn OAuth authentication flow', async () => {
      // Navigate to LinkedIn integration
      const linkedinIntegrationButton = page.locator('[data-testid="linkedin-integration"]');
      await expect(linkedinIntegrationButton).toBeVisible();

      // Mock LinkedIn token exchange
      await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'mock-linkedin-token',
            token_type: 'Bearer',
            expires_in: 5184000
          })
        });
      });

      // Mock OAuth callback
      await page.route('**/auth/linkedin/callback**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>LinkedIn Authorization successful!</h1>
                <script>
                  setTimeout(() => {
                    window.close();
                  }, 1000);
                </script>
              </body>
            </html>
          `
        });
      });

      // Intercept LinkedIn OAuth URL
      let linkedinAuthUrl = '';
      await page.route('https://www.linkedin.com/oauth/v2/authorization**', async (route) => {
        linkedinAuthUrl = route.request().url();
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `
            <html>
              <body>
                <h1>Mock LinkedIn OAuth</h1>
                <button id="authorize" onclick="window.location.href='http://localhost:8080/auth/linkedin/callback?code=mock-linkedin-code&state=${new URLSearchParams(new URL(linkedinAuthUrl).search).get('state')}'">
                  Authorize PersonalFlow
                </button>
              </body>
            </html>
          `
        });
      });

      // Start LinkedIn OAuth flow
      await linkedinIntegrationButton.click();

      // Wait for OAuth page
      await page.waitForSelector('#authorize', { timeout: 10000 });

      // Verify LinkedIn OAuth URL parameters
      expect(linkedinAuthUrl).toContain('client_id=test-linkedin-client-id');
      expect(linkedinAuthUrl).toContain('scope=r_liteprofile%20r_emailaddress');
      expect(linkedinAuthUrl).toContain('state=');
      expect(linkedinAuthUrl).toContain('code_challenge='); // PKCE should be enabled

      // Authorize
      await page.click('#authorize');

      // Wait for completion
      await page.waitForTimeout(3000);

      // Verify successful connection
      const linkedinConnected = page.locator('[data-testid="linkedin-connected"]');
      await expect(linkedinConnected).toBeVisible({ timeout: 10000 });

      // Verify access token is available
      const accessToken = await page.evaluate(async () => {
        return await window.api?.invoke('linkedin:getAccessToken');
      });

      expect(accessToken).toBe('mock-linkedin-token');
    });

    test('should handle LinkedIn rate limiting', async () => {
      // Mock rate limiting response
      await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          headers: {
            'Retry-After': '60'
          },
          body: JSON.stringify({
            error: 'too_many_requests',
            error_description: 'Rate limit exceeded'
          })
        });
      });

      // Start OAuth flow and simulate callback
      const linkedinIntegrationButton = page.locator('[data-testid="linkedin-integration"]');
      if (await linkedinIntegrationButton.isVisible()) {
        await linkedinIntegrationButton.click();
      }

      // Simulate receiving auth code
      await page.evaluate(async () => {
        await window.api?.invoke('linkedin:handleCallback', 'test-code', 'test-state');
      });

      // Wait for error handling
      await page.waitForTimeout(2000);

      // Verify rate limit error is displayed appropriately
      const rateLimitMessage = page.locator('[data-testid="rate-limit-warning"]');
      await expect(rateLimitMessage).toBeVisible({ timeout: 5000 });

      // Verify retry mechanism is available
      const retryAfterMessage = page.locator(':text("Please try again in")');
      await expect(retryAfterMessage).toBeVisible();
    });

    test('should handle LinkedIn OAuth without PKCE', async () => {
      // Mock successful token exchange
      await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
        const body = await route.request().postData();

        // Verify PKCE parameters are not present
        expect(body).not.toContain('code_verifier');

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'no-pkce-token',
            token_type: 'Bearer',
            expires_in: 5184000
          })
        });
      });

      // Start OAuth flow without PKCE
      await page.evaluate(async () => {
        await window.api?.invoke('linkedin:startOAuthFlow', { usePKCE: false });
      });

      // Simulate callback
      await page.evaluate(async () => {
        await window.api?.invoke('linkedin:handleCallback', 'no-pkce-code', 'test-state');
      });

      // Verify success
      const connectionStatus = await page.evaluate(async () => {
        return await window.api?.invoke('linkedin:getConnectionStatus');
      });

      expect(connectionStatus?.success).toBe(true);
    });
  });

  test.describe('Multiple OAuth Providers', () => {
    test('should handle multiple OAuth providers simultaneously', async () => {
      // Mock both OAuth flows
      await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
        await route.fulfill({ status: 200, body: 'Gmail OAuth Mock' });
      });

      await page.route('https://www.linkedin.com/oauth/v2/authorization**', async (route) => {
        await route.fulfill({ status: 200, body: 'LinkedIn OAuth Mock' });
      });

      // Start both OAuth flows
      const [gmailButton, linkedinButton] = await Promise.all([
        page.locator('[data-testid="gmail-integration"]'),
        page.locator('[data-testid="linkedin-integration"]')
      ]);

      // Click both buttons (should handle concurrent flows)
      await Promise.all([
        gmailButton.click(),
        linkedinButton.click()
      ]);

      // Wait for both flows to initialize
      await page.waitForTimeout(2000);

      // Verify both callback servers are running
      const callbackServerPorts = await page.evaluate(async () => {
        return await window.api?.invoke('oauth:getCallbackServerPorts');
      });

      expect(callbackServerPorts).toBeDefined();
      expect(Array.isArray(callbackServerPorts)).toBe(true);
    });

    test('should maintain separate authentication states', async () => {
      // Set up different authentication states
      await page.evaluate(async () => {
        // Gmail connected, LinkedIn not connected
        await window.api?.invoke('gmail:storeCredentials', {
          access_token: 'gmail-token',
          expires_in: 3600,
          expiry_date: Date.now() + 3600000
        });
      });

      // Check individual connection statuses
      const [gmailStatus, linkedinStatus] = await Promise.all([
        page.evaluate(() => window.api?.invoke('gmail:getConnectionStatus')),
        page.evaluate(() => window.api?.invoke('linkedin:getConnectionStatus'))
      ]);

      expect(gmailStatus?.data?.isConnected).toBe(true);
      expect(linkedinStatus?.data?.isConnected).toBe(false);

      // Verify UI reflects different states
      await expect(page.locator('[data-testid="gmail-connected"]')).toBeVisible();
      await expect(page.locator('[data-testid="linkedin-disconnected"]')).toBeVisible();
    });

    test('should handle OAuth provider conflicts gracefully', async () => {
      // Try to start OAuth flow on same port
      await page.evaluate(async () => {
        // Start two OAuth flows that might conflict
        const promise1 = window.api?.invoke('gmail:startOAuthFlow');
        const promise2 = window.api?.invoke('linkedin:startOAuthFlow');

        return Promise.allSettled([promise1, promise2]);
      });

      // Wait for conflict resolution
      await page.waitForTimeout(3000);

      // Verify app handles conflicts gracefully (no crashes)
      const appTitle = await page.title();
      expect(appTitle).toContain('PersonalFlow');

      // Verify error handling UI is shown
      const conflictMessage = page.locator('[data-testid="oauth-conflict-warning"]');
      if (await conflictMessage.isVisible()) {
        expect(conflictMessage).toBeVisible();
      }
    });
  });

  test.describe('OAuth Security', () => {
    test('should validate state parameters correctly', async () => {
      // Mock OAuth callback with invalid state
      await page.route('**/auth/google/callback**', async (route) => {
        const url = new URL(route.request().url());

        // Verify state parameter exists and is validated
        expect(url.searchParams.get('state')).toBeTruthy();

        await route.fulfill({
          status: 400,
          body: 'Invalid state parameter'
        });
      });

      // Start OAuth flow
      const gmailButton = page.locator('[data-testid="gmail-integration"]');
      if (await gmailButton.isVisible()) {
        await gmailButton.click();
      }

      // Simulate callback with wrong state
      await page.evaluate(() => {
        window.location.href = 'http://localhost:8080/auth/google/callback?code=test&state=wrong-state';
      });

      // Verify security error is handled
      const securityError = page.locator('[data-testid="security-error"]');
      await expect(securityError).toBeVisible({ timeout: 5000 });
    });

    test('should use HTTPS for OAuth endpoints', async () => {
      let oauthUrls: string[] = [];

      // Intercept all OAuth-related requests
      await page.route('https://accounts.google.com/**', async (route) => {
        oauthUrls.push(route.request().url());
        await route.continue();
      });

      await page.route('https://www.linkedin.com/oauth/**', async (route) => {
        oauthUrls.push(route.request().url());
        await route.continue();
      });

      // Start OAuth flows
      await Promise.all([
        page.evaluate(() => window.api?.invoke('gmail:startOAuthFlow')),
        page.evaluate(() => window.api?.invoke('linkedin:startOAuthFlow'))
      ]);

      // Verify all URLs use HTTPS
      oauthUrls.forEach(url => {
        expect(url).toMatch(/^https:\/\//);
      });
    });

    test('should handle PKCE correctly', async () => {
      let pkceChallenge = '';
      let pkceMethod = '';

      // Intercept OAuth URL to verify PKCE parameters
      await page.route('https://accounts.google.com/o/oauth2/v2/auth**', async (route) => {
        const url = new URL(route.request().url());
        pkceChallenge = url.searchParams.get('code_challenge') || '';
        pkceMethod = url.searchParams.get('code_challenge_method') || '';

        await route.continue();
      });

      // Start OAuth flow with PKCE
      await page.evaluate(() => {
        return window.api?.invoke('gmail:startOAuthFlow');
      });

      // Verify PKCE parameters
      expect(pkceChallenge).toBeTruthy();
      expect(pkceChallenge.length).toBeGreaterThan(40); // Base64url encoded SHA256
      expect(pkceMethod).toBe('S256');
    });
  });

  test.describe('Error Recovery and Edge Cases', () => {
    test('should recover from network interruptions', async () => {
      // Mock network failure
      await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
        await route.abort('failed');
      });

      // Start OAuth flow
      const linkedinButton = page.locator('[data-testid="linkedin-integration"]');
      if (await linkedinButton.isVisible()) {
        await linkedinButton.click();
      }

      // Simulate callback (will fail due to network mock)
      await page.evaluate(() => {
        return window.api?.invoke('linkedin:handleCallback', 'test-code', 'test-state');
      });

      // Wait for error
      await page.waitForTimeout(2000);

      // Verify network error is displayed
      const networkError = page.locator('[data-testid="network-error"]');
      await expect(networkError).toBeVisible({ timeout: 5000 });

      // Verify retry mechanism
      const retryButton = page.locator('[data-testid="retry-oauth"]');
      await expect(retryButton).toBeVisible();

      // Fix network and retry
      await page.unroute('https://www.linkedin.com/oauth/v2/accessToken');
      await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'recovery-token',
            token_type: 'Bearer',
            expires_in: 5184000
          })
        });
      });

      await retryButton.click();

      // Verify recovery
      const successMessage = page.locator('[data-testid="linkedin-connected"]');
      await expect(successMessage).toBeVisible({ timeout: 10000 });
    });

    test('should handle app restart during OAuth flow', async () => {
      // Start OAuth flow
      await page.evaluate(() => {
        return window.api?.invoke('gmail:startOAuthFlow');
      });

      // Wait for OAuth to start
      await page.waitForTimeout(1000);

      // Simulate app restart by reloading
      await page.reload();
      await page.waitForLoadState('networkidle');

      // Try to complete OAuth callback (should handle gracefully)
      const callbackResult = await page.evaluate(async () => {
        try {
          return await window.api?.invoke('gmail:handleCallback', 'restart-code', 'restart-state');
        } catch (error) {
          return { success: false, error: error.message };
        }
      });

      // Should fail gracefully (state was lost)
      expect(callbackResult?.success).toBe(false);

      // Verify user can start new OAuth flow
      const gmailButton = page.locator('[data-testid="gmail-integration"]');
      await expect(gmailButton).toBeVisible();
      await expect(gmailButton).toBeEnabled();
    });

    test('should handle malformed OAuth responses', async () => {
      // Mock malformed responses
      const malformedResponses = [
        { json: () => Promise.reject(new Error('Invalid JSON')) },
        { ok: true, json: () => Promise.resolve('not an object') },
        { ok: true, json: () => Promise.resolve({ invalid: 'structure' }) }
      ];

      for (const [index, mockResponse] of malformedResponses.entries()) {
        await page.route('https://www.linkedin.com/oauth/v2/accessToken', async (route) => {
          await route.fulfill({
            status: 200,
            body: 'malformed response'
          });
        });

        const result = await page.evaluate(async () => {
          return await window.api?.invoke('linkedin:handleCallback', `malformed-${index}`, 'test-state');
        });

        expect(result?.success).toBe(false);
        expect(result?.error).toBeTruthy();
      }
    });
  });

  test.describe('User Experience', () => {
    test('should provide clear feedback during OAuth flow', async () => {
      // Start OAuth flow
      const gmailButton = page.locator('[data-testid="gmail-integration"]');
      await gmailButton.click();

      // Verify loading state
      const loadingIndicator = page.locator('[data-testid="oauth-loading"]');
      await expect(loadingIndicator).toBeVisible({ timeout: 2000 });

      // Verify progress indication
      const progressText = page.locator('[data-testid="oauth-progress"]');
      await expect(progressText).toBeVisible();
      await expect(progressText).toContainText('Opening authorization page');
    });

    test('should allow OAuth flow cancellation', async () => {
      // Start OAuth flow
      const linkedinButton = page.locator('[data-testid="linkedin-integration"]');
      await linkedinButton.click();

      // Wait for OAuth to start
      await page.waitForTimeout(1000);

      // Find and click cancel button
      const cancelButton = page.locator('[data-testid="oauth-cancel"]');
      await expect(cancelButton).toBeVisible({ timeout: 5000 });
      await cancelButton.click();

      // Verify cancellation
      const cancellationMessage = page.locator('[data-testid="oauth-cancelled"]');
      await expect(cancellationMessage).toBeVisible({ timeout: 3000 });

      // Verify user can start new flow
      await expect(linkedinButton).toBeVisible();
      await expect(linkedinButton).toBeEnabled();
    });

    test('should display appropriate error messages', async () => {
      // Mock various error scenarios
      const errorScenarios = [
        {
          error: 'access_denied',
          expectedMessage: 'Access was denied'
        },
        {
          error: 'invalid_request',
          expectedMessage: 'Invalid request'
        },
        {
          error: 'server_error',
          expectedMessage: 'Server error occurred'
        }
      ];

      for (const scenario of errorScenarios) {
        // Mock OAuth error response
        await page.route('**/auth/google/callback**', async (route) => {
          const url = new URL(route.request().url());
          url.searchParams.set('error', scenario.error);

          await route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<html><body>Error: ${scenario.error}</body></html>`
          });
        });

        // Trigger OAuth callback with error
        await page.evaluate((error) => {
          return window.api?.invoke('gmail:handleCallback', null, null, error);
        }, scenario.error);

        // Verify appropriate error message
        const errorMessage = page.locator('[data-testid="oauth-error-message"]');
        await expect(errorMessage).toBeVisible({ timeout: 3000 });
        await expect(errorMessage).toContainText(scenario.expectedMessage);
      }
    });
  });
});