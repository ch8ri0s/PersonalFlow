/**
 * Entity Notes IPC Handlers Unit Tests
 * Tests for entity:updateNote handler - Story 1.10
 *
 * Note: updateNote now delegates to ContactWorkflowService.updateNote().
 * Service-level tests are in ContactWorkflowService.notes.test.ts.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactNotesHandlers } from '../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import type { Services } from '../../../src/types/serviceManager';

describe('Entity Notes IPC Handlers', () => {
  let factory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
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
      kgContactWorkflowService: {
        addNote: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'note-new', type: 'Note', properties: {} },
        }),
        updateNote: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'note-123',
            type: 'Note',
            properties: {
              content: 'Updated content',
              title: '',
              created_by: 'user-1',
            },
          },
        }),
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
    it('should delegate to kgContactWorkflowService.updateNote', async () => {
      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'note-123',
        content: 'Updated content',
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.updateNote
      ).toHaveBeenCalledWith({
        noteId: 'note-123',
        content: 'Updated content',
        title: undefined,
        format: undefined,
        userId: undefined,
      });
    });

    it('should return error when note does not exist', async () => {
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
        note_id: 'non-existent-note',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });

    it('should return error when entity is not a Note type', async () => {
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
        note_id: 'entity-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Note not found');
    });

    it('should return error when kgContactWorkflowService is not available', async () => {
      const servicesWithoutWorkflow = {} as Services;
      registerContactNotesHandlers(factory, servicesWithoutWorkflow);

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'note-123',
        content: 'New content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should pass all params including userId', async () => {
      const handler = registeredHandlers.get('entity:updateNote');
      await handler.handler({
        note_id: 'note-123',
        content: 'Updated content',
        title: 'New Title',
        format: 'markdown',
        user_id: 'user-456',
      });

      expect(
        mockServices.kgContactWorkflowService!.updateNote
      ).toHaveBeenCalledWith({
        noteId: 'note-123',
        content: 'Updated content',
        title: 'New Title',
        format: 'markdown',
        userId: 'user-456',
      });
    });

    it('should return error when update fails', async () => {
      (
        mockServices.kgContactWorkflowService!.updateNote as ReturnType<
          typeof vi.fn
        >
      ).mockResolvedValue({
        success: false,
        error: 'Failed to update note: Database error',
      });

      const handler = registeredHandlers.get('entity:updateNote');
      const result = await handler.handler({
        note_id: 'note-123',
        content: 'Updated content',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to update note');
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
