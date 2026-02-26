/**
 * Workflow IPC Handlers Unit Tests
 * Tests for workflow IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerContactWorkflowHandlers } from '../../../src/electron/handlers/migrated/contactWorkflowHandlers';
import { registerMergeWorkflowHandlers } from '../../../src/electron/handlers/migrated/mergeWorkflowHandlers';
import { registerImportWorkflowHandlers } from '../../../src/electron/handlers/migrated/importWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Workflow IPC Handlers', () => {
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
      kgWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
        importData: vi.fn(),
        deduplicateAllEntities: vi.fn(),
      },
      kgContactWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
      },
      kgEntityMergeService: {
        mergeEntities: vi.fn(),
        previewMerge: vi.fn(),
        findMergeCandidates: vi.fn(),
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
    registerImportWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register kg:workflow:createContact handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:createContact',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 10,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:updateContact handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:updateContact',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:mergeEntities handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:mergeEntities',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 20,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:previewMerge handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:previewMerge',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:findMergeCandidates handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:findMergeCandidates',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 30,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:import handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:import',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 5,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:workflow:deduplicateAll handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:workflow:deduplicateAll',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 2,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:checkDuplicates handler (legacy)', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:checkDuplicates',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:streamlined:create handler (legacy)', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:streamlined:create',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 30,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:getNotes handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:getNotes',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:addNote handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:addNote',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:deleteNote handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:deleteNote',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register contact:getRelationships handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'contact:getRelationships',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register all 24 workflow handlers (16 contact + 6 merge + 2 import)', () => {
      expect(factory.register).toHaveBeenCalledTimes(24);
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
        contactId: 'contact-123',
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

      const result = await handlerConfig.handler({ contactId: 'contact-123' });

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

      mockServices.kgEntityMergeService!.mergeEntities = vi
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
        mockServices.kgEntityMergeService!.mergeEntities
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          primary_entity_id: 'primary-123',
          duplicate_entity_ids: ['dup-1', 'dup-2'],
        })
      );
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgEntityMergeService = undefined;

      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');

      await expect(
        handlerConfig.handler({
          primary_entity_id: 'primary-123',
          duplicate_entity_ids: ['dup-1'],
        })
      ).rejects.toThrow('Entity merge service not available');
    });

    it('should have moderate rate limits for merge operations', () => {
      const handlerConfig = registeredHandlers.get('kg:workflow:mergeEntities');
      expect(handlerConfig.rateLimit.maxRequests).toBe(20);
    });
  });

  describe('kg:workflow:previewMerge Handler', () => {
    it('should preview merge without executing', async () => {
      const mockResult = {
        success: true,
        data: {
          merged_properties: { first_name: 'John', last_name: 'Doe' },
          conflicts: [],
          relation_count: 5,
        },
      };

      mockServices.kgEntityMergeService!.previewMerge = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:previewMerge');
      const result = await handlerConfig.handler({
        primary_entity_id: 'primary-123',
        duplicate_entity_ids: ['dup-1'],
      });

      expect(result.success).toBe(true);
      expect(result.data.conflicts).toHaveLength(0);
      expect(
        mockServices.kgEntityMergeService!.previewMerge
      ).toHaveBeenCalled();
    });

    it('should have higher rate limits than actual merge', () => {
      const previewConfig = registeredHandlers.get('kg:workflow:previewMerge');
      const mergeConfig = registeredHandlers.get('kg:workflow:mergeEntities');

      expect(previewConfig.rateLimit.maxRequests).toBeGreaterThan(
        mergeConfig.rateLimit.maxRequests
      );
    });
  });

  describe('kg:workflow:findMergeCandidates Handler', () => {
    it('should find merge candidates', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'candidate-1', similarity: 0.92 },
          { id: 'candidate-2', similarity: 0.85 },
        ],
      };

      mockServices.kgEntityMergeService!.findMergeCandidates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:workflow:findMergeCandidates'
      );
      const result = await handlerConfig.handler({
        entityId: 'entity-123',
        threshold: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(
        mockServices.kgEntityMergeService!.findMergeCandidates
      ).toHaveBeenCalledWith('entity-123', 0.8);
    });

    it('should use default threshold of 0.8', async () => {
      const mockResult = { success: true, data: [] };
      mockServices.kgEntityMergeService!.findMergeCandidates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:workflow:findMergeCandidates'
      );
      await handlerConfig.handler({ entityId: 'entity-123' });

      expect(
        mockServices.kgEntityMergeService!.findMergeCandidates
      ).toHaveBeenCalledWith('entity-123', 0.8);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgEntityMergeService = undefined;

      const handlerConfig = registeredHandlers.get(
        'kg:workflow:findMergeCandidates'
      );

      await expect(
        handlerConfig.handler({ entityId: 'entity-123' })
      ).rejects.toThrow('Entity merge service not available');
    });
  });

  describe('kg:workflow:import Handler', () => {
    it('should import data successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          imported_count: 50,
          failed_count: 0,
          errors: [],
        },
      };

      mockServices.kgWorkflowService!.importData = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:workflow:import');
      const result = await handlerConfig.handler({
        data: [{ first_name: 'Test' }],
        format: 'json',
      });

      expect(result.success).toBe(true);
      expect(result.data.imported_count).toBe(50);
      expect(mockServices.kgWorkflowService!.importData).toHaveBeenCalledWith(
        [{ first_name: 'Test' }],
        'json'
      );
    });

    it('should have very strict rate limits for imports', () => {
      const handlerConfig = registeredHandlers.get('kg:workflow:import');
      expect(handlerConfig.rateLimit.maxRequests).toBe(5);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgWorkflowService = undefined;

      const handlerConfig = registeredHandlers.get('kg:workflow:import');

      await expect(
        handlerConfig.handler({ data: [], format: 'csv' })
      ).rejects.toThrow('Workflow service not available');
    });
  });

  describe('kg:workflow:deduplicateAll Handler', () => {
    it('should deduplicate all entities', async () => {
      const mockResult = {
        success: true,
        data: {
          total_duplicates_found: 10,
          merged_count: 8,
          skipped_count: 2,
        },
      };

      mockServices.kgWorkflowService!.deduplicateAllEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get(
        'kg:workflow:deduplicateAll'
      );
      const result = await handlerConfig.handler({});

      expect(result.success).toBe(true);
      expect(result.data.total_duplicates_found).toBe(10);
      expect(
        mockServices.kgWorkflowService!.deduplicateAllEntities
      ).toHaveBeenCalled();
    });

    it('should have the strictest rate limits', () => {
      const handlerConfig = registeredHandlers.get(
        'kg:workflow:deduplicateAll'
      );
      expect(handlerConfig.rateLimit.maxRequests).toBe(2);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgWorkflowService = undefined;

      const handlerConfig = registeredHandlers.get(
        'kg:workflow:deduplicateAll'
      );

      await expect(handlerConfig.handler({})).rejects.toThrow(
        'Workflow service not available'
      );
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
        firstName: 'John',
        lastName: 'Doe',
        emails: ['john@example.com'],
      });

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
        firstName: 'Unique',
        lastName: 'Person',
      });

      expect(result.success).toBe(true);
      expect(result.data.hasDuplicates).toBe(false);
      expect(result.data.confidence).toBe(0);
      expect(result.data.possibleDuplicates).toHaveLength(0);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgSearchService = undefined;

      const handlerConfig = registeredHandlers.get('contact:checkDuplicates');

      await expect(
        handlerConfig.handler({ firstName: 'Test', lastName: 'User' })
      ).rejects.toThrow('Search service not available');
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
        streamlinedData: {
          first_name: 'Jane',
          last_name: 'Smith',
          emails: [{ address: 'jane@example.com', is_primary: true }],
        },
        workflowOptions: {
          skipDuplicateCheck: false,
        },
      });

      expect(result.success).toBe(true);
      expect(result.contactId).toBe('contact-123');
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalled();
    });

    it('should reject payload exceeding size limit', async () => {
      const largeData = {
        streamlinedData: {
          first_name: 'Test',
          last_name: 'User',
          notes: 'x'.repeat(200 * 1024), // 200KB of notes
        },
        workflowOptions: {},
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
        streamlinedData: { first_name: 'Test', last_name: 'User' },
        workflowOptions: {},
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
      const result = await handlerConfig.handler({ contactId: 'contact-123' });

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
      const result = await handlerConfig.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should return error when services not available', async () => {
      mockServices.kgRelationshipService = undefined;

      const handlerConfig = registeredHandlers.get('contact:getNotes');

      const result = await handlerConfig.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  describe('contact:addNote Handler', () => {
    it('should add note to contact', async () => {
      const mockNoteResult = {
        success: true,
        data: {
          id: 'note-123',
          type: 'Note',
          properties: {},
        },
      };

      const mockRelationResult = {
        success: true,
        data: { id: 'rel-123' },
      };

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

      const handlerConfig = registeredHandlers.get('contact:addNote');
      const result = await handlerConfig.handler({
        contactId: 'contact-123',
        content: 'New note',
        title: 'Test Note',
      });

      expect(result.success).toBe(true);
      expect(result.data.properties.content).toBe('New note');
      // createEntity no longer receives content — only metadata
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith({
        type: 'Note',
        data: expect.objectContaining({
          entity_id: 'contact-123',
          title: 'Test Note',
        }),
      });
      // Content stored via updateEntity fallback
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'note-123',
          data: expect.objectContaining({
            content: 'New note',
          }),
        })
      );
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalled();
    });

    it('should return error when note creation fails', async () => {
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Failed to create note',
      });

      const handlerConfig = registeredHandlers.get('contact:addNote');

      const result = await handlerConfig.handler({
        contactId: 'contact-123',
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
      const result = await handlerConfig.handler({ noteId: 'note-123' });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'note-123'
      );
    });

    it('should return error when service not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('contact:deleteNote');

      const result = await handlerConfig.handler({ noteId: 'note-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });
  });

  describe('contact:getRelationships Handler', () => {
    it('should get all relationships for contact', async () => {
      const mockRelations = {
        success: true,
        data: [
          {
            from_entity_id: 'contact-123',
            to_entity_id: 'email-1',
            relation_type: 'has_email',
          },
          {
            from_entity_id: 'contact-123',
            to_entity_id: 'company-1',
            relation_type: 'works_at',
          },
        ],
      };

      const mockEntities = {
        success: true,
        data: [
          {
            id: 'email-1',
            type: 'Email',
            properties: { address: 'test@example.com' },
          },
          {
            id: 'company-1',
            type: 'Company',
            properties: { name: 'Acme Corp' },
          },
        ],
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue(mockRelations);
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue(mockEntities);

      const handlerConfig = registeredHandlers.get('contact:getRelationships');
      const result = await handlerConfig.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].entity.type).toBe('Email');
      expect(result.data[1].entity.type).toBe('Company');
    });

    it('should handle contact with no relationships', async () => {
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handlerConfig = registeredHandlers.get('contact:getRelationships');
      const result = await handlerConfig.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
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
      mockServices.kgEntityMergeService!.mergeEntities = vi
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

  describe('Validation Integration', () => {
    it('should have Zod schema for each handler', () => {
      const channels = [
        'kg:workflow:createContact',
        'kg:workflow:updateContact',
        'kg:workflow:mergeEntities',
        'kg:workflow:previewMerge',
        'kg:workflow:findMergeCandidates',
        'kg:workflow:import',
        'kg:workflow:deduplicateAll',
        'contact:checkDuplicates',
        'contact:streamlined:create',
        'contact:getNotes',
        'contact:addNote',
        'contact:deleteNote',
        'contact:getRelationships',
      ];

      channels.forEach((channel) => {
        const config = registeredHandlers.get(channel);
        expect(config.schema).toBeDefined();
        expect(config.schema).toHaveProperty('parse');
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strictest limits for expensive operations', () => {
      const deduplicateConfig = registeredHandlers.get(
        'kg:workflow:deduplicateAll'
      );
      const importConfig = registeredHandlers.get('kg:workflow:import');
      const createConfig = registeredHandlers.get('kg:workflow:createContact');

      expect(deduplicateConfig.rateLimit.maxRequests).toBe(2);
      expect(importConfig.rateLimit.maxRequests).toBe(5);
      expect(createConfig.rateLimit.maxRequests).toBe(10);
    });

    it('should have highest limits for read operations', () => {
      const getNotesConfig = registeredHandlers.get('contact:getNotes');
      const getRelationsConfig = registeredHandlers.get(
        'contact:getRelationships'
      );
      const createConfig = registeredHandlers.get('kg:workflow:createContact');

      expect(getNotesConfig.rateLimit.maxRequests).toBeGreaterThan(
        createConfig.rateLimit.maxRequests
      );
      expect(getRelationsConfig.rateLimit.maxRequests).toBeGreaterThan(
        createConfig.rateLimit.maxRequests
      );
    });

    it('should use consistent time windows', () => {
      const configs = Array.from(registeredHandlers.values());
      const windows = configs.map((c) => c.rateLimit.windowMs);

      // All should use 60 second windows
      expect(windows.every((w) => w === 60000)).toBe(true);
    });
  });
});
