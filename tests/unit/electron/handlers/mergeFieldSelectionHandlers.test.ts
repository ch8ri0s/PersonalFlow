/**
 * Unit tests for Merge Field Selection IPC Handlers
 * Tests for merge:get-candidates, merge:execute-with-selections,
 * merge:preview-with-selections, and merge:validate-selections handlers.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerMergeFieldSelectionHandlers } from '../../../../src/electron/handlers/migrated/mergeFieldSelectionHandlers';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import type { Services } from '../../../../src/types/services';

describe('mergeFieldSelectionHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;
  let graphChangePort: RecordingGraphChangePort;

  // Mock duplicate group repository
  const mockDuplicateGroupRepo = {
    findById: vi.fn(),
    getMembers: vi.fn(),
    update: vi.fn(),
  };

  // Mock MergeFieldSelectionService
  const mockMergeFieldSelectionService = {
    generateAllOptions: vi.fn(),
    generateAutoSelections: vi.fn(),
    validateSelections: vi.fn(),
    buildPreview: vi.fn(),
  };

  beforeEach(() => {
    graphChangePort = createRecordingGraphChangePort();
    // Create mock services
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
      } as any,
      kgRelationshipService: {
        getEntityRelations: vi.fn(),
      } as any,
      // ADR-011: merge operations are exposed via DuplicatesFacade
      duplicatesFacade: {
        merge: {
          mergeWithFieldSelections: vi.fn(),
        },
      } as any,
      db: {} as any,
      graphChangePort,
    };

    // Create factory and capture registered handlers
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    // Register handlers (will add dependencies later)
    registerMergeFieldSelectionHandlers(factory, mockServices as Services, {
      duplicateGroupRepo: mockDuplicateGroupRepo as any,
      mergeFieldSelectionService: mockMergeFieldSelectionService as any,
    });

    vi.clearAllMocks();
  });

  describe('merge:get-candidates', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('merge:get-candidates');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should return error when duplicate group not found', async () => {
      const handler = registeredHandlers.get('merge:get-candidates');
      mockDuplicateGroupRepo.findById.mockResolvedValue(null);

      const result = await handler.handler({
        duplicate_group_id: 'nonexistent-group',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should return candidates with hydrated emails/phones', async () => {
      const handler = registeredHandlers.get('merge:get-candidates');

      // Setup mocks
      mockDuplicateGroupRepo.findById.mockResolvedValue({
        id: 'group-1',
        entity_type: 'Contact',
        status: 'pending',
      });

      mockDuplicateGroupRepo.getMembers.mockResolvedValue([
        { entity_id: 'contact-1', is_representative: true, field_scores: {} },
        { entity_id: 'contact-2', is_representative: false, field_scores: {} },
      ]);

      const contact1 = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe', company_id: null },
      };
      const contact2 = {
        id: 'contact-2',
        type: 'Contact',
        name: 'Johnny Doe',
        properties: {
          first_name: 'Johnny',
          last_name: 'Doe',
          company_id: null,
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          if (id === 'contact-1')
            return Promise.resolve({ success: true, data: contact1 });
          if (id === 'contact-2')
            return Promise.resolve({ success: true, data: contact2 });
          return Promise.resolve({ success: false, data: null });
        });

      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      mockMergeFieldSelectionService.generateAllOptions.mockReturnValue({
        first_name_options: [
          {
            value: 'John',
            source_entity_ids: ['contact-1'],
            display_label: 'John',
            is_auto_selected: false,
          },
          {
            value: 'Johnny',
            source_entity_ids: ['contact-2'],
            display_label: 'Johnny',
            is_auto_selected: false,
          },
        ],
        last_name_options: [
          {
            value: 'Doe',
            source_entity_ids: ['contact-1', 'contact-2'],
            display_label: 'Doe (2 contacts)',
            is_auto_selected: true,
          },
        ],
        company_options: [],
        email_options: [],
        phone_options: [],
      });

      mockMergeFieldSelectionService.generateAutoSelections.mockReturnValue({
        last_name: 'Doe',
        selected_email_ids: [],
        selected_phone_ids: [],
      });

      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.candidates).toHaveLength(2);
      expect(result.data.representative_entity_id).toBe('contact-1');
      expect(result.data.first_name_options).toHaveLength(2);
      expect(result.data.last_name_options).toHaveLength(1);
      expect(result.data.auto_selections.last_name).toBe('Doe');
    });

    it('stamps Email entity address onto has_email relations before building options', async () => {
      const handler = registeredHandlers.get('merge:get-candidates');

      mockDuplicateGroupRepo.findById.mockResolvedValue({
        id: 'group-1',
        entity_type: 'Contact',
        status: 'pending',
      });
      mockDuplicateGroupRepo.getMembers.mockResolvedValue([
        { entity_id: 'contact-1', is_representative: true, field_scores: {} },
        { entity_id: 'contact-2', is_representative: false, field_scores: {} },
      ]);

      const contact1 = {
        id: 'contact-1',
        type: 'Contact',
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
      };
      const contact2 = {
        id: 'contact-2',
        type: 'Contact',
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
      };
      const emailEntity = {
        id: 'email-personal',
        type: 'Email',
        properties: { address: 'ada@personal.com' },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          if (id === 'contact-1')
            return Promise.resolve({ success: true, data: contact1 });
          if (id === 'contact-2')
            return Promise.resolve({ success: true, data: contact2 });
          if (id === 'email-personal')
            return Promise.resolve({ success: true, data: emailEntity });
          return Promise.resolve({ success: false, data: null });
        });

      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockImplementation((id: string) => {
          if (id === 'contact-2') {
            return Promise.resolve({
              success: true,
              data: [
                {
                  id: 'rel-loser-email',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'email-personal',
                  relation_type: 'has_email',
                  properties: { type: 'work', is_primary: true },
                  is_current: true,
                },
              ],
            });
          }
          return Promise.resolve({ success: true, data: [] });
        });

      mockMergeFieldSelectionService.generateAllOptions.mockReturnValue({
        first_name_options: [],
        last_name_options: [],
        company_options: [],
        email_options: [],
        phone_options: [],
        meeting_options: [],
      });
      mockMergeFieldSelectionService.generateAutoSelections.mockReturnValue({
        selected_email_ids: [],
        selected_phone_ids: [],
        selected_meeting_ids: [],
      });

      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(true);
      expect(
        mockMergeFieldSelectionService.generateAllOptions
      ).toHaveBeenCalled();
      const stampedRelations =
        mockMergeFieldSelectionService.generateAllOptions.mock.calls[0][1];
      expect(stampedRelations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            to_entity_id: 'email-personal',
            properties: expect.objectContaining({
              value: 'ada@personal.com',
            }),
          }),
        ])
      );
    });

    it('should return de-duplicated field options', async () => {
      const handler = registeredHandlers.get('merge:get-candidates');

      mockDuplicateGroupRepo.findById.mockResolvedValue({
        id: 'group-1',
        entity_type: 'Contact',
        status: 'pending',
      });

      mockDuplicateGroupRepo.getMembers.mockResolvedValue([
        { entity_id: 'contact-1', is_representative: true, field_scores: {} },
        { entity_id: 'contact-2', is_representative: false, field_scores: {} },
        { entity_id: 'contact-3', is_representative: false, field_scores: {} },
      ]);

      // All three have same first name "Alice"
      const contacts = [
        {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'Alice', last_name: 'Smith' },
        },
        {
          id: 'contact-2',
          type: 'Contact',
          properties: { first_name: 'Alice', last_name: 'Smyth' },
        },
        {
          id: 'contact-3',
          type: 'Contact',
          properties: { first_name: 'Alice', last_name: 'Smith' },
        },
      ];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          const contact = contacts.find((c) => c.id === id);
          return Promise.resolve({
            success: !!contact,
            data: contact || null,
          });
        });

      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      // First name de-duplicated to single option (all same)
      mockMergeFieldSelectionService.generateAllOptions.mockReturnValue({
        first_name_options: [
          {
            value: 'Alice',
            source_entity_ids: ['contact-1', 'contact-2', 'contact-3'],
            display_label: 'Alice (3 contacts)',
            is_auto_selected: true,
          },
        ],
        last_name_options: [
          {
            value: 'Smith',
            source_entity_ids: ['contact-1', 'contact-3'],
            display_label: 'Smith (2 contacts)',
            is_auto_selected: false,
          },
          {
            value: 'Smyth',
            source_entity_ids: ['contact-2'],
            display_label: 'Smyth',
            is_auto_selected: false,
          },
        ],
        company_options: [],
        email_options: [],
        phone_options: [],
      });

      mockMergeFieldSelectionService.generateAutoSelections.mockReturnValue({
        first_name: 'Alice',
        selected_email_ids: [],
        selected_phone_ids: [],
      });

      const result = await handler.handler({
        duplicate_group_id: 'group-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.first_name_options).toHaveLength(1);
      expect(result.data.first_name_options[0].is_auto_selected).toBe(true);
      expect(result.data.last_name_options).toHaveLength(2);
    });

    it('should handle invalid duplicate_group_id', async () => {
      const handler = registeredHandlers.get('merge:get-candidates');

      // Schema validation should catch empty string
      // The handler validates after schema passes
      mockDuplicateGroupRepo.findById.mockResolvedValue(null);

      const result = await handler.handler({
        duplicate_group_id: 'invalid-id',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('merge:execute-with-selections', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('merge:execute-with-selections');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 20, windowMs: 60000 });
    });

    it('should execute merge and return result', async () => {
      const handler = registeredHandlers.get('merge:execute-with-selections');

      (mockServices.duplicatesFacade as any).merge.mergeWithFieldSelections = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            merged_entity_id: 'contact-1',
            merge_history_id: 'merge_123',
            deleted_entity_count: 1,
            deleted_relation_count: 2,
          },
        });

      const result = await handler.handler(
        {
          duplicate_group_id: 'group-1',
          representative_entity_id: 'contact-1',
          duplicate_entity_ids: ['contact-2'],
          field_selections: {
            first_name: 'John',
            last_name: 'Doe',
            company_id: null,
            selected_email_ids: ['email-1'],
            selected_phone_ids: [],
          },
        },
        {}, // event
        { userId: 'test-user' } // context
      );

      expect(result.success).toBe(true);
      expect(result.data.merged_entity_id).toBe('contact-1');
      expect(result.data.merge_history_id).toBe('merge_123');
      expect(result.data.deleted_entity_count).toBe(1);
      expect(graphChangePort.changes).toEqual([
        {
          entity_type: 'contact',
          operation: 'updated',
          entity_ids: ['contact-1'],
        },
        {
          entity_type: 'contact',
          operation: 'deleted',
          entity_ids: ['contact-2'],
        },
      ]);
    });

    it('does not emit graph changes when the merge fails', async () => {
      const handler = registeredHandlers.get('merge:execute-with-selections');

      (mockServices.duplicatesFacade as any).merge.mergeWithFieldSelections = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'merge refused',
        });

      const result = await handler.handler(
        {
          duplicate_group_id: 'group-1',
          representative_entity_id: 'contact-1',
          duplicate_entity_ids: ['contact-2', 'contact-3'],
          field_selections: {
            first_name: 'John',
            last_name: 'Doe',
            company_id: null,
            selected_email_ids: [],
            selected_phone_ids: [],
          },
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(false);
      expect(graphChangePort.changes).toEqual([]);
    });

    it('still succeeds when no GraphChangePort is injected', async () => {
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;
      registerMergeFieldSelectionHandlers(
        localFactory,
        {
          kgEntityService: { getEntity: vi.fn() },
          kgRelationshipService: { getEntityRelations: vi.fn() },
          duplicatesFacade: {
            merge: {
              mergeWithFieldSelections: vi.fn().mockResolvedValue({
                success: true,
                data: {
                  merged_entity_id: 'contact-1',
                  merge_history_id: 'merge_123',
                  deleted_entity_count: 1,
                  deleted_relation_count: 0,
                },
              }),
            },
          },
        } as any,
        {
          duplicateGroupRepo: mockDuplicateGroupRepo as any,
          mergeFieldSelectionService: mockMergeFieldSelectionService as any,
        }
      );

      const handler = localHandlers.get('merge:execute-with-selections');
      const result = await handler.handler(
        {
          duplicate_group_id: 'group-1',
          representative_entity_id: 'contact-1',
          duplicate_entity_ids: ['contact-2'],
          field_selections: {
            first_name: 'John',
            last_name: 'Doe',
            company_id: null,
            selected_email_ids: [],
            selected_phone_ids: [],
          },
        },
        {},
        { userId: 'test-user' }
      );

      expect(result.success).toBe(true);
      expect(result.data.merged_entity_id).toBe('contact-1');
    });

    it('should fail validation when first_name is missing', async () => {
      const handler = registeredHandlers.get('merge:execute-with-selections');

      // Schema validation should fail before handler is called
      // Testing that the schema has the refinement
      const schema = handler.schema;
      const parseResult = schema.safeParse({
        duplicate_group_id: 'group-1',
        representative_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        field_selections: {
          first_name: null, // Missing required field
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(parseResult.success).toBe(false);
    });

    it('should fail validation when last_name is missing', async () => {
      const handler = registeredHandlers.get('merge:execute-with-selections');

      const schema = handler.schema;
      const parseResult = schema.safeParse({
        duplicate_group_id: 'group-1',
        representative_entity_id: 'contact-1',
        duplicate_entity_ids: ['contact-2'],
        field_selections: {
          first_name: 'John',
          last_name: '', // Empty string
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(parseResult.success).toBe(false);
    });
  });

  describe('merge:preview-with-selections', () => {
    it('should be registered with correct rate limit', () => {
      const handler = registeredHandlers.get('merge:preview-with-selections');

      expect(handler).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should return preview from selections', async () => {
      const handler = registeredHandlers.get('merge:preview-with-selections');

      mockDuplicateGroupRepo.findById.mockResolvedValue({
        id: 'group-1',
        entity_type: 'Contact',
        status: 'pending',
      });

      mockDuplicateGroupRepo.getMembers.mockResolvedValue([
        { entity_id: 'contact-1', is_representative: true, field_scores: {} },
        { entity_id: 'contact-2', is_representative: false, field_scores: {} },
      ]);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
      });

      mockServices.kgRelationshipService!.getEntityRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      mockMergeFieldSelectionService.generateAllOptions.mockReturnValue({
        first_name_options: [],
        last_name_options: [],
        company_options: [],
        email_options: [],
        phone_options: [],
      });

      mockMergeFieldSelectionService.validateSelections.mockReturnValue({
        is_valid: true,
        errors: [],
      });

      mockMergeFieldSelectionService.buildPreview.mockReturnValue({
        first_name: 'John',
        last_name: 'Doe',
        full_name: 'John Doe',
        company_name: null,
        emails: [],
        phones: [],
      });

      const result = await handler.handler({
        duplicate_group_id: 'group-1',
        field_selections: {
          first_name: 'John',
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.first_name).toBe('John');
      expect(result.data.full_name).toBe('John Doe');
    });

    it('should return validation errors when invalid', async () => {
      const handler = registeredHandlers.get('merge:preview-with-selections');

      mockDuplicateGroupRepo.findById.mockResolvedValue({
        id: 'group-1',
        entity_type: 'Contact',
        status: 'pending',
      });

      mockDuplicateGroupRepo.getMembers.mockResolvedValue([]);

      mockMergeFieldSelectionService.validateSelections.mockReturnValue({
        is_valid: false,
        errors: [{ field: 'first_name', message: 'First name is required' }],
      });

      const result = await handler.handler({
        duplicate_group_id: 'group-1',
        field_selections: {
          first_name: null,
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.validation_errors).toHaveLength(1);
      expect(result.validation_errors[0].field).toBe('first_name');
    });
  });

  describe('merge:validate-selections', () => {
    it('should be registered with correct rate limit', () => {
      const handler = registeredHandlers.get('merge:validate-selections');

      expect(handler).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 200, windowMs: 60000 });
    });

    it('should return is_valid: true when valid', async () => {
      const handler = registeredHandlers.get('merge:validate-selections');

      mockMergeFieldSelectionService.validateSelections.mockReturnValue({
        is_valid: true,
        errors: [],
      });

      const result = await handler.handler({
        field_selections: {
          first_name: 'John',
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(true);
      expect(result.data.errors).toHaveLength(0);
    });

    it('should return is_valid: false with errors when invalid', async () => {
      const handler = registeredHandlers.get('merge:validate-selections');

      mockMergeFieldSelectionService.validateSelections.mockReturnValue({
        is_valid: false,
        errors: [
          { field: 'first_name', message: 'First name is required' },
          { field: 'last_name', message: 'Last name is required' },
        ],
      });

      const result = await handler.handler({
        field_selections: {
          first_name: null,
          last_name: null,
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.is_valid).toBe(false);
      expect(result.data.errors).toHaveLength(2);
    });
  });
});
