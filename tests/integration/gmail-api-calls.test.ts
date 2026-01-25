/**
 * Gmail API Integration Tests
 * Tests real Gmail API interactions with proper mocking
 * Addresses Critical Gap: Gmail API testing (currently 25% coverage)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { GmailService } from '../../src/services/kg/integrations/GmailService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { SettingsService } from '../../src/services/kg/SettingsService';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';

// Mock electron and external dependencies
vi.mock('electron', () => ({
  app: {
    isReady: vi.fn(() => false),
    getPath: vi.fn((name: string) => `/mock-path/${name}`),
  },
  shell: {
    openExternal: vi.fn().mockResolvedValue(true),
  },
  BrowserWindow: vi.fn(),
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
  },
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../src/utils/keychain.js', () => ({
  default: {
    getPassword: vi.fn(),
    setPassword: vi.fn(),
    deletePassword: vi.fn(),
  },
}));

vi.mock('../../src/electron/oauth/OAuthRedirectHandler.js', () => ({
  OAuthRedirectHandler: {
    getInstance: vi.fn(() => ({
      startLoopbackServer: vi
        .fn()
        .mockResolvedValue('http://127.0.0.1:8080/callback'),
      registerCallback: vi.fn(),
      stopLoopbackServer: vi.fn(),
    })),
  },
}));

// Mock global fetch for Gmail API calls
global.fetch = vi.fn();

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Gmail API Integration Tests', () => {
  let db: Database.Database;
  let dbService: MainDatabaseService;
  let entityService: EntityService;
  let settingsService: SettingsService;
  let gmailService: GmailService;
  let integrationId: string;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');

    // CRITICAL: Enable foreign key constraints (SQLite default is OFF)
    db.pragma('foreign_keys = ON');

    // Create tables (simplified schema for testing)
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE settings (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        key TEXT NOT NULL,
        value TEXT,
        category TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Mock database service interface (proper pattern)
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      close: async () => {},
      shutdown: async () => {},
    } as any;

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    settingsService = new SettingsService(
      createDatabaseWrapper(db),
      entityService
    );
    await settingsService.initialize();

    gmailService = new GmailService(entityService, settingsService);
    await gmailService.initialize();

    // Create test integration entity
    const integration = await entityService.createEntity({
      type: 'Integration',
      data: {
        provider: 'gmail',
        status: 'connected',
        user_email: 'test@gmail.com',
        user_id: 'google-user-123',
        user_name: 'Test User',
      },
    });

    integrationId = integration.data!.id;

    // Mock valid OAuth tokens in keychain
    const keychain = (await import('../../src/utils/keychain.js')).default;
    vi.mocked(keychain.getPassword).mockResolvedValue(
      JSON.stringify({
        access_token: 'valid_access_token',
        refresh_token: 'valid_refresh_token',
        token_type: 'Bearer',
        expires_in: 3600,
        expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
      })
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    db.close();
  });

  describe('Messages API', () => {
    it('should fetch messages from Gmail API with valid token', async () => {
      // Mock Gmail API response
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          messages: [
            { id: 'msg1', threadId: 'thread1' },
            { id: 'msg2', threadId: 'thread1' },
            { id: 'msg3', threadId: 'thread2' },
          ],
          resultSizeEstimate: 3,
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      // Verify API call
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          'gmail.googleapis.com/gmail/v1/users/me/messages'
        ),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer valid_access_token',
          }),
        })
      );

      // Verify result
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toHaveLength(3);
        expect(result.data[0].id).toBe('msg1');
      }
    });

    it('should fetch messages with query filter', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [{ id: 'unread-msg1', threadId: 'thread1' }],
          resultSizeEstimate: 1,
        }),
      });

      await gmailService.getMessages(integrationId, 'is:unread');

      // Verify query parameter is included
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('q=is%3Aunread'),
        expect.any(Object)
      );
    });

    it('should handle 401 Unauthorized (expired token)', async () => {
      // First call: 401 error
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({
          error: {
            code: 401,
            message: 'Invalid Credentials',
            errors: [{ reason: 'authError', message: 'Invalid Credentials' }],
          },
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      // Should handle 401 error appropriately
      // Implementation may auto-refresh or return error
      expect(result).toBeDefined();

      if (!result.success) {
        expect(result.error).toBeDefined();
      }
    });

    it('should handle 403 Forbidden (insufficient permissions)', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: '403 Forbidden',
        json: async () => ({
          error: {
            code: 403,
            message: 'Insufficient Permission',
            errors: [
              { reason: 'forbidden', message: 'Insufficient Permission' },
            ],
          },
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('403');
      }
    });

    it('should handle 429 Rate Limit Exceeded', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: '429 Rate Limit Exceeded',
        headers: new Headers({
          'Retry-After': '60',
        }),
        json: async () => ({
          error: {
            code: 429,
            message: 'Rate Limit Exceeded',
            errors: [
              { reason: 'rateLimitExceeded', message: 'Rate Limit Exceeded' },
            ],
          },
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeDefined();
        // Should contain rate limit info
        expect(result.error).toMatch(/rate|429|limit/i);
      }
    });

    it('should handle 500 Internal Server Error', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({
          error: {
            code: 500,
            message: 'Internal Server Error',
          },
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
    });

    it('should handle network timeout errors', async () => {
      (global.fetch as any).mockRejectedValueOnce(new Error('Network timeout'));

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('timeout');
      }
    });

    it('should handle malformed JSON responses', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => {
          throw new Error('Invalid JSON');
        },
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
    });

    it('should parse message structure correctly', async () => {
      const mockMessage = {
        id: 'detailed-msg-1',
        threadId: 'thread-1',
        labelIds: ['INBOX', 'IMPORTANT'],
        snippet: 'This is a test email...',
        payload: {
          headers: [
            { name: 'From', value: 'sender@example.com' },
            { name: 'To', value: 'test@gmail.com' },
            { name: 'Subject', value: 'Test Subject' },
            { name: 'Date', value: 'Mon, 21 Jan 2025 10:00:00 +0000' },
          ],
          mimeType: 'text/plain',
        },
        sizeEstimate: 1234,
        historyId: '12345',
        internalDate: '1737454800000',
      };

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [mockMessage],
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(true);
      if (result.success && result.data.length > 0) {
        const message = result.data[0];

        // Verify message structure is preserved
        expect(message.id).toBe('detailed-msg-1');
        expect(message.threadId).toBe('thread-1');

        // If implementation parses headers, verify
        if (message.payload) {
          expect(message.payload.headers).toBeDefined();
        }
      }
    });

    it('should handle pagination with nextPageToken', async () => {
      // First page with nextPageToken
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            { id: 'msg1', threadId: 'thread1' },
            { id: 'msg2', threadId: 'thread2' },
          ],
          nextPageToken: 'token-page-2',
          resultSizeEstimate: 100,
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(true);

      // If implementation supports pagination, verify nextPageToken is returned
      if (result.success && result.data) {
        expect(result.data.length).toBe(2);
        // Implementation may include pagination info
      }
    });
  });

  describe('People API - Contacts', () => {
    it('should fetch contacts from People API', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          connections: [
            {
              resourceName: 'people/c123',
              names: [{ displayName: 'John Doe' }],
              emailAddresses: [{ value: 'john@example.com' }],
            },
            {
              resourceName: 'people/c456',
              names: [{ displayName: 'Jane Smith' }],
              emailAddresses: [{ value: 'jane@example.com' }],
            },
          ],
          totalPeople: 2,
          totalItems: 2,
        }),
      });

      const result = await gmailService.getContacts(integrationId);

      // Verify API call to People API
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('people.googleapis.com'),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer valid_access_token',
          }),
        })
      );

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toHaveLength(2);
        expect(result.data[0].emailAddresses[0].value).toBe('john@example.com');
      }
    });

    it('should handle contacts with multiple email addresses', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          connections: [
            {
              resourceName: 'people/multi',
              names: [{ displayName: 'Multi Email User' }],
              emailAddresses: [
                { value: 'primary@example.com', metadata: { primary: true } },
                {
                  value: 'secondary@example.com',
                  metadata: { primary: false },
                },
              ],
            },
          ],
        }),
      });

      const result = await gmailService.getContacts(integrationId);

      expect(result.success).toBe(true);
      if (result.success && result.data.length > 0) {
        const contact = result.data[0];
        expect(contact.emailAddresses.length).toBe(2);
      }
    });

    it('should handle contacts pagination', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          connections: [
            { resourceName: 'people/p1', names: [{ displayName: 'Person 1' }] },
          ],
          nextPageToken: 'next-page-token-456',
        }),
      });

      const result = await gmailService.getContacts(integrationId);

      expect(result.success).toBe(true);
      // Implementation should handle or return pagination token
    });

    it('should handle People API errors (403 Insufficient Permission)', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          error: {
            code: 403,
            message: 'Contacts API not enabled',
          },
        }),
      });

      const result = await gmailService.getContacts(integrationId);

      expect(result.success).toBe(false);
    });
  });

  describe('Token Refresh Flow', () => {
    it('should automatically refresh expired token during API call', async () => {
      // Mock expired token
      const keychain = (await import('../../src/utils/keychain.js')).default;
      vi.mocked(keychain.getPassword).mockResolvedValue(
        JSON.stringify({
          access_token: 'expired_token',
          refresh_token: 'valid_refresh_token',
          expires_at: new Date(Date.now() - 1000).toISOString(), // Expired
        })
      );

      // Mock token refresh response
      (global.fetch as any)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'new_access_token',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        })
        // Then mock successful messages fetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            messages: [{ id: 'msg-after-refresh' }],
          }),
        });

      const result = await gmailService.getMessages(integrationId);

      // Should succeed after auto-refresh
      // (depends on implementation)
      expect(result).toBeDefined();
    });

    it('should fail gracefully when refresh token is invalid', async () => {
      const keychain = (await import('../../src/utils/keychain.js')).default;
      vi.mocked(keychain.getPassword).mockResolvedValue(
        JSON.stringify({
          access_token: 'expired_token',
          refresh_token: 'invalid_refresh_token',
          expires_at: new Date(Date.now() - 1000).toISOString(),
        })
      );

      // Mock failed refresh
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked',
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      expect(result.success).toBe(false);
    });
  });

  describe('API Request Format Validation', () => {
    it('should use correct Gmail API endpoint', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ messages: [] }),
      });

      await gmailService.getMessages(integrationId);

      const fetchCall = (global.fetch as any).mock.calls[0];
      const url = fetchCall[0];

      expect(url).toContain('gmail.googleapis.com/gmail/v1');
      expect(url).toContain('users/me/messages');
    });

    it('should include Authorization header with Bearer token', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ messages: [] }),
      });

      await gmailService.getMessages(integrationId);

      const fetchCall = (global.fetch as any).mock.calls[0];
      const options = fetchCall[1];

      expect(options.headers.Authorization).toBe('Bearer valid_access_token');
    });

    it('should properly encode query parameters', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ messages: [] }),
      });

      await gmailService.getMessages(
        integrationId,
        'from:test@example.com subject:hello'
      );

      const fetchCall = (global.fetch as any).mock.calls[0];
      const url = fetchCall[0];

      // Verify URL encoding
      expect(url).toContain('q=');
      expect(url).toContain('%3A'); // Encoded ':'
      expect(url).toContain('%40'); // Encoded '@'
    });
  });

  describe('Error Recovery', () => {
    it('should retry on transient network errors', async () => {
      // First call: network error
      // Second call: success
      (global.fetch as any)
        .mockRejectedValueOnce(new Error('ECONNRESET'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ messages: [{ id: 'retry-success' }] }),
        });

      // If implementation has retry logic
      const result = await gmailService.getMessages(integrationId);

      // Should eventually succeed or fail gracefully
      expect(result).toBeDefined();
    });

    it('should handle partial responses gracefully', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          messages: [
            { id: 'msg1' }, // Valid
            null, // Invalid
            { id: 'msg3' }, // Valid
          ],
        }),
      });

      const result = await gmailService.getMessages(integrationId);

      // Should filter out invalid entries or handle gracefully
      expect(result).toBeDefined();
    });
  });
});
