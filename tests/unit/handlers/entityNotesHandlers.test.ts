/**
 * Entity Notes IPC Handlers Unit Tests
 * Tests for entity:updateNote handler - Story 1.10
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactNotesHandlers } from '../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Entity Notes IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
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

    // Create mock services
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        createEntity: vi.fn(),
        deleteEntity: vi.fn(),
        updateEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        createRelation: vi.fn(),
      },
    } as any;

    // Register handlers
    registerContactNotesHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register entity:updateNote handler', () => {
      expect(registeredHandlers.has('entity:updateNote')).toBe(true);
    });

    it('should register all contact notes handlers', () => {
      expect(registeredHandlers.has('contact:getNotes')).toBe(true);
      expect(registeredHandlers.has('contact:addNote')).toBe(true);
      expect(registeredHandlers.has('contact:deleteNote')).toBe(true);
      expect(registeredHandlers.has('entity:updateNote')).toBe(true);
    });
  });

  describe('entity:updateNote Handler', () => {
    it('should update note content successfully', async () => {
      const existingNote = {
        id: 'note-123',
        type: 'Note',
        properties: {
          content: 'Old content',
          title: '',
          created_by: 'user-1',
        },
      };

      const updatedNote = {
        id: 'note-123',
        type: 'Note',
        properties: {
          content: 'Updated content',
          title: '',
          created_by: 'user-1',
        },
        updated_at: '2026-02-07T12:00:00Z',
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: existingNote,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: updatedNote,
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'note-123',
        content: 'Updated content',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(updatedNote);
      expect(mockServices.kgEntityService!.getEntity).toHaveBeenCalledWith(
        'note-123'
      );
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: expect.objectContaining({
          content: 'Updated content',
        }),
        userId: undefined,
      });
    });

    it('should return error when note does not exist', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'non-existent-note',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
      expect(mockServices.kgEntityService!.updateEntity).not.toHaveBeenCalled();
    });

    it('should return error when entity is not a Note type', async () => {
      const nonNoteEntity = {
        id: 'entity-123',
        type: 'Contact', // Not a Note
        properties: {
          first_name: 'John',
        },
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: nonNoteEntity,
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'entity-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
      expect(mockServices.kgEntityService!.updateEntity).not.toHaveBeenCalled();
    });

    it('should return error when entity service is not available', async () => {
      const servicesWithoutEntity = {} as Services;
      registerContactNotesHandlers(factory, servicesWithoutEntity);

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'note-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });

    it('should preserve existing properties when updating content', async () => {
      const existingNote = {
        id: 'note-123',
        type: 'Note',
        properties: {
          content: 'Old content',
          title: 'My Note',
          created_by: 'user-1',
        },
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: existingNote,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          ...existingNote,
          properties: {
            ...existingNote.properties,
            content: 'Updated content',
          },
        },
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Updated content',
      });

      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: {
          content: 'Updated content',
          title: 'My Note',
          created_by: 'user-1',
        },
        userId: undefined,
      });
    });

    it('should pass userId when provided', async () => {
      const existingNote = {
        id: 'note-123',
        type: 'Note',
        properties: {
          content: 'Old content',
        },
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: existingNote,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: existingNote,
      });

      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        noteId: 'note-123',
        content: 'Updated content',
        userId: 'user-456',
      });

      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'note-123',
        data: expect.any(Object),
        userId: 'user-456',
      });
    });

    it('should return error when update fails', async () => {
      const existingNote = {
        id: 'note-123',
        type: 'Note',
        properties: {
          content: 'Old content',
        },
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: existingNote,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        noteId: 'note-123',
        content: 'Updated content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to update note');
    });
  });

  describe('Rate Limiting', () => {
    it('should have rate limit configuration for entity:updateNote', () => {
      const handler = registeredHandlers.get('entity:updateNote');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });
  });
});
