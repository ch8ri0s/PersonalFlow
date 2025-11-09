/**
 * Code Quality Tests - GmailConnector Security Issues
 *
 * Tests for CRITICAL Issue #2: Environment Variable Side Effects
 * From: CODE_QUALITY_REVIEW_2025-11-04.md
 *
 * These tests verify that GmailConnector does NOT mutate process.env
 * which causes:
 * - Race conditions with concurrent authentications
 * - Security issues (credentials leak into environment)
 * - Violates RFC 8252 compliance
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailConnector } from '../../../src/services/kg/integrations/connectors/GmailConnector';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../../src/services/kg/SettingsService';

// Mock services
const mockEntityService = {
  createEntity: vi.fn(),
  getEntity: vi.fn(),
} as unknown as EntityService;

const mockSettingsService = {
  getSetting: vi.fn(),
  updateSetting: vi.fn(),
} as unknown as SettingsService;

// Mock GmailService
vi.mock('../../../src/services/kg/integrations/GmailService', () => ({
  GmailService: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    startOAuthFlow: vi.fn().mockResolvedValue({
      success: true,
      data: {
        auth_url: 'https://accounts.google.com/oauth',
        state: 'test-state',
        integration_id: 'test-integration',
      },
    }),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    disconnect: vi.fn().mockResolvedValue({ success: true }),
  })),
}));

describe('GmailConnector - Security: Environment Variable Isolation', () => {
  let connector: GmailConnector;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    vi.clearAllMocks();
    // Capture original environment
    originalEnv = { ...process.env };

    // Clear Google-related env vars
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;

    connector = new GmailConnector(mockEntityService, mockSettingsService);
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;
  });

  describe('CRITICAL: authenticate() should NOT mutate process.env', () => {
    it('should NOT set process.env.GOOGLE_CLIENT_ID', async () => {
      const credentials = {
        client_id: 'test-client-id-123',
      };

      await connector.authenticate(credentials);

      // CRITICAL: This should NOT be set in process.env
      expect(process.env.GOOGLE_CLIENT_ID).toBeUndefined();
    });

    it('should NOT set process.env.GOOGLE_CLIENT_SECRET', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'super-secret-value',
      };

      await connector.authenticate(credentials);

      // CRITICAL: Secrets should NEVER leak to environment
      expect(process.env.GOOGLE_CLIENT_SECRET).toBeUndefined();
    });

    it('should NOT set process.env.GOOGLE_REDIRECT_URI', async () => {
      const credentials = {
        client_id: 'test-client-id',
        redirect_uri: 'http://localhost:3000/callback',
      };

      await connector.authenticate(credentials);

      expect(process.env.GOOGLE_REDIRECT_URI).toBeUndefined();
    });
  });

  describe('CRITICAL: Concurrent authentication isolation', () => {
    it('should handle concurrent authentications without race conditions', async () => {
      const credentials1 = {
        client_id: 'client-id-user-1',
        client_secret: 'secret-user-1',
      };

      const credentials2 = {
        client_id: 'client-id-user-2',
        client_secret: 'secret-user-2',
      };

      // Simulate concurrent authentication attempts
      const [result1, result2] = await Promise.all([
        connector.authenticate(credentials1),
        connector.authenticate(credentials2),
      ]);

      // Both should succeed
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // Environment should NOT be polluted with either user's credentials
      expect(process.env.GOOGLE_CLIENT_ID).toBeUndefined();
      expect(process.env.GOOGLE_CLIENT_SECRET).toBeUndefined();
    });

    it('should pass credentials directly to service, not via environment', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      await connector.authenticate(credentials);

      // The service should receive credentials as parameters
      // NOT by reading process.env
      const gmailService = (connector as any).gmailService;

      // Verify service was initialized (implementation should pass credentials)
      expect(gmailService.initialize).toHaveBeenCalled();
      expect(gmailService.startOAuthFlow).toHaveBeenCalled();
    });
  });

  describe('CRITICAL: Environment variable pollution prevention', () => {
    it('should not pollute environment even after multiple auth calls', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
      };

      // Call authenticate multiple times
      await connector.authenticate(credentials);
      await connector.authenticate({ ...credentials, client_id: 'different-id' });
      await connector.authenticate({ ...credentials, client_secret: 'different-secret' });

      // Environment should still be clean
      expect(process.env.GOOGLE_CLIENT_ID).toBeUndefined();
      expect(process.env.GOOGLE_CLIENT_SECRET).toBeUndefined();
      expect(process.env.GOOGLE_REDIRECT_URI).toBeUndefined();
    });

    it('should isolate credentials between different connector instances', async () => {
      const connector1 = new GmailConnector(mockEntityService, mockSettingsService);
      const connector2 = new GmailConnector(mockEntityService, mockSettingsService);

      await connector1.authenticate({ client_id: 'connector-1-id' });
      await connector2.authenticate({ client_id: 'connector-2-id' });

      // No environment pollution
      expect(process.env.GOOGLE_CLIENT_ID).toBeUndefined();
    });
  });

  describe('CRITICAL: Credentials should be passed as parameters', () => {
    it('should accept credentials as constructor parameter or method argument', async () => {
      // Current implementation accepts credentials in authenticate()
      // Future implementation should pass to constructor or service method
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
      };

      const result = await connector.authenticate(credentials);

      // Should succeed without touching process.env
      expect(result.success).toBe(true);
      expect(process.env.GOOGLE_CLIENT_ID).toBeUndefined();
    });

    it('should support RFC 8252 (no client_secret required for native apps)', async () => {
      // RFC 8252: Native apps SHOULD NOT use client_secret
      const credentials = {
        client_id: 'test-client-id',
        // NO client_secret - PKCE provides security
      };

      const result = await connector.authenticate(credentials);

      // Should succeed with only client_id
      expect(result.success).toBe(true);

      // Verify no secrets in environment
      expect(process.env.GOOGLE_CLIENT_SECRET).toBeUndefined();
    });
  });

  describe('Security: Credential leakage prevention', () => {
    it('should not expose credentials in error messages', async () => {
      const credentials = {
        client_id: 'sensitive-client-id',
        client_secret: 'super-secret-password',
      };

      // Mock service to throw error
      const gmailService = (connector as any).gmailService;
      gmailService.startOAuthFlow.mockResolvedValue({
        success: false,
        error: 'OAuth failed',
      });

      const result = await connector.authenticate(credentials);

      // Error message should NOT contain credentials
      expect(result.error).toBeDefined();
      expect(result.error).not.toContain('sensitive-client-id');
      expect(result.error).not.toContain('super-secret-password');
    });

    it('should not log credentials in activity logs', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
      };

      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await connector.authenticate(credentials);

      // Check all console logs don't contain credentials
      const allCalls = [...logSpy.mock.calls, ...errorSpy.mock.calls];
      const allLogs = allCalls.map(call => JSON.stringify(call)).join('\n');

      expect(allLogs).not.toContain('test-secret');

      logSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });
});
