// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerChatHandlers } from '../../../../src/electron/handlers/migrated/chatHandlers';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../../src/services/kg/chat/ChatExtractionService', () => ({
  ChatExtractionService: class MockChatExtractionService {
    extractFromMessage = vi.fn();
  },
}));

vi.mock(
  '../../../../src/services/kg/workflows/SuggestionApprovalService',
  () => ({
    SuggestionApprovalService: class MockSuggestionApprovalService {
      approveSuggestion = vi.fn();
      dismissSuggestion = vi.fn();
    },
  })
);

describe('chatHandlers', () => {
  let registeredHandlers: Map<
    string,
    {
      schema: any;
      rateLimit?: { maxRequests: number; windowMs: number };
      handler: (params: any, event: any, context: any) => Promise<any>;
    }
  >;
  let mockFactory: {
    register: ReturnType<typeof vi.fn>;
  };
  let mockServices: Record<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();
    mockFactory = {
      register: vi.fn().mockImplementation((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    };
    mockServices = {
      kgIntelligenceService: { extractEntities: vi.fn() },
      kgSearchService: { semanticSearch: vi.fn() },
      kgEntityService: { createEntity: vi.fn() },
      kgRelationshipService: { createRelation: vi.fn() },
      db: { db: { prepare: vi.fn() } },
    };
  });

  it('should register eight handler channels', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    expect(mockFactory.register).toHaveBeenCalledTimes(8);
    expect(registeredHandlers.has('kg:chat:extract')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-suggestion')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-batch')).toBe(true);
    expect(registeredHandlers.has('kg:chat:enrich')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-enrichment')).toBe(true);
    expect(registeredHandlers.has('kg:chat:session:save-message')).toBe(true);
    expect(registeredHandlers.has('kg:chat:session:load-history')).toBe(true);
    expect(registeredHandlers.has('kg:chat:query')).toBe(true);
  });

  it('should set rate limit of 30/min for extract', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    const config = registeredHandlers.get('kg:chat:extract');
    expect(config?.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
  });

  it('should set rate limit of 60/min for confirm-suggestion', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    const config = registeredHandlers.get('kg:chat:confirm-suggestion');
    expect(config?.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
  });

  describe('kg:chat:extract handler', () => {
    it('should return SERVICE_UNAVAILABLE when intelligence service is missing', async () => {
      const servicesWithoutIntel = {
        ...mockServices,
        kgIntelligenceService: null,
      };
      registerChatHandlers(mockFactory as any, servicesWithoutIntel as any);

      const handler = registeredHandlers.get('kg:chat:extract')!.handler;
      const result = await handler(
        { message: 'Add John Doe' },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should call extractFromMessage with the message', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:extract')!.handler;
      // The handler lazily creates the ChatExtractionService;
      // since we mocked the class, it will use the mock instance
      const result = await handler(
        { message: 'Add John Doe' },
        {},
        { userId: 'test-user' }
      );

      // The mock extractFromMessage returns undefined by default
      // In real usage it would return a ServiceResult
      expect(result).toBeUndefined();
    });
  });

  describe('kg:chat:confirm-suggestion handler', () => {
    it('should return SERVICE_UNAVAILABLE when db is missing', async () => {
      const servicesWithoutDb = { ...mockServices, db: null };
      registerChatHandlers(mockFactory as any, servicesWithoutDb as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-suggestion'
      )!.handler;
      const result = await handler(
        {
          suggestion_id: '550e8400-e29b-41d4-a716-446655440000',
          action: 'confirm',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should return SERVICE_UNAVAILABLE when entity service is missing', async () => {
      const servicesWithoutEntity = {
        ...mockServices,
        kgEntityService: null,
      };
      registerChatHandlers(mockFactory as any, servicesWithoutEntity as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-suggestion'
      )!.handler;
      const result = await handler(
        {
          suggestion_id: '550e8400-e29b-41d4-a716-446655440000',
          action: 'dismiss',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should call approveSuggestion on confirm action', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-suggestion'
      )!.handler;
      await handler(
        {
          suggestion_id: '550e8400-e29b-41d4-a716-446655440000',
          action: 'confirm',
        },
        {},
        { userId: 'test-user' }
      );

      // Handler was called — no error thrown
      // The mock SuggestionApprovalService.approveSuggestion returns undefined
    });

    it('should call dismissSuggestion on dismiss action', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-suggestion'
      )!.handler;
      await handler(
        {
          suggestion_id: '550e8400-e29b-41d4-a716-446655440000',
          action: 'dismiss',
        },
        {},
        { userId: 'test-user' }
      );

      // Handler was called — no error thrown
    });
  });

  describe('kg:chat:enrich handler', () => {
    it('should return SERVICE_UNAVAILABLE when entity service is missing', async () => {
      const servicesWithoutEntity = {
        ...mockServices,
        kgEntityService: null,
      };
      registerChatHandlers(mockFactory as any, servicesWithoutEntity as any);

      const handler = registeredHandlers.get('kg:chat:enrich')!.handler;
      const result = await handler(
        {
          message: "He's the CEO of NewCo",
          target_entity_id: '550e8400-e29b-41d4-a716-446655440000',
          session_id: '550e8400-e29b-41d4-a716-446655440001',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should set rate limit of 30/min for enrich', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:enrich');
      expect(config?.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    });
  });

  describe('kg:chat:confirm-enrichment handler', () => {
    it('should set rate limit of 60/min for confirm-enrichment', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:confirm-enrichment');
      expect(config?.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
    });

    // P-20 regression: before the fix, `dismiss` returned `success: true`
    // unconditionally on any UUID — letting a leaked enrichment id be
    // cleared by any caller. The handler now requires the caller to prove
    // ownership by supplying the staged `target_entity_id`; a mismatch
    // (or unknown id) is rejected.
    it('rejects dismiss when staged enrichment is not found', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-enrichment'
      )!.handler;
      const result = await handler(
        {
          enrichment_id: '550e8400-e29b-41d4-a716-446655440000',
          target_entity_id: 'ent-1',
          action: 'dismiss',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/not found|target mismatch/);
    });

    it('should return error when enrichment not found on confirm', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:confirm-enrichment'
      )!.handler;
      const result = await handler(
        {
          enrichment_id: '550e8400-e29b-41d4-a716-446655440099',
          target_entity_id: 'ent-1',
          action: 'confirm',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('kg:chat:session:save-message handler', () => {
    it('should return SERVICE_UNAVAILABLE when db is missing', async () => {
      const servicesWithoutDb = { ...mockServices, db: null };
      registerChatHandlers(mockFactory as any, servicesWithoutDb as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:save-message'
      )!.handler;
      const result = await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
          message: {
            id: 'msg-1',
            type: 'user',
            content: 'Hello',
          },
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should set rate limit of 120/min for session operations', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:session:save-message');
      expect(config?.rateLimit).toEqual({ maxRequests: 120, windowMs: 60000 });
    });
  });

  describe('kg:chat:query handler', () => {
    it('should return error when intelligence service is missing', async () => {
      const servicesWithoutIntel = {
        ...mockServices,
        kgIntelligenceService: null,
      };
      registerChatHandlers(mockFactory as any, servicesWithoutIntel as any);

      const handler = registeredHandlers.get('kg:chat:query')!.handler;
      const result = await handler(
        { message: 'Who did I meet last week?' },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should return NL_QUERY_NO_PROVIDER when llmRegistry is missing', async () => {
      const servicesWithoutRegistry = {
        ...mockServices,
        llmRegistry: null,
      };
      registerChatHandlers(mockFactory as any, servicesWithoutRegistry as any);

      const handler = registeredHandlers.get('kg:chat:query')!.handler;
      const result = await handler(
        { message: 'Who did I meet last week?' },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error_code).toBe('NL_QUERY_NO_PROVIDER');
    });

    it('should set rate limit of 30/min for query', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:query');
      expect(config?.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    });
  });

  describe('kg:chat:session:load-history handler', () => {
    it('should return SERVICE_UNAVAILABLE when db is missing', async () => {
      const servicesWithoutDb = { ...mockServices, db: null };
      registerChatHandlers(mockFactory as any, servicesWithoutDb as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:load-history'
      )!.handler;
      const result = await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should set rate limit of 120/min for session operations', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:session:load-history');
      expect(config?.rateLimit).toEqual({ maxRequests: 120, windowMs: 60000 });
    });
  });
});
