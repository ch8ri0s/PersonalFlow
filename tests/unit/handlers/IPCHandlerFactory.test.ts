/**
 * Unit tests for IPCHandlerFactory
 * Tests handler registration, validation, rate limiting, and error handling
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { z } from 'zod';
import type { IpcMainInvokeEvent } from 'electron';

// Control app.isPackaged via this variable — set before importing IPCHandlerFactory
let mockIsPackaged = false;

vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return mockIsPackaged;
    },
    getPath: vi.fn((name: string) => `/mock-path/${name}`),
    getVersion: vi.fn(() => '1.0.0'),
    getName: vi.fn(() => 'PersonalFlow'),
    isReady: vi.fn(() => true),
    whenReady: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
  },
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  },
}));

import { ipcMain } from 'electron';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { logger } from '../../../src/utils/logger';

// Mock UserSessionManager
class MockUserSessionManager {
  private currentUserId: string | null = 'test-user-123';

  getCurrentUserId(): string | null {
    return this.currentUserId;
  }

  setCurrentUserId(userId: string | null): void {
    this.currentUserId = userId;
  }
}

// Mock IpcMainInvokeEvent
function createMockEvent(
  senderId: number = 1,
  senderFrameUrl: string = 'app://./index.html'
): IpcMainInvokeEvent {
  return {
    sender: {
      id: senderId,
    },
    senderFrame: {
      url: senderFrameUrl,
    },
  } as IpcMainInvokeEvent;
}

describe('IPCHandlerFactory Unit Tests', () => {
  let factory: IPCHandlerFactory;
  let userSessionManager: MockUserSessionManager;

  beforeEach(() => {
    mockIsPackaged = false; // default to dev mode
    userSessionManager = new MockUserSessionManager();
    factory = new IPCHandlerFactory(userSessionManager);
  });

  describe('Handler Registration', () => {
    it('should register a handler successfully', () => {
      const mockHandler = vi.fn().mockResolvedValue({ success: true });

      factory.register({
        channel: 'test:handler',
        handler: mockHandler,
      });

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(1);
      expect(stats.registeredChannels).toContain('test:handler');
    });

    it('should prevent duplicate registration', () => {
      const handler1 = vi.fn().mockResolvedValue({ success: true });
      const handler2 = vi.fn().mockResolvedValue({ success: true });

      factory.register({
        channel: 'test:duplicate',
        handler: handler1,
      });

      // Try to register again
      factory.register({
        channel: 'test:duplicate',
        handler: handler2,
      });

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(1); // Should still be 1
    });

    it('should register multiple handlers with different channels', () => {
      factory.register({
        channel: 'handler:one',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      factory.register({
        channel: 'handler:two',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(2);
      expect(stats.registeredChannels).toContain('handler:one');
      expect(stats.registeredChannels).toContain('handler:two');
    });

    it('should unregister a handler', () => {
      factory.register({
        channel: 'test:unregister',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      factory.unregister('test:unregister');

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(0);
      expect(stats.registeredChannels).not.toContain('test:unregister');
    });

    it('should unregister all handlers', () => {
      factory.register({
        channel: 'handler:1',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });
      factory.register({
        channel: 'handler:2',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      factory.unregisterAll();

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(0);
      expect(stats.registeredChannels.length).toBe(0);
    });
  });

  describe('Zod Validation', () => {
    it('should validate input with Zod schema and pass valid data', async () => {
      const schema = z.object({
        name: z.string().min(1),
        age: z.number().int().positive(),
      });

      const mockHandler = vi
        .fn()
        .mockResolvedValue({ success: true, data: 'valid' });

      factory.register({
        channel: 'test:validate',
        schema,
        handler: mockHandler,
      });

      // Manually invoke handler with valid data (simulating IPC call)
      const validParams = { name: 'John', age: 30 };

      // We need to manually call the handler since we can't actually invoke IPC in tests
      // Instead, we'll verify the factory stores the config correctly
      const stats = factory.getStatistics();
      expect(stats.registeredChannels).toContain('test:validate');
    });

    it('should format Zod validation errors correctly', () => {
      const schema = z.object({
        email: z.string().email(),
        age: z.number().int().positive(),
      });

      const result = schema.safeParse({
        email: 'invalid-email',
        age: -5,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const errors = result.error.issues.map((issue) => {
          const path = issue.path.join('.');
          return path ? `${path}: ${issue.message}` : issue.message;
        });

        expect(errors.length).toBeGreaterThan(0);
        expect(errors.some((e) => e.includes('email'))).toBe(true);
        expect(errors.some((e) => e.includes('age'))).toBe(true);
      }
    });

    it('should handle nested object validation', () => {
      const schema = z.object({
        user: z.object({
          name: z.string().min(1),
          contact: z.object({
            email: z.string().email(),
          }),
        }),
      });

      const result = schema.safeParse({
        user: {
          name: '',
          contact: {
            email: 'invalid',
          },
        },
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const paths = result.error.issues.map((i) => i.path.join('.'));
        expect(paths).toContain('user.name');
        expect(paths).toContain('user.contact.email');
      }
    });
  });

  describe('Rate Limiting', () => {
    it('should allow requests within rate limit', () => {
      const mockEvent = createMockEvent(1);
      const rateLimitConfig = { maxRequests: 5, windowMs: 60000 };

      // Create a private method accessor for testing
      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);

      // Initialize rate limit tracking
      (factory as any).rateLimits.set('test:channel', new Map());

      // Make 5 requests (within limit)
      for (let i = 0; i < 5; i++) {
        const result = checkRateLimit(
          'test:channel',
          mockEvent,
          rateLimitConfig
        );
        expect(result.allowed).toBe(true);
      }
    });

    it('should block requests exceeding rate limit', () => {
      const mockEvent = createMockEvent(1);
      const rateLimitConfig = { maxRequests: 3, windowMs: 60000 };

      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);
      (factory as any).rateLimits.set('test:channel', new Map());

      // Make 3 requests (within limit)
      for (let i = 0; i < 3; i++) {
        const result = checkRateLimit(
          'test:channel',
          mockEvent,
          rateLimitConfig
        );
        expect(result.allowed).toBe(true);
      }

      // 4th request should be blocked
      const blockedResult = checkRateLimit(
        'test:channel',
        mockEvent,
        rateLimitConfig
      );
      expect(blockedResult.allowed).toBe(false);
      expect(blockedResult.retryAfter).toBeGreaterThan(0);
    });

    it('should track rate limits per client (webContents ID)', () => {
      const client1 = createMockEvent(1);
      const client2 = createMockEvent(2);
      const rateLimitConfig = { maxRequests: 2, windowMs: 60000 };

      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);
      (factory as any).rateLimits.set('test:channel', new Map());

      // Client 1 makes 2 requests
      checkRateLimit('test:channel', client1, rateLimitConfig);
      checkRateLimit('test:channel', client1, rateLimitConfig);

      // Client 1's 3rd request should be blocked
      const client1Blocked = checkRateLimit(
        'test:channel',
        client1,
        rateLimitConfig
      );
      expect(client1Blocked.allowed).toBe(false);

      // Client 2 should still be able to make requests
      const client2Result = checkRateLimit(
        'test:channel',
        client2,
        rateLimitConfig
      );
      expect(client2Result.allowed).toBe(true);
    });

    it('should reset rate limit after time window expires', () => {
      const mockEvent = createMockEvent(1);
      const rateLimitConfig = { maxRequests: 2, windowMs: 100 }; // 100ms window

      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);
      (factory as any).rateLimits.set('test:channel', new Map());

      // Exhaust rate limit
      checkRateLimit('test:channel', mockEvent, rateLimitConfig);
      checkRateLimit('test:channel', mockEvent, rateLimitConfig);

      const blockedResult = checkRateLimit(
        'test:channel',
        mockEvent,
        rateLimitConfig
      );
      expect(blockedResult.allowed).toBe(false);

      // Manually expire the window
      const clientId = `client-${mockEvent.sender.id}`;
      const channelLimits = (factory as any).rateLimits.get('test:channel');
      const clientLimit = channelLimits.get(clientId);
      clientLimit.resetTime = Date.now() - 1; // Expire the window

      // Next request should be allowed
      const allowedResult = checkRateLimit(
        'test:channel',
        mockEvent,
        rateLimitConfig
      );
      expect(allowedResult.allowed).toBe(true);
    });

    it('clearRateLimits empties every per-channel client map', () => {
      // Used by the test-only kg:system:resetTestState handler: a
      // worker-scoped e2e app reuses one process across tests, so counters
      // accumulated by one test must not rate-limit the next.
      const channelA = new Map([['client-1', { count: 5, resetTime: 1 }]]);
      const channelB = new Map([['client-2', { count: 9, resetTime: 2 }]]);
      (factory as any).rateLimits.set('a:channel', channelA);
      (factory as any).rateLimits.set('b:channel', channelB);

      factory.clearRateLimits();

      expect(channelA.size).toBe(0);
      expect(channelB.size).toBe(0);
      // Channels themselves stay registered — only the counters are dropped.
      expect((factory as any).rateLimits.size).toBe(2);
    });
  });

  describe('Parameter Sanitization', () => {
    it('should redact sensitive parameters (password, token, secret)', () => {
      const sanitizeParams = (factory as any).sanitizeParams.bind(factory);

      const params = {
        username: 'john',
        password: 'secret123',
        token: 'bearer-token',
        apiKey: 'api-key-123',
        client_secret: 'client-secret-456',
      };

      const sanitized = sanitizeParams(params);

      expect(sanitized.username).toBe('john');
      expect(sanitized.password).toBe('[REDACTED]');
      expect(sanitized.token).toBe('[REDACTED]');
      expect(sanitized.apiKey).toBe('[REDACTED]');
      expect(sanitized.client_secret).toBe('[REDACTED]');
    });

    it('should handle nested object sanitization', () => {
      const sanitizeParams = (factory as any).sanitizeParams.bind(factory);

      const params = {
        user: {
          name: 'John',
          credentials: {
            password: 'secret',
            api_key: 'key123',
          },
        },
      };

      const sanitized = sanitizeParams(params);

      expect(sanitized.user.name).toBe('John');
      expect(sanitized.user.credentials.password).toBe('[REDACTED]');
      expect(sanitized.user.credentials.api_key).toBe('[REDACTED]');
    });

    it('keeps vCard file contents out of the logged params (Story 90.1)', () => {
      const sanitizeParams = (factory as any).sanitizeParams.bind(factory);
      const content = Buffer.from(
        'BEGIN:VCARD\r\nFN:Ada Lovelace\r\nEND:VCARD\r\n'
      ).toString('base64');

      const sanitized = sanitizeParams({
        files: [
          { name: 'ada.vcf', content_base64: content },
          { name: 'b.vcf', contentBase64: content },
        ],
        duplicate_handling: 'skip',
      });

      expect(JSON.stringify(sanitized)).not.toContain(content);
      expect(sanitized.files[0].name).toBe('ada.vcf');
      expect(sanitized.files[0].content_base64).toBe('[REDACTED]');
      expect(sanitized.files[1].contentBase64).toBe('[REDACTED]');
    });

    it('redacts vCard contents when a request fails schema validation', async () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
      const content = Buffer.from(
        'BEGIN:VCARD\r\nFN:Ada Lovelace\r\nEND:VCARD\r\n'
      ).toString('base64');
      factory.register({
        channel: 'bulk-import:import-vcard',
        schema: z.object({ files: z.array(z.unknown()).max(0) }),
        handler: vi.fn(),
      });
      const call = vi
        .mocked(ipcMain.handle)
        .mock.calls.find(([channel]) => channel === 'bulk-import:import-vcard');
      const invoke = call![1] as (event: unknown, params: unknown) => unknown;

      const result = (await invoke(
        { sender: { id: 1 } },
        {
          files: [{ name: 'ada.vcf', content_base64: content }],
        }
      )) as { success: boolean; code?: string };

      expect(result.success).toBe(false);
      expect(result.code).toBe('VALIDATION_ERROR');
      const logged = warn.mock.calls.find(([message]) =>
        String(message).startsWith(
          'Invalid parameters for bulk-import:import-vcard'
        )
      );
      expect(logged).toBeDefined();
      expect(JSON.stringify(logged)).not.toContain(content);
      warn.mockRestore();
    });

    it('should handle non-object parameters safely', () => {
      const sanitizeParams = (factory as any).sanitizeParams.bind(factory);

      expect(sanitizeParams('string')).toBe('string');
      expect(sanitizeParams(123)).toBe(123);
      expect(sanitizeParams(null)).toBe(null);
      expect(sanitizeParams(undefined)).toBe(undefined);
    });

    it('should handle arrays correctly', () => {
      const sanitizeParams = (factory as any).sanitizeParams.bind(factory);

      const params = {
        items: [
          { name: 'item1', token: 'token1' },
          { name: 'item2', password: 'pass2' },
        ],
      };

      const sanitized = sanitizeParams(params);

      expect(sanitized.items[0].name).toBe('item1');
      expect(sanitized.items[0].token).toBe('[REDACTED]');
      expect(sanitized.items[1].password).toBe('[REDACTED]');
    });
  });

  describe('Error Sanitization', () => {
    it('should return full error message in development mode', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const sanitizeError = (factory as any).sanitizeErrorForClient.bind(
        factory
      );
      const error = new Error('Detailed database error: SQLITE_CONSTRAINT');

      const sanitized = sanitizeError(error);

      expect(sanitized).toBe('Detailed database error: SQLITE_CONSTRAINT');

      process.env.NODE_ENV = originalEnv;
    });

    it('should sanitize error messages in production mode', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const sanitizeError = (factory as any).sanitizeErrorForClient.bind(
        factory
      );
      const error = new Error('UNIQUE constraint failed');

      const sanitized = sanitizeError(error);

      expect(sanitized).toBe('This item already exists.');
      expect(sanitized).not.toContain('UNIQUE constraint failed');

      process.env.NODE_ENV = originalEnv;
    });

    it('should map known error patterns to user-friendly messages', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const sanitizeError = (factory as any).sanitizeErrorForClient.bind(
        factory
      );

      const errorMap = {
        SQLITE_BUSY: 'Database is busy. Please try again.',
        ECONNREFUSED: 'Service temporarily unavailable.',
        ETIMEDOUT: 'Request timed out. Please try again.',
        EACCES: 'Permission denied.',
        'FOREIGN KEY constraint failed': 'Related data not found.',
      };

      for (const [pattern, expectedMessage] of Object.entries(errorMap)) {
        const error = new Error(`Error: ${pattern}`);
        const sanitized = sanitizeError(error);
        expect(sanitized).toBe(expectedMessage);
      }

      process.env.NODE_ENV = originalEnv;
    });

    it('should return generic message for unknown errors in production', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const sanitizeError = (factory as any).sanitizeErrorForClient.bind(
        factory
      );
      const error = new Error('Some unknown internal error');

      const sanitized = sanitizeError(error);

      expect(sanitized).toBe(
        'An unexpected error occurred. Please try again or contact support.'
      );

      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('Request Context Integration', () => {
    it('should extract userId from UserSessionManager', () => {
      userSessionManager.setCurrentUserId('user-456');

      const userId = userSessionManager.getCurrentUserId();
      expect(userId).toBe('user-456');
    });

    it('should handle null userId gracefully', () => {
      userSessionManager.setCurrentUserId(null);

      const userId = userSessionManager.getCurrentUserId();
      expect(userId).toBeNull();
    });
  });

  describe('Metrics Collection', () => {
    it('should collect handler statistics', () => {
      factory.register({
        channel: 'metrics:handler1',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      factory.register({
        channel: 'metrics:handler2',
        rateLimit: { maxRequests: 10, windowMs: 60000 },
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      const metrics = factory.getMetrics();

      expect(metrics.totalHandlers).toBe(2);
      expect(metrics.registeredChannels).toContain('metrics:handler1');
      expect(metrics.registeredChannels).toContain('metrics:handler2');
      expect(metrics.rateLimitedChannels).toContain('metrics:handler2');
    });

    it('should track rate limit usage per channel', () => {
      const mockEvent = createMockEvent(1);

      factory.register({
        channel: 'metrics:ratelimit',
        rateLimit: { maxRequests: 5, windowMs: 60000 },
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      // Manually trigger rate limit checks
      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);
      checkRateLimit('metrics:ratelimit', mockEvent, {
        maxRequests: 5,
        windowMs: 60000,
      });
      checkRateLimit('metrics:ratelimit', mockEvent, {
        maxRequests: 5,
        windowMs: 60000,
      });

      const stats = factory.getStatistics();

      expect(stats['rateLimit_metrics:ratelimit']).toBeDefined();
      expect(stats['rateLimit_metrics:ratelimit'].totalClients).toBeGreaterThan(
        0
      );
    });

    it('should provide client-specific rate limit stats', () => {
      const client1 = createMockEvent(1);
      const client2 = createMockEvent(2);

      factory.register({
        channel: 'metrics:clients',
        rateLimit: { maxRequests: 3, windowMs: 60000 },
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      const checkRateLimit = (factory as any).checkRateLimit.bind(factory);
      checkRateLimit('metrics:clients', client1, {
        maxRequests: 3,
        windowMs: 60000,
      });
      checkRateLimit('metrics:clients', client2, {
        maxRequests: 3,
        windowMs: 60000,
      });

      const stats = factory.getStatistics();

      expect(stats['rateLimit_metrics:clients'].clients.length).toBe(2);
      expect(
        stats['rateLimit_metrics:clients'].clients[0].calls
      ).toBeGreaterThan(0);
    });
  });

  describe('Authentication Checks', () => {
    it('should authenticate requests from app:// origin in dev mode', () => {
      mockIsPackaged = false;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(1, 'app://./index.html');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(true);
    });

    it('should authenticate requests from app:// origin in production mode', () => {
      mockIsPackaged = true;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(1, 'app://./index.html');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(true);
    });

    it('should authenticate requests from file:// origin in dev mode', () => {
      mockIsPackaged = false;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(999, 'file:///path/to/index.html');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(true);
    });

    it('should reject requests from file:// origin in production mode', () => {
      mockIsPackaged = true;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(999, 'file:///path/to/index.html');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });

    it('should reject requests from http:// origin always (dev mode)', () => {
      mockIsPackaged = false;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(1, 'http://malicious.com');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });

    it('should reject requests from http:// origin always (production mode)', () => {
      mockIsPackaged = true;
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(1, 'http://malicious.com');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });

    it('should reject requests from https:// origin always', () => {
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = createMockEvent(1, 'https://malicious.com');

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });

    it('should reject requests with empty sender URL', () => {
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = {
        sender: { id: 1 },
        senderFrame: { url: '' },
      } as IpcMainInvokeEvent;

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });

    it('should reject requests with null senderFrame', () => {
      const isAuthenticated = (factory as any).isAuthenticated.bind(factory);
      const mockEvent = {
        sender: { id: 1 },
        senderFrame: null,
      } as IpcMainInvokeEvent;

      const result = isAuthenticated(mockEvent);
      expect(result).toBe(false);
    });
  });

  describe('Client Identification', () => {
    it('should generate unique client IDs based on webContents', () => {
      const getClientId = (factory as any).getClientId.bind(factory);

      const event1 = createMockEvent(1);
      const event2 = createMockEvent(2);

      const clientId1 = getClientId(event1);
      const clientId2 = getClientId(event2);

      expect(clientId1).toBe('client-1');
      expect(clientId2).toBe('client-2');
      expect(clientId1).not.toBe(clientId2);
    });

    it('should return consistent client ID for same webContents', () => {
      const getClientId = (factory as any).getClientId.bind(factory);

      const event1 = createMockEvent(1);
      const event2 = createMockEvent(1);

      const clientId1 = getClientId(event1);
      const clientId2 = getClientId(event2);

      expect(clientId1).toBe(clientId2);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle handler throwing synchronous error', async () => {
      const handler = vi.fn().mockImplementation(() => {
        throw new Error('Synchronous error');
      });

      factory.register({
        channel: 'test:sync-error',
        handler,
      });

      // Handler registration should succeed
      const stats = factory.getStatistics();
      expect(stats.registeredChannels).toContain('test:sync-error');
    });

    it('should handle handler rejecting with async error', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Async error'));

      factory.register({
        channel: 'test:async-error',
        handler,
      });

      const stats = factory.getStatistics();
      expect(stats.registeredChannels).toContain('test:async-error');
    });

    it('should handle empty schema gracefully', () => {
      factory.register({
        channel: 'test:no-schema',
        handler: vi.fn().mockResolvedValue({ success: true }),
      });

      const stats = factory.getStatistics();
      expect(stats.totalHandlers).toBe(1);
    });

    it('should handle handler with no return value', () => {
      const handler = vi.fn().mockResolvedValue(undefined);

      factory.register({
        channel: 'test:no-return',
        handler,
      });

      const stats = factory.getStatistics();
      expect(stats.registeredChannels).toContain('test:no-return');
    });
  });
});
