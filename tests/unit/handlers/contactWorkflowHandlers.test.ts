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
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Contact Workflow IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock services
    mockServices = {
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
    it('registers its channels', () => {
      // The orchestrator delegates to 4 sub-modules:
      // CRUD (3), Notes (5), Query (4), Batch (4) = 16 handlers.
      expectRegisteredChannels(factory, [
        // CRUD
        'kg:workflow:createContact',
        'kg:workflow:updateContact',
        'contact:streamlined:create',
        // Notes
        'contact:getNotes',
        'contact:addNote',
        'contact:deleteNote',
        'entity:updateNote',
        'entity:propagateRename',
        // Query
        'contact:getRelationships',
        'contact:streamlined:validate',
        'contact:streamlined:checkDuplicates',
        'contact:checkDuplicatesWithDecision',
        // Batch
        'contact:batch:create',
        'contact:export',
        'contact:import',
        'contact:addContactMethod',
      ]);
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
          contact_id: 'contact-123',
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

      it('writes a manual source record so survivorship cannot hide the edit', async () => {
        const upsert = vi.fn();
        (
          mockServices as { contactSourceRecordRepository?: unknown }
        ).contactSourceRecordRepository = {
          getByConnectorRemoteId: vi.fn().mockReturnValue({
            payload: { company: 'Acme' },
          }),
          upsert,
          getLiveByEntity: vi.fn().mockReturnValue([]),
        };
        mockServices.kgContactWorkflowService!.updateContact = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { contact: { id: 'c1' } },
          });

        ({ factory, registeredHandlers } = makeMockFactory());
        registerContactWorkflowHandlers(factory, mockServices);

        const handler = registeredHandlers.get('kg:workflow:updateContact');
        const result = await handler.handler({
          contact_id: 'contact-123',
          contact_data: { first_name: 'Jane' },
        });

        expect(result.success).toBe(true);
        expect(upsert).toHaveBeenCalledTimes(1);
        const [record, connector] = upsert.mock.calls[0];
        expect(connector).toBe('manual');
        expect(record.payload).toEqual({
          company: 'Acme',
          first_name: 'Jane',
        });
      });

      // Proven missing: swapping params.contact_id for a literal left every
      // test passing. A record under the wrong key looks fine until the next
      // Apple sync, then silently loses the edit.
      it('keys the manual source record to the edited contact', async () => {
        const upsert = vi.fn();
        const getByConnectorRemoteId = vi.fn().mockReturnValue(null);
        (
          mockServices as { contactSourceRecordRepository?: unknown }
        ).contactSourceRecordRepository = {
          getByConnectorRemoteId,
          upsert,
          getLiveByEntity: vi.fn().mockReturnValue([]),
        };
        mockServices.kgContactWorkflowService!.updateContact = vi
          .fn()
          .mockResolvedValue({ success: true, data: { contact: {} } });

        ({ factory, registeredHandlers } = makeMockFactory());
        registerContactWorkflowHandlers(factory, mockServices);

        await registeredHandlers.get('kg:workflow:updateContact').handler({
          contact_id: 'contact-123',
          contact_data: { first_name: 'Jane' },
        });

        expect(getByConnectorRemoteId).toHaveBeenCalledWith(
          'manual',
          'contact-123'
        );
        expect(upsert.mock.calls[0][0]).toMatchObject({
          entityId: 'contact-123',
          remoteId: 'contact-123',
        });
      });

      // post-Zod contact_data defaults to {}, so both shapes reach the handler
      // in practice. Neither may re-stamp the manual row.
      it.each([
        ['an absent contact_data', undefined],
        ['an empty contact_data', {}],
      ])(
        'writes no manual source record for an email-only update with %s',
        async (_label, contactData) => {
          const upsert = vi.fn();
          const getByConnectorRemoteId = vi.fn().mockReturnValue({
            payload: { first_name: 'Jane' },
          });
          (
            mockServices as { contactSourceRecordRepository?: unknown }
          ).contactSourceRecordRepository = {
            getByConnectorRemoteId,
            upsert,
            getLiveByEntity: vi.fn().mockReturnValue([]),
          };
          mockServices.kgContactWorkflowService!.updateContact = vi
            .fn()
            .mockResolvedValue({ success: true, data: { contact: {} } });

          ({ factory, registeredHandlers } = makeMockFactory());
          registerContactWorkflowHandlers(factory, mockServices);

          const result = await registeredHandlers
            .get('kg:workflow:updateContact')
            .handler({
              contact_id: 'contact-123',
              ...(contactData === undefined
                ? {}
                : { contact_data: contactData }),
              add_emails: [{ address: 'jane@example.com', is_primary: true }],
            });

          expect(result.success).toBe(true);
          expect(upsert).not.toHaveBeenCalled();
          expect(getByConnectorRemoteId).not.toHaveBeenCalled();
        }
      );

      // The entity write already committed inside the workflow transaction, so
      // reporting failure would make the user retry an already-persisted write.
      it('still reports success when the source record write throws', async () => {
        (
          mockServices as { contactSourceRecordRepository?: unknown }
        ).contactSourceRecordRepository = {
          getByConnectorRemoteId: vi.fn().mockReturnValue(null),
          upsert: vi.fn(() => {
            throw new Error('database is locked');
          }),
          getLiveByEntity: vi.fn().mockReturnValue([]),
        };
        mockServices.kgContactWorkflowService!.updateContact = vi
          .fn()
          .mockResolvedValue({ success: true, data: { contact: {} } });

        ({ factory, registeredHandlers } = makeMockFactory());
        registerContactWorkflowHandlers(factory, mockServices);

        const result = await registeredHandlers
          .get('kg:workflow:updateContact')
          .handler({
            contact_id: 'contact-123',
            contact_data: { first_name: 'Jane' },
          });

        expect(result.success).toBe(true);
      });

      it('does not write a manual source record when the update fails', async () => {
        const upsert = vi.fn();
        (
          mockServices as { contactSourceRecordRepository?: unknown }
        ).contactSourceRecordRepository = {
          getByConnectorRemoteId: vi.fn(),
          upsert,
          getLiveByEntity: vi.fn(),
        };
        mockServices.kgContactWorkflowService!.updateContact = vi
          .fn()
          .mockResolvedValue({ success: false, error: 'nope' });

        ({ factory, registeredHandlers } = makeMockFactory());
        registerContactWorkflowHandlers(factory, mockServices);

        const handler = registeredHandlers.get('kg:workflow:updateContact');
        await handler.handler({
          contact_id: 'contact-123',
          contact_data: { first_name: 'Jane' },
        });

        expect(upsert).not.toHaveBeenCalled();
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
          streamlined_data: {
            first_name: 'John',
            last_name: 'Doe',
            emails: [{ address: 'john@example.com' }],
            phones: [],
          },
          workflow_options: {
            skip_duplicate_check: false,
            background_mode: false,
          },
        });

        expect(result.success).toBe(true);
        expect(result.data.contactId).toBe('contact-123');
      });

      it('should reject oversized payloads', async () => {
        const handler = registeredHandlers.get('contact:streamlined:create');
        const result = await handler.handler({
          streamlined_data: {
            first_name: 'John',
            last_name: 'Doe',
            notes: 'x'.repeat(150 * 1024), // 150KB
          },
          workflow_options: {},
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
        const result = await handler.handler({ contact_id: 'contact-123' });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(2);
      });

      it('should return empty array when no notes', async () => {
        mockServices.kgRelationshipService!.queryRelations = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });

        const handler = registeredHandlers.get('contact:getNotes');
        const result = await handler.handler({ contact_id: 'contact-123' });

        expect(result).toEqual({ success: true, data: [] });
      });
    });

    describe('contact:addNote Handler', () => {
      it('should delegate to kgContactWorkflowService.addNote', async () => {
        const handler = registeredHandlers.get('contact:addNote');
        const result = await handler.handler({
          contact_id: 'contact-123',
          content: 'This is a note',
          title: 'My Note',
          user_id: 'user-123',
        });

        expect(result.success).toBe(true);
        expect(result.data.id).toBe('note-123');
        expect(
          mockServices.kgContactWorkflowService!.addNote
        ).toHaveBeenCalledWith({
          contactId: 'contact-123',
          content: 'This is a note',
          title: 'My Note',
          format: undefined,
          userId: 'user-123',
        });
      });
    });

    describe('contact:deleteNote Handler', () => {
      it('should delete note', async () => {
        mockServices.kgEntityService!.deleteEntity = vi
          .fn()
          .mockResolvedValue({ success: true });

        const handler = registeredHandlers.get('contact:deleteNote');
        const result = await handler.handler({ note_id: 'note-123' });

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
        const result = await handler.handler({ contact_id: 'contact-123' });

        expect(result.success).toBe(true);
        expect(result.data).toHaveLength(1);
        expect(result.data[0].entity.type).toBe('Email');
      });
    });

    describe('contact:streamlined:validate Handler', () => {
      it('should validate valid contact data', async () => {
        const handler = registeredHandlers.get('contact:streamlined:validate');
        const result = await handler.handler({
          contact_data: {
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
          contact_data: {},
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
          contact_data: {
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
          contact_data: {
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
          contact_data: { email: 'john@example.com' },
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
          contact_data: {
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
          form_data: { first_name: 'John' },
          skip_duplicate_check: true,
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
          form_data: {
            emails: [{ address: 'john@example.com' }],
          },
          skip_duplicate_check: false,
          background_mode: false,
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
          contact_id: 'contact-123',
          method_type: 'email',
          method_data: { address: 'new@example.com', is_primary: true },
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
          contact_id: 'contact-123',
          method_type: 'phone',
          method_data: { number: '+1234567890' },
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
          contact_id: 'contact-123',
          method_type: 'unknown',
          method_data: {},
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Unknown contact method type');
      });
    });
  });
});
