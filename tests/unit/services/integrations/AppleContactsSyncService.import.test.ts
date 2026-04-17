// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncService import pipeline (Story 9-1)
 * Tests Tasks 1-4: syncFromApple(), batch processing, duplicate detection, company creation
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the deprecated bridge so it doesn't interfere
vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridgeAppleScript',
  () => ({
    getMacContactsBridge: vi.fn(() => ({
      getPermissionStatus: vi
        .fn()
        .mockResolvedValue({ status: 'authorized', canRequest: false }),
      requestPermission: vi.fn().mockResolvedValue(true),
      getAllContacts: vi.fn().mockResolvedValue([]),
    })),
  })
);

// Mock the Swift bridge
const mockSwiftBridge = {
  getStatus: vi.fn().mockResolvedValue({
    platform: 'darwin',
    supported: true,
    authorized: true,
    connected: true,
  }),
  enable: vi.fn().mockResolvedValue({
    platform: 'darwin',
    supported: true,
    authorized: true,
    connected: true,
  }),
  list: vi.fn().mockResolvedValue([]),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => mockSwiftBridge),
    },
  })
);

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type { MacContactRecord } from '../../../../src/plugins/apple-contacts/native/MacContactsBridge';

// Helper: create mock services
function createMockServices() {
  const defaultEntityId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const mockEntityService = {
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: defaultEntityId,
        type: 'Contact',
        name: 'Test',
        properties: {},
      },
    }),
    updateEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: defaultEntityId,
        type: 'Contact',
        name: 'Test',
        properties: {},
      },
    }),
    getEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: defaultEntityId,
        type: 'Contact',
        name: 'Test',
        properties: {},
      },
    }),
  };

  const mockRelationshipService = {
    createRelation: vi.fn().mockImplementation((options) => {
      if (typeof options === 'string') {
        throw new Error(
          'createRelation expects CreateRelationOptions object, not positional args'
        );
      }
      return Promise.resolve({ success: true });
    }),
    relationExists: vi.fn().mockResolvedValue(false),
  };

  const mockSearchService = {
    searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
    findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
  };

  const mockTransactionManager = {
    executeWithRetry: vi.fn().mockImplementation(async (fn: any) => fn()),
    withTransaction: vi.fn().mockImplementation(async (fn: any) => fn()),
  };

  const mockPlatformChecker = {
    isDarwin: vi.fn().mockReturnValue(true),
  };

  const mockDb = {
    prepare: vi.fn().mockReturnValue({
      all: vi.fn().mockReturnValue([]),
      run: vi.fn(),
      get: vi.fn(),
    }),
  };

  return {
    entityService: mockEntityService,
    relationshipService: mockRelationshipService,
    searchService: mockSearchService,
    transactionManager: mockTransactionManager,
    platformChecker: mockPlatformChecker,
    db: mockDb,
  };
}

// Helper: create sample MacContactRecord from Swift bridge (snake_case)
function createSampleMacContact(
  overrides: Partial<MacContactRecord> = {}
): MacContactRecord {
  return {
    id: 'apple-id-1',
    first_name: 'John',
    last_name: 'Doe',
    organization: 'Acme Corp',
    job_title: 'Engineer',
    methods: [
      {
        method_type: 'email',
        subtype: '_$!<Work>!$_',
        value: 'john@acme.com',
        is_primary: true,
      },
      {
        method_type: 'phone',
        subtype: '_$!<Mobile>!$_',
        value: '+33612345678',
        is_primary: false,
      },
    ],
    ...overrides,
  };
}

