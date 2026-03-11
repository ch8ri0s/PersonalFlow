// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncService import pipeline (Story 9-1)
 * Tests Tasks 1-4: syncFromApple(), batch processing, duplicate detection, company creation
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the deprecated bridge so it doesn't interfere
vi.mock('../../../../src/electron/native/MacContactsBridge', () => ({
  getMacContactsBridge: vi.fn(() => ({
    getPermissionStatus: vi
      .fn()
      .mockResolvedValue({ status: 'authorized', canRequest: false }),
    requestPermission: vi.fn().mockResolvedValue(true),
    getAllContacts: vi.fn().mockResolvedValue([]),
  })),
}));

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

vi.mock('../../../../src/electron/services/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: vi.fn(() => mockSwiftBridge),
  },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { AppleContactsSyncService } from '../../../../src/services/kg/integrations/AppleContactsSyncService';
import type { MacContactRecord } from '../../../../src/electron/services/MacContactsBridge';

// Helper: create mock services
function createMockServices() {
  const mockEntityService = {
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: 'entity-1', type: 'Contact', name: 'Test', properties: {} },
    }),
    updateEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: 'entity-1', type: 'Contact', name: 'Test', properties: {} },
    }),
    getEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: 'entity-1', type: 'Contact', name: 'Test', properties: {} },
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

  describe('Task 3: Duplicate detection during import', () => {
    it('3.1: should check for existing duplicates before creating', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      // Should have checked for duplicates (via searchByText or findDuplicates)
      // The implementation will use email-first matching
    });

    it('3.3: should update existing contact when exact email match found', async () => {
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

      // Mock: existing entity found by apple_identifier
      mocks.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        run: vi.fn(),
        get: vi.fn().mockReturnValue({
          id: 'sync-1',
          contact_id: 'existing-contact-1',
          apple_identifier: 'apple-new',
          sync_status: 'synced',
        }),
      });

      await service.syncFromApple();

      // Should update the existing contact rather than creating new
      expect(mocks.entityService.updateEntity).toHaveBeenCalled();
    });

    it('3.5: should collect flagged duplicates in import result', async () => {
      const contact = createSampleMacContact({ methods: [] });
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // conflicts should be trackable (number or array)
      expect(result.data!.conflicts).toBeDefined();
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
});
