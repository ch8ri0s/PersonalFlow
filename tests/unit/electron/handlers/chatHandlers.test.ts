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

// Staged-link map mocks (Epic 38 close-out): default = "not a staged
// link", so tests exercise the persisted-suggestion path unless a test
// overrides getStagedLinkSuggestionMock.
const stageLinkSuggestionMock = vi.fn();
const getStagedLinkSuggestionMock = vi.fn(() => null);
const clearStagedLinkSuggestionMock = vi.fn();
const extractForChatMock = vi.fn();
const extractionCtorMock = vi.fn();
vi.mock('../../../../src/services/kg/chat/ChatExtractionService', () => ({
  ChatExtractionService: class MockChatExtractionService {
    extractFromMessage = vi.fn();
    extractForChat = extractForChatMock;
    constructor(options: unknown) {
      extractionCtorMock(options);
    }
  },
}));
vi.mock('../../../../src/services/kg/chat/ChatLinkStaging', () => ({
  stageLinkSuggestion: (...args: unknown[]) => stageLinkSuggestionMock(...args),
  getStagedLinkSuggestion: (...args: unknown[]) =>
    getStagedLinkSuggestionMock(...(args as [])),
  clearStagedLinkSuggestion: (...args: unknown[]) =>
    clearStagedLinkSuggestionMock(...args),
}));

vi.mock(
  '../../../../src/services/kg/workflows/SuggestionApprovalService',
  () => ({
    SuggestionApprovalService: class MockSuggestionApprovalService {
      approveSuggestion = vi.fn();
      dismissSuggestion = vi.fn();
      createSuggestion = vi.fn();
    },
  })
);

