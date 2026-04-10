/**
 * Unit tests for Contact Notes IPC Handlers
 * Tests note operations (get, add, delete)
 *
 * Note: addNote and updateNote now delegate to ContactWorkflowService.
 * Service-level tests are in ContactWorkflowService.notes.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerContactNotesHandlers } from '../../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import type { Services } from '../../../../src/types/serviceManager';

describe('contactNotesHandlers', () => {
  let factory: any;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create mock services
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: { first_name: 'Test', last_name: 'User' },
          },
        }),
        createEntity: vi.fn(),
        updateEntity: vi.fn().mockResolvedValue({ success: true }),
        deleteEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
      } as any,
      kgRelationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        createRelation: vi.fn(),
      } as any,
      kgContactWorkflowService: {
        addNote: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'note-123',
            type: 'Note',
            properties: { content: 'Test note', title: 'Title' },
          },
        }),
        updateNote: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'note-123', type: 'Note', properties: {} },
        }),
      } as any,
    };

    // Create factory and capture registered handlers
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    // Register handlers
    registerContactNotesHandlers(factory, mockServices as Services);
  });

  describe('contact:getNotes', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:getNotes');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should return empty array when no relations found', async () => {
      const handler = registeredHandlers.get('contact:getNotes');

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result).toEqual({ success: true, data: [] });
      expect(
        mockServices.kgRelationshipService!.queryRelations
      ).toHaveBeenCalledWith({
        from_entity_id: 'contact-123',
        relation_type: 'has_note',
      });
    });

    it('should fetch notes using batch operation (N+1 fix)', async () => {
      const handler = registeredHandlers.get('contact:getNotes');

      const mockRelations = [
        { to_entity_id: 'note-1' },
        { to_entity_id: 'note-2' },
        { to_entity_id: 'note-3' },
      ];

      const mockNotes = [
        { id: 'note-1', type: 'Note', properties: { content: 'Note 1' } },
        { id: 'note-2', type: 'Note', properties: { content: 'Note 2' } },
        { id: 'note-3', type: 'Note', properties: { content: 'Note 3' } },
      ];

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockRelations,
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockNotes,
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(
        mockServices.kgEntityService!.getEntitiesByIds
      ).toHaveBeenCalledWith(['note-1', 'note-2', 'note-3']);
      // Ensure getEntity was NOT called (N+1 prevention)
      expect(mockServices.kgEntityService!.getEntity).not.toHaveBeenCalled();
    });

    it('should handle batch fetch failure gracefully', async () => {
      const handler = registeredHandlers.get('contact:getNotes');

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [{ to_entity_id: 'note-1' }],
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Database error',
        });

      const result = await handler.handler({ contact_id: 'contact-123' });

      expect(result).toEqual({ success: true, data: [] });
    });

    it('should return error when services not available', async () => {
      const servicesWithoutRelationship = {
        kgEntityService: mockServices.kgEntityService,
        kgRelationshipService: null,
      };

      registerContactNotesHandlers(factory, servicesWithoutRelationship as any);
      const newHandler = registeredHandlers.get('contact:getNotes');

      const result = await newHandler.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  describe('contact:addNote', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:addNote');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should delegate to kgContactWorkflowService.addNote', async () => {
      const handler = registeredHandlers.get('contact:addNote');

      const result = await handler.handler({
        contact_id: 'contact-123',
        content: 'Test note',
        title: 'Title',
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('note-123');
      expect(
        mockServices.kgContactWorkflowService!.addNote
      ).toHaveBeenCalledWith({
        contactId: 'contact-123',
        content: 'Test note',
        title: 'Title',
        format: undefined,
        userId: 'user-1',
      });
    });

    it('should handle missing title gracefully', async () => {
      const handler = registeredHandlers.get('contact:addNote');

      await handler.handler({
        contact_id: 'contact-123',
        content: 'Test note',
        // No title provided
      });

      expect(
        mockServices.kgContactWorkflowService!.addNote
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          title: undefined,
        })
      );
    });

    it('should return error when note creation fails', async () => {
      (
        mockServices.kgContactWorkflowService!.addNote as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'Failed to create note entity: Creation failed',
      });

      const handler = registeredHandlers.get('contact:addNote');

      const result = await handler.handler({
        contact_id: 'contact-123',
        content: 'Test note',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create note entity');
    });

    it('should return error when services not available', async () => {
      const servicesWithoutWorkflow = {
        kgEntityService: null,
        kgRelationshipService: mockServices.kgRelationshipService,
      };

      registerContactNotesHandlers(factory, servicesWithoutWorkflow as any);
      const newHandler = registeredHandlers.get('contact:addNote');

      const result = await newHandler.handler({
        contact_id: 'contact-123',
        content: 'Test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  describe('contact:deleteNote', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:deleteNote');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should delete note entity', async () => {
      const handler = registeredHandlers.get('contact:deleteNote');

      mockServices.kgEntityService!.deleteEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'note-123'
      );
    });

    it('should return error when deletion fails', async () => {
      const handler = registeredHandlers.get('contact:deleteNote');

      mockServices.kgEntityService!.deleteEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await handler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not found');
    });

    it('should return error when service not available', async () => {
      const servicesWithoutEntity = {
        kgEntityService: null,
      };

      registerContactNotesHandlers(factory, servicesWithoutEntity as any);
      const newHandler = registeredHandlers.get('contact:deleteNote');

      const result = await newHandler.handler({ note_id: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });
  });
});
