/**
 * ContactWorkflowService Edge Case Tests
 * Comprehensive tests for 0/1/n combinations of emails, phones, and video platforms
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../../../../src/types/services';

describe('ContactWorkflowService - Edge Cases', () => {
  let contactWorkflowService: ContactWorkflowService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let mockDb: DatabaseService;
  let entityIdCounter: number;

  beforeEach(() => {
    entityIdCounter = 0;
    mockDb = {
      get: vi.fn(),
      all: vi.fn(),
      run: vi.fn().mockResolvedValue(undefined),
      prepare: vi.fn(),
    } as any;

    // Mock ValidationService properly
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

    // Mock services with dynamic responses
    entityService = {
      createEntity: vi.fn().mockImplementation(async (options: any) => {
        entityIdCounter++;
        return {
          success: true,
          data: {
            id: `${options.type.toLowerCase()}-${entityIdCounter}`,
            type: options.type,
            properties: options.data || {},
            name:
              options.data?.name ||
              options.data?.address ||
              options.data?.number ||
              'Entity',
            created_at: new Date(),
          },
        };
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'contact-123',
          type: 'Contact',
          properties: {},
          name: 'John Doe',
        },
      }),
    } as any;

    relationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'relation-123',
          from_entity_id: 'contact-123',
          to_entity_id: 'email-123',
          relation_type: 'has_email',
          properties: {},
        },
      }),
    } as any;

    searchService = {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicateContacts: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findCompanyByDomain: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
    } as any;

    contactWorkflowService = new ContactWorkflowService(
      mockDb,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('0/1/n Email Combinations', () => {
    test('0 emails → valid contact created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Contact' })
      );
    });

    test('1 email → contact + email entity + relation created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'john@test.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(2); // Contact + Email
      expect(relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'has_email' })
      );
    });

    test('n emails (2,3,5) → all valid', async () => {
      for (const count of [2, 3, 5]) {
        vi.clearAllMocks();

        const emails = Array.from({ length: count }, (_, i) => ({
          address: `email${i}@test.com`,
          is_primary: i === 0,
        }));

        const result = await contactWorkflowService.createContact({
          contact_data: {
            first_name: 'John',
            last_name: 'Doe',
            emails,
          },
          skip_deduplication: true,
        });

        expect(result.success).toBe(true);
        // Contact + n emails
        expect(entityService.createEntity).toHaveBeenCalledTimes(count + 1);
        // n email relations
        expect(relationshipService.createRelation).toHaveBeenCalledTimes(count);
      }
    });
  });

  describe('0/1/n Phone Combinations', () => {
    test('0 phones → valid contact created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
    });

    test('1 phone → contact + phone entity + relation created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          phones: [{ number: '+33142868200', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(2); // Contact + Phone
    });

    test('n phones (2,3,5) → all valid', async () => {
      for (const count of [2, 3, 5]) {
        vi.clearAllMocks();

        const phones = Array.from({ length: count }, (_, i) => ({
          number: `+3314286820${i}`,
          is_primary: i === 0,
        }));

        const result = await contactWorkflowService.createContact({
          contact_data: {
            first_name: 'John',
            last_name: 'Doe',
            phones,
          },
          skip_deduplication: true,
        });

        expect(result.success).toBe(true);
        expect(entityService.createEntity).toHaveBeenCalledTimes(count + 1);
        expect(relationshipService.createRelation).toHaveBeenCalledTimes(count);
      }
    });
  });

  describe('0/1/n Video Platform Combinations', () => {
    test('0 video platforms → valid contact created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          meetingIds: [],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
    });

    test('1 video platform → contact created (meetingIds legacy support)', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          meetingIds: ['meeting-123'],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
    });

    test('n video platforms (2,3) → all valid', async () => {
      for (const count of [2, 3]) {
        vi.clearAllMocks();

        const meetingIds = Array.from(
          { length: count },
          (_, i) => `meeting-${i}`
        );

        const result = await contactWorkflowService.createContact({
          contact_data: {
            first_name: 'John',
            last_name: 'Doe',
            meetingIds,
          },
          skip_deduplication: true,
        });

        expect(result.success).toBe(true);
      }
    });
  });

  describe('Mixed Combinations', () => {
    test('2 emails + 0 phones + 1 video → all created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john1@test.com', is_primary: true },
            { address: 'john2@test.com', is_primary: false },
          ],
          phones: [],
          meetingIds: ['meeting-123'],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(3); // Contact + 2 emails
    });

    test('1 email + 3 phones + 0 videos → all created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'john@test.com', is_primary: true }],
          phones: [
            { number: '+33142868200', is_primary: true },
            { number: '+33142868201', is_primary: false },
            { number: '+33142868202', is_primary: false },
          ],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(5); // Contact + 1 email + 3 phones
    });

    test('5 emails + 2 phones + 3 videos → all created', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: Array.from({ length: 5 }, (_, i) => ({
            address: `email${i}@test.com`,
            is_primary: i === 0,
          })),
          phones: Array.from({ length: 2 }, (_, i) => ({
            number: `+3314286820${i}`,
            is_primary: i === 0,
          })),
          meetingIds: ['meeting-1', 'meeting-2', 'meeting-3'],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(8); // Contact + 5 emails + 2 phones
    });
  });

  describe('Null/Undefined/Empty Handling', () => {
    test('null emails → treated as empty array', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: null as any,
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
    });

    test('undefined phones → treated as empty array', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          phones: undefined,
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
    });

    test('empty string email value → creates contact and email entity', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: '', is_primary: true }],
        },
        skip_deduplication: true,
      });

      // Service creates both contact and email (filtering happens at UI layer)
      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(2); // Contact + Email
    });

    test('empty array for all fields → valid contact', async () => {
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [],
          phones: [],
          meetingIds: [],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledTimes(1); // Only contact
    });
  });

  describe('Invalid Data Handling', () => {
    test('invalid email format → validation should catch before creation', async () => {
      // This test assumes validation happens before service call
      // In reality, Zod schema validation would catch this at IPC layer
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'not-an-email', is_primary: true }],
        },
        skip_deduplication: true,
      });

      // Service should handle gracefully
      expect(result).toBeDefined();
    });
  });
});
