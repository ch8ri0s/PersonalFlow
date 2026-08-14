// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ChatSessionService } from '../../../../../src/services/kg/chat/ChatSessionService';

function createMockRepository() {
  return {
    saveMessage: vi.fn().mockResolvedValue(undefined),
    getSessionMessages: vi.fn().mockResolvedValue([]),
    getLatestSessionId: vi.fn().mockResolvedValue(null),
    pruneOldSessions: vi.fn().mockResolvedValue(undefined),
  };
}

describe('ChatSessionService', () => {
  let mockRepo: ReturnType<typeof createMockRepository>;
  let service: ChatSessionService;

  beforeEach(() => {
    mockRepo = createMockRepository();
    service = new ChatSessionService(mockRepo as any);
  });

  describe('getCurrentSessionId', () => {
    it('should return a stable session ID across multiple calls', () => {
      const id1 = service.getCurrentSessionId();
      const id2 = service.getCurrentSessionId();
      expect(id1).toBe(id2);
      expect(id1).toBeTruthy();
    });
  });

  describe('recordConfirmation', () => {
    it('should store confirmed entity in session state', () => {
      const sessionId = service.getCurrentSessionId();
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-1',
        entity_type: 'Contact',
        entity_name: 'John Doe',
      });

      const entities = service.getConfirmedEntities(sessionId);
      expect(entities).toHaveLength(1);
      expect(entities[0].entity_id).toBe('ent-1');
      expect(entities[0].entity_name).toBe('John Doe');
    });

    it('should accumulate multiple confirmations', () => {
      const sessionId = 'sess-multi';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-1',
        entity_type: 'Contact',
        entity_name: 'Alice',
      });
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-2',
        entity_type: 'Contact',
        entity_name: 'Bob',
      });

      const entities = service.getConfirmedEntities(sessionId);
      expect(entities).toHaveLength(2);
    });
  });

  describe('resolveTarget', () => {
    it('should return empty array when message has no pronouns', () => {
      const result = service.resolveTarget('sess', 'Add John Doe as CEO');
      expect(result).toEqual([]);
    });

    it('should return empty array when no confirmed entities exist', () => {
      const result = service.resolveTarget(
        'empty-sess',
        "He's the CEO of NewCo"
      );
      expect(result).toEqual([]);
    });

    it('should resolve "he" to [most-recent] singleton', () => {
      const sessionId = 'sess-pronouns';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-old',
        entity_type: 'Contact',
        entity_name: 'Alice',
      });
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-recent',
        entity_type: 'Contact',
        entity_name: 'Bob',
      });

      const result = service.resolveTarget(sessionId, "He's the CEO of Acme");
      expect(result).toEqual(['ent-recent']);
    });

    it('should resolve "she" to [most-recent] singleton', () => {
      const sessionId = 'sess-she';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-jane',
        entity_type: 'Contact',
        entity_name: 'Jane',
      });

      const result = service.resolveTarget(sessionId, "She's a VP at Google");
      expect(result).toEqual(['ent-jane']);
    });

    it('should resolve "the person" to [most-recent] singleton', () => {
      const sessionId = 'sess-person';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-p',
        entity_type: 'Contact',
        entity_name: 'Pat',
      });

      const result = service.resolveTarget(
        sessionId,
        'the person works at Meta'
      );
      expect(result).toEqual(['ent-p']);
    });

    it('should resolve "them" to [most-recent] singleton when no batch was recorded', () => {
      const sessionId = 'sess-them';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-group',
        entity_type: 'Contact',
        entity_name: 'Group Lead',
      });

      const result = service.resolveTarget(sessionId, 'Tag them as investor');
      expect(result).toEqual(['ent-group']);
    });

    it('should isolate sessions', () => {
      service.recordConfirmation({
        session_id: 'sess-a',
        entity_id: 'ent-a',
        entity_type: 'Contact',
        entity_name: 'Alpha',
      });

      const result = service.resolveTarget('sess-b', "He's the CEO");
      expect(result).toEqual([]);
    });
  });

  // IG-2: plural pronouns resolve to the whole batch cohort, not just
  // the most-recent single entity. English + French are both covered.
  describe('resolveTarget — IG-2 plural pronoun batch-widen', () => {
    const cohort = [
      { entity_id: 'batch-a', entity_type: 'Contact', entity_name: 'Ann' },
      { entity_id: 'batch-b', entity_type: 'Contact', entity_name: 'Bob' },
      { entity_id: 'batch-c', entity_type: 'Contact', entity_name: 'Cam' },
    ];

    it('resolves "them" to the full last-batch cohort', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-batch',
        entities: cohort,
      });
      const result = service.resolveTarget(
        'sess-batch',
        'Tag them as investor'
      );
      expect(result).toEqual(['batch-a', 'batch-b', 'batch-c']);
    });

    it('resolves "they" to the full last-batch cohort', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-they',
        entities: cohort,
      });
      const result = service.resolveTarget(
        'sess-they',
        'They all work at Acme'
      );
      expect(result).toEqual(['batch-a', 'batch-b', 'batch-c']);
    });

    it('resolves French "ils" to the cohort', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-ils',
        entities: cohort,
      });
      const result = service.resolveTarget(
        'sess-ils',
        'Ils travaillent chez Acme'
      );
      expect(result).toEqual(['batch-a', 'batch-b', 'batch-c']);
    });

    it('resolves French "elles" to the cohort', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-elles',
        entities: cohort,
      });
      const result = service.resolveTarget(
        'sess-elles',
        'Elles sont investisseuses'
      );
      expect(result).toEqual(['batch-a', 'batch-b', 'batch-c']);
    });

    it('resolves French singular "il" to [most-recent]', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-il',
        entities: cohort,
      });
      const result = service.resolveTarget('sess-il', 'Il est le CEO');
      expect(result).toEqual(['batch-c']);
    });

    it('uses the latest batch when multiple batches run in the session', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-multi',
        entities: [
          { entity_id: 'first-1', entity_type: 'Contact', entity_name: 'X' },
          { entity_id: 'first-2', entity_type: 'Contact', entity_name: 'Y' },
        ],
      });
      service.recordBatchConfirmation({
        session_id: 'sess-multi',
        entities: [
          { entity_id: 'second-1', entity_type: 'Contact', entity_name: 'P' },
          { entity_id: 'second-2', entity_type: 'Contact', entity_name: 'Q' },
        ],
      });
      const result = service.resolveTarget('sess-multi', 'Tag them all');
      expect(result).toEqual(['second-1', 'second-2']);
    });

    it('exposes the cohort via getLastBatchIds', () => {
      service.recordBatchConfirmation({
        session_id: 'sess-exp',
        entities: cohort,
      });
      expect(service.getLastBatchIds('sess-exp')).toEqual([
        'batch-a',
        'batch-b',
        'batch-c',
      ]);
    });

    it('returns an empty cohort when no batch has been recorded', () => {
      expect(service.getLastBatchIds('no-batch')).toEqual([]);
    });
  });

  describe('getConfirmedEntities', () => {
    it('should return empty array for unknown session', () => {
      const entities = service.getConfirmedEntities('nonexistent');
      expect(entities).toEqual([]);
    });

    it('should return a copy (not the internal reference)', () => {
      const sessionId = 'sess-copy';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-1',
        entity_type: 'Contact',
        entity_name: 'Test',
      });

      const entities = service.getConfirmedEntities(sessionId);
      entities.push({
        entity_id: 'injected',
        entity_type: 'Contact',
        entity_name: 'Injected',
        confirmed_at: new Date(),
      });

      // Internal state should not be affected
      const actual = service.getConfirmedEntities(sessionId);
      expect(actual).toHaveLength(1);
    });
  });

  describe('saveMessage', () => {
    it('should delegate to repository with user_id', async () => {
      await service.saveMessage(
        'sess-1',
        {
          id: 'msg-1',
          type: 'user',
          content: 'Hello',
          created_at: '2026-04-17T10:00:00Z',
        },
        'user-1'
      );

      expect(mockRepo.saveMessage).toHaveBeenCalledOnce();
      const savedRow = mockRepo.saveMessage.mock.calls[0][0];
      expect(savedRow.id).toBe('msg-1');
      expect(savedRow.session_id).toBe('sess-1');
      expect(savedRow.user_id).toBe('user-1');
      expect(savedRow.type).toBe('user');
    });

    it('should serialize confirmed_entity_ids as JSON', async () => {
      await service.saveMessage(
        'sess-1',
        {
          id: 'msg-2',
          type: 'assistant',
          content: 'Created',
          created_at: '2026-04-17T10:00:00Z',
          confirmed_entity_ids: ['ent-1', 'ent-2'],
        },
        'user-1'
      );

      const savedRow = mockRepo.saveMessage.mock.calls[0][0];
      expect(savedRow.confirmed_entity_ids).toBe('["ent-1","ent-2"]');
    });

    it('should accept user_id: null for legacy callers', async () => {
      await service.saveMessage(
        'sess-1',
        {
          id: 'msg-legacy',
          type: 'user',
          content: 'Hello',
          created_at: '2026-04-17T10:00:00Z',
        },
        null
      );
      const savedRow = mockRepo.saveMessage.mock.calls[0][0];
      expect(savedRow.user_id).toBeNull();
    });

    it('should not throw on repository error and report failure', async () => {
      // Epic 38 close-out: persistence failures must not crash the chat
      // flow, but they DO surface as `false` so the IPC handler can
      // return an honest ServiceResult instead of success:true.
      mockRepo.saveMessage.mockRejectedValueOnce(new Error('DB error'));

      await expect(
        service.saveMessage(
          'sess-1',
          {
            id: 'msg-fail',
            type: 'user',
            content: 'test',
            created_at: '2026-04-17T10:00:00Z',
          },
          'user-1'
        )
      ).resolves.toBe(false);
    });
  });

  describe('loadSessionHistory', () => {
    it('should return deserialized messages from repository', async () => {
      mockRepo.getSessionMessages.mockResolvedValueOnce([
        {
          id: 'msg-1',
          session_id: 'sess-1',
          type: 'user',
          content: 'Hello',
          created_at: '2026-04-17T10:00:00Z',
          confirmed_entity_ids: null,
          is_current: 1,
        },
        {
          id: 'msg-2',
          session_id: 'sess-1',
          type: 'assistant',
          content: 'Hi there',
          created_at: '2026-04-17T10:01:00Z',
          confirmed_entity_ids: '["ent-1"]',
          is_current: 1,
        },
      ]);

      const messages = await service.loadSessionHistory('sess-1');
      expect(messages).toHaveLength(2);
      expect(messages[0].id).toBe('msg-1');
      expect(messages[0].confirmed_entity_ids).toBeUndefined();
      expect(messages[1].confirmed_entity_ids).toEqual(['ent-1']);
    });

    it('should return empty array on error', async () => {
      mockRepo.getSessionMessages.mockRejectedValueOnce(new Error('fail'));

      const messages = await service.loadSessionHistory('sess-err');
      expect(messages).toEqual([]);
    });
  });

  describe('pruneOldSessions', () => {
    it('should delegate to repository with user_id + default keepCount', async () => {
      await service.pruneOldSessions('user-1');
      expect(mockRepo.pruneOldSessions).toHaveBeenCalledWith('user-1', 10);
    });

    it('should delegate with user_id + custom keepCount', async () => {
      await service.pruneOldSessions('user-1', 5);
      expect(mockRepo.pruneOldSessions).toHaveBeenCalledWith('user-1', 5);
    });
  });

  describe('event_note_path (FR-AC9 / P-5)', () => {
    it('returns null when no note path has been registered', () => {
      expect(service.getEventNotePath('sess-1')).toBeNull();
    });

    it('stores and returns the event note path for a session', () => {
      service.setEventNotePath('sess-1', 'chat-events/2026-04-21-dinner.md');
      expect(service.getEventNotePath('sess-1')).toBe(
        'chat-events/2026-04-21-dinner.md'
      );
    });

    it('scopes note paths per session', () => {
      service.setEventNotePath('sess-a', 'chat-events/a.md');
      service.setEventNotePath('sess-b', 'chat-events/b.md');
      expect(service.getEventNotePath('sess-a')).toBe('chat-events/a.md');
      expect(service.getEventNotePath('sess-b')).toBe('chat-events/b.md');
    });

    it('overwrites a previously registered path (latest batch wins)', () => {
      service.setEventNotePath('sess-1', 'chat-events/first.md');
      service.setEventNotePath('sess-1', 'chat-events/second.md');
      expect(service.getEventNotePath('sess-1')).toBe('chat-events/second.md');
    });
  });
});
