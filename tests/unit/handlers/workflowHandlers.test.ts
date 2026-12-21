/**
 * Workflow IPC Handlers Unit Tests
 * Tests for workflow IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactWorkflowHandlers } from '../../../src/electron/handlers/migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from '../../../src/electron/handlers/migrated/mergeWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Workflow IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock services
    mockServices = {
      kgWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
      },
      kgContactWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
        addNote: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'note-123',
            type: 'Note',
            properties: { content: 'test' },
          },
        }),
        updateNote: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'note-123', type: 'Note', properties: {} },
        }),
      },
      duplicatesFacade: {
        merge: {
          mergeEntities: vi.fn(),
        },
      },
      kgSearchService: {
        findDuplicates: vi.fn(),
      },
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: { first_name: 'Test', last_name: 'User' },
          },
        }),
        updateEntity: vi.fn().mockResolvedValue({ success: true }),
        getEntitiesByIds: vi.fn(),
        deleteEntity: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        createRelation: vi.fn(),
      },
    } as any;

    // Register all workflow handlers
    registerContactWorkflowHandlers(factory, mockServices);
    registerMergeWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        // Contact CRUD
        'kg:workflow:createContact',
        'kg:workflow:updateContact',
        'contact:streamlined:create',
        // Contact notes
        'contact:getNotes',
        'contact:addNote',
        'contact:deleteNote',
        'entity:updateNote',
        'entity:propagateRename',
        // Contact query
        'contact:streamlined:validate',
        // Contact batch
        // Merge
        'kg:workflow:mergeEntities',
        'contact:checkDuplicates',
      ]);
    });
  });

  describe('kg:workflow:createContact Handler', () => {
    it('should create contact successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: {
            id: 'contact-123',
            type: 'Contact',
            name: 'John Doe',
            properties: { first_name: 'John', last_name: 'Doe' },
          },
          created_relations: [],
          warnings: [],
        },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:createContact');
      const result = await handlerConfig.handler({
        contact_data: { first_name: 'John', last_name: 'Doe' },
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.contact.type).toBe('Contact');
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith({
        contact_data: { first_name: 'John', last_name: 'Doe' },
        create_relations: true,
      });
    });

    it('should default create_relations to true', async () => {
      const mockResult = {
        success: true,
        data: { contact: { id: 'contact-123' } },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:createContact');
      await handlerConfig.handler({ contact_data: {} });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          create_relations: true,
        })
      );
    });

    it('should return error when service is not available', async () => {
      mockServices.kgContactWorkflowService = undefined;

      const handlerConfig = registeredHandlers.get('kg:workflow:createContact');

      const result = await handlerConfig.handler({ contact_data: {} });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact creation service is not available');
    });

    it('should have strict rate limits for contact creation', () => {
      const handlerConfig = registeredHandlers.get('kg:workflow:createContact');
      expect(handlerConfig.rateLimit.maxRequests).toBe(10);
    });
  });

  describe('kg:workflow:updateContact Handler', () => {
    it('should update contact with all data types', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-123', properties: { first_name: 'Updated' } },
          added_emails: 1,
          removed_phones: 0,
        },
      };

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:updateContact');
      const result = await handlerConfig.handler({
        contact_id: 'contact-123',
        contact_data: { first_name: 'Updated' },
        add_emails: [{ address: 'new@example.com', is_primary: true }],
        remove_phones: ['phone-456'],
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          contact_data: { first_name: 'Updated' },
          add_emails: [{ address: 'new@example.com', is_primary: true }],
          remove_phones: ['phone-456'],
        })
      );
    });

    it('should return error when service is not available', async () => {
      mockServices.kgContactWorkflowService = undefined;

      const handlerConfig = registeredHandlers.get('kg:workflow:updateContact');

      const result = await handlerConfig.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact update service is not available');
    });

    it('should have higher rate limits than create', () => {
      const updateConfig = registeredHandlers.get('kg:workflow:updateContact');
      const createConfig = registeredHandlers.get('kg:workflow:createContact');

      expect(updateConfig.rateLimit.maxRequests).toBeGreaterThan(
        createConfig.rateLimit.maxRequests
      );
    });
  });

  describe('kg:workflow:mergeEntities Handler', () => {
    it('should merge entities successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          merged_entity: { id: 'primary-123' },
          merged_count: 2,
          deleted_ids: ['dup-1', 'dup-2'],
        },
      };

      mockServices.duplicatesFacade!.merge.mergeEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');
      const result = await handlerConfig.handler({
        primary_entity_id: 'primary-123',
        duplicate_entity_ids: ['dup-1', 'dup-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.merged_count).toBe(2);
      expect(
        mockServices.duplicatesFacade!.merge.mergeEntities
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          primary_entity_id: 'primary-123',
          duplicate_entity_ids: ['dup-1', 'dup-2'],
        })
      );
    });

    it('should throw error when service is not available', async () => {
      mockServices.duplicatesFacade = undefined;

      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');

      const result = await handlerConfig.handler({
        primary_entity_id: 'primary-123',
        duplicate_entity_ids: ['dup-1'],
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Entity merge service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should have moderate rate limits for merge operations', () => {
      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');
      expect(handlerConfig.rateLimit.maxRequests).toBe(20);
    });
  });

  describe('contact:checkDuplicates Handler (Legacy)', () => {
    it('should check for duplicates and transform results', async () => {
      const mockSearchResult = {
        success: true,
        data: [
          {
            entity: {
              id: 'dup-1',
              name: 'John Doe',
              properties: {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
            },
            similarity: 0.95,
            highlights: ['first_name', 'last_name'],
          },
        ],
      };

      mockServices.kgSearchService!.findDuplicates = vi
        .fn()
        .mockResolvedValue(mockSearchResult);

      const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
      const result = await handlerConfig.handler({
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ value: 'john@example.com' }],
      });

      expect(mockServices.kgSearchService!.findDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            emails: [{ address: 'john@example.com', is_primary: true }],
          }),
        })
      );
      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(true);
      expect(result.data.confidence).toBe(95);
      expect(result.data.possibleDuplicates).toHaveLength(1);
      expect(result.data.possibleDuplicates[0]).toMatchObject({
        id: 'dup-1',
        name: 'John Doe',
        confidence: 95,
      });
    });

    it('should handle no duplicates found', async () => {
      mockServices.kgSearchService!.findDuplicates = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const handlerConfig = registeredHandlers.get('contact:checkDuplicates');
      const result = await handlerConfig.handler({
        first_name: 'Unique',
        last_name: 'Person',
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(false);
      expect(result.data.confidence).toBe(0);
      expect(result.data.possibleDuplicates).toHaveLength(0);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgSearchService = undefined;

      const handlerConfig = registeredHandlers.get('contact:checkDuplicates');

      const result = await handlerConfig.handler({
        first_name: 'Test',
        last_name: 'User',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Search service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('contact:streamlined:create Handler (Legacy)', () => {
    it('should create contact with streamlined data', async () => {
      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-123', type: 'Contact' },
          created_relations: [],
        },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'contact:streamlined:create'
      );
      const result = await handlerConfig.handler({
        streamlined_data: {
          first_name: 'Jane',
          last_name: 'Smith',
          emails: [{ address: 'jane@example.com', is_primary: true }],
        },
        workflow_options: {
          skip_duplicate_check: false,
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-123');
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalled();
    });

    it('should reject payload exceeding size limit', async () => {
      const largeData = {
        streamlined_data: {
          first_name: 'Test',
          last_name: 'User',
          notes: 'x'.repeat(200 * 1024), // 200KB of notes
        },
        workflow_options: {},
      };

      const handlerConfig = registeredHandlers.get(
        'contact:streamlined:create'
      );

      const result = await handlerConfig.handler(largeData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact data is too large');
    });

    it('should return error when service is not available', async () => {
      mockServices.kgContactWorkflowService = undefined;

      const handlerConfig = registeredHandlers.get(
        'contact:streamlined:create'
      );

      const result = await handlerConfig.handler({
        streamlined_data: { first_name: 'Test', last_name: 'User' },
        workflow_options: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact creation service is not available');
    });
  });

  describe('contact:getNotes Handler', () => {
    it('should get notes for contact', async () => {
      const mockRelations = {
        success: true,
        data: [
          {
            from_entity_id: 'contact-123',
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      };

      const mockNotes = {
        success: true,
        data: [
          { id: 'note-1', type: 'Note', properties: { content: 'Test note' } },
        ],
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue(mockRelations);
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue(mockNotes);

      const handlerConfig = registeredHandlers.get('contact:getNotes');
      const result = await handlerConfig.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].properties.content).toBe('Test note');
    });

    it('should handle contact with no notes', async () => {
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('contact:getNotes');
      const result = await handlerConfig.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should return error when services not available', async () => {
      mockServices.kgRelationshipService = undefined;

      const handlerConfig = registeredHandlers.get('contact:getNotes');

      const result = await handlerConfig.handler({ contact_id: 'contact-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  describe('contact:addNote Handler', () => {
    it('should delegate to kgContactWorkflowService.addNote', async () => {
      const handlerConfig = registeredHandlers.get('contact:addNote');
      const result = await handlerConfig.handler({
        contact_id: 'contact-123',
        content: 'New note',
        title: 'Test Note',
      });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('note-123');
      expect(
        mockServices.kgContactWorkflowService!.addNote
      ).toHaveBeenCalledWith({
        contactId: 'contact-123',
        content: 'New note',
        title: 'Test Note',
        format: undefined,
        userId: undefined,
      });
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

      const handlerConfig = registeredHandlers.get('contact:addNote');

      const result = await handlerConfig.handler({
        contact_id: 'contact-123',
        content: 'Test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create note');
    });
  });

  describe('contact:deleteNote Handler', () => {
    it('should delete note', async () => {
      const mockResult = { success: true, data: true };
      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('contact:deleteNote');
      const result = await handlerConfig.handler({ note_id: 'note-123' });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'note-123'
      );
    });

    it('should return error when service not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('contact:deleteNote');

      const result = await handlerConfig.handler({ note_id: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });
  });

  describe('Error Handling', () => {
    it('should propagate service exceptions', async () => {
      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handlerConfig = registeredHandlers.get('kg:workflow:createContact');

      await expect(handlerConfig.handler({ contact_data: {} })).rejects.toThrow(
        'Database error'
      );
    });

    it('should handle service returning error result', async () => {
      mockServices.duplicatesFacade!.merge.mergeEntities = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Merge conflict detected',
        });

      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');
      const result = await handlerConfig.handler({
        primary_entity_id: 'primary-123',
        duplicate_entity_ids: ['dup-1'],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Merge conflict detected');
    });
  });
});