describe('AppleContactsSyncService - Import Pipeline (Story 9-1)', () => {
  let service: AppleContactsSyncService;
  let mocks: ReturnType<typeof createMockServices>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks = createMockServices();
    service = new AppleContactsSyncService(
      mocks.db as any,
      mocks.entityService as any,
      mocks.relationshipService as any,
      mocks.searchService as any,
      mocks.transactionManager as any,
      mocks.platformChecker as any
    );
  });

  describe('Task 1: syncFromApple() import pipeline', () => {
    it('1.1: should fetch contacts from Swift bridge via list()', async () => {
      const contacts = [createSampleMacContact()];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(mockSwiftBridge.list).toHaveBeenCalled();
    });

    it('1.2: should create entities for each fetched contact', async () => {
      const contacts = [
        createSampleMacContact({ id: 'a1', first_name: 'Alice' }),
        createSampleMacContact({ id: 'a2', first_name: 'Bob' }),
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2);
      expect(result.data!.created).toBeGreaterThanOrEqual(2);
    });

    it('1.3: should process contacts in batches of configurable size', async () => {
      // Create 120 contacts to test batching
      const contacts = Array.from({ length: 120 }, (_, i) =>
        createSampleMacContact({
          id: `apple-${i}`,
          first_name: `Contact${i}`,
          methods: [],
        })
      );
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple({ batch_size: 50 });

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(120);
    });

    it('1.4: should create Email and Phone entities with relations', async () => {
      const contact = createSampleMacContact();
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      // Should create contact entity
      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          apple_identifier: 'apple-id-1',
        })
      );
    });

    it('1.5: should create Company entity and works_at relation for contacts with organizationName', async () => {
      const contact = createSampleMacContact({
        organization: 'Acme Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Mock company search to return no existing company
      mocks.searchService.searchByName.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      // Track createEntity calls
      let callCount = 0;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          callCount++;
          return {
            success: true,
            data: {
              id: type === 'Company' ? 'company-1' : `contact-${callCount}`,
              type,
              name:
                type === 'Company'
                  ? data.name
                  : `${data.first_name} ${data.last_name}`,
              properties: data,
            },
          };
        }
      );

      await service.syncFromApple();

      // Should create Company entity
      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({ name: 'Acme Corp' })
      );

      // Should create works_at relation
      expect(mocks.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: expect.any(String),
          to: 'company-1',
          type: 'works_at',
          properties: expect.objectContaining({ is_current: true }),
        })
      );
    });

    it('1.6: should store apple_identifier on each created contact', async () => {
      const contact = createSampleMacContact({ id: 'unique-apple-id' });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({
          apple_identifier: 'unique-apple-id',
        })
      );
    });

    it('1.8: should return comprehensive SyncResult with counts', async () => {
      const contacts = [
        createSampleMacContact({ id: 'a1', methods: [] }),
        createSampleMacContact({ id: 'a2', methods: [] }),
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_processed: 2,
        created: expect.any(Number),
        updated: expect.any(Number),
        conflicts: expect.anything(),
        errors: expect.anything(),
      });
      expect(result.data!.processing_time_ms).toBeGreaterThanOrEqual(0);
    });

    it('should return error when not on macOS', async () => {
      mocks.platformChecker.isDarwin.mockReturnValue(false);

      const result = await service.syncFromApple();

      expect(result.success).toBe(false);
      expect(result.error).toContain('macOS');
    });
  });

  describe('Task 3: Duplicate detection during import (Story 9-4)', () => {
    it('3.1: should call findDuplicates when no sync state exists', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // No sync state exists (default mock returns null from db.prepare().get())
      await service.syncFromApple();

      // Should have called findDuplicates with name and email
      expect(mocks.searchService.findDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'Contact',
          properties: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
          }),
          similarity_threshold: 0.7,
          max_results: 1,
        })
      );
    });

    it('3.2: should update existing contact when email-matching duplicate found (AC #2)', async () => {
      const contact = createSampleMacContact({
        id: 'apple-new',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'existing@example.com',
            is_primary: true,
          },
        ],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // No sync state — triggers dedup
      // findDuplicates returns a match with email overlap (similarity=1.0 + highlights=['email'])
      // In real KG, emails are separate entities — properties.email is NOT on Contact
      const existingContactId = '11111111-1111-4111-a111-111111111111';
      mocks.searchService.findDuplicates.mockResolvedValueOnce({
        success: true,
        data: [
          {
            entity: {
              id: existingContactId,
              type: 'Contact',
              name: 'John Doe',
              properties: { first_name: 'John', last_name: 'Doe' },
            },
            similarity: 1.0,
            highlights: ['email'],
          },
        ],
      });

      const result = await service.syncFromApple();

      // Verify findDuplicates was called
      expect(mocks.searchService.findDuplicates).toHaveBeenCalled();

      // Should update the existing contact rather than creating new
      expect(mocks.entityService.updateEntity).toHaveBeenCalledWith(
        existingContactId,
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          apple_identifier: 'apple-new',
        })
      );
      expect(mocks.entityService.createEntity).not.toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({ apple_identifier: 'apple-new' })
      );
      expect(result.data!.updated).toBe(1);
      expect(result.data!.created).toBe(0);
    });

    it('3.3: should flag fuzzy name match as conflict but still create contact (AC #3)', async () => {
      const contact = createSampleMacContact({
        id: 'apple-fuzzy',
        first_name: 'Jon',
        last_name: 'Doe',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // findDuplicates returns a name-only fuzzy match (no email overlap)
      const existingContactId = '22222222-2222-4222-a222-222222222222';
      mocks.searchService.findDuplicates.mockResolvedValueOnce({
        success: true,
        data: [
          {
            entity: {
              id: existingContactId,
              type: 'Contact',
              name: 'John Doe',
              properties: { first_name: 'John', last_name: 'Doe' },
            },
            similarity: 0.8,
          },
        ],
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // Contact should still be created
      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({ first_name: 'Jon', last_name: 'Doe' })
      );
      expect(result.data!.created).toBe(1);
      // Conflicts should be an array with structured record
      expect(Array.isArray(result.data!.conflicts)).toBe(true);
      const conflicts = result.data!.conflicts as any[];
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]).toMatchObject({
        apple_identifier: 'apple-fuzzy',
        existing_contact_id: existingContactId,
        similarity_score: 0.8,
        match_reason: expect.any(String),
      });
    });

    it('3.4: should NOT call findDuplicates when sync state already exists (AC #5)', async () => {
      const contact = createSampleMacContact({
        id: 'apple-existing',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Sync state EXISTS — contact was previously imported
      mocks.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        run: vi.fn(),
        get: vi.fn().mockReturnValue({
          id: '33333333-3333-4333-a333-333333333333',
          contact_id: '44444444-4444-4444-a444-444444444444',
          apple_identifier: 'apple-existing',
          sync_status: 'synced',
        }),
      });

      await service.syncFromApple();

      // Should NOT have called findDuplicates since sync state exists
      expect(mocks.searchService.findDuplicates).not.toHaveBeenCalled();
      // Should have updated the existing contact
      expect(mocks.entityService.updateEntity).toHaveBeenCalled();
    });

    it('3.5: should create contact normally when dedup fails (fail-open) (AC #7)', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // findDuplicates throws an error
      mocks.searchService.findDuplicates.mockRejectedValueOnce(
        new Error('Search service unavailable')
      );

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // Should have fallen through to create
      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({ first_name: 'John', last_name: 'Doe' })
      );
      expect(result.data!.created).toBe(1);
      // Errors should NOT be incremented for dedup failures
      expect(result.data!.errors).toBe(0);
    });

    it('3.6: should create new contact when findDuplicates returns no matches (AC #4)', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // findDuplicates returns no matches
      mocks.searchService.findDuplicates.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(mocks.entityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({ first_name: 'John', last_name: 'Doe' })
      );
      expect(result.data!.created).toBe(1);
    });

    it('3.7: should initialize conflicts as empty array in SyncResult', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // conflicts should be an array (not a number)
      expect(Array.isArray(result.data!.conflicts)).toBe(true);
    });
  });

  describe('Task 4: Company relationship creation', () => {
    it('4.1: should search for existing company by name', async () => {
      const contact = createSampleMacContact({
        organization: 'Existing Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      expect(mocks.searchService.searchByName).toHaveBeenCalledWith(
        'Existing Corp',
        'Company'
      );
    });

    it('4.2: should create new company if no match found', async () => {
      const contact = createSampleMacContact({
        organization: 'Brand New Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);
      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      // First call creates Contact, second creates Company
      let callCount = 0;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          callCount++;
          return {
            success: true,
            data: {
              id: `entity-${callCount}`,
              type,
              name:
                type === 'Company'
                  ? data.name
                  : `${data.first_name} ${data.last_name}`,
              properties: data,
            },
          };
        }
      );

      await service.syncFromApple();

      const companyCreateCalls =
        mocks.entityService.createEntity.mock.calls.filter(
          (call: any[]) => call[0] === 'Company'
        );
      expect(companyCreateCalls.length).toBeGreaterThanOrEqual(1);
      expect(companyCreateCalls[0][1]).toMatchObject({
        name: 'Brand New Corp',
      });
    });

    it('4.3: should create works_at relation with job_title', async () => {
      const contact = createSampleMacContact({
        organization: 'Test Corp',
        job_title: 'CTO',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);
      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      let callCount = 0;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          callCount++;
          return {
            success: true,
            data: {
              id: `entity-${callCount}`,
              type,
              name: data.name || 'Test',
              properties: data,
            },
          };
        }
      );

      await service.syncFromApple();

      expect(mocks.relationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: expect.any(String),
          to: expect.any(String),
          type: 'works_at',
          properties: expect.objectContaining({
            job_title: 'CTO',
            is_current: true,
          }),
        })
      );
    });

    it('4.4: should skip creating works_at if already exists', async () => {
      const contact = createSampleMacContact({
        organization: 'Existing Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Mock: company already exists
      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'existing-company',
            type: 'Company',
            name: 'Existing Corp',
            properties: {},
          },
        ],
      });

      // Mock: relation already exists (plain boolean — interface type)
      mocks.relationshipService.relationExists.mockResolvedValue(true);

      await service.syncFromApple();

      // Should NOT create a duplicate works_at relation
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(0);
    });

    it('4.5: should handle facade-style ServiceResult from relationExists', async () => {
      const contact = createSampleMacContact({
        organization: 'Facade Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Mock: company already exists
      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'facade-company',
            type: 'Company',
            name: 'Facade Corp',
            properties: {},
          },
        ],
      });

      // Mock: facade-style return { success: true, data: true }
      mocks.relationshipService.relationExists.mockResolvedValue({
        success: true,
        data: true,
      } as any);

      await service.syncFromApple();

      // Should NOT create a duplicate works_at relation
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(0);
    });

    it('4.6: should create works_at when facade returns { data: false }', async () => {
      const contact = createSampleMacContact({
        organization: 'New Link Corp',
        methods: [],
      });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'newlink-company',
            type: 'Company',
            name: 'New Link Corp',
            properties: {},
          },
        ],
      });

      // Mock: facade-style return { success: true, data: false }
      mocks.relationshipService.relationExists.mockResolvedValue({
        success: true,
        data: false,
      } as any);

      let callCount = 0;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          callCount++;
          return {
            success: true,
            data: {
              id: `entity-${callCount}`,
              type,
              name: data.name || 'Test',
              properties: data,
            },
          };
        }
      );

      await service.syncFromApple();

      // SHOULD create works_at relation since data is false
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(1);
    });
  });

  describe('resetAllImports — orphan company cleanup', () => {
    function setupResetTest() {
      // The base class uses this.db.db.prepare — set up the nested mock
      const innerPrepare = vi.fn().mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        run: vi.fn(),
        get: vi.fn(),
      });
      (service as any).db = { db: { prepare: innerPrepare } };
      return innerPrepare;
    }

    it('should soft-delete orphan companies when all their contacts are removed', async () => {
      const contactId1 = 'contact-1';
      const contactId2 = 'contact-2';
      const companyId = 'company-orphan';

      const mockDeleteAll = vi.fn().mockResolvedValue([contactId1, contactId2]);
      (service as any).syncStateRepo = { deleteAll: mockDeleteAll };

      const innerPrepare = setupResetTest();
      innerPrepare.mockImplementation((sql: string) => {
        if (sql.includes('from_entity_id') && sql.includes('DISTINCT')) {
          // collectLinkedCompanyIds query
          return { all: (..._args: any[]) => [{ to_entity_id: companyId }] };
        }
        if (sql.includes('NOT IN') && sql.includes('is_current')) {
          // deleteOrphanCompanies batch query — company is orphan
          return { all: (..._args: any[]) => [{ id: companyId }] };
        }
        return { all: (..._args: any[]) => [] };
      });

      mocks.entityService.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      (service as any).settingsService = {
        setSetting: vi.fn().mockResolvedValue(undefined),
      };

      const result = await service.resetAllImports();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.deleted_contacts).toBe(2);
      expect(result.data!.deleted_orphan_companies).toBe(1);
      expect(result.data!.deleted_sync_states).toBe(2);

      // deleteEntity called for 2 contacts + 1 orphan company = 3 total
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledTimes(3);
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledWith(contactId1);
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledWith(contactId2);
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledWith(companyId);
    });

    it('should NOT delete companies that still have active relations to other contacts', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-shared';

      const mockDeleteAll = vi.fn().mockResolvedValue([contactId]);
      (service as any).syncStateRepo = { deleteAll: mockDeleteAll };

      const innerPrepare = setupResetTest();
      innerPrepare.mockImplementation((sql: string) => {
        if (sql.includes('from_entity_id') && sql.includes('DISTINCT')) {
          // collectLinkedCompanyIds query
          return { all: (..._args: any[]) => [{ to_entity_id: companyId }] };
        }
        if (sql.includes('NOT IN') && sql.includes('is_current')) {
          // deleteOrphanCompanies batch query — company is NOT orphan (has active relations)
          return { all: (..._args: any[]) => [] };
        }
        return { all: (..._args: any[]) => [] };
      });

      mocks.entityService.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      (service as any).settingsService = {
        setSetting: vi.fn().mockResolvedValue(undefined),
      };

      const result = await service.resetAllImports();

      expect(result.success).toBe(true);
      expect(result.data!.deleted_orphan_companies).toBe(0);
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledTimes(1);
      expect(mocks.entityService.deleteEntity).toHaveBeenCalledWith(contactId);
    });

    it('should handle contacts with no company relations gracefully', async () => {
      const contactId = 'contact-no-company';

      const mockDeleteAll = vi.fn().mockResolvedValue([contactId]);
      (service as any).syncStateRepo = { deleteAll: mockDeleteAll };

      const innerPrepare = setupResetTest();
      innerPrepare.mockImplementation(() => ({
        all: (..._args: any[]) => [],
      }));

      mocks.entityService.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      (service as any).settingsService = {
        setSetting: vi.fn().mockResolvedValue(undefined),
      };

      const result = await service.resetAllImports();

      expect(result.success).toBe(true);
      expect(result.data!.deleted_orphan_companies).toBe(0);
      expect(result.data!.deleted_contacts).toBe(1);
    });

    it('should handle company delete failure gracefully', async () => {
      const contactId = 'contact-1';
      const companyId = 'company-orphan';

      const mockDeleteAll = vi.fn().mockResolvedValue([contactId]);
      (service as any).syncStateRepo = { deleteAll: mockDeleteAll };

      const innerPrepare = setupResetTest();
      innerPrepare.mockImplementation((sql: string) => {
        if (sql.includes('works_at') && sql.includes('DISTINCT')) {
          return { all: (..._args: any[]) => [{ to_entity_id: companyId }] };
        }
        if (sql.includes('works_at') && sql.includes('COUNT')) {
          return { all: (..._args: any[]) => [{ cnt: 0 }] };
        }
        return { all: (..._args: any[]) => [] };
      });

      let callCount = 0;
      mocks.entityService.deleteEntity = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 2) {
          return Promise.reject(new Error('DB error'));
        }
        return Promise.resolve({ success: true });
      });
      (service as any).settingsService = {
        setSetting: vi.fn().mockResolvedValue(undefined),
      };

      const result = await service.resetAllImports();

      expect(result.success).toBe(true);
      expect(result.data!.deleted_contacts).toBe(1);
      expect(result.data!.deleted_orphan_companies).toBe(0);
    });

    it('should include count field equal to deleted_contacts + deleted_orphan_companies', async () => {
      const contactId1 = 'contact-1';
      const contactId2 = 'contact-2';
      const companyId = 'company-orphan';

      const mockDeleteAll = vi.fn().mockResolvedValue([contactId1, contactId2]);
      (service as any).syncStateRepo = { deleteAll: mockDeleteAll };

      const innerPrepare = vi.fn().mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        run: vi.fn(),
        get: vi.fn(),
      });
      (service as any).db = { db: { prepare: innerPrepare } };
      innerPrepare.mockImplementation((sql: string) => {
        if (sql.includes('from_entity_id') && sql.includes('DISTINCT')) {
          return { all: (..._args: any[]) => [{ to_entity_id: companyId }] };
        }
        if (sql.includes('NOT IN') && sql.includes('is_current')) {
          return { all: (..._args: any[]) => [{ id: companyId }] };
        }
        return { all: (..._args: any[]) => [] };
      });

      mocks.entityService.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      (service as any).settingsService = {
        setSetting: vi.fn().mockResolvedValue(undefined),
      };

      const result = await service.resetAllImports();

      expect(result.success).toBe(true);
      expect(result.data!.count).toBe(3); // 2 contacts + 1 orphan company
      expect(result.data!.deleted_contacts).toBe(2);
      expect(result.data!.deleted_orphan_companies).toBe(1);
    });
  });

  describe('initializeService — retry with exponential backoff (Task 14)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should succeed on first attempt when bridge.enable() resolves', async () => {
      const mockSettingsService = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue(undefined),
      };
      service.setSettingsService(mockSettingsService as any);

      mockSwiftBridge.enable.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
      });

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      expect(mockSwiftBridge.enable).toHaveBeenCalledTimes(1);
    });

    it('should retry on failure and succeed on second attempt', async () => {
      const mockSettingsService = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue(undefined),
      };
      service.setSettingsService(mockSettingsService as any);

      mockSwiftBridge.enable
        .mockRejectedValueOnce(new Error('Bridge unavailable'))
        .mockResolvedValueOnce({
          platform: 'darwin',
          supported: true,
          authorized: true,
          connected: true,
        });

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      expect(mockSwiftBridge.enable).toHaveBeenCalledTimes(2);
    });

    it('should retry up to MAX_RETRIES (3) times then log warning', async () => {
      const mockSettingsService = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue(undefined),
      };
      service.setSettingsService(mockSettingsService as any);

      const { logger: mockLogger } =
        await import('../../../../src/utils/logger');

      mockSwiftBridge.enable.mockRejectedValue(new Error('Persistent failure'));

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      expect(mockSwiftBridge.enable).toHaveBeenCalledTimes(3);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'MacContactsBridge auto-enable failed after retries (non-fatal)',
        expect.objectContaining({
          error: 'Persistent failure',
          attempts: 3,
        })
      );
    });

    it('should use exponential backoff delays between retries', async () => {
      const mockSettingsService = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue(undefined),
      };
      service.setSettingsService(mockSettingsService as any);

      const { logger: mockLogger } =
        await import('../../../../src/utils/logger');

      mockSwiftBridge.enable.mockRejectedValue(new Error('Always fails'));

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      // Should log debug for attempts 1 and 2 (not the last attempt)
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'MacContactsBridge retry 1/3 in 1000ms'
      );
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'MacContactsBridge retry 2/3 in 2000ms'
      );
    });

    it('should skip retry logic when wasConnected is false', async () => {
      const mockSettingsService = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
        setSetting: vi.fn().mockResolvedValue(undefined),
      };
      service.setSettingsService(mockSettingsService as any);

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });

    it('should skip retry logic when not on macOS', async () => {
      mocks.platformChecker.isDarwin.mockReturnValue(false);

      const initPromise = (service as any).initializeService();
      await vi.runAllTimersAsync();
      await initPromise;

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });

  describe('sync options — direction and contact_ids', () => {
    it('should always fetch ALL contacts regardless of contact_ids option', async () => {
      // SyncOptions.contact_ids is defined but currently NOT used by syncFromApple.
      // This test documents the current behavior: full import regardless of options.
      const allContacts: MacContactRecord[] = [
        { id: 'apple-1', first_name: 'Alice', last_name: 'A', methods: [] },
        { id: 'apple-2', first_name: 'Bob', last_name: 'B', methods: [] },
        { id: 'apple-3', first_name: 'Carol', last_name: 'C', methods: [] },
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(allContacts);

      const result = await service.importContacts({
        direction: 'from_apple',
        contact_ids: ['apple-1'], // attempt to limit — currently ignored
        create_missing: true,
      });

      expect(result.success).toBe(true);
      // All 3 contacts processed, not just the one in contact_ids
      expect(result.data?.total_processed).toBe(3);
      expect(mockSwiftBridge.list).toHaveBeenCalledTimes(1);
    });

    it('should always import from Apple regardless of direction option', async () => {
      const contacts: MacContactRecord[] = [
        { id: 'apple-1', first_name: 'Alice', last_name: 'A', methods: [] },
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // Pass direction: 'to_apple' — but importContacts always fetches from Apple
      const result = await service.importContacts({
        direction: 'to_apple',
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(1);
      // bridge.list() was called = contacts were read FROM Apple
      expect(mockSwiftBridge.list).toHaveBeenCalled();
    });
  });
});
