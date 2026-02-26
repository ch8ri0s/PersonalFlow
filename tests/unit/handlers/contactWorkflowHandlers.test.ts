/**
 * Contact Workflow IPC Handlers Unit Tests
 * Tests for contact workflow orchestrator and sub-handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactWorkflowHandlers } from '../../../src/electron/handlers/migrated/contactWorkflowHandlers';
import { registerContactCRUDHandlers } from '../../../src/electron/handlers/migrated/contact/contactCRUDHandlers';
import { registerContactNotesHandlers } from '../../../src/electron/handlers/migrated/contact/contactNotesHandlers';
import { registerContactQueryHandlers } from '../../../src/electron/handlers/migrated/contact/contactQueryHandlers';
import { registerContactBatchHandlers } from '../../../src/electron/handlers/migrated/contact/contactBatchHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Contact Workflow IPC Handlers', () => {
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
      kgContactWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
      },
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
        queryEntities: vi.fn(),
        getEntitiesByIds: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        createRelation: vi.fn(),
      },
      kgSearchService: {
        findByEmail: vi.fn(),
        findByPhone: vi.fn(),
        searchByName: vi.fn(),
      },
      kgContactRelationService: {
        createEmailEntity: vi.fn(),
        createPhoneEntity: vi.fn(),
        createVideoAccountEntity: vi.fn(),
        createContactRelation: vi.fn(),
      },
    } as any;

    // Register handlers
    registerContactWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration (Orchestrator)', () => {
    it('should register all contact workflow handlers via orchestrator', () => {
      // The orchestrator delegates to 4 sub-modules
      // CRUD: 3 handlers, Notes: 5 handlers (getNotes, addNote, deleteNote, updateNote, propagateRename), Query: 4 handlers, Batch: 4 handlers
      expect(factory.register).toHaveBeenCalledTimes(16);
    });

    it('should register CRUD handlers', () => {
      expect(registeredHandlers.has('kg:workflow:createContact')).toBe(true);
      expect(registeredHandlers.has('kg:workflow:updateContact')).toBe(true);
      expect(registeredHandlers.has('contact:streamlined:create')).toBe(true);
    });

    it('should register notes handlers', () => {
      expect(registeredHandlers.has('contact:getNotes')).toBe(true);
      expect(registeredHandlers.has('contact:addNote')).toBe(true);
      expect(registeredHandlers.has('contact:deleteNote')).toBe(true);
    });

    it('should register query handlers', () => {
      expect(registeredHandlers.has('contact:getRelationships')).toBe(true);
      expect(registeredHandlers.has('contact:streamlined:validate')).toBe(true);
      expect(
        registeredHandlers.has('contact:streamlined:checkDuplicates')
      ).toBe(true);
      expect(
        registeredHandlers.has('contact:checkDuplicatesWithDecision')
      ).toBe(true);
    });

    it('should register batch handlers', () => {
      expect(registeredHandlers.has('contact:batch:create')).toBe(true);
      expect(registeredHandlers.has('contact:export')).toBe(true);
      expect(registeredHandlers.has('contact:import')).toBe(true);
      expect(registeredHandlers.has('contact:addContactMethod')).toBe(true);
    });
  });

  describe('CRUD Handlers', () => {
    describe('kg:workflow:createContact Handler', () => {
      it('should create contact successfully', async () => {
        const mockResult = {
          success: true,
          data: {
            contact: {
              id: 'contact-123',
              first_name: 'John',
              last_name: 'Doe',
            },
            created_relations: [],
          },
        };

        mockServices.kgContactWorkflowService!.createContact = vi
          .fn()
          .mockResolvedValue(mockResult);

        const handler = registeredHandlers.get('kg:workflow:createContact');
        const result = await handler.handler({
          contact_data: { first_name: 'John', last_name: 'Doe' },
          create_relations: true,
        });

        expect(result).toEqual(mockResult);
        expect(
          mockServices.kgContactWorkflowService!.createContact
        ).toHaveBeenCalledWith({
          contact_data: { first_name: 'John', last_name: 'Doe' },
          create_relations: true,
        });
      });

      it('should return error when service not available', async () => {
        const servicesWithoutWorkflow = {} as Services;
        registerContactCRUDHandlers(factory, servicesWithoutWorkflow);

        const handler = registeredHandlers.get('kg:workflow:createContact');
        const result = await handler.handler({
          contact_data: { first_name: 'John' },
        });

        expect(result).toEqual({
          success: false,
          error: 'Contact creation service is not available',
        });
      });
    });

    describe('kg:workflow:updateContact Handler', () => {
      it('should update contact successfully', async () => {
        const mockResult = {
          success: true,
          data: {
            contact: {
              id: 'contact-123',
              first_name: 'Jane',
              last_name: 'Doe',
            },
          },
        };

        mockServices.kgContactWorkflowService!.updateContact = vi
          .fn()
          .mockResolvedValue(mockResult);

        const handler = registeredHandlers.get('kg:workflow:updateContact');
        const result = await handler.handler({
          contactId: 'contact-123',
          contact_data: { first_name: 'Jane' },
          add_emails: [{ address: 'jane@example.com', is_primary: true }],
        });

        expect(result).toEqual(mockResult);
        expect(
          mockServices.kgContactWorkflowService!.updateContact
        ).toHaveBeenCalledWith(
          'contact-123',
          expect.objectContaining({
            contact_data: { first_name: 'Jane' },
            add_emails: [{ address: 'jane@example.com', is_primary: true }],
          })
        );
      });
    });

    describe('contact:streamlined:create Handler', () => {
      it('should create contact via streamlined flow', async () => {
        const mockResult = {
          success: true,
          data: {
            contact: { id: 'contact-123' },
            was_merged: false,
            created_relations: [],
          },
        };

        mockServices.kgContactWorkflowService!.createContact = vi
          .fn()
          .mockResolvedValue(mockResult);

        const handler = registeredHandlers.get('contact:streamlined:create');
        const result = await handler.handler({
          streamlinedData: {
            first_name: 'John',
            last_name: 'Doe',
            emails: [{ address: 'john@example.com' }],
            phones: [],
          },
          workflowOptions: {
            skipDuplicateCheck: false,
            backgroundMode: false,
          },
        });

        expect(result.success).toBe(true);
        expect(result.contactId).toBe('contact-123');
      });

      it('should reject oversized payloads', async () => {
        const handler = registeredHandlers.get('contact:streamlined:create');
        const result = await handler.handler({
          streamlinedData: {
            first_name: 'John',
            last_name: 'Doe',
            notes: 'x'.repeat(150 * 1024), // 150KB
          },
          workflowOptions: {},
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('too large');
      });
    });
  });

  describe('Notes Handlers', () => {
    describe('contact:getNotes Handler', () => {
      it('should get notes for contact', async () => {
        const mockRelations = {
          success: true,
          data: [
            { from_entity_id: 'contact-123', to_entity_id: 'note-1' },
            { from_entity_id: 'contact-123', to_entity_id: 'note-2' },
          ],
        };

        const mockNotes = {
          success: true,
          data: [
            { id: 'note-1', properties: { content: 'Note 1' } },
            { id: 'note-2', properties: { content: 'Note 2' } },
          ],
        };

        mockServices.kgRelationshipService!.queryRelations = vi
          .fn()
          .mockResolvedValue(mockRelations);
        mockServices.kgEntityService!.getEntitiesByIds = vi
          .fn()
          .mockResolvedValue(mockNotes);

        const handler = registeredHandlers.get('contact:getNotes');
        const result = await handler.handler({ contactId: 'contact-123' });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
      });

      it('should return empty array when no notes', async () => {
        mockServices.kgRelationshipService!.queryRelations = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });

        const handler = registeredHandlers.get('contact:getNotes');
        const result = await handler.handler({ contactId: 'contact-123' });

        expect(result).toEqual({ success: true, data: [] });
      });
    });

    describe('contact:addNote Handler', () => {
      it('should add note to contact', async () => {
        const mockNoteResult = {
          success: true,
          data: { id: 'note-123', type: 'Note', properties: {} },
        };

        const mockRelationResult = { success: true, data: {} };

        mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: { first_name: 'Test', last_name: 'User' },
          },
        });
        mockServices.kgEntityService!.createEntity = vi
          .fn()
          .mockResolvedValue(mockNoteResult);
        mockServices.kgEntityService!.updateEntity = vi
          .fn()
          .mockResolvedValue({ success: true });
        mockServices.kgRelationshipService!.createRelation = vi
          .fn()
          .mockResolvedValue(mockRelationResult);

        const handler = registeredHandlers.get('contact:addNote');
        const result = await handler.handler({
          contactId: 'contact-123',
          content: 'This is a note',
          title: 'My Note',
          userId: 'user-123',
        });

        expect(result.success).toBe(true);
        expect(result.data.id).toBe('note-123');
      });
    });

    describe('contact:deleteNote Handler', () => {
      it('should delete note', async () => {
        mockServices.kgEntityService!.deleteEntity = vi
          .fn()
          .mockResolvedValue({ success: true });

        const handler = registeredHandlers.get('contact:deleteNote');
        const result = await handler.handler({ noteId: 'note-123' });

        expect(result).toEqual({ success: true });
        expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
          'note-123'
        );
      });
    });
  });

  describe('Query Handlers', () => {
    describe('contact:getRelationships Handler', () => {
      it('should get contact relationships', async () => {
        const mockRelations = {
          success: true,
          data: [
            {
              from_entity_id: 'contact-123',
              to_entity_id: 'email-1',
              relation_type: 'has_email',
            },
          ],
        };

        const mockEntities = {
          success: true,
          data: [{ id: 'email-1', type: 'Email' }],
        };

        mockServices.kgRelationshipService!.queryRelations = vi
          .fn()
          .mockResolvedValue(mockRelations);
        mockServices.kgEntityService!.getEntitiesByIds = vi
          .fn()
          .mockResolvedValue(mockEntities);

        const handler = registeredHandlers.get('contact:getRelationships');
        const result = await handler.handler({ contactId: 'contact-123' });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(1);
        expect(result.data[0].entity.type).toBe('Email');
      });
    });

    describe('contact:streamlined:validate Handler', () => {
      it('should validate valid contact data', async () => {
        const handler = registeredHandlers.get('contact:streamlined:validate');
        const result = await handler.handler({
          contactData: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        });

        expect(result.success).toBe(true);
        expect(result.data.valid).toBe(true);
        expect(result.data.errors).toHaveLength(0);
      });

      it('should reject contact without identifiers', async () => {
        const handler = registeredHandlers.get('contact:streamlined:validate');
        const result = await handler.handler({
          contactData: {},
        });

        expect(result.success).toBe(true);
        expect(result.data.valid).toBe(false);
        expect(result.data.errors).toContain(
          'Contact must have at least a name, email, or phone'
        );
      });

      it('should validate email format', async () => {
        const handler = registeredHandlers.get('contact:streamlined:validate');
        const result = await handler.handler({
          contactData: {
            first_name: 'John',
            email: 'invalid-email',
          },
        });

        expect(result.data.valid).toBe(false);
        expect(result.data.errors).toContain('Invalid email format');
      });

      it('should validate phone format', async () => {
        const handler = registeredHandlers.get('contact:streamlined:validate');
        const result = await handler.handler({
          contactData: {
            first_name: 'John',
            phone: 'abc123!@#',
          },
        });

        expect(result.data.valid).toBe(false);
        expect(result.data.errors).toContain('Invalid phone format');
      });
    });

    describe('contact:streamlined:checkDuplicates Handler', () => {
      it('should find duplicates by email', async () => {
        mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'contact-456', first_name: 'John' }],
        });

        const handler = registeredHandlers.get(
          'contact:streamlined:checkDuplicates'
        );
        const result = await handler.handler({
          contactData: { email: 'john@example.com' },
        });

        expect(result.success).toBe(true);
        expect(result.data.has_duplicates).toBe(true);
        expect(result.data.duplicates).toHaveLength(1);
      });

      it('should return no duplicates when none found', async () => {
        mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
          success: true,
          data: [],
        });
        mockServices.kgSearchService!.findByPhone = vi.fn().mockResolvedValue({
          success: true,
          data: [],
        });
        mockServices.kgSearchService!.searchByName = vi.fn().mockResolvedValue({
          success: true,
          data: [],
        });

        const handler = registeredHandlers.get(
          'contact:streamlined:checkDuplicates'
        );
        const result = await handler.handler({
          contactData: {
            first_name: 'Unique',
            last_name: 'Name',
          },
        });

        expect(result.data.has_duplicates).toBe(false);
        expect(result.data.count).toBe(0);
      });
    });

    describe('contact:checkDuplicatesWithDecision Handler', () => {
      it('should skip duplicate check when requested', async () => {
        const handler = registeredHandlers.get(
          'contact:checkDuplicatesWithDecision'
        );
        const result = await handler.handler({
          formData: { firstName: 'John' },
          skipDuplicateCheck: true,
        });

        expect(result.data.hasDuplicates).toBe(false);
        expect(result.data.recommendedAction).toBe('create');
        expect(result.data.shouldShowMergeScreen).toBe(false);
      });

      it('should recommend merge for high confidence duplicates', async () => {
        mockServices.kgSearchService!.findByEmail = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'contact-456' }],
        });

        const handler = registeredHandlers.get(
          'contact:checkDuplicatesWithDecision'
        );
        const result = await handler.handler({
          formData: {
            emails: [{ address: 'john@example.com' }],
          },
          skipDuplicateCheck: false,
          backgroundMode: false,
        });

        expect(result.data.hasDuplicates).toBe(true);
        expect(result.data.recommendedAction).toBe('merge');
        expect(result.data.shouldShowMergeScreen).toBe(true);
      });
    });
  });

  describe('Batch Handlers', () => {
    describe('contact:batch:create Handler', () => {
      it('should batch create contacts', async () => {
        mockServices.kgContactWorkflowService!.createContact = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { contact: { id: 'c1' } },
          });

        const handler = registeredHandlers.get('contact:batch:create');
        const result = await handler.handler({
          contacts: [{ first_name: 'John' }, { first_name: 'Jane' }],
        });

        expect(result.success).toBe(true);
        expect(result.data.total).toBe(2);
        expect(result.data.successful).toBe(2);
      });

      it('should track failed creations', async () => {
        mockServices.kgContactWorkflowService!.createContact = vi
          .fn()
          .mockResolvedValueOnce({
            success: true,
            data: { contact: { id: 'c1' } },
          })
          .mockResolvedValueOnce({ success: false, error: 'Failed' });

        const handler = registeredHandlers.get('contact:batch:create');
        const result = await handler.handler({
          contacts: [{ first_name: 'John' }, { first_name: 'Jane' }],
        });

        expect(result.data.total).toBe(2);
        expect(result.data.successful).toBe(1);
        expect(result.data.failed).toBe(1);
      });
    });

    describe('contact:export Handler', () => {
      it('should export contacts as JSON', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: {
              entities: [
                { id: 'c1', properties: { first_name: 'John' } },
                { id: 'c2', properties: { first_name: 'Jane' } },
              ],
              total: 2,
            },
          });

        const handler = registeredHandlers.get('contact:export');
        const result = await handler.handler({ format: 'json' });

        expect(result.success).toBe(true);
        expect(result.data.format).toBe('json');
        expect(result.data.contacts).toHaveLength(2);
      });

      it('should export contacts as CSV', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: {
              entities: [
                {
                  id: 'c1',
                  properties: {
                    first_name: 'John',
                    last_name: 'Doe',
                    email: 'john@example.com',
                  },
                },
              ],
              total: 1,
            },
          });

        const handler = registeredHandlers.get('contact:export');
        const result = await handler.handler({ format: 'csv' });

        expect(result.success).toBe(true);
        expect(result.data.format).toBe('csv');
        expect(result.data.headers).toContain('first_name');
        expect(result.data.rows).toHaveLength(1);
      });
    });

    describe('contact:addContactMethod Handler', () => {
      it('should add email to contact', async () => {
        mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'contact-123', type: 'Contact' },
        });

        mockServices.kgContactRelationService!.createEmailEntity = vi
          .fn()
          .mockResolvedValue({ id: 'email-123' });

        mockServices.kgContactRelationService!.createContactRelation = vi
          .fn()
          .mockResolvedValue({ success: true });

        const handler = registeredHandlers.get('contact:addContactMethod');
        const result = await handler.handler({
          contactId: 'contact-123',
          methodType: 'email',
          methodData: { address: 'new@example.com', is_primary: true },
        });

        expect(result.success).toBe(true);
        expect(result.data.methodType).toBe('email');
      });

      it('should add phone to contact', async () => {
        mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'contact-123', type: 'Contact' },
        });

        mockServices.kgContactRelationService!.createPhoneEntity = vi
          .fn()
          .mockResolvedValue({ id: 'phone-123' });

        mockServices.kgContactRelationService!.createContactRelation = vi
          .fn()
          .mockResolvedValue({ success: true });

        const handler = registeredHandlers.get('contact:addContactMethod');
        const result = await handler.handler({
          contactId: 'contact-123',
          methodType: 'phone',
          methodData: { number: '+1234567890' },
        });

        expect(result.success).toBe(true);
        expect(result.data.methodType).toBe('phone');
      });

      it('should reject unknown method type', async () => {
        mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'contact-123', type: 'Contact' },
        });

        const handler = registeredHandlers.get('contact:addContactMethod');
        const result = await handler.handler({
          contactId: 'contact-123',
          methodType: 'unknown',
          methodData: {},
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Unknown contact method type');
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have stricter limits for write operations', () => {
      const createHandler = registeredHandlers.get('kg:workflow:createContact');
      const batchHandler = registeredHandlers.get('contact:batch:create');

      expect(createHandler.rateLimit.maxRequests).toBe(10);
      expect(batchHandler.rateLimit.maxRequests).toBe(5);
    });

    it('should have higher limits for read operations', () => {
      const getNotesHandler = registeredHandlers.get('contact:getNotes');
      const getRelHandler = registeredHandlers.get('contact:getRelationships');
      const validateHandler = registeredHandlers.get(
        'contact:streamlined:validate'
      );

      expect(getNotesHandler.rateLimit.maxRequests).toBe(100);
      expect(getRelHandler.rateLimit.maxRequests).toBe(100);
      expect(validateHandler.rateLimit.maxRequests).toBe(100);
    });
  });
});
