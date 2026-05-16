/**
 * ContactWorkflowService - Note Operations Tests
 * I5/C3: Atomic note creation and update
 *
 * Tests for:
 * - addNote: transaction-wrapped entity + file + relations creation
 * - updateNote: transaction-wrapped entity + file update with backlink sync
 * - syncReferencesRelations: correct property names (from/to/type)
 * - Compensating cleanup on transaction failure
 * - Legacy mode (no NoteFileService)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';

describe('ContactWorkflowService - Note Operations', () => {
  let service: ContactWorkflowService;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockTransactionManager: any;
  let mockNoteFileService: any;
  let mockValidationService: any;
  let mockContactRelationService: any;

  beforeEach(() => {
    mockEntityService = {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'Test', last_name: 'User' },
        },
      }),
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'note-new',
          type: 'Note',
          properties: { title: '', format: 'markdown' },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'note-new', type: 'Note', properties: {} },
      }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    };

    mockRelationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'rel-1' },
      }),
      queryRelations: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
    };

    mockSearchService = {
      searchByName: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
    };

    // Transaction manager that executes the callback directly
    mockTransactionManager = {
      withTransaction: vi.fn(async (fn: any) => fn({})),
    };

    mockNoteFileService = {
      writeNote: vi
        .fn()
        .mockResolvedValue('Contact/Test User/meeting-notes.md'),
      readNote: vi.fn().mockResolvedValue({
        metadata: { title: 'Old Title', format: 'markdown' },
        content: 'Old content',
        filePath: 'Contact/Test User/old-title.md',
        absolutePath: '/notes/Contact/Test User/old-title.md',
      }),
      updateNote: vi
        .fn()
        .mockResolvedValue('Contact/Test User/meeting-notes.md'),
      deleteNote: vi.fn().mockResolvedValue(undefined),
      getAbsolutePath: vi.fn().mockImplementation((p: string) => `/notes/${p}`),
    };

    mockValidationService = {
      validateContactForm: vi
        .fn()
        .mockResolvedValue({ isValid: true, errors: [] }),
      getRegion: vi.fn().mockReturnValue('US'),
      initialize: vi.fn(),
    };

    mockContactRelationService = {};

    service = new ContactWorkflowService({
      db: { db: {} } as any, // db (unused in note methods)
      entityService: mockEntityService,
      relationshipService: mockRelationshipService,
      searchService: mockSearchService,
      validationService: mockValidationService,
      transactionManager: mockTransactionManager,
      contactRelationService: mockContactRelationService,
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // addNote
  // ═══════════════════════════════════════════════════════════════════════════

  describe('addNote', () => {
    it('should create note entity, file, and has_note relation atomically', async () => {
      service.setNoteFileService(mockNoteFileService);

      const result = await service.addNote({
        contactId: 'contact-1',
        content: 'Meeting notes here',
        title: 'Meeting Notes',
        format: 'markdown',
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe('note-new');

      // Transaction was used
      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(1);

      // Entity was created
      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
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

      // File was written
      expect(mockNoteFileService.writeNote).toHaveBeenCalled();

      // Entity updated with file_path (wrapped in EntityUpdateData.properties)
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: 'note-new',
        data: {
          properties: expect.objectContaining({
            file_path: 'Contact/Test User/meeting-notes.md',
          }),
        },
      });

      // has_note relation created with correct property names
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'contact-1',
        to: 'note-new',
        type: 'has_note',
        properties: {},
      });
    });

    it('should use correct property names for createRelation (from/to/type, not from_entity_id)', async () => {
      service.setNoteFileService(mockNoteFileService);

      await service.addNote({
        contactId: 'contact-1',
        content: 'Test',
      });

      const createCall =
        mockRelationshipService.createRelation.mock.calls[0][0];
      // Verify correct property names per CreateRelationOptions
      expect(createCall).toHaveProperty('from');
      expect(createCall).toHaveProperty('to');
      expect(createCall).toHaveProperty('type');
      // Verify OLD wrong names are NOT used
      expect(createCall).not.toHaveProperty('from_entity_id');
      expect(createCall).not.toHaveProperty('to_entity_id');
      expect(createCall).not.toHaveProperty('relation_type');
    });

    it('should store content in DB when NoteFileService is not available (legacy mode)', async () => {
      // Do NOT call setNoteFileService — legacy mode
      const result = await service.addNote({
        contactId: 'contact-1',
        content: 'Legacy note content',
      });

      expect(result.success).toBe(true);

      // Entity was created
      expect(mockEntityService.createEntity).toHaveBeenCalled();

      // Content stored in updateEntity (not file), wrapped in EntityUpdateData.properties
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: 'note-new',
        data: {
          properties: expect.objectContaining({
            content: 'Legacy note content',
          }),
        },
      });

      // No file operations
      expect(mockNoteFileService.writeNote).not.toHaveBeenCalled();
    });

    it('should sanitize HTML from content and title', async () => {
      service.setNoteFileService(mockNoteFileService);

      await service.addNote({
        contactId: 'contact-1',
        content: '<script>alert("xss")</script>Clean content',
        title: '<b>Bold</b> Title',
      });

      // Title sanitized in createEntity
      const createCall = mockEntityService.createEntity.mock.calls[0][0];
      expect(createCall.data.title).not.toContain('<b>');

      // Content passed to writeNote should be sanitized
      const writeCall = mockNoteFileService.writeNote.mock.calls[0];
      expect(writeCall[1]).not.toContain('<script>');
    });

    it('should return error when createEntity fails', async () => {
      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await service.addNote({
        contactId: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create note entity');
    });

    it('should clean up orphan file on transaction failure', async () => {
      service.setNoteFileService(mockNoteFileService);

      // createRelation fails after file is written
      mockRelationshipService.createRelation.mockResolvedValue({
        success: false,
        error: 'Relation creation failed',
      });

      // Make withTransaction actually throw when the inner fn throws
      mockTransactionManager.withTransaction.mockImplementation(
        async (fn: any) => {
          return fn({});
        }
      );

      const result = await service.addNote({
        contactId: 'contact-1',
        content: 'A note',
      });

      expect(result.success).toBe(false);

      // Compensating cleanup should have been called
      expect(mockNoteFileService.deleteNote).toHaveBeenCalledWith(
        'Contact/Test User/meeting-notes.md'
      );
    });

    it('should default format to markdown', async () => {
      service.setNoteFileService(mockNoteFileService);

      await service.addNote({
        contactId: 'contact-1',
        content: 'A note',
      });

      const createCall = mockEntityService.createEntity.mock.calls[0][0];
      expect(createCall.data.format).toBe('markdown');
    });

    it('should resolve entity name for Contact entities', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
      });

      service.setNoteFileService(mockNoteFileService);

      await service.addNote({
        contactId: 'contact-1',
        content: 'A note',
      });

      const createCall = mockEntityService.createEntity.mock.calls[0][0];
      expect(createCall.data.entity_name).toBe('John Doe');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // addNote — WikiLink backlink resolution
  // ═══════════════════════════════════════════════════════════════════════════

  describe('addNote — WikiLink backlinks', () => {
    it('should resolve [[Name]] patterns and create references relations', async () => {
      service.setNoteFileService(mockNoteFileService);

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [{ id: 'entity-john', type: 'Contact' }],
      });

      await service.addNote({
        contactId: 'contact-1',
        content: 'Met with [[John Doe]] today',
      });

      // Should search by name (not searchEntities with wrong API)
      expect(mockSearchService.searchByName).toHaveBeenCalledWith('John Doe');

      // Should create references relation with correct property names
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'note-new',
        to: 'entity-john',
        type: 'references',
        properties: { display_name: 'John Doe' },
      });
    });

    it('should not create references relation when search returns no results', async () => {
      service.setNoteFileService(mockNoteFileService);

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      await service.addNote({
        contactId: 'contact-1',
        content: 'Met [[Unknown Person]]',
      });

      // Only has_note relation, no references relation
      const calls = mockRelationshipService.createRelation.mock.calls;
      const refCalls = calls.filter((c: any[]) => c[0]?.type === 'references');
      expect(refCalls).toHaveLength(0);
    });

    it('should handle search failure gracefully per individual link', async () => {
      service.setNoteFileService(mockNoteFileService);

      mockSearchService.searchByName
        .mockRejectedValueOnce(new Error('Search failed'))
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: 'entity-bob', type: 'Contact' }],
        });

      const result = await service.addNote({
        contactId: 'contact-1',
        content: 'Met [[Alice]] and [[Bob]]',
      });

      expect(result.success).toBe(true);
      // Both searches attempted
      expect(mockSearchService.searchByName).toHaveBeenCalledTimes(2);
      // Bob's reference was still created
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'note-new',
        to: 'entity-bob',
        type: 'references',
        properties: { display_name: 'Bob' },
      });
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // updateNote
  // ═══════════════════════════════════════════════════════════════════════════

  describe('updateNote', () => {
    const setupExistingNote = (props: Record<string, any> = {}) => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            title: 'Old Title',
            format: 'markdown',
            content: 'Old content',
            file_path: 'Contact/Test User/old-title.md',
            ...props,
          },
        },
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: { title: 'New Title' },
        },
      });
    };

    it('should update entity and file atomically via transaction', async () => {
      setupExistingNote();
      service.setNoteFileService(mockNoteFileService);

      const result = await service.updateNote({
        noteId: 'note-123',
        content: 'New content',
        title: 'New Title',
      });

      expect(result.success).toBe(true);
      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(1);

      // File updated
      expect(mockNoteFileService.updateNote).toHaveBeenCalledWith(
        'Contact/Test User/old-title.md',
        expect.objectContaining({ title: 'New Title' }),
        'New content'
      );

      // Entity updated (wrapped in EntityUpdateData.properties)
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'note-123',
          data: {
            properties: expect.objectContaining({
              title: 'New Title',
            }),
          },
        })
      );
    });

    it('should return error when note does not exist', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await service.updateNote({
        noteId: 'non-existent',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });

    it('should return error when entity is not a Note type', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Contact', properties: {} },
      });

      const result = await service.updateNote({
        noteId: 'entity-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });

    it('should sanitize HTML on update', async () => {
      setupExistingNote();
      service.setNoteFileService(mockNoteFileService);

      await service.updateNote({
        noteId: 'note-123',
        content: '<img src=x onerror=alert(1)>Safe text',
        title: '<script>xss</script>Clean Title',
      });

      // File content should be sanitized
      const updateCall = mockNoteFileService.updateNote.mock.calls[0];
      expect(updateCall[2]).not.toContain('<img');
      expect(updateCall[1].title).not.toContain('<script>');
    });

    it('should store content in DB when NoteFileService not available (legacy)', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: { title: 'Old', content: 'Old content' },
        },
      });

      const result = await service.updateNote({
        noteId: 'note-123',
        content: 'New legacy content',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'note-123',
          data: {
            properties: expect.objectContaining({
              content: 'New legacy content',
            }),
          },
        })
      );
    });

    it('should sync references when content changes', async () => {
      setupExistingNote({ content: 'Old content' });
      service.setNoteFileService(mockNoteFileService);

      mockNoteFileService.readNote.mockResolvedValue({
        metadata: {},
        content: 'Old content',
      });

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [{ id: 'entity-alice', type: 'Contact' }],
      });

      await service.updateNote({
        noteId: 'note-123',
        content: 'Updated with [[Alice]]',
      });

      // Should have queried existing references
      expect(mockRelationshipService.queryRelations).toHaveBeenCalledWith({
        from_entity_id: 'note-123',
        relation_type: 'references',
      });

      // Should have searched for Alice
      expect(mockSearchService.searchByName).toHaveBeenCalledWith('Alice');

      // Should have created references relation
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'note-123',
        to: 'entity-alice',
        type: 'references',
        properties: { display_name: 'Alice' },
      });
    });

    it('should not sync references when content has not changed', async () => {
      const sameContent = 'Unchanged content with [[Alice]]';
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {
            title: 'Title',
            content: sameContent,
            file_path: 'Contact/Test User/title.md',
          },
        },
      });
      service.setNoteFileService(mockNoteFileService);
      mockNoteFileService.readNote.mockResolvedValue({
        metadata: {},
        content: sameContent,
      });

      await service.updateNote({
        noteId: 'note-123',
        content: sameContent,
      });

      // syncReferencesRelations should not be called
      expect(mockRelationshipService.queryRelations).not.toHaveBeenCalled();
    });

    it('should remove stale references on content change', async () => {
      setupExistingNote();
      service.setNoteFileService(mockNoteFileService);

      mockNoteFileService.readNote.mockResolvedValue({
        metadata: {},
        content: '[[Acme Corp]] meeting notes',
      });

      // Existing reference to Acme Corp
      mockRelationshipService.queryRelations.mockResolvedValue({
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

      await service.updateNote({
        noteId: 'note-123',
        content: 'Updated content without any backlinks',
      });

      // Should delete the stale reference
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'ref-rel-1'
      );
    });
  });
});
