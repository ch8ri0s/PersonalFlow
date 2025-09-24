/**
 * End-to-End tests for OAuth authentication flows
 * Tests complete user journeys from login to API usage
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { _electron as electron } from 'playwright';
import { BrowserWindow, app } from 'electron';
import type { ElectronApplication, Page } from 'playwright';
import * as path from 'path';
import * as http from 'http';

// Mock OAuth providers server
class MockOAuthProvider {
  private server: http.Server;
  private port: number;
  private authCodes: Map<string, any> = new Map();
  private tokens: Map<string, any> = new Map();

  constructor(private provider: 'google' | 'linkedin') {
    this.port = provider === 'google' ? 9001 : 9002;
  }

  async start(): Promise<void> {
    return new Promise((resolve) => {
      this.server = http.createServer((req, res) => {
        const url = new URL(req.url!, `http://localhost:${this.port}`);

        // Handle authorization endpoint
        if (url.pathname === '/oauth/authorize') {
          const state = url.searchParams.get('state');
          const redirectUri = url.searchParams.get('redirect_uri');
          const codeChallenge = url.searchParams.get('code_challenge');

          // Generate auth code
          const code = `${this.provider}_code_${Date.now()}`;
          this.authCodes.set(code, {
            state,
            codeChallenge,
            timestamp: Date.now()
          });

          // Redirect back with code
          res.writeHead(302, {
            Location: `${redirectUri}?code=${code}&state=${state}`
          });
          res.end();

        // Handle token endpoint
        } else if (url.pathname === '/oauth/token') {
          let body = '';
          req.on('data', chunk => body += chunk);
          req.on('end', () => {
            const params = new URLSearchParams(body);
            const code = params.get('code');
            const codeVerifier = params.get('code_verifier');

            // Verify PKCE if present
            const authData = this.authCodes.get(code!);
            if (authData && codeVerifier) {
              // Verify code challenge (simplified)
              const isValid = true; // Would verify SHA256 in real implementation

              if (isValid) {
                const token = {
                  access_token: `${this.provider}_access_${Date.now()}`,
                  refresh_token: `${this.provider}_refresh_${Date.now()}`,
                  expires_in: 3600,
                  token_type: 'Bearer'
                };

                this.tokens.set(token.access_token, {
                  provider: this.provider,
                  timestamp: Date.now()
                });

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(token));
              } else {
                res.writeHead(401);
                res.end(JSON.stringify({ error: 'invalid_grant' }));
              }
            } else {
              res.writeHead(400);
              res.end(JSON.stringify({ error: 'invalid_request' }));
            }
          });

        // Handle user info endpoint
        } else if (url.pathname === '/userinfo') {
          const authHeader = req.headers.authorization;
          const token = authHeader?.replace('Bearer ', '');

          if (this.tokens.has(token!)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              email: `test@${this.provider}.com`,
              name: `Test ${this.provider} User`,
              id: `${this.provider}_user_123`
            }));
          } else {
            res.writeHead(401);
            res.end(JSON.stringify({ error: 'unauthorized' }));
          }
        }
      });

      this.server.listen(this.port, () => resolve());
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => resolve());
    });
  }

  getAuthUrl(): string {
    return `http://localhost:${this.port}/oauth/authorize`;
  }

  getTokenUrl(): string {
    return `http://localhost:${this.port}/oauth/token`;
  }
}

describe('OAuth E2E Authentication Flows', () => {
  let electronApp: ElectronApplication;
  let mainWindow: Page;
  let googleProvider: MockOAuthProvider;
  let linkedInProvider: MockOAuthProvider;

  beforeAll(async () => {
    // Start mock OAuth providers
    googleProvider = new MockOAuthProvider('google');
    linkedInProvider = new MockOAuthProvider('linkedin');

    await googleProvider.start();
    await linkedInProvider.start();

    // Set environment variables for mock providers
    process.env.GOOGLE_OAUTH_URL = googleProvider.getAuthUrl();
    process.env.GOOGLE_TOKEN_URL = googleProvider.getTokenUrl();
    process.env.LINKEDIN_OAUTH_URL = linkedInProvider.getAuthUrl();
    process.env.LINKEDIN_TOKEN_URL = linkedInProvider.getTokenUrl();
    process.env.NODE_ENV = 'test';

    // Start Electron app
    electronApp = await electron.launch({
      args: [path.join(__dirname, '../../../src/main/index.ts')],
      env: {
        ...process.env,
        ELECTRON_IS_E2E: '1'
      }
    });

    mainWindow = await electronApp.firstWindow();
  });

  afterAll(async () => {
    await electronApp.close();
    await googleProvider.stop();
    await linkedInProvider.stop();
  });

  beforeEach(async () => {
    // Clear any stored credentials
    await mainWindow.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  });

  describe('Gmail OAuth Flow', () => {
    it('should complete full Gmail OAuth authentication', async () => {
      // Navigate to settings
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.waitForSelector('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="integrations-tab"]');

      // Find Gmail integration
      const gmailCard = await mainWindow.waitForSelector('[data-testid="gmail-integration"]');
      expect(gmailCard).toBeTruthy();

      // Start OAuth flow
      await mainWindow.click('[data-testid="gmail-connect-button"]');

      // Wait for OAuth to complete (mock provider redirects immediately)
      await mainWindow.waitForTimeout(2000);

      // Verify connection status
      const statusText = await mainWindow.textContent('[data-testid="gmail-status"]');
      expect(statusText).toContain('Connected');
      expect(statusText).toContain('test@google.com');
    });

    it('should handle Gmail OAuth cancellation', async () => {
      // Navigate to Gmail settings
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');

      // Start OAuth flow
      await mainWindow.click('[data-testid="gmail-connect-button"]');

      // Simulate user cancellation (close OAuth window)
      await electronApp.evaluate(async ({ BrowserWindow }) => {
        const windows = BrowserWindow.getAllWindows();
        const oauthWindow = windows.find(w => w.getTitle().includes('Sign in'));
        if (oauthWindow) {
          oauthWindow.close();
        }
      });

      // Verify error message
      const errorMessage = await mainWindow.waitForSelector('[data-testid="oauth-error"]');
      const errorText = await errorMessage.textContent();
      expect(errorText).toContain('cancelled');
    });

    it('should refresh Gmail tokens automatically', async () => {
      // Complete initial OAuth
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Fast-forward time to near token expiry
      await mainWindow.evaluate(() => {
        const originalDateNow = Date.now;
        Date.now = () => originalDateNow() + 3500000; // 58 minutes later
      });

      // Trigger an API call that requires authentication
      await mainWindow.click('[data-testid="sync-gmail-button"]');

      // Verify token was refreshed (no re-authentication required)
      await mainWindow.waitForSelector('[data-testid="gmail-sync-success"]', {
        timeout: 5000
      });

      const syncMessage = await mainWindow.textContent('[data-testid="gmail-sync-success"]');
      expect(syncMessage).toContain('synced successfully');
    });

    it('should disconnect Gmail properly', async () => {
      // Connect first
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Disconnect
      await mainWindow.click('[data-testid="gmail-disconnect-button"]');

      // Confirm disconnection
      const confirmDialog = await mainWindow.waitForSelector('[data-testid="confirm-dialog"]');
      await mainWindow.click('[data-testid="confirm-disconnect"]');

      // Verify disconnected state
      await mainWindow.waitForSelector('[data-testid="gmail-connect-button"]');
      const statusText = await mainWindow.textContent('[data-testid="gmail-status"]');
      expect(statusText).toContain('Not connected');
    });
  });

  describe('LinkedIn OAuth Flow', () => {
    it('should complete full LinkedIn OAuth authentication', async () => {
      // Navigate to LinkedIn integration
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');

      const linkedInCard = await mainWindow.waitForSelector('[data-testid="linkedin-integration"]');
      expect(linkedInCard).toBeTruthy();

      // Start OAuth flow
      await mainWindow.click('[data-testid="linkedin-connect-button"]');

      // Wait for OAuth to complete
      await mainWindow.waitForTimeout(2000);

      // Verify connection status
      const statusText = await mainWindow.textContent('[data-testid="linkedin-status"]');
      expect(statusText).toContain('Connected');
      expect(statusText).toContain('test@linkedin.com');
    });

    it('should handle LinkedIn session expiry', async () => {
      // Connect LinkedIn
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="linkedin-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Simulate token expiry (LinkedIn doesn't have refresh tokens)
      await mainWindow.evaluate(() => {
        const originalDateNow = Date.now;
        Date.now = () => originalDateNow() + 7200000; // 2 hours later
      });

      // Try to use LinkedIn API
      await mainWindow.click('[data-testid="fetch-linkedin-profile"]');

      // Should prompt for re-authentication
      const reauthPrompt = await mainWindow.waitForSelector('[data-testid="reauth-required"]');
      const promptText = await reauthPrompt.textContent();
      expect(promptText).toContain('Please sign in again');
    });

    it('should validate PKCE implementation for LinkedIn', async () => {
      // Intercept network requests to verify PKCE parameters
      const requests: any[] = [];

      await mainWindow.route('**/*', (route, request) => {
        requests.push({
          url: request.url(),
          method: request.method(),
          postData: request.postData()
        });
        route.continue();
      });

      // Start LinkedIn OAuth
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="linkedin-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Find authorization request
      const authRequest = requests.find(r =>
        r.url.includes('/oauth/authorize')
      );

      expect(authRequest).toBeDefined();
      expect(authRequest.url).toContain('code_challenge=');
      expect(authRequest.url).toContain('code_challenge_method=S256');

      // Find token exchange request
      const tokenRequest = requests.find(r =>
        r.url.includes('/oauth/token') && r.method === 'POST'
      );

      expect(tokenRequest).toBeDefined();
      expect(tokenRequest.postData).toContain('code_verifier=');
    });
  });

  describe('Multi-Provider Scenarios', () => {
    it('should handle multiple OAuth providers simultaneously', async () => {
      // Connect Gmail
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(1000);

      // Connect LinkedIn
      await mainWindow.click('[data-testid="linkedin-connect-button"]');
      await mainWindow.waitForTimeout(1000);

      // Verify both are connected
      const gmailStatus = await mainWindow.textContent('[data-testid="gmail-status"]');
      const linkedInStatus = await mainWindow.textContent('[data-testid="linkedin-status"]');

      expect(gmailStatus).toContain('Connected');
      expect(linkedInStatus).toContain('Connected');

      // Use both APIs
      await mainWindow.click('[data-testid="sync-gmail-button"]');
      await mainWindow.click('[data-testid="fetch-linkedin-profile"]');

      // Verify both operations succeed
      await mainWindow.waitForSelector('[data-testid="gmail-sync-success"]');
      await mainWindow.waitForSelector('[data-testid="linkedin-profile-loaded"]');
    });

    it('should maintain provider isolation during errors', async () => {
      // Connect Gmail successfully
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(1000);

      // Simulate LinkedIn connection failure
      await linkedInProvider.stop();
      await mainWindow.click('[data-testid="linkedin-connect-button"]');

      // Wait for error
      await mainWindow.waitForSelector('[data-testid="linkedin-error"]');

      // Gmail should still work
      await mainWindow.click('[data-testid="sync-gmail-button"]');
      await mainWindow.waitForSelector('[data-testid="gmail-sync-success"]');

      // Restart LinkedIn provider for other tests
      await linkedInProvider.start();
    });

    it('should handle concurrent OAuth flows', async () => {
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');

      // Start both OAuth flows simultaneously
      const gmailPromise = mainWindow.click('[data-testid="gmail-connect-button"]');
      const linkedInPromise = mainWindow.click('[data-testid="linkedin-connect-button"]');

      await Promise.all([gmailPromise, linkedInPromise]);
      await mainWindow.waitForTimeout(3000);

      // Both should complete successfully
      const gmailStatus = await mainWindow.textContent('[data-testid="gmail-status"]');
      const linkedInStatus = await mainWindow.textContent('[data-testid="linkedin-status"]');

      expect(gmailStatus).toContain('Connected');
      expect(linkedInStatus).toContain('Connected');
    });
  });

  describe('Security Validations', () => {
    it('should prevent CSRF attacks with state validation', async () => {
      // Attempt OAuth with invalid state
      await mainWindow.evaluate(async () => {
        // Directly call OAuth callback with mismatched state
        const event = new CustomEvent('oauth-callback', {
          detail: {
            code: 'malicious_code',
            state: 'invalid_state'
          }
        });
        window.dispatchEvent(event);
      });

      // Should show security error
      const errorMessage = await mainWindow.waitForSelector('[data-testid="security-error"]');
      const errorText = await errorMessage.textContent();
      expect(errorText).toContain('Security validation failed');
    });

    it('should validate redirect URIs', async () => {
      // Attempt to use unauthorized redirect URI
      await mainWindow.evaluate(async () => {
        // Try to override redirect URI
        localStorage.setItem('oauth_redirect_uri', 'https://evil.com/callback');
      });

      // Start OAuth flow
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');

      // Should fail with security error
      const errorMessage = await mainWindow.waitForSelector('[data-testid="redirect-error"]');
      const errorText = await errorMessage.textContent();
      expect(errorText).toContain('Invalid redirect');
    });

    it('should store credentials securely', async () => {
      // Connect Gmail
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Try to access credentials directly
      const credentials = await mainWindow.evaluate(() => {
        // Attempt to read from localStorage
        const stored = localStorage.getItem('gmail_credentials');
        return stored;
      });

      // Credentials should not be in plain text
      expect(credentials).toBeNull();

      // Verify credentials are encrypted in secure storage
      const encryptedExists = await electronApp.evaluate(async ({ app }) => {
        const fs = require('fs');
        const path = require('path');
        const userDataPath = app.getPath('userData');
        const securePath = path.join(userDataPath, 'secure-keys');
        return fs.existsSync(securePath);
      });

      expect(encryptedExists).toBe(true);
    });
  });

  describe('User Experience', () => {
    it('should show loading states during OAuth', async () => {
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');

      // Start OAuth
      await mainWindow.click('[data-testid="gmail-connect-button"]');

      // Should show loading indicator immediately
      const loadingIndicator = await mainWindow.waitForSelector('[data-testid="oauth-loading"]', {
        timeout: 100
      });
      expect(loadingIndicator).toBeTruthy();

      // Wait for completion
      await mainWindow.waitForSelector('[data-testid="gmail-status"]:has-text("Connected")', {
        timeout: 5000
      });

      // Loading should be gone
      const loadingGone = await mainWindow.$('[data-testid="oauth-loading"]');
      expect(loadingGone).toBeNull();
    });

    it('should persist OAuth connections across app restarts', async () => {
      // Connect Gmail
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');
      await mainWindow.waitForTimeout(2000);

      // Simulate app restart
      const windows = await electronApp.windows();
      await windows[0].close();

      const newWindow = await electronApp.firstWindow();
      await newWindow.waitForLoadState();

      // Navigate back to integrations
      await newWindow.click('[data-testid="settings-button"]');
      await newWindow.click('[data-testid="integrations-tab"]');

      // Should still be connected
      const statusText = await newWindow.textContent('[data-testid="gmail-status"]');
      expect(statusText).toContain('Connected');
      expect(statusText).toContain('test@google.com');
    });

    it('should handle network failures gracefully', async () => {
      // Simulate network failure
      await mainWindow.route('**/*', route => {
        route.abort('connectionfailed');
      });

      // Try to connect
      await mainWindow.click('[data-testid="settings-button"]');
      await mainWindow.click('[data-testid="integrations-tab"]');
      await mainWindow.click('[data-testid="gmail-connect-button"]');

      // Should show network error
      const errorMessage = await mainWindow.waitForSelector('[data-testid="network-error"]');
      const errorText = await errorMessage.textContent();
      expect(errorText).toContain('Network error');

      // Should have retry button
      const retryButton = await mainWindow.waitForSelector('[data-testid="retry-button"]');
      expect(retryButton).toBeTruthy();

      // Restore network
      await mainWindow.unroute('**/*');
    });
  });
});