/**
 * Contact Notes IPC Handlers Unit Tests
 * Story 17.1: Rich Notes with Markdown and Backlinks
 *
 * Tests for:
 * - extractWikiLinks() function (backlink extraction)
 * - syncReferencesRelations() diffing logic
 * - Handler registration and behavior
 * - Format flag support (markdown/plain)
 * - Title field support
 * - Sanitization of user-provided strings
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactNotesHandlers } from '../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import type { Services } from '../../../src/types/serviceManager';

// ── extractWikiLinks is not exported, so we test it indirectly through handlers.
// However, we can also import the module and exercise the function through the
// addNote / updateNote handlers which call syncReferencesRelations internally.

// For direct unit testing of extractWikiLinks, we call addNote handler with content
// containing [[...]] patterns and verify the search/relation calls.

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
    } as any;

    registerContactNotesHandlers(factory, mockServices);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Handler Registration
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Handler Registration', () => {
    it('should register all four contact notes handlers', () => {
      expect(registeredHandlers.has('contact:getNotes')).toBe(true);
      expect(registeredHandlers.has('contact:addNote')).toBe(true);
      expect(registeredHandlers.has('contact:deleteNote')).toBe(true);
      expect(registeredHandlers.has('entity:updateNote')).toBe(true);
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
  // extractWikiLinks (tested via addNote handler → syncReferencesRelations)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('extractWikiLinks (via addNote handler)', () => {
    const setupAddNote = () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      });
      (
        mockServices.kgRelationshipService!.createRelation as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: { id: 'rel-1' },
      });
    };

    it('should extract simple [[Name]] patterns and search for them', async () => {
      setupAddNote();
      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-john', type: 'Contact', name: 'John Doe' }],
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Met with [[John Doe]] today',
        format: 'markdown',
      });

      // Should search for "John Doe"
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        {
          query: 'John Doe',
          entityTypes: ['Contact', 'Company', 'Note'],
          limit: 1,
        }
      );

      // Should create references relation
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          from_entity_id: 'note-new',
          to_entity_id: 'entity-john',
          relation_type: 'references',
          properties: { display_name: 'John Doe' },
        })
      );
    });

    it('should extract multiple [[Name]] patterns', async () => {
      setupAddNote();
      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-1', type: 'Contact' }],
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Meeting with [[Alice]] and [[Bob]] about [[Acme Corp]]',
        format: 'markdown',
      });

      // Should search for all three names
      expect(
        mockServices.kgEntityService!.searchEntities
      ).toHaveBeenCalledTimes(3);
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'Alice' })
      );
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'Bob' })
      );
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'Acme Corp' })
      );
    });

    it('should NOT extract [[...]] inside fenced code blocks', async () => {
      setupAddNote();

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: '```\n[[CodeReference]]\n```\nSome text after',
        format: 'markdown',
      });

      // Should NOT search for "CodeReference"
      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should NOT extract [[...]] inside inline code', async () => {
      setupAddNote();

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'See `[[InlineCodeRef]]` for details',
        format: 'markdown',
      });

      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should extract [[...]] outside code blocks when code blocks also exist', async () => {
      setupAddNote();
      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-real', type: 'Contact' }],
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content:
          '```\n[[InCode]]\n```\n\nMet with [[Real Person]] today.\n`[[AlsoInCode]]`',
        format: 'markdown',
      });

      // Should only search for "Real Person"
      expect(
        mockServices.kgEntityService!.searchEntities
      ).toHaveBeenCalledTimes(1);
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'Real Person' })
      );
    });

    it('should handle empty content without errors', async () => {
      setupAddNote();

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: '',
        format: 'markdown',
      });

      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should handle content with no wiki links without errors', async () => {
      setupAddNote();

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Just a normal note without any backlinks.',
        format: 'markdown',
      });

      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should trim whitespace in wiki link names', async () => {
      setupAddNote();
      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-1', type: 'Contact' }],
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Talked to [[  John Doe  ]]',
        format: 'markdown',
      });

      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'John Doe' })
      );
    });

    it('should skip empty wiki link names like [[]]', async () => {
      setupAddNote();

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Empty link [[]] here',
        format: 'markdown',
      });

      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should handle search failure gracefully for individual links', async () => {
      setupAddNote();
      (mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error('Search failed'))
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: 'entity-bob', type: 'Contact' }],
        });

      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contactId: 'contact-1',
        content: 'Met [[Alice]] and [[Bob]]',
        format: 'markdown',
      });

      // Should still succeed overall
      expect(result.success).toBe(true);
      // Should have tried both searches
      expect(
        mockServices.kgEntityService!.searchEntities
      ).toHaveBeenCalledTimes(2);
    });

    it('should not create relation when search returns no results', async () => {
      setupAddNote();
      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [],
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'Met [[Unknown Person]] today',
        format: 'markdown',
      });

      // Search was called, but no references relation should be created
      expect(
        mockServices.kgEntityService!.searchEntities
      ).toHaveBeenCalledTimes(1);
      // createRelation should have been called only for the has_note relation, not references
      const createRelationCalls = (
        mockServices.kgRelationshipService!.createRelation as ReturnType<
          typeof vi.fn
        >
      ).mock.calls;
      const referencesCalls = createRelationCalls.filter(
        (call: any[]) => call[0]?.relation_type === 'references'
      );
      expect(referencesCalls).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // syncReferencesRelations - Substring trap / entity rename scenarios
  // ═══════════════════════════════════════════════════════════════════════════

  describe('syncReferencesRelations diffing (via updateNote)', () => {
    const setupExistingNote = (properties: Record<string, any> = {}) => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            content: 'Old content with [[Acme Corp]]',
            title: '',
            format: 'markdown',
            ...properties,
          },
        },
      });

      (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-123', type: 'Note' },
      });
    };

    it('should add new references when new wiki links appear in content', async () => {
      setupExistingNote({ content: 'Old content' });

      // No existing references
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [],
      });

      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-alice', type: 'Contact' }],
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Updated content with [[Alice]]',
      });

      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          from_entity_id: 'note-123',
          to_entity_id: 'entity-alice',
          relation_type: 'references',
          properties: { display_name: 'Alice' },
        })
      );
    });

    it('should remove stale references when wiki links are removed', async () => {
      setupExistingNote({ content: '[[Acme Corp]] meeting notes' });

      // Existing reference to Acme Corp
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [
          {
            id: 'ref-rel-1',
            from_entity_id: 'note-123',
            to_entity_id: 'entity-acme',
            relation_type: 'references',
            properties: { display_name: 'Acme Corp' },
          },
        ],
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Updated content without any backlinks',
      });

      // Should delete the stale reference
      expect(
        mockServices.kgRelationshipService!.deleteRelation
      ).toHaveBeenCalledWith('ref-rel-1');
    });

    it('should handle "Acme Corp" vs "Acme Corporate" without substring confusion', async () => {
      setupExistingNote({ content: '[[Acme Corp]] meeting' });

      // Existing reference to "Acme Corp"
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [
          {
            id: 'ref-rel-acme',
            from_entity_id: 'note-123',
            to_entity_id: 'entity-acme',
            relation_type: 'references',
            properties: { display_name: 'Acme Corp' },
          },
        ],
      });

      (
        mockServices.kgEntityService!.searchEntities as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: [{ id: 'entity-acme-corporate', type: 'Company' }],
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Now referencing [[Acme Corporate]] instead',
      });

      // Should remove old "Acme Corp" reference
      expect(
        mockServices.kgRelationshipService!.deleteRelation
      ).toHaveBeenCalledWith('ref-rel-acme');

      // Should add new "Acme Corporate" reference
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          from_entity_id: 'note-123',
          to_entity_id: 'entity-acme-corporate',
          relation_type: 'references',
          properties: { display_name: 'Acme Corporate' },
        })
      );
    });

    it('should preserve existing references that still appear in updated content', async () => {
      setupExistingNote({ content: '[[Alice]] and [[Bob]]' });

      // Both references exist
      (
        mockServices.kgRelationshipService!.queryRelations as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: true,
        data: [
          {
            id: 'ref-alice',
            from_entity_id: 'note-123',
            to_entity_id: 'entity-alice',
            relation_type: 'references',
            properties: { display_name: 'Alice' },
          },
          {
            id: 'ref-bob',
            from_entity_id: 'note-123',
            to_entity_id: 'entity-bob',
            relation_type: 'references',
            properties: { display_name: 'Bob' },
          },
        ],
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Still mentions [[Alice]] and [[Bob]]',
      });

      // Should NOT delete either reference
      expect(
        mockServices.kgRelationshipService!.deleteRelation
      ).not.toHaveBeenCalled();
      // Should NOT create new references (both already exist)
      expect(
        mockServices.kgEntityService!.searchEntities
      ).not.toHaveBeenCalled();
    });

    it('should not sync references when content has not changed', async () => {
      const sameContent = 'Unchanged content with [[Alice]]';
      setupExistingNote({ content: sameContent });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: sameContent,
      });

      // syncReferencesRelations should not be called because content did not change
      expect(
        mockServices.kgRelationshipService!.queryRelations
      ).not.toHaveBeenCalled();
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // contact:addNote Handler
  // ═══════════════════════════════════════════════════════════════════════════

  describe('contact:addNote Handler', () => {
    it('should create a note entity with format flag', async () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'My markdown note',
        title: 'Meeting Notes',
        format: 'markdown',
        userId: 'user-1',
      });

      // createEntity receives metadata only (no content)
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith({
        type: 'Note',
        data: expect.objectContaining({
          title: 'Meeting Notes',
          format: 'markdown',
          entity_id: 'contact-1',
          entity_type: 'Contact',
          entity_name: 'Test User',
          created_by: 'user-1',
        }),
      });

      // Content is stored via updateEntity (fallback when no NoteFileService)
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'note-new',
          data: expect.objectContaining({
            content: 'My markdown note',
          }),
        })
      );
    });

    it('should default format to markdown when not specified', async () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'A note',
      });

      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Note',
          data: expect.objectContaining({
            format: 'markdown',
          }),
        })
      );
    });

    it('should create has_note relation linking contact to note', async () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: 'A note',
      });

      // createRelation should be called with has_note (filter out any references calls)
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-1',
          to: 'note-new',
          type: 'has_note',
          properties: {},
        })
      );
    });

    it('should sanitize HTML from content and title', async () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      });

      const handler = registeredHandlers.get('contact:addNote');
      await handler.handler({
        contactId: 'contact-1',
        content: '<script>alert("xss")</script>Clean content',
        title: '<b>Bold</b> Title',
        format: 'markdown',
      });

      // Title is sanitized in createEntity
      const createCall = (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mock.calls[0][0];
      expect(createCall.data.title).not.toContain('<b>');

      // Content is sanitized in updateEntity (fallback stores content)
      const updateCall = (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mock.calls[0][0];
      expect(updateCall.data.content).not.toContain('<script>');
    });

    it('should return error when entity service is not available', async () => {
      const servicesWithoutEntity = {
        kgRelationshipService: mockServices.kgRelationshipService,
      } as Services;
      registerContactNotesHandlers(factory, servicesWithoutEntity);

      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contactId: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should return error when createEntity fails', async () => {
      (
        mockServices.kgEntityService!.createEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const handler = registeredHandlers.get('contact:addNote');
      const result = await handler.handler({
        contactId: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to create note entity');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // entity:updateNote Handler
  // ═══════════════════════════════════════════════════════════════════════════

  describe('entity:updateNote Handler', () => {
    it('should update note content and preserve existing properties', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            content: 'Old content',
            title: 'My Title',
            format: 'markdown',
            created_by: 'user-1',
          },
        },
      });

      (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'New content',
      });

      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: {
          content: 'New content',
          title: 'My Title',
          format: 'markdown',
          created_by: 'user-1',
        },
        userId: undefined,
      });
    });

    it('should update format flag independently', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            content: 'Some content',
            title: '',
            format: 'plain',
            created_by: 'user-1',
          },
        },
      });

      (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        format: 'markdown',
      });

      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: expect.objectContaining({
          format: 'markdown',
        }),
        userId: undefined,
      });
    });

    it('should update title independently', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            content: 'Some content',
            title: 'Old Title',
            format: 'markdown',
          },
        },
      });

      (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        title: 'New Title',
      });

      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: expect.objectContaining({
          title: 'New Title',
          content: 'Some content',
        }),
        userId: undefined,
      });
    });

    it('should sanitize HTML from title and content on update', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: { content: 'Old', title: '', format: 'markdown' },
        },
      });

      (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'note-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: '<img src=x onerror=alert(1)>Safe text',
        title: '<script>xss</script>Clean Title',
      });

      const updateCall = (
        mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
      ).mock.calls[0][0];
      expect(updateCall.data.content).not.toContain('<img');
      expect(updateCall.data.title).not.toContain('<script>');
    });

    it('should return error when note does not exist', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'non-existent',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });

    it('should return error when entity is not a Note type', async () => {
      (
        mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Contact', properties: {} },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'entity-123',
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
      const result = await handler.handler({ contactId: 'contact-1' });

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
      const result = await handler.handler({ contactId: 'contact-1' });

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
      const result = await handler.handler({ contactId: 'contact-1' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // contact:deleteNote Handler
  // ═══════════════════════════════════════════════════════════════════════════

  describe('contact:deleteNote Handler', () => {
    it('should delete note entity', async () => {
      (
        mockServices.kgEntityService!.deleteEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
      });

      const handler = registeredHandlers.get('contact:deleteNote');
      const result = await handler.handler({ noteId: 'note-123' });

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
      const result = await handler.handler({ noteId: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });
  });
});