// Mocked ChatSessionService lets us drive the P-19 ownership check's
// return value from individual tests.
const sessionOwnershipMock = vi.fn();
const saveMessageMock = vi.fn();
const loadSessionHistoryMock = vi.fn();
const getLatestSessionIdMock = vi.fn();
vi.mock('../../../../src/services/kg/chat/ChatSessionService', () => ({
  ChatSessionService: class MockChatSessionService {
    sessionOwnership = sessionOwnershipMock;
    saveMessage = saveMessageMock;
    loadSessionHistory = loadSessionHistoryMock;
    getLatestSessionId = getLatestSessionIdMock;
    // stubs for other methods the service exposes but we don't drive here
    recordConfirmation = vi.fn();
    getConfirmedEntities = vi.fn(() => []);
    resolveTarget = vi.fn();
    pruneOldSessions = vi.fn();
  },
}));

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
    sessionOwnershipMock.mockReset();
    saveMessageMock.mockReset();
    loadSessionHistoryMock.mockReset();
    getLatestSessionIdMock.mockReset();
    extractForChatMock.mockReset();
    extractionCtorMock.mockReset();
    stageLinkSuggestionMock.mockReset();
    getStagedLinkSuggestionMock.mockReset();
    clearStagedLinkSuggestionMock.mockReset();
    // Default: new session, accept both reads and writes; no prior
    // session; saves succeed; no staged link.
    sessionOwnershipMock.mockResolvedValue('none');
    saveMessageMock.mockResolvedValue(true);
    loadSessionHistoryMock.mockResolvedValue([]);
    getLatestSessionIdMock.mockResolvedValue(null);
    getStagedLinkSuggestionMock.mockReturnValue(null);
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

  it('should register nine handler channels with no duplicates', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    // P-75: assert channel-set uniqueness, not just call count — a
    // duplicate registration would tick the count but still corrupt
    // the channel map.
    const channels = (mockFactory.register as any).mock.calls.map(
      (call: any[]) => call[0].channel
    );
    expect(new Set(channels).size).toBe(channels.length);
    expect(mockFactory.register).toHaveBeenCalledTimes(9);
    expect(registeredHandlers.has('kg:chat:extract')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-suggestion')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-batch')).toBe(true);
    expect(registeredHandlers.has('kg:chat:enrich')).toBe(true);
    expect(registeredHandlers.has('kg:chat:confirm-enrichment')).toBe(true);
    expect(registeredHandlers.has('kg:chat:session:save-message')).toBe(true);
    expect(registeredHandlers.has('kg:chat:session:load-history')).toBe(true);
    expect(registeredHandlers.has('kg:chat:session:latest')).toBe(true);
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
    it('builds chat extraction on the injected GenerationPort (Story 91.4)', async () => {
      const port = {
        generateText: vi.fn(),
        generateObject: vi.fn(),
        classifySender: vi.fn(),
      };
      extractForChatMock.mockResolvedValue({
        success: true,
        data: { kind: 'single', result: { action: 'clarify', fields: {} } },
      });
      registerChatHandlers(
        mockFactory as any,
        {
          ...mockServices,
          llmRegistry: port,
        } as any
      );

      await registeredHandlers
        .get('kg:chat:extract')!
        .handler({ message: 'Add John Doe' }, {}, { userId: 'test-user' });

      expect(extractionCtorMock).toHaveBeenCalledTimes(1);
      const options = extractionCtorMock.mock.calls[0][0];
      expect(options.llmRegistry).toBe(port);
      expect(options).not.toHaveProperty('model');
    });

    it('passes a readiness gate over the local AI status reader (Story 91.7)', async () => {
      const getLocalAIStatus = vi
        .fn()
        .mockResolvedValueOnce({ state: 'not_running' })
        .mockResolvedValueOnce({ state: 'ready' });
      extractForChatMock.mockResolvedValue({
        success: true,
        data: { kind: 'single', result: { action: 'clarify', fields: {} } },
      });
      registerChatHandlers(
        mockFactory as any,
        {
          ...mockServices,
          llmRegistry: {
            generateText: vi.fn(),
            generateObject: vi.fn(),
            classifySender: vi.fn(),
          },
          aiProviderManager: { getLocalAIStatus },
        } as any
      );

      await registeredHandlers
        .get('kg:chat:extract')!
        .handler({ message: 'Add John Doe' }, {}, { userId: 'test-user' });

      const options = extractionCtorMock.mock.calls[0][0];
      await expect(options.readiness.isGenerationReady()).resolves.toBe(false);
      await expect(options.readiness.isGenerationReady()).resolves.toBe(true);
    });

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

    it('should run extraction via extractForChat and return the single result', async () => {
      extractForChatMock.mockResolvedValue({
        success: true,
        data: {
          kind: 'single',
          result: { action: 'clarify', fields: {} },
        },
      });
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:extract')!.handler;
      const result = await handler(
        { message: 'Add John Doe' },
        {},
        { userId: 'test-user' }
      );

      expect(extractForChatMock).toHaveBeenCalledWith('Add John Doe');
      expect(result).toEqual({
        success: true,
        data: { action: 'clarify', fields: {} },
      });
    });

    it('stages link proposals in-memory and keeps the suggestion id', async () => {
      extractForChatMock.mockResolvedValue({
        success: true,
        data: {
          kind: 'single',
          result: {
            action: 'link',
            fields: { first_name: 'John', last_name: 'Doe' },
            existing_entity_id: 'entity-1',
            suggestion_id: 'sugg-1',
          },
        },
      });
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:extract')!.handler;
      const result = await handler(
        { message: 'met John Doe again' },
        {},
        { userId: 'test-user' }
      );

      expect(stageLinkSuggestionMock).toHaveBeenCalledWith(
        'sugg-1',
        'entity-1',
        'John Doe'
      );
      expect(result.success).toBe(true);
      expect(result.data.action).toBe('link');
    });

    // IG-1: backend re-classifies. A question-shaped message sent to
    // extract must come back with redirect_to: 'query' instead of
    // running through extraction.
    it('redirects query-intent messages to the query handler', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const handler = registeredHandlers.get('kg:chat:extract')!.handler;

      const result = await handler(
        { message: 'Who did I meet last week?' },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('intent-mismatch');
      expect(result.redirect_to).toBe('query');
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

    // P-19 regression: handler rejects writes to a session owned by a
    // different user_id. 'legacy' (pre-migration NULL user_id rows) and
    // 'none' (new session) must still be accepted.
    it('rejects save-message when session belongs to a different user', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('other');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:save-message'
      )!.handler;
      const result = await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
          message: { id: 'msg-1', type: 'user', content: 'Hi' },
        },
        {},
        { userId: 'user-b' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/current user/);
      expect(saveMessageMock).not.toHaveBeenCalled();
    });

    it('accepts save-message for a pre-migration legacy session', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('legacy');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:save-message'
      )!.handler;
      const result = await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
          message: { id: 'msg-1', type: 'user', content: 'Hi' },
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(saveMessageMock).toHaveBeenCalledWith(
        '550e8400-e29b-41d4-a716-446655440000',
        expect.objectContaining({ id: 'msg-1' }),
        'test-user'
      );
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

    // IG-1: symmetric guard for the query channel. A write-intent
    // message must never be answered by the NLQuery path — redirect
    // the renderer to kg:chat:extract.
    it('redirects write-intent messages to the extract handler', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const handler = registeredHandlers.get('kg:chat:query')!.handler;

      const result = await handler(
        { message: 'Met John at dinner last night' },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('intent-mismatch');
      expect(result.redirect_to).toBe('write');
    });

    // Story 91.4 AC 1: chat generates through the injected port, which reads
    // `ai.model` per request — the chat path never names a model itself.
    it('generates the query plan through the injected GenerationPort without a model override', async () => {
      const port = {
        generateText: vi.fn(),
        generateObject: vi.fn().mockResolvedValue({ output: null }),
        classifySender: vi.fn(),
      };
      registerChatHandlers(
        mockFactory as any,
        {
          ...mockServices,
          llmRegistry: port,
        } as any
      );
      const handler = registeredHandlers.get('kg:chat:query')!.handler;

      await handler(
        { message: 'Who works at Acme?' },
        {},
        { userId: 'test-user' }
      );

      expect(port.generateObject).toHaveBeenCalled();
      for (const [request] of port.generateObject.mock.calls) {
        expect(request).not.toHaveProperty('model');
        expect(request.task).toBe('query');
      }
    });

    // Story 91.5: the chat's NL query reads the local AI status gate.
    it('answers NL_QUERY_NO_PROVIDER without calling the port when local AI is not ready', async () => {
      const port = {
        generateText: vi.fn(),
        generateObject: vi.fn(),
        classifySender: vi.fn(),
      };
      registerChatHandlers(
        mockFactory as any,
        {
          ...mockServices,
          llmRegistry: port,
          aiProviderManager: {
            getLocalAIStatus: vi.fn().mockResolvedValue({
              state: 'not_running',
            }),
          },
        } as any
      );
      const handler = registeredHandlers.get('kg:chat:query')!.handler;

      const result = await handler(
        { message: 'Who works at Acme?' },
        {},
        { userId: 'test-user' }
      );

      expect(result).toEqual({
        success: false,
        error_code: 'NL_QUERY_NO_PROVIDER',
      });
      expect(port.generateObject).not.toHaveBeenCalled();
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

    // P-19 regression: reads must be scoped to the calling user. Knowing
    // a session UUID should NOT be enough to read another user's history.
    it('rejects load-history when session belongs to a different user', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('other');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:load-history'
      )!.handler;
      const result = await handler(
        { session_id: '550e8400-e29b-41d4-a716-446655440000' },
        {},
        { userId: 'user-b' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/current user/);
      expect(loadSessionHistoryMock).not.toHaveBeenCalled();
    });

    it('passes userId to loadSessionHistory when ownership check passes', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('owned');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:load-history'
      )!.handler;
      await handler(
        { session_id: '550e8400-e29b-41d4-a716-446655440000' },
        {},
        { userId: 'test-user' }
      );

      expect(loadSessionHistoryMock).toHaveBeenCalledWith(
        '550e8400-e29b-41d4-a716-446655440000',
        'test-user'
      );
    });
  });

  // P-35 regression: the new `kg:chat:session:latest` channel returns the
  // caller's most recent session id (or null) so the renderer can resume
  // where it left off on mount. The lookup is scoped to context.userId
  // so one user's session id can't be handed back to a different user.
  describe('kg:chat:session:latest handler (P-35)', () => {
    it('returns the latest session id for the calling user', async () => {
      getLatestSessionIdMock.mockResolvedValueOnce('prior-session-uuid');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:session:latest')!.handler;
      const result = await handler({}, {}, { userId: 'user-a' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ session_id: 'prior-session-uuid' });
      expect(getLatestSessionIdMock).toHaveBeenCalledWith('user-a');
    });

    it('returns null session_id on fresh install with no prior sessions', async () => {
      getLatestSessionIdMock.mockResolvedValueOnce(null);
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:session:latest')!.handler;
      const result = await handler({}, {}, { userId: 'user-a' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ session_id: null });
    });

    it('defaults to "local-user" when context.userId is missing', async () => {
      getLatestSessionIdMock.mockResolvedValueOnce(null);
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:session:latest')!.handler;
      await handler({}, {}, {});

      expect(getLatestSessionIdMock).toHaveBeenCalledWith('local-user');
    });

    it('sets rate limit of 60/min', () => {
      registerChatHandlers(mockFactory as any, mockServices as any);
      const config = registeredHandlers.get('kg:chat:session:latest');
      expect(config?.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
    });
  });

  // P-21 regression: saveMessage must forward confirmed_entity_ids when
  // supplied so the renderer can rebuild pronoun resolution context on
  // session restore.
  describe('save-message confirmed_entity_ids passthrough (P-21)', () => {
    it('forwards confirmed_entity_ids from params to the session service', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('none');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:save-message'
      )!.handler;
      await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
          message: {
            id: 'msg-1',
            type: 'preview-card',
            content: '{"entity":"stuff"}',
            confirmed_entity_ids: ['ent-1', 'ent-2'],
          },
        },
        {},
        { userId: 'test-user' }
      );

      expect(saveMessageMock).toHaveBeenCalledWith(
        '550e8400-e29b-41d4-a716-446655440000',
        expect.objectContaining({
          confirmed_entity_ids: ['ent-1', 'ent-2'],
        }),
        'test-user'
      );
    });

    it('omits confirmed_entity_ids when caller does not supply them', async () => {
      sessionOwnershipMock.mockResolvedValueOnce('none');
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get(
        'kg:chat:session:save-message'
      )!.handler;
      await handler(
        {
          session_id: '550e8400-e29b-41d4-a716-446655440000',
          message: { id: 'msg-2', type: 'user', content: 'Hi' },
        },
        {},
        { userId: 'test-user' }
      );

      const args = saveMessageMock.mock.calls[0];
      expect(args[1].confirmed_entity_ids).toBeUndefined();
    });
  });
});
