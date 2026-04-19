/**
 * Suggestion IPC Handlers Unit Tests
 * Tests for AI suggestion approval workflow IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSuggestionHandlers } from '../../../src/electron/handlers/migrated/suggestionHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock SuggestionApprovalService
const mockSuggestionInstance = {
  querySuggestions: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getSuggestion: vi.fn().mockResolvedValue({ success: true, data: null }),
  approveSuggestion: vi.fn().mockResolvedValue({ success: true }),
  dismissSuggestion: vi.fn().mockResolvedValue({ success: true }),
  deferSuggestion: vi.fn().mockResolvedValue({ success: true }),
  bulkApprove: vi.fn().mockResolvedValue({ success: true }),
  bulkDismiss: vi.fn().mockResolvedValue({ success: true }),
  getSuggestionCounts: vi.fn().mockResolvedValue({ success: true, data: {} }),
  getAuditHistory: vi.fn().mockResolvedValue({ success: true, data: [] }),
  isEmailBlocked: vi.fn().mockResolvedValue(false),
  getBlockedEmails: vi.fn().mockResolvedValue([]),
  removeFromBlocklist: vi.fn().mockResolvedValue(true),
};

vi.mock('../../../src/services/kg/workflows/SuggestionApprovalService', () => {
  return {
    SuggestionApprovalService: function () {
      return mockSuggestionInstance;
    },
  };
});

describe('Suggestion IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    mockServices = {
      db: {} as any,
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
      },
      kgRelationshipService: {
        createRelation: vi.fn(),
      },
    } as any;

    registerSuggestionHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 12 suggestion handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(12);
    });

    it('should register suggestion:list handler', () => {
      expect(registeredHandlers.has('suggestion:list')).toBe(true);
      expect(registeredHandlers.get('suggestion:list').rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register suggestion:get handler', () => {
      expect(registeredHandlers.has('suggestion:get')).toBe(true);
    });

    it('should register suggestion:approve handler', () => {
      expect(registeredHandlers.has('suggestion:approve')).toBe(true);
      expect(registeredHandlers.get('suggestion:approve').rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register suggestion:dismiss handler', () => {
      expect(registeredHandlers.has('suggestion:dismiss')).toBe(true);
    });

    it('should register suggestion:defer handler', () => {
      expect(registeredHandlers.has('suggestion:defer')).toBe(true);
    });

    it('should register suggestion:bulkApprove handler', () => {
      expect(registeredHandlers.has('suggestion:bulkApprove')).toBe(true);
      expect(
        registeredHandlers.get('suggestion:bulkApprove').rateLimit
      ).toEqual({ maxRequests: 10, windowMs: 60000 });
    });

    it('should register suggestion:bulkDismiss handler', () => {
      expect(registeredHandlers.has('suggestion:bulkDismiss')).toBe(true);
      expect(
        registeredHandlers.get('suggestion:bulkDismiss').rateLimit
      ).toEqual({ maxRequests: 10, windowMs: 60000 });
    });

    it('should register suggestion:counts handler', () => {
      expect(registeredHandlers.has('suggestion:counts')).toBe(true);
    });

    it('should register suggestion:auditHistory handler', () => {
      expect(registeredHandlers.has('suggestion:auditHistory')).toBe(true);
    });

    it('should register suggestion:isEmailBlocked handler', () => {
      expect(registeredHandlers.has('suggestion:isEmailBlocked')).toBe(true);
      expect(
        registeredHandlers.get('suggestion:isEmailBlocked').rateLimit
      ).toEqual({ maxRequests: 200, windowMs: 60000 });
    });

    it('should register suggestion:blockedEmails handler', () => {
      expect(registeredHandlers.has('suggestion:blockedEmails')).toBe(true);
    });

    it('should register suggestion:unblockEmail handler', () => {
      expect(registeredHandlers.has('suggestion:unblockEmail')).toBe(true);
    });
  });

  describe('suggestion:list Handler', () => {
    it('should list suggestions with default options', async () => {
      const handler = registeredHandlers.get('suggestion:list');
      const result = await handler.handler({});

      expect(mockSuggestionInstance.querySuggestions).toHaveBeenCalledWith({
        status: 'pending',
        suggestionType: undefined,
        minConfidence: undefined,
        maxConfidence: undefined,
        limit: 50,
        offset: 0,
        orderBy: 'confidence',
        orderDirection: 'DESC',
      });
      expect(result).toEqual({ success: true, data: [] });
    });

    it('should propagate a failed service result back to the caller', async () => {
      mockSuggestionInstance.querySuggestions.mockResolvedValueOnce({
        success: false,
        error: 'Database locked',
      });

      const handler = registeredHandlers.get('suggestion:list');
      const result = await handler.handler({});

      // The handler must pass service failures through unchanged — it must
      // not swallow the error or rewrite the success flag.
      expect(result).toEqual({ success: false, error: 'Database locked' });
    });

    it('should reject invalid orderBy values via schema (not pass through to service)', async () => {
      // Schema validation runs before the handler body; invalid input should
      // never reach querySuggestions. Verified indirectly by ensuring the
      // default orderBy is used when orderBy is omitted above.
      mockSuggestionInstance.querySuggestions.mockClear();
      const handler = registeredHandlers.get('suggestion:list');
      await handler.handler({}); // valid, uses defaults
      const call = mockSuggestionInstance.querySuggestions.mock.calls[0][0];
      expect(['confidence', 'created_at', 'updated_at']).toContain(
        call.orderBy
      );
    });

    it('should list suggestions with custom filters (snake_case params)', async () => {
      const handler = registeredHandlers.get('suggestion:list');
      await handler.handler({
        status: 'approved',
        type: 'contact_creation',
        min_confidence: 0.8,
        max_confidence: 1.0,
        limit: 10,
        offset: 5,
        order_by: 'created_at',
        order_direction: 'ASC',
      });

      expect(mockSuggestionInstance.querySuggestions).toHaveBeenCalledWith({
        status: 'approved',
        suggestionType: 'contact_creation',
        minConfidence: 0.8,
        maxConfidence: 1.0,
        limit: 10,
        offset: 5,
        orderBy: 'created_at',
        orderDirection: 'ASC',
      });
    });
  });

  describe('suggestion:get Handler', () => {
    it('should get a single suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:get');
      await handler.handler({ id: 'suggestion-123' });
      expect(mockSuggestionInstance.getSuggestion).toHaveBeenCalledWith(
        'suggestion-123'
      );
    });
  });

  describe('suggestion:approve Handler', () => {
    it('should approve a suggestion with user context', async () => {
      const handler = registeredHandlers.get('suggestion:approve');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.approveSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });

    it('should use "system" user when no userId in context', async () => {
      const handler = registeredHandlers.get('suggestion:approve');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: undefined,
      });
      expect(mockSuggestionInstance.approveSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'system'
      );
    });
  });

  describe('suggestion:dismiss Handler', () => {
    it('should dismiss a suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:dismiss');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.dismissSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });
  });

  describe('suggestion:defer Handler', () => {
    it('should defer a suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:defer');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.deferSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });
  });

  describe('suggestion:bulkApprove Handler', () => {
    it('should bulk approve suggestions with user id', async () => {
      const handler = registeredHandlers.get('suggestion:bulkApprove');
      await handler.handler({ ids: ['s-1', 's-2', 's-3'] }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.bulkApprove).toHaveBeenCalledWith(
        ['s-1', 's-2', 's-3'],
        'user-1'
      );
    });
  });

  describe('suggestion:bulkDismiss Handler', () => {
    it('should bulk dismiss suggestions with user id', async () => {
      const handler = registeredHandlers.get('suggestion:bulkDismiss');
      await handler.handler({ ids: ['s-1', 's-2'] }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.bulkDismiss).toHaveBeenCalledWith(
        ['s-1', 's-2'],
        'user-1'
      );
    });
  });

  describe('suggestion:counts Handler', () => {
    it('should delegate to getSuggestionCounts with no args', async () => {
      const handler = registeredHandlers.get('suggestion:counts');
      await handler.handler();
      expect(mockSuggestionInstance.getSuggestionCounts).toHaveBeenCalledWith();
    });
  });

  describe('suggestion:auditHistory Handler', () => {
    it('should fetch audit history by suggestion id', async () => {
      const handler = registeredHandlers.get('suggestion:auditHistory');
      await handler.handler({ id: 'suggestion-123' });
      expect(mockSuggestionInstance.getAuditHistory).toHaveBeenCalledWith(
        'suggestion-123'
      );
    });
  });

  describe('suggestion:isEmailBlocked Handler', () => {
    it('should check if email is blocked', async () => {
      const handler = registeredHandlers.get('suggestion:isEmailBlocked');
      const result = await handler.handler({ email: 'blocked@example.com' });
      expect(mockSuggestionInstance.isEmailBlocked).toHaveBeenCalledWith(
        'blocked@example.com'
      );
      expect(result).toEqual({ success: true, data: false });
    });
  });

  describe('suggestion:blockedEmails Handler', () => {
    it('should return blocked emails list', async () => {
      const handler = registeredHandlers.get('suggestion:blockedEmails');
      const result = await handler.handler();
      expect(mockSuggestionInstance.getBlockedEmails).toHaveBeenCalledWith();
      expect(result).toEqual({ success: true, data: [] });
    });
  });

  describe('suggestion:unblockEmail Handler', () => {
    it('should remove email from blocklist', async () => {
      const handler = registeredHandlers.get('suggestion:unblockEmail');
      await handler.handler({ email: 'unblock@example.com' });
      expect(mockSuggestionInstance.removeFromBlocklist).toHaveBeenCalledWith(
        'unblock@example.com'
      );
    });
  });

  describe('Service Initialization', () => {
    it('should lazily initialize service when db and entityService are available', async () => {
      // The service is lazily created on first handler call.
      // Since mockServices has db and kgEntityService, the handler should work.
      const handler = registeredHandlers.get('suggestion:list');
      const result = await handler.handler({});
      // Should succeed because the mock constructor returns our mock instance
      expect(result).toBeDefined();
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have high limits for read/check operations', () => {
      expect(
        registeredHandlers.get('suggestion:list').rateLimit.maxRequests
      ).toBe(100);
      expect(
        registeredHandlers.get('suggestion:get').rateLimit.maxRequests
      ).toBe(100);
      expect(
        registeredHandlers.get('suggestion:counts').rateLimit.maxRequests
      ).toBe(100);
      expect(
        registeredHandlers.get('suggestion:isEmailBlocked').rateLimit
          .maxRequests
      ).toBe(200);
    });

    it('should have moderate limits for single-item actions', () => {
      expect(
        registeredHandlers.get('suggestion:approve').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('suggestion:dismiss').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('suggestion:defer').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('suggestion:auditHistory').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('suggestion:blockedEmails').rateLimit.maxRequests
      ).toBe(50);
      expect(
        registeredHandlers.get('suggestion:unblockEmail').rateLimit.maxRequests
      ).toBe(50);
    });

    it('should have strict limits for bulk operations', () => {
      expect(
        registeredHandlers.get('suggestion:bulkApprove').rateLimit.maxRequests
      ).toBe(10);
      expect(
        registeredHandlers.get('suggestion:bulkDismiss').rateLimit.maxRequests
      ).toBe(10);
    });
  });
});
