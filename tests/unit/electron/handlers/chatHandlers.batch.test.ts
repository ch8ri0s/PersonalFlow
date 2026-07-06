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
    extractBatchFromMessage = vi.fn();
    extractForChat = vi.fn();
  },
}));

// Staged-link map (Epic 38 close-out): default "no staged link" so
// the batch tests exercise the persisted-suggestion path.
vi.mock('../../../../src/services/kg/chat/ChatLinkStaging', () => ({
  stageLinkSuggestion: vi.fn(),
  getStagedLinkSuggestion: vi.fn(() => null),
  clearStagedLinkSuggestion: vi.fn(),
}));

vi.mock(
  '../../../../src/services/kg/workflows/SuggestionApprovalService',
  () => ({
    SuggestionApprovalService: class MockSuggestionApprovalService {
      approveSuggestion = vi.fn().mockResolvedValue({
        success: true,
        data: { entity: { id: 'created-entity-id' } },
      });
      dismissSuggestion = vi.fn().mockResolvedValue({ success: true });
    },
  })
);

vi.mock('../../../../src/services/kg/chat/ChatNoteService', () => ({
  ChatNoteService: class MockChatNoteService {
    createEventNote = vi.fn().mockResolvedValue({
      success: true,
      data: {
        relative_path: 'chat-events/2026-04-17-test.md',
        note_id: 'note-uuid',
      },
    });
  },
}));

vi.mock('../../../../src/services/kg/utils/tagUtils', () => ({
  generateTagColor: vi.fn().mockReturnValue('#FF6B6B'),
}));

// P-18 regression: event notes must be linked via a note_reference observation
// on the contact, NOT via a self-loop relation. This mock lets us assert
// `ObservationRepository.create` is called with the correct shape.
const observationCreateMock = vi.fn();
vi.mock('../../../../src/repositories/ObservationRepository', () => ({
  ObservationRepository: class MockObservationRepository {
    create = observationCreateMock;
  },
}));

describe('chatHandlers - confirm-batch (Story 38-2)', () => {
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
    observationCreateMock.mockClear();
    registeredHandlers = new Map();
    mockFactory = {
      register: vi.fn().mockImplementation((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    };
    mockServices = {
      kgIntelligenceService: { extractEntities: vi.fn() },
      kgSearchService: { semanticSearch: vi.fn() },
      kgEntityService: {
        createEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'new-tag-id' },
        }),
        getByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },
      kgRelationshipService: {
        createRelation: vi.fn().mockResolvedValue({ success: true }),
      },
      db: { db: { prepare: vi.fn() } },
      noteFileService: {
        getNotesDir: vi.fn().mockReturnValue('/tmp/test-notes'),
      },
    };
  });

  it('should register handler channels including confirm-batch', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    // Nine channels total after P-35 added kg:chat:session:latest.
    expect(mockFactory.register).toHaveBeenCalledTimes(9);
    expect(registeredHandlers.has('kg:chat:confirm-batch')).toBe(true);
  });

  it('should set rate limit of 30/min for confirm-batch', () => {
    registerChatHandlers(mockFactory as any, mockServices as any);
    const config = registeredHandlers.get('kg:chat:confirm-batch');
    expect(config?.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
  });

  describe('kg:chat:confirm-batch handler', () => {
    it('should return SERVICE_UNAVAILABLE when db is missing', async () => {
      const servicesWithoutDb = { ...mockServices, db: null };
      registerChatHandlers(mockFactory as any, servicesWithoutDb as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440000',
              action: 'confirm',
            },
          ],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should process confirm and dismiss items', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440002',
              action: 'dismiss',
            },
          ],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.items).toHaveLength(2);
      expect(result.data.items[0].action).toBe('confirm');
      expect(result.data.items[0].success).toBe(true);
      expect(result.data.items[1].action).toBe('dismiss');
      expect(result.data.items[1].success).toBe(true);
    });

    it('should create new tags and apply tagged_with relations', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
          ],
          tags: [
            { name: 'investor', action: 'create-new' },
            {
              name: 'VIP',
              action: 'apply-existing',
              existing_entity_id: '550e8400-e29b-41d4-a716-446655440099',
            },
          ],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.tags_applied).toBe(2);
      // Should have called createEntity for the new tag
      expect(mockServices.kgEntityService.createEntity).toHaveBeenCalledWith(
        'Tag',
        expect.objectContaining({ name: 'investor' })
      );
    });

    it('should dismiss tags that have action=dismiss', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
          ],
          tags: [{ name: 'investor', action: 'dismiss' }],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.tags_applied).toBe(0);
      expect(mockServices.kgEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should create event note when requested', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
          ],
          create_event_note: true,
          event_title: 'YC Dinner',
          event_date: '2026-04-16',
          contacts: [{ name: 'Sarah', entity_id: 'created-entity-id' }],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.note_path).toBe('chat-events/2026-04-17-test.md');
    });

    // P-18 regression: noted_in self-loop bug. When an event note is
    // created, each confirmed contact must be linked via a note_reference
    // observation on that contact, not via a relation pointing from the
    // contact to itself.
    it('attaches note_reference observations to each confirmed contact (not self-loop relations)', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
          ],
          create_event_note: true,
          event_title: 'YC Dinner',
          event_date: '2026-04-16',
          contacts: [{ name: 'Sarah', entity_id: 'created-entity-id' }],
        },
        {},
        { userId: 'test-user' }
      );

      // Observation was created against the contact entity with note_reference
      // category and the note's relative path as content.
      expect(observationCreateMock).toHaveBeenCalledTimes(1);
      const observation = observationCreateMock.mock.calls[0][0];
      expect(observation).toMatchObject({
        entity_id: 'created-entity-id',
        category: 'note_reference',
        content: 'chat-events/2026-04-17-test.md',
        source: 'chat',
      });
      expect(observation.properties).toMatchObject({
        note_id: 'note-uuid',
        note_title: 'YC Dinner',
      });

      // The buggy self-loop relation path must NOT have been used.
      const createRelationMock =
        mockServices.kgRelationshipService.createRelation;
      const selfLoopCalls = createRelationMock.mock.calls.filter(
        (call: any[]) => {
          const req = call[0] ?? {};
          return req.type === 'noted_in' || req.from === req.to;
        }
      );
      expect(selfLoopCalls).toHaveLength(0);
    });

    it('should not create event note when not requested', async () => {
      registerChatHandlers(mockFactory as any, mockServices as any);

      const handler = registeredHandlers.get('kg:chat:confirm-batch')!.handler;
      const result = await handler(
        {
          items: [
            {
              suggestion_id: '550e8400-e29b-41d4-a716-446655440001',
              action: 'confirm',
            },
          ],
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.note_path).toBeUndefined();
    });
  });
});
