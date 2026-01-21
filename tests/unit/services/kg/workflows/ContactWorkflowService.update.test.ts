/**
 * ContactWorkflowService Update Tests
 *
 * Comprehensive tests for updateContact() method covering:
 * - Email add/remove/update operations
 * - Phone add/remove/update operations
 * - Video account add/remove/update operations
 * - Error handling and rollback scenarios
 * - Orphaned entity cleanup
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../../../src/services/kg/workflows/ContactRelationService';
import { EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../../../../src/types/services';

describe('ContactWorkflowService - Update Operations', () => {
  let contactWorkflowService: ContactWorkflowService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactRelationService: ContactRelationService;
  let mockDb: DatabaseService;
  let entityIdCounter: number;

  // Mock entity storage for test isolation
  let mockEntities: Map<string, any>;
  let mockRelations: Map<string, any>;

  beforeEach(() => {
    entityIdCounter = 0;
    mockEntities = new Map();
    mockRelations = new Map();

    mockDb = {
      get: vi.fn(),
      all: vi.fn(),
      run: vi.fn().mockResolvedValue(undefined),
      prepare: vi.fn(),
    } as any;

    // Mock ValidationService
    validationService = {
      validateContactForm: vi.fn().mockReturnValue({
        isValid: true,
        errors: [],
        warnings: undefined,
      }),
      validateEntity: vi.fn().mockReturnValue({
        isValid: true,
        errors: [],
        warnings: undefined,
      }),
      setRegion: vi.fn(),
      getRegion: vi.fn().mockReturnValue('EU'),
    } as any;

    // Mock TransactionManager to execute functions immediately
    transactionManager = {
      executeWithRetry: vi.fn().mockImplementation(async (fn) => {
        return await fn();
      }),
      withTransaction: vi.fn().mockImplementation(async (fn) => {
        return await fn(mockDb);
      }),
    } as any;

    // Mock EntityService with entity storage
    entityService = {
      createEntity: vi.fn().mockImplementation(async (options: any) => {
        entityIdCounter++;
        const entity = {
          id: `${options.type.toLowerCase()}-${entityIdCounter}`,
          type: options.type,
          properties: options.data || {},
          name:
            options.data?.name ||
            options.data?.address ||
            options.data?.number ||
            'Entity',
          created_at: new Date(),
        };
        mockEntities.set(entity.id, entity);
        return { success: true, data: entity };
      }),
      getEntity: vi.fn().mockImplementation(async (id: string) => {
        const entity = mockEntities.get(id);
        if (entity) {
          return { success: true, data: entity };
        }
        return { success: false, error: 'Entity not found', data: undefined };
      }),
      updateEntity: vi.fn().mockImplementation(async (options: any) => {
        const entity = mockEntities.get(options.id);
        if (entity) {
          entity.properties = { ...entity.properties, ...options.data };
          entity.updated_at = new Date();
          return { success: true, data: entity };
        }
        return { success: false, error: 'Entity not found', data: undefined };
      }),
      deleteEntity: vi.fn().mockImplementation(async (options: any) => {
        const deleted = mockEntities.delete(options.id);
        return { success: deleted, data: undefined };
      }),
    } as any;

    // Mock RelationshipService
    relationshipService = {
      createRelation: vi.fn().mockImplementation(async (options: any) => {
        const relation = {
          id: `relation-${entityIdCounter++}`,
          from_entity_id: options.fromId,
          to_entity_id: options.toId,
          relation_type: options.type,
          properties: options.properties || {},
        };
        mockRelations.set(relation.id, relation);
        return { success: true, data: relation };
      }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
      updateRelation: vi.fn().mockResolvedValue({ success: true }),
      getRelationsByFromEntity: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any;

    // Mock SearchService
    searchService = {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicateContacts: vi.fn().mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findCompanyByDomain: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any;

    // Mock ContactRelationService
    contactRelationService = {
      createEmailEntity: vi.fn().mockImplementation(async (emailData: any) => {
        entityIdCounter++;
        const entity = {
          id: `email-${entityIdCounter}`,
          type: 'Email',
          properties: emailData,
          name: emailData.address,
        };
        mockEntities.set(entity.id, entity);
        return entity;
      }),
      createPhoneEntity: vi.fn().mockImplementation(async (phoneData: any) => {
        entityIdCounter++;
        const entity = {
          id: `phone-${entityIdCounter}`,
          type: 'Phone',
          properties: phoneData,
          name: phoneData.number,
        };
        mockEntities.set(entity.id, entity);
        return entity;
      }),
      createVideoAccountEntity: vi.fn().mockImplementation(async (videoData: any) => {
        entityIdCounter++;
        const entity = {
          id: `video-${entityIdCounter}`,
          type: 'VideoConferenceAccount',
          properties: videoData,
          name: videoData.platform,
        };
        mockEntities.set(entity.id, entity);
        return entity;
      }),
      createContactRelation: vi.fn().mockImplementation(async (fromId, toId, type, props) => {
        const relation = {
          id: `relation-${entityIdCounter++}`,
          from_entity_id: fromId,
          to_entity_id: toId,
          relation_type: type,
          properties: props || {},
        };
        mockRelations.set(relation.id, relation);
        return relation;
      }),
      removeContactRelation: vi.fn().mockResolvedValue(undefined),
      updateContactRelationProperties: vi.fn().mockResolvedValue(undefined),
      isEntityOrphaned: vi.fn().mockResolvedValue(true), // Default: entities are orphaned
      createContactRelations: vi.fn().mockResolvedValue([]),
    } as any;

    contactWorkflowService = new ContactWorkflowService(
      mockDb,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    mockEntities.clear();
    mockRelations.clear();
  });

  describe('updateContact - Contact Not Found', () => {
    test('should fail when contact does not exist', async () => {
      const result = await contactWorkflowService.updateContact('non-existent-id', {
        contact_data: { first_name: 'Updated' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should return existing contact when only adding relations', async () => {
      // Pre-create contact
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      const result = await contactWorkflowService.updateContact(contactResult.data!.id, {
        add_emails: [{ address: 'john@test.com', is_primary: true }],
      });

      expect(result.success).toBe(true);
      expect(result.data?.contact.id).toBe(contactResult.data!.id);
    });
  });

  describe('updateContact - Email Operations', () => {
    let contactId: string;

    beforeEach(async () => {
      // Create a contact for update tests
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });
      contactId = contactResult.data!.id;
    });

    test('should add single email to existing contact', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_emails: [{ address: 'jane@example.com', is_primary: true, type: 'work' }],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(1);
      expect(result.data!.relations_added).toHaveLength(1);
      expect(contactRelationService.createEmailEntity).toHaveBeenCalledWith(
        expect.objectContaining({ address: 'jane@example.com' }),
        undefined
      );
    });

    test('should add multiple emails to existing contact', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_emails: [
          { address: 'jane.work@example.com', is_primary: true, type: 'work' },
          { address: 'jane.personal@gmail.com', is_primary: false, type: 'personal' },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(2);
      expect(result.data!.relations_added).toHaveLength(2);
    });

    test('should remove email and delete orphaned entity', async () => {
      // Pre-create email entity
      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'old@example.com' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        remove_emails: [emailResult.data!.id],
      });

      expect(result.success).toBe(true);
      expect(result.data!.relations_removed).toHaveLength(1);
      expect(result.data!.entities_removed).toHaveLength(1);
      expect(contactRelationService.removeContactRelation).toHaveBeenCalledWith(
        contactId,
        emailResult.data!.id,
        'has_email'
      );
    });

    test('should remove email but keep non-orphaned entity', async () => {
      // Pre-create email entity
      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'shared@example.com' },
      });

      // Mark as non-orphaned (shared by multiple contacts)
      contactRelationService.isEntityOrphaned = vi.fn().mockResolvedValue(false);

      const result = await contactWorkflowService.updateContact(contactId, {
        remove_emails: [emailResult.data!.id],
      });

      expect(result.success).toBe(true);
      expect(result.data!.relations_removed).toHaveLength(1);
      expect(result.data!.entities_removed).toHaveLength(0); // Entity kept
    });

    test('should update email relation properties', async () => {
      // Pre-create email entity
      const emailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'update-me@example.com' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        update_emails: [{ id: emailResult.data!.id, is_primary: true, type: 'personal' }],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_updated).toHaveLength(1);
      expect(contactRelationService.updateContactRelationProperties).toHaveBeenCalledWith(
        contactId,
        emailResult.data!.id,
        'has_email',
        { is_primary: true, type: 'personal' }
      );
    });
  });

  describe('updateContact - Phone Operations', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Bob', last_name: 'Johnson' },
      });
      contactId = contactResult.data!.id;
    });

    test('should add single phone to existing contact', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_phones: [{ number: '+33142868200', is_primary: true, type: 'work' }],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(1);
      expect(result.data!.relations_added).toHaveLength(1);
    });

    test('should add multiple phones to existing contact', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_phones: [
          { number: '+33142868200', is_primary: true, type: 'work' },
          { number: '+33142868201', is_primary: false, type: 'mobile' },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(2);
      expect(result.data!.relations_added).toHaveLength(2);
    });

    test('should remove phone and delete orphaned entity', async () => {
      const phoneResult = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+33142868202' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        remove_phones: [phoneResult.data!.id],
      });

      expect(result.success).toBe(true);
      expect(result.data!.relations_removed).toHaveLength(1);
      expect(result.data!.entities_removed).toHaveLength(1);
    });

    test('should update phone relation properties', async () => {
      const phoneResult = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+33142868203' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        update_phones: [{ id: phoneResult.data!.id, is_primary: false, type: 'mobile' }],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_updated).toHaveLength(1);
    });
  });

  describe('updateContact - Video Account Operations', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Alice', last_name: 'Williams' },
      });
      contactId = contactResult.data!.id;
    });

    test('should add single video account to existing contact', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_video_accounts: [
          {
            platform: 'zoom',
            account_id: 'alice@company.com',
            personal_link: 'https://zoom.us/j/123',
            is_primary: true,
            type: 'work',
          },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(1);
      expect(result.data!.relations_added).toHaveLength(1);
    });

    test('should add multiple video accounts (Zoom + Teams + Meet)', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_video_accounts: [
          { platform: 'zoom', account_id: 'alice@company.com', is_primary: true },
          { platform: 'teams', account_id: 'alice@company.onmicrosoft.com', is_primary: false },
          { platform: 'google_meet', account_id: 'alice@gmail.com', is_primary: false },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(3);
      expect(result.data!.relations_added).toHaveLength(3);
    });

    test('should remove video account and delete orphaned entity', async () => {
      const videoResult = await entityService.createEntity({
        type: 'VideoConferenceAccount',
        data: { platform: 'zoom', account_id: 'old@company.com' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        remove_video_accounts: [videoResult.data!.id],
      });

      expect(result.success).toBe(true);
      expect(result.data!.relations_removed).toHaveLength(1);
      expect(result.data!.entities_removed).toHaveLength(1);
    });

    test('should update video account entity and relation properties', async () => {
      const videoResult = await entityService.createEntity({
        type: 'VideoConferenceAccount',
        data: { platform: 'zoom', account_id: 'update@company.com' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        update_video_accounts: [
          {
            id: videoResult.data!.id,
            personal_link: 'https://zoom.us/j/new-link',
            display_name: 'Alice W.',
            is_primary: true,
            type: 'personal',
          },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_updated).toHaveLength(1);
      expect(entityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: videoResult.data!.id,
          data: {
            personal_link: 'https://zoom.us/j/new-link',
            display_name: 'Alice W.',
          },
        })
      );
    });
  });

  describe('updateContact - Mixed Operations', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Mixed', last_name: 'User' },
      });
      contactId = contactResult.data!.id;
    });

    test('should handle combined add/remove/update operations atomically', async () => {
      // Pre-create entities for remove/update
      const oldEmail = await entityService.createEntity({
        type: 'Email',
        data: { address: 'old@example.com' },
      });
      const updateEmail = await entityService.createEntity({
        type: 'Email',
        data: { address: 'update@example.com' },
      });
      const oldPhone = await entityService.createEntity({
        type: 'Phone',
        data: { number: '+33142868300' },
      });

      const result = await contactWorkflowService.updateContact(contactId, {
        contact_data: { first_name: 'Updated', job_title: 'CEO' },
        add_emails: [{ address: 'new@example.com', is_primary: true }],
        remove_emails: [oldEmail.data!.id],
        update_emails: [{ id: updateEmail.data!.id, is_primary: false, type: 'work' }],
        add_phones: [{ number: '+33142868400', is_primary: true }],
        remove_phones: [oldPhone.data!.id],
        add_video_accounts: [{ platform: 'zoom', account_id: 'mixed@company.com' }],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added.length).toBeGreaterThanOrEqual(3); // 1 email + 1 phone + 1 video
      expect(result.data!.entities_removed.length).toBeGreaterThanOrEqual(2); // email + phone
      expect(result.data!.entities_updated.length).toBeGreaterThanOrEqual(1); // updated email
      expect(result.data!.contact.properties.first_name).toBe('Updated');
    });

    test('should update contact_data without any relation changes', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        contact_data: {
          first_name: 'NewFirst',
          last_name: 'NewLast',
          bio: 'Updated bio',
          linkedin_url: 'https://linkedin.com/in/newprofile',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(0);
      expect(result.data!.entities_removed).toHaveLength(0);
      expect(result.data!.contact.properties.first_name).toBe('NewFirst');
      expect(result.data!.contact.properties.last_name).toBe('NewLast');
    });
  });

  describe('updateContact - Empty and Null Handling', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Empty', last_name: 'Test' },
      });
      contactId = contactResult.data!.id;
    });

    test('should handle empty add arrays gracefully', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_emails: [],
        add_phones: [],
        add_video_accounts: [],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(0);
    });

    test('should handle empty remove arrays gracefully', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        remove_emails: [],
        remove_phones: [],
        remove_video_accounts: [],
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_removed).toHaveLength(0);
    });

    test('should handle undefined operations gracefully', async () => {
      const result = await contactWorkflowService.updateContact(contactId, {
        add_emails: undefined,
        remove_phones: undefined,
        update_video_accounts: undefined,
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities_added).toHaveLength(0);
    });
  });

  describe('updateContact - Error Handling', () => {
    test('should handle entity service failure during update', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Error', last_name: 'Test' },
      });

      // Make entity update fail
      entityService.updateEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database connection lost',
      });

      const result = await contactWorkflowService.updateContact(contactResult.data!.id, {
        contact_data: { first_name: 'ShouldFail' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should handle relation service failure gracefully', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'RelError', last_name: 'Test' },
      });

      // Make relation creation throw
      contactRelationService.createContactRelation = vi.fn().mockRejectedValue(
        new Error('Relation creation failed')
      );

      const result = await contactWorkflowService.updateContact(contactResult.data!.id, {
        add_emails: [{ address: 'fail@test.com' }],
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Relation creation failed');
    });
  });

  describe('updateContact - User ID Propagation', () => {
    test('should pass user_id to all entity and relation operations', async () => {
      const contactResult = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'UserID', last_name: 'Test' },
      });

      const userId = 'user-admin-123';

      await contactWorkflowService.updateContact(contactResult.data!.id, {
        contact_data: { bio: 'Updated' },
        add_emails: [{ address: 'userid@test.com' }],
        user_id: userId,
      });

      expect(entityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({ userId })
      );
      expect(contactRelationService.createEmailEntity).toHaveBeenCalledWith(
        expect.anything(),
        userId
      );
      expect(contactRelationService.createContactRelation).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        userId
      );
    });
  });
});
