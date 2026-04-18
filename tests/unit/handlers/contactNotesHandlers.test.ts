/**
 * Contact Notes IPC Handlers Unit Tests
 * Story 17.1: Rich Notes with Markdown and Backlinks
 *
 * Tests for:
 * - extractWikiLinks() pure function (backlink extraction)
 * - Handler registration and delegation
 * - addNote/updateNote delegation to ContactWorkflowService
 * - deleteNote DB-first ordering
 * - getNotes read-only behavior
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerContactNotesHandlers,
  extractWikiLinks,
} from '../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import type { Services } from '../../../src/types/serviceManager';

describe('Contact Notes Handlers - Story 17.1', () => {
  let factory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    };

    mockServices = {
      kgEntityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'contact-1',
            type: 'Contact',
            properties: { first_name: 'Test', last_name: 'User' },
          },
        }),
        createEntity: vi.fn(),
        deleteEntity: vi.fn(),
        updateEntity: vi.fn().mockResolvedValue({ success: true }),
        getEntitiesByIds: vi.fn(),
        searchEntities: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        createRelation: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'rel-1' } }),
        deleteRelation: vi.fn().mockResolvedValue({ success: true }),
      },
      kgContactWorkflowService: {
        addNote: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'note-new',
            type: 'Note',
            properties: { content: 'test', title: '' },
          },
        }),
        updateNote: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'note-123',
            type: 'Note',
            properties: { content: 'updated' },
          },
        }),
      },
    } as any;

    registerContactNotesHandlers(factory, mockServices);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // extractWikiLinks — Pure function tests
  // ═══════════════════════════════════════════════════════════════════════════

  describe('extractWikiLinks', () => {
    it('should extract simple [[Name]] patterns', () => {
      const result = extractWikiLinks('Met with [[John Doe]] today');
      expect(result).toEqual(['John Doe']);
    });

    it('should extract multiple [[Name]] patterns', () => {
      const result = extractWikiLinks(
        'Meeting with [[Alice]] and [[Bob]] about [[Acme Corp]]'
      );
      expect(result).toEqual(['Alice', 'Bob', 'Acme Corp']);
    });

    it('should NOT extract [[...]] inside fenced code blocks', () => {
      const result = extractWikiLinks(
        '```\n[[CodeReference]]\n```\nSome text after'
      );
      expect(result).toEqual([]);
    });

    it('should NOT extract [[...]] inside inline code', () => {
      const result = extractWikiLinks('See `[[InlineCodeRef]]` for details');
      expect(result).toEqual([]);
    });

    it('should extract [[...]] outside code blocks when code blocks also exist', () => {
      const result = extractWikiLinks(
        '```\n[[InCode]]\n```\n\nMet with [[Real Person]] today.\n`[[AlsoInCode]]`'
      );
      expect(result).toEqual(['Real Person']);
    });

    it('should handle empty content', () => {
      expect(extractWikiLinks('')).toEqual([]);
    });

    it('should handle content with no wiki links', () => {
      expect(
        extractWikiLinks('Just a normal note without any backlinks.')
      ).toEqual([]);
    });

    it('should trim whitespace in wiki link names', () => {
      const result = extractWikiLinks('Talked to [[  John Doe  ]]');
      expect(result).toEqual(['John Doe']);
    });

    it('should skip empty wiki link names like [[]]', () => {
      const result = extractWikiLinks('Empty link [[]] here');
      expect(result).toEqual([]);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Handler Registration
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Handler Registration', () => {
    it('should register all five contact notes handlers', () => {
      expect(registeredHandlers.has('contact:getNotes')).toBe(true);
      expect(registeredHandlers.has('contact:addNote')).toBe(true);
      expect(registeredHandlers.has('contact:deleteNote')).toBe(true);
      expect(registeredHandlers.has('entity:updateNote')).toBe(true);
      expect(registeredHandlers.has('entity:propagateRename')).toBe(true);
    });

    it('should configure rate limits for all handlers', () => {
      expect(registeredHandlers.get('contact:getNotes').rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
      expect(registeredHandlers.get('contact:addNote').rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
      expect(registeredHandlers.get('contact:deleteNote').rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
      expect(registeredHandlers.get('entity:updateNote').rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // contact:addNote Handler (delegates to ContactWorkflowService)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('contact:addNote Handler', () => {
    it('should delegate to kgContactWorkflowService.addNote', async () => {
      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contact_id: 'contact-1',
        content: 'My markdown note',
        title: 'Meeting Notes',
        format: 'markdown',
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.addNote
      ).toHaveBeenCalledWith({
        contactId: 'contact-1',
        content: 'My markdown note',
        title: 'Meeting Notes',
        format: 'markdown',
        userId: 'user-1',
      });
    });

    it('should pass through undefined optional params', async () => {
      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contact_id: 'contact-1',
        content: 'A note',
      });

      expect(
        mockServices.kgContactWorkflowService!.addNote
      ).toHaveBeenCalledWith({
        contactId: 'contact-1',
        content: 'A note',
        title: undefined,
        format: undefined,
        userId: undefined,
      });
    });

    it('should return error when kgContactWorkflowService is not available', async () => {
      const servicesWithoutWorkflow = {
        kgEntityService: mockServices.kgEntityService,
        kgRelationshipService: mockServices.kgRelationshipService,
      } as Services;
      registerContactNotesHandlers(factory, servicesWithoutWorkflow);

      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contact_id: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should return service error on addNote failure', async () => {
      (
        mockServices.kgContactWorkflowService!.addNote as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'Failed to create note entity: Database error',
      });

      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contact_id: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create note entity');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // entity:updateNote Handler (delegates to ContactWorkflowService)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('entity:updateNote Handler', () => {
    it('should delegate to kgContactWorkflowService.updateNote', async () => {
      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'note-123',
        content: 'New content',
        title: 'New Title',
        format: 'markdown',
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.updateNote
      ).toHaveBeenCalledWith({
        noteId: 'note-123',
        content: 'New content',
        title: 'New Title',
        format: 'markdown',
        userId: 'user-1',
      });
    });

    it('should return error when kgContactWorkflowService is not available', async () => {
      const servicesWithoutWorkflow = {
        kgEntityService: mockServices.kgEntityService,
      } as Services;
      registerContactNotesHandlers(factory, servicesWithoutWorkflow);

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'note-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should return service error on updateNote failure', async () => {
      (
        mockServices.kgContactWorkflowService!.updateNote as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'Note not found',
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'non-existent',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // contact:getNotes Handler
  // ═══════════════════════════════════════════════════════════════════════════

  describe('contact:getNotes Handler', () => {
    it('should fetch notes via relation query and batch entity fetch', async () => {
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
          {
            from_entity_id: 'contact-1',
            to_entity_id: 'note-2',
            relation_type: 'has_note',
          },
        ],
      });

      (
        mockServices.kgEntityService!.getEntitiesByIds as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [
          { id: 'note-1', type: 'Note', properties: { content: 'Note 1' } },
          { id: 'note-2', type: 'Note', properties: { content: 'Note 2' } },
        ],
      });

      const handler = registeredHandlers.get('contact:getNotes');
      const result = await handler.handler({ contact_id: 'contact-1' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(
        mockServices.kgEntityService!.getEntitiesByIds
      ).toHaveBeenCalledWith(['note-1', 'note-2']);
    });

    it('should return empty array when no relations exist', async () => {
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [],
      });

      const handler = registeredHandlers.get('contact:getNotes');
      const result = await handler.handler({ contact_id: 'contact-1' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(
        mockServices.kgEntityService!.getEntitiesByIds
      ).not.toHaveBeenCalled();
    });

    it('should return error when services are not available', async () => {
      const emptyServices = {} as Services;
      registerContactNotesHandlers(factory, emptyServices);

      const handler = registeredHandlers.get('contact:getNotes');
      const result = await handler.handler({ contact_id: 'contact-1' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // contact:deleteNote Handler
  // ═══════════════════════════════════════════════════════════════════════════

  describe('contact:deleteNote Handler', () => {
    it('should soft-delete entity first, then delete file', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: { file_path: 'Contact/Test/note.md' },
        },
      });
      (
        mockServices.kgEntityService!.deleteEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true });

      const mockNoteFileService = {
        deleteNote: vi.fn().mockResolvedValue(undefined),
      };
      const servicesWithFile = {
        ...mockServices,
        noteFileService: mockNoteFileService,
      } as any;
      registerContactNotesHandlers(factory, servicesWithFile);

      const handler = registeredHandlers.get('contact:deleteNote');
      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(true);
      // DB delete should have been called
      expect(
        servicesWithFile.kgEntityService!.deleteEntity
      ).toHaveBeenCalledWith('note-123');
      // File delete should have been called after DB success
      expect(mockNoteFileService.deleteNote).toHaveBeenCalledWith(
        'Contact/Test/note.md'
      );
    });

    it('should not delete file if DB delete fails', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: { file_path: 'Contact/Test/note.md' },
        },
      });
      (
        mockServices.kgEntityService!.deleteEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: false, error: 'DB error' });

      const mockNoteFileService = {
        deleteNote: vi.fn(),
      };
      const servicesWithFile = {
        ...mockServices,
        noteFileService: mockNoteFileService,
      } as any;
      registerContactNotesHandlers(factory, servicesWithFile);

      const handler = registeredHandlers.get('contact:deleteNote');
      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(false);
      // File should NOT have been deleted since DB failed
      expect(mockNoteFileService.deleteNote).not.toHaveBeenCalled();
    });

    it('should delete entity even without noteFileService', async () => {
      (
        mockServices.kgEntityService!.deleteEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true });

      const handler = registeredHandlers.get('contact:deleteNote');
      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'note-123'
      );
    });

    it('should return error when entity service is not available', async () => {
      const servicesWithoutEntity = {
        kgRelationshipService: mockServices.kgRelationshipService,
      } as Services;
      registerContactNotesHandlers(factory, servicesWithoutEntity);

      const handler = registeredHandlers.get('contact:deleteNote');
      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });
  });
});
