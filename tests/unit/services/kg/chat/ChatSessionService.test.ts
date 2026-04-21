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
    it('should return null when message has no pronouns', () => {
      const result = service.resolveTarget('sess', 'Add John Doe as CEO');
      expect(result).toBeNull();
    });

    it('should return null when no confirmed entities exist', () => {
      const result = service.resolveTarget(
        'empty-sess',
        "He's the CEO of NewCo"
      );
      expect(result).toBeNull();
    });

    it('should resolve "he" to most recently confirmed entity', () => {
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
      expect(result).toBe('ent-recent');
    });

    it('should resolve "she" to most recently confirmed entity', () => {
      const sessionId = 'sess-she';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-jane',
        entity_type: 'Contact',
        entity_name: 'Jane',
      });

      const result = service.resolveTarget(sessionId, "She's a VP at Google");
      expect(result).toBe('ent-jane');
    });

    it('should resolve "the person" to most recently confirmed entity', () => {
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
      expect(result).toBe('ent-p');
    });

    it('should resolve "them" to most recently confirmed entity', () => {
      const sessionId = 'sess-them';
      service.recordConfirmation({
        session_id: sessionId,
        entity_id: 'ent-group',
        entity_type: 'Contact',
        entity_name: 'Group Lead',
      });

      const result = service.resolveTarget(sessionId, 'Tag them as investor');
      expect(result).toBe('ent-group');
    });

    it('should isolate sessions', () => {
      service.recordConfirmation({
        session_id: 'sess-a',
        entity_id: 'ent-a',
        entity_type: 'Contact',
        entity_name: 'Alpha',
      });

      const result = service.resolveTarget('sess-b', "He's the CEO");
      expect(result).toBeNull();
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
    it('should delegate to repository', async () => {
      await service.saveMessage('sess-1', {
        id: 'msg-1',
        type: 'user',
        content: 'Hello',
        created_at: '2026-04-17T10:00:00Z',
      });

      expect(mockRepo.saveMessage).toHaveBeenCalledOnce();
      const savedRow = mockRepo.saveMessage.mock.calls[0][0];
      expect(savedRow.id).toBe('msg-1');
      expect(savedRow.session_id).toBe('sess-1');
      expect(savedRow.type).toBe('user');
    });

    it('should serialize confirmed_entity_ids as JSON', async () => {
      await service.saveMessage('sess-1', {
        id: 'msg-2',
        type: 'assistant',
        content: 'Created',
        created_at: '2026-04-17T10:00:00Z',
        confirmed_entity_ids: ['ent-1', 'ent-2'],
      });

      const savedRow = mockRepo.saveMessage.mock.calls[0][0];
      expect(savedRow.confirmed_entity_ids).toBe('["ent-1","ent-2"]');
    });

    it('should not throw on repository error', async () => {
      mockRepo.saveMessage.mockRejectedValueOnce(new Error('DB error'));

      await expect(
        service.saveMessage('sess-1', {
          id: 'msg-fail',
          type: 'user',
          content: 'test',
          created_at: '2026-04-17T10:00:00Z',
        })
      ).resolves.toBeUndefined();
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
    it('should delegate to repository with default keepCount', async () => {
      await service.pruneOldSessions();
      expect(mockRepo.pruneOldSessions).toHaveBeenCalledWith(10);
    });

    it('should delegate with custom keepCount', async () => {
      await service.pruneOldSessions(5);
      expect(mockRepo.pruneOldSessions).toHaveBeenCalledWith(5);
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
      expect(service.getEventNotePath('sess-1')).toBe(
        'chat-events/second.md'
      );
    });
  });
});
