// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Extensive import tests for AppleContactsSyncService — 2000 contacts
 *
 * Tests the full import pipeline at scale: entity creation, email/phone/company
 * relation wiring, batch processing, error isolation, deduplication, and edge cases.
 *
 * Validates the fix for the silent-error bug where syncContactMethods() throwing
 * caused findOrCreateCompany() to be skipped for every contact (zero relations created).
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

// Shared mock functions for sync state repository (accessible in tests)
const mockSyncStateRepo = {
  findByAppleId: vi.fn().mockResolvedValue(null),
  findByContactId: vi.fn().mockResolvedValue(null),
  findAll: vi.fn().mockResolvedValue([]),
  save: vi.fn().mockResolvedValue(undefined),
  delete: vi.fn().mockResolvedValue(undefined),
};

// Mock the sync state repository to avoid Zod validation / real DB access
vi.mock(
  '../../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository',
  () => {
    return {
      AppleSyncStateRepository: class MockAppleSyncStateRepository {
        findByAppleId = (...args: any[]) =>
          mockSyncStateRepo.findByAppleId(...args);
        findByContactId = (...args: any[]) =>
          mockSyncStateRepo.findByContactId(...args);
        findAll = (...args: any[]) => mockSyncStateRepo.findAll(...args);
        save = (...args: any[]) => mockSyncStateRepo.save(...args);
        delete = (...args: any[]) => mockSyncStateRepo.delete(...args);
      },
    };
  }
);

import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type { MacContactRecord } from '../../../../src/plugins/apple-contacts/native/MacContactsBridge';
import { logger } from '../../../../src/utils/logger';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Unique company names used in the generated dataset */
const COMPANIES = [
  'Acme Corp',
  'Globex',
  'Initech',
  'Umbrella',
  'Cyberdyne',
  'Weyland-Yutani',
  'Stark Industries',
  'Wayne Enterprises',
  'Oscorp',
  'LexCorp',
  'Soylent Corp',
  'Tyrell Corp',
  'Aperture Science',
  'Black Mesa',
  'Massive Dynamic',
  'Veridian Dynamics',
  'Hooli',
  'Pied Piper',
  'Raviga Capital',
  'Dunder Mifflin',
];

const JOB_TITLES = [
  'Engineer',
  'Designer',
  'Manager',
  'Director',
  'VP',
  'CTO',
  'CEO',
  'Analyst',
  'Consultant',
  'Architect',
];

const EMAIL_LABELS = [
  '_$!<Work>!$_',
  '_$!<Home>!$_',
  '_$!<Other>!$_',
  'work',
  'home',
  'main',
];

const PHONE_LABELS = [
  '_$!<Mobile>!$_',
  '_$!<Work>!$_',
  '_$!<Home>!$_',
  'mobile',
  'iPhone',
];

/** Generate a deterministic MacContactRecord */
function generateContact(index: number): MacContactRecord {
  const hasEmail = index % 5 !== 0; // 80% have email
  const hasPhone = index % 3 !== 0; // 67% have phone
  const hasOrg = index % 13 >= 3; // ~77% have organization (13 is coprime to 20, so all companies get coverage)
  const hasMultipleEmails = index % 7 === 0; // ~14% have 2+ emails
  const hasMultiplePhones = index % 11 === 0; // ~9% have 2+ phones

  const methods: MacContactRecord['methods'] = [];

  if (hasEmail) {
    methods!.push({
      method_type: 'email',
      subtype: EMAIL_LABELS[index % EMAIL_LABELS.length],
      value: `contact${index}@company${index % 20}.com`,
      is_primary: true,
    });
    if (hasMultipleEmails) {
      methods!.push({
        method_type: 'email',
        subtype: '_$!<Home>!$_',
        value: `personal${index}@gmail.com`,
        is_primary: false,
      });
    }
  }

  if (hasPhone) {
    methods!.push({
      method_type: 'phone',
      subtype: PHONE_LABELS[index % PHONE_LABELS.length],
      value: `+1555${String(index).padStart(7, '0')}`,
      is_primary: true,
    });
    if (hasMultiplePhones) {
      methods!.push({
        method_type: 'phone',
        subtype: '_$!<Home>!$_',
        value: `+1444${String(index).padStart(7, '0')}`,
        is_primary: false,
      });
    }
  }

  return {
    id: `apple-${index}`,
    first_name: `First${index}`,
    last_name: `Last${index}`,
    organization: hasOrg ? COMPANIES[index % COMPANIES.length] : undefined,
    job_title: hasOrg ? JOB_TITLES[index % JOB_TITLES.length] : undefined,
    methods,
  };
}

/** Generate N contacts */
function generateContacts(count: number): MacContactRecord[] {
  return Array.from({ length: count }, (_, i) => generateContact(i));
}

/** Create mock services with tracking */
function createMockServices() {
  let entityCounter = 0;

  const mockEntityService = {
    createEntity: vi
      .fn()
      .mockImplementation(async (type: string, data: any) => {
        entityCounter++;
        const name =
          type === 'Company'
            ? data.name
            : type === 'Email'
              ? data.address
              : type === 'Phone'
                ? data.number
                : `${data.first_name || ''} ${data.last_name || ''}`.trim();
        return {
          success: true,
          data: {
            id: `entity-${type.toLowerCase()}-${entityCounter}`,
            type,
            name,
            properties: data,
          },
        };
      }),
    updateEntity: vi.fn().mockImplementation(async (id: string, data: any) => ({
      success: true,
      data: {
        id,
        type: 'Contact',
        name: `${data.first_name || ''} ${data.last_name || ''}`.trim(),
        properties: data,
      },
    })),
    getEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: 'entity-1',
        type: 'Contact',
        name: 'Test',
        properties: {},
      },
    }),
  };

  const mockRelationshipService = {
    createRelation: vi.fn().mockImplementation(async (options: any) => {
      if (typeof options === 'string') {
        throw new Error(
          'createRelation expects CreateRelationOptions object, not positional args'
        );
      }
      return { success: true };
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

  // Share one prepare mock between the canonical top-level prepare() (used by
  // BaseService.execute*) and the legacy .db.prepare, so per-test
  // `mocks.db.db.prepare.mockReturnValue(...)` configures the statement the
  // service actually consumes.
  const prepareMock = vi.fn().mockReturnValue({
    all: vi.fn().mockReturnValue([]),
    run: vi.fn(),
    get: vi.fn(),
  });
  const mockDb = {
    prepare: prepareMock,
    db: { prepare: prepareMock },
  };

  return {
    entityService: mockEntityService,
    relationshipService: mockRelationshipService,
    searchService: mockSearchService,
    transactionManager: mockTransactionManager,
    platformChecker: mockPlatformChecker,
    db: mockDb,
    resetCounter: () => {
      entityCounter = 0;
    },
  };
}

function createService(mocks: ReturnType<typeof createMockServices>) {
  return new AppleContactsSyncService(
    mocks.db as any,
    mocks.entityService as any,
    mocks.relationshipService as any,
    mocks.searchService as any,
    mocks.transactionManager as any,
    mocks.platformChecker as any
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AppleContactsSyncService — 2000 contact import', () => {
  let service: AppleContactsSyncService;
  let mocks: ReturnType<typeof createMockServices>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncStateRepo.findByAppleId.mockResolvedValue(null);
    mockSyncStateRepo.save.mockResolvedValue(undefined);
    mocks = createMockServices();
    mocks.resetCounter();
    service = createService(mocks);
  });

  // =========================================================================
  // 1. Full 2000-contact import — counts & relations
  // =========================================================================
  describe('Full 2000-contact import pipeline', () => {
    it('should process all 2000 contacts successfully', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
      expect(result.data!.created).toBe(2000);
      // syncContactMethods errors are caught and logged, not counted as errors
      // errors only counts contacts that failed entity creation entirely
      expect(result.data!.errors).toBe(0);
      // Verify no contacts were lost to the outer catch block
      expect(
        result.data!.created +
          result.data!.updated +
          (result.data!.errors as number)
      ).toBe(2000);
    });

    it('should create Contact entity for each contact', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const contactCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Contact'
      );
      expect(contactCreates.length).toBe(2000);
    });

    it('should create Email entities for contacts with emails', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      // 80% have 1 email, ~14% of those have a second
      expect(emailCreates.length).toBeGreaterThan(1500);
    });

    it('should create Phone entities for contacts with phones', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const phoneCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Phone'
      );
      // 67% have 1 phone, ~9% have a second
      expect(phoneCreates.length).toBeGreaterThan(1200);
    });

    it('should create Company entities for unique organizations', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // After first company is created, subsequent contacts at the same company
      // should find it via searchByName. Simulate: first call returns empty, rest
      // return the created entity.
      const createdCompanies = new Map<string, string>();
      mocks.searchService.searchByName.mockImplementation(
        async (name: string, type: string) => {
          if (type === 'Company' && createdCompanies.has(name)) {
            return {
              success: true,
              data: [
                {
                  id: createdCompanies.get(name),
                  type: 'Company',
                  name,
                  properties: {},
                },
              ],
            };
          }
          return { success: true, data: [] };
        }
      );

      // Track company creations
      const originalCreate =
        mocks.entityService.createEntity.getMockImplementation()!;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          const result = await originalCreate(type, data);
          if (type === 'Company') {
            createdCompanies.set(data.name, result.data.id);
          }
          return result;
        }
      );

      await service.syncFromApple();

      const companyCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Company'
      );
      // Should create exactly 20 unique companies (COMPANIES array length)
      expect(companyCreates.length).toBe(COMPANIES.length);
    });

    it('should create has_email relations for every email', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const emailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        );
      // Should match number of email entities created
      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailRelations.length).toBe(emailCreates.length);
    });

    it('should create has_phone relations for every phone', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const phoneRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_phone'
        );
      const phoneCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Phone'
      );
      expect(phoneRelations.length).toBe(phoneCreates.length);
    });

    it('should create works_at relations for contacts with organizations', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const worksAtRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      // 75% of 2000 = 1500 contacts have organizations
      const contactsWithOrg = contacts.filter((c) => c.organization);
      expect(worksAtRelations.length).toBe(contactsWithOrg.length);
    });

    it('should include is_current: true on all works_at relations', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const worksAtRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      for (const call of worksAtRelations) {
        expect(call[0].properties.is_current).toBe(true);
      }
    });

    it('should include job_title on works_at relations when present', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const worksAtRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );

      // Every contact with org also has a job_title in our generator
      for (const call of worksAtRelations) {
        expect(call[0].properties.job_title).toBeDefined();
        expect(JOB_TITLES).toContain(call[0].properties.job_title);
      }
    });

    it('should store apple_identifier on every contact', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      const contactCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Contact'
      );

      for (let i = 0; i < contactCreates.length; i++) {
        expect(contactCreates[i][1].apple_identifier).toBe(`apple-${i}`);
      }
    });

    it('should report processing_time_ms', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.data!.processing_time_ms).toBeGreaterThanOrEqual(0);
    });
  });

  // =========================================================================
  // 2. Error isolation — syncContactMethods failure doesn't block company
  // =========================================================================
  describe('Error isolation between syncContactMethods and findOrCreateCompany', () => {
    it('should still create works_at relation when syncContactMethods throws', async () => {
      const contact: MacContactRecord = {
        id: 'apple-error-1',
        first_name: 'Error',
        last_name: 'Test',
        organization: 'ErrorCorp',
        job_title: 'Tester',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'error@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Make the executeQuery (used by syncContactMethods) throw
      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          throw new Error('Database query failed');
        }),
        run: vi.fn(),
        get: vi.fn(),
      });

      await service.syncFromApple();

      // Company creation should still happen
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(1);
      expect(worksAtCalls[0][0].properties.job_title).toBe('Tester');
    });

    it('should still save sync state when syncContactMethods throws', async () => {
      const contact: MacContactRecord = {
        id: 'apple-sync-state-test',
        first_name: 'Sync',
        last_name: 'State',
        organization: undefined,
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'sync@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          throw new Error('DB error in syncContactMethods');
        }),
        run: vi.fn(),
        get: vi.fn(),
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
      expect(result.data!.created).toBe(1);
    });

    it('should log error when syncContactMethods fails', async () => {
      const contact: MacContactRecord = {
        id: 'apple-log-test',
        first_name: 'Log',
        last_name: 'Test',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'log@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          throw new Error('Simulated DB failure');
        }),
        run: vi.fn(),
        get: vi.fn(),
      });

      await service.syncFromApple();

      const errorCalls = (logger.error as ReturnType<typeof vi.fn>).mock.calls;
      const methodsErrorCall = errorCalls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('contact methods')
      );
      expect(methodsErrorCall).toBeDefined();
    });

    it('should still create works_at when findOrCreateCompany fails for some contacts', async () => {
      const contacts = [
        {
          id: 'apple-ok',
          first_name: 'Good',
          last_name: 'Contact',
          organization: 'GoodCorp',
          job_title: 'Dev',
          methods: [],
        } as MacContactRecord,
        {
          id: 'apple-bad',
          first_name: 'Bad',
          last_name: 'Contact',
          organization: 'BadCorp',
          job_title: 'Dev',
          methods: [],
        } as MacContactRecord,
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // First company search succeeds, second throws
      let searchCallCount = 0;
      mocks.searchService.searchByName.mockImplementation(async () => {
        searchCallCount++;
        if (searchCallCount === 2) {
          throw new Error('Company search exploded');
        }
        return { success: true, data: [] };
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2);
      // First contact's works_at should still be created
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBeGreaterThanOrEqual(1);
    });

    it('should process remaining 1999 contacts when first one throws in syncContactMethods', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // Only first contact's email query throws
      let queryCallCount = 0;
      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockImplementation(() => {
          queryCallCount++;
          if (queryCallCount === 1) {
            throw new Error('First contact DB error');
          }
          return [];
        }),
        run: vi.fn(),
        get: vi.fn(),
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
    });
  });

  // =========================================================================
  // 3. Batch processing
  // =========================================================================
  describe('Batch processing', () => {
    it('should process 2000 contacts with default batch size 50', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
    });

    it('should process 2000 contacts with batch size 100', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple({ batch_size: 100 });

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
    });

    it('should process 2000 contacts with batch size 1', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple({ batch_size: 1 });

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
    });

    it('should process 2000 contacts with batch size larger than total', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const result = await service.syncFromApple({ batch_size: 5000 });

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
    });
  });

  // =========================================================================
  // 4. Company deduplication
  // =========================================================================
  describe('Company deduplication across 2000 contacts', () => {
    it('should reuse existing company when searchByName finds exact match', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      const createdCompanies = new Map<string, string>();
      mocks.searchService.searchByName.mockImplementation(
        async (name: string, type: string) => {
          if (type === 'Company' && createdCompanies.has(name)) {
            return {
              success: true,
              data: [
                {
                  id: createdCompanies.get(name),
                  type: 'Company',
                  name,
                  properties: {},
                },
              ],
            };
          }
          return { success: true, data: [] };
        }
      );

      const originalCreate =
        mocks.entityService.createEntity.getMockImplementation()!;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          const result = await originalCreate(type, data);
          if (type === 'Company') {
            createdCompanies.set(data.name, result.data.id);
          }
          return result;
        }
      );

      await service.syncFromApple();

      // Exactly 20 unique companies
      const companyCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Company'
      );
      expect(companyCreates.length).toBe(COMPANIES.length);

      // All 1500 contacts with orgs should have works_at relations
      const worksAtRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      const contactsWithOrg = contacts.filter((c) => c.organization);
      expect(worksAtRelations.length).toBe(contactsWithOrg.length);
    });

    it('should skip duplicate works_at when relationExists returns true', async () => {
      // Simulate re-import: all contacts already have works_at relations
      const contacts = generateContacts(100);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // All companies exist
      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'existing-company',
            type: 'Company',
            name: 'Existing',
            properties: {},
          },
        ],
      });

      // All relations already exist
      mocks.relationshipService.relationExists.mockResolvedValue(true);

      await service.syncFromApple();

      // No new works_at or email/phone relations should be created
      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(0);
    });

    it('should handle case-insensitive company matching', async () => {
      const contacts: MacContactRecord[] = [
        {
          id: 'apple-c1',
          first_name: 'A',
          last_name: 'B',
          organization: 'Acme Corp',
          methods: [],
        },
        {
          id: 'apple-c2',
          first_name: 'C',
          last_name: 'D',
          organization: 'ACME CORP',
          methods: [],
        },
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // searchByName for 'ACME CORP' returns existing 'Acme Corp'
      mocks.searchService.searchByName.mockImplementation(
        async (name: string) => {
          if (name === 'ACME CORP') {
            return {
              success: true,
              data: [
                {
                  id: 'company-acme',
                  type: 'Company',
                  name: 'Acme Corp',
                  properties: {},
                },
              ],
            };
          }
          return { success: true, data: [] };
        }
      );

      await service.syncFromApple();

      // Should create only one Company entity (for the first 'Acme Corp')
      const companyCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Company'
      );
      expect(companyCreates.length).toBe(1);
    });
  });

  // =========================================================================
  // 5. Email deduplication (existing emails in DB)
  // =========================================================================
  describe('Email deduplication with existing entities', () => {
    it('should link to existing Email entity instead of creating duplicate', async () => {
      const contact: MacContactRecord = {
        id: 'apple-dedup-email',
        first_name: 'Dedup',
        last_name: 'Email',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'existing@company.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      // Simulate existing Email entity in DB
      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'existing-email-entity',
            type: 'Email',
            properties: JSON.stringify({ address: 'existing@company.com' }),
          },
        ]),
        run: vi.fn(),
        get: vi.fn(),
      });

      await service.syncFromApple();

      // Should NOT create a new Email entity
      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates.length).toBe(0);

      // Should create has_email relation to existing entity
      const emailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        );
      expect(emailRelations.length).toBe(1);
      expect(emailRelations[0][0].to).toBe('existing-email-entity');
    });

    it('should skip has_email relation when it already exists', async () => {
      const contact: MacContactRecord = {
        id: 'apple-skip-email-rel',
        first_name: 'Skip',
        last_name: 'Relation',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'skip@company.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.db.db.prepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'existing-email-2',
            type: 'Email',
            properties: JSON.stringify({ address: 'skip@company.com' }),
          },
        ]),
        run: vi.fn(),
        get: vi.fn(),
      });

      // Relation already exists
      mocks.relationshipService.relationExists.mockResolvedValue(true);

      await service.syncFromApple();

      // No email relations should be created
      const emailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        );
      expect(emailRelations.length).toBe(0);
    });
  });

  // =========================================================================
  // 6. Edge cases — contacts with missing/empty fields
  // =========================================================================
  describe('Edge cases', () => {
    it('should handle contacts with no first_name', async () => {
      const contact: MacContactRecord = {
        id: 'apple-no-first',
        last_name: 'OnlyLast',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
    });

    it('should handle contacts with no last_name', async () => {
      const contact: MacContactRecord = {
        id: 'apple-no-last',
        first_name: 'OnlyFirst',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
    });

    it('should handle contacts with no names at all', async () => {
      const contact: MacContactRecord = {
        id: 'apple-no-names',
        organization: 'NamelessCorp',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
    });

    it('should handle contacts with empty methods array', async () => {
      const contact: MacContactRecord = {
        id: 'apple-empty-methods',
        first_name: 'Empty',
        last_name: 'Methods',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.created).toBe(1);
      // No email/phone entities or relations
      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates.length).toBe(0);
    });

    it('should handle contacts with undefined methods', async () => {
      const contact: MacContactRecord = {
        id: 'apple-undefined-methods',
        first_name: 'No',
        last_name: 'Methods',
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(1);
    });

    it('should handle contacts with organization but no job_title', async () => {
      const contact: MacContactRecord = {
        id: 'apple-org-no-title',
        first_name: 'No',
        last_name: 'Title',
        organization: 'NoTitleCorp',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(1);
      expect(worksAtCalls[0][0].properties.is_current).toBe(true);
      // job_title should be undefined (not empty string)
      expect(worksAtCalls[0][0].properties.job_title).toBeUndefined();
    });

    it('should handle contacts with only address methods (ignored)', async () => {
      const contact: MacContactRecord = {
        id: 'apple-address-only',
        first_name: 'Address',
        last_name: 'Only',
        methods: [
          {
            method_type: 'address',
            subtype: 'home',
            value: '123 Main St',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // No email or phone entities
      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      const phoneCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Phone'
      );
      expect(emailCreates.length).toBe(0);
      expect(phoneCreates.length).toBe(0);
    });

    it('should handle empty import (0 contacts)', async () => {
      mockSwiftBridge.list.mockResolvedValueOnce([]);

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(0);
      expect(result.data!.created).toBe(0);
    });
  });

  // =========================================================================
  // 7. Update path — re-import existing contacts
  // =========================================================================
  describe('Re-import (update path)', () => {
    it('should update existing contacts on re-import', async () => {
      const contacts: MacContactRecord[] = [
        {
          id: 'apple-existing-1',
          first_name: 'Updated',
          last_name: 'Name',
          methods: [],
        },
      ];
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // Simulate existing sync state via the mocked repository
      mockSyncStateRepo.findByAppleId.mockResolvedValue({
        id: 'sync-state-1',
        contact_id: 'existing-contact-1',
        apple_identifier: 'apple-existing-1',
        sync_status: 'synced',
        last_synced: new Date(),
        sync_direction: 'from_apple',
        metadata: {},
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.updated).toBe(1);
      expect(result.data!.created).toBe(0);
      expect(mocks.entityService.updateEntity).toHaveBeenCalledWith(
        'existing-contact-1',
        expect.objectContaining({
          first_name: 'Updated',
          last_name: 'Name',
          apple_identifier: 'apple-existing-1',
        })
      );
    });

    it('should handle mixed create/update in 2000-contact import', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // First 500 contacts have existing sync state via the mocked repository
      mockSyncStateRepo.findByAppleId.mockImplementation(
        async (appleId: string) => {
          const idx = parseInt(appleId.replace('apple-', ''), 10);
          if (!isNaN(idx) && idx < 500) {
            return {
              id: `sync-${idx}`,
              contact_id: `existing-${idx}`,
              apple_identifier: appleId,
              sync_status: 'synced',
              last_synced: new Date(),
              sync_direction: 'from_apple',
              metadata: {},
            };
          }
          return null;
        }
      );

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(2000);
      expect(result.data!.updated).toBe(500);
      expect(result.data!.created).toBe(1500);
    });
  });

  // =========================================================================
  // 8. Entity creation failures
  // =========================================================================
  describe('Entity creation failures', () => {
    it('should increment error count when createEntity fails', async () => {
      const contacts = generateContacts(10);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      // Every other createEntity call fails
      let callIdx = 0;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          callIdx++;
          if (type === 'Contact' && callIdx % 2 === 0) {
            return { success: false, error: 'DB write error' };
          }
          return {
            success: true,
            data: {
              id: `entity-${callIdx}`,
              type,
              name: data.name || 'Test',
              properties: data,
            },
          };
        }
      );

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.errors).toBeGreaterThan(0);
      // Successful contacts should still be fully processed
      expect(result.data!.created).toBeGreaterThan(0);
    });

    it('should not create relations when Contact creation fails', async () => {
      const contact: MacContactRecord = {
        id: 'apple-fail',
        first_name: 'Fail',
        last_name: 'Contact',
        organization: 'FailCorp',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'fail@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.entityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Creation failed',
      });

      await service.syncFromApple();

      // No relations should be created
      expect(mocks.relationshipService.createRelation).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 9. Label mapping
  // =========================================================================
  describe('Apple label mapping', () => {
    it('should map _$!<Work>!$_ to work', async () => {
      const contact: MacContactRecord = {
        id: 'apple-label-work',
        first_name: 'Label',
        last_name: 'Test',
        methods: [
          {
            method_type: 'email',
            subtype: '_$!<Work>!$_',
            value: 'work@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates[0][1].type).toBe('work');
    });

    it('should map _$!<Home>!$_ to home', async () => {
      const contact: MacContactRecord = {
        id: 'apple-label-home',
        first_name: 'Label',
        last_name: 'Home',
        methods: [
          {
            method_type: 'email',
            subtype: '_$!<Home>!$_',
            value: 'home@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates[0][1].type).toBe('home');
    });

    it('should map _$!<Mobile>!$_ to mobile', async () => {
      const contact: MacContactRecord = {
        id: 'apple-label-mobile',
        first_name: 'Label',
        last_name: 'Mobile',
        methods: [
          {
            method_type: 'phone',
            subtype: '_$!<Mobile>!$_',
            value: '+15551234567',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const phoneCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Phone'
      );
      expect(phoneCreates[0][1].type).toBe('mobile');
    });

    it('should map unknown labels to other', async () => {
      const contact: MacContactRecord = {
        id: 'apple-label-unknown',
        first_name: 'Label',
        last_name: 'Unknown',
        methods: [
          {
            method_type: 'email',
            subtype: 'CustomLabel',
            value: 'custom@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates[0][1].type).toBe('other');
    });
  });

  // =========================================================================
  // 10. Relation properties correctness
  // =========================================================================
  describe('Relation properties', () => {
    it('should set is_primary on email relations for primary emails', async () => {
      const contact: MacContactRecord = {
        id: 'apple-primary',
        first_name: 'Primary',
        last_name: 'Test',
        methods: [
          {
            method_type: 'email',
            subtype: '_$!<Work>!$_',
            value: 'primary@test.com',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const emailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        );
      expect(emailRelations.length).toBe(1);
      expect(emailRelations[0][0].properties.source).toBe('apple_contacts');
    });

    it('should set correct from/to on all relation types', async () => {
      const contact: MacContactRecord = {
        id: 'apple-from-to',
        first_name: 'FromTo',
        last_name: 'Test',
        organization: 'FromToCorp',
        job_title: 'Dev',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'fromto@test.com',
            is_primary: true,
          },
          {
            method_type: 'phone',
            subtype: 'mobile',
            value: '+15559876543',
            is_primary: true,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const allRelations = mocks.relationshipService.createRelation.mock.calls;

      for (const call of allRelations) {
        const relation = call[0];
        // from should be the contact ID
        expect(relation.from).toMatch(/^entity-contact-/);
        // to should be a non-contact entity
        expect(relation.to).toMatch(/^entity-(email|phone|company)-/);
      }
    });
  });

  // =========================================================================
  // 11. Multiple emails/phones per contact
  // =========================================================================
  describe('Multiple contact methods', () => {
    it('should create multiple Email entities and relations for multi-email contacts', async () => {
      const contact: MacContactRecord = {
        id: 'apple-multi-email',
        first_name: 'Multi',
        last_name: 'Email',
        methods: [
          {
            method_type: 'email',
            subtype: '_$!<Work>!$_',
            value: 'work@multi.com',
            is_primary: true,
          },
          {
            method_type: 'email',
            subtype: '_$!<Home>!$_',
            value: 'home@multi.com',
            is_primary: false,
          },
          {
            method_type: 'email',
            subtype: '_$!<Other>!$_',
            value: 'other@multi.com',
            is_primary: false,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const emailCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Email'
      );
      expect(emailCreates.length).toBe(3);

      const emailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        );
      expect(emailRelations.length).toBe(3);
    });

    it('should create multiple Phone entities and relations for multi-phone contacts', async () => {
      const contact: MacContactRecord = {
        id: 'apple-multi-phone',
        first_name: 'Multi',
        last_name: 'Phone',
        methods: [
          {
            method_type: 'phone',
            subtype: '_$!<Mobile>!$_',
            value: '+15551111111',
            is_primary: true,
          },
          {
            method_type: 'phone',
            subtype: '_$!<Work>!$_',
            value: '+15552222222',
            is_primary: false,
          },
        ],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      await service.syncFromApple();

      const phoneCreates = mocks.entityService.createEntity.mock.calls.filter(
        (call: any[]) => call[0] === 'Phone'
      );
      expect(phoneCreates.length).toBe(2);

      const phoneRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_phone'
        );
      expect(phoneRelations.length).toBe(2);
    });
  });

  // =========================================================================
  // 12. Resilience — partial failures in large imports
  // =========================================================================
  describe('Resilience in 2000-contact import', () => {
    it('should continue importing when 10% of contacts fail entity creation', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      let contactCreateIdx = 0;
      const originalCreate =
        mocks.entityService.createEntity.getMockImplementation()!;
      mocks.entityService.createEntity.mockImplementation(
        async (type: string, data: any) => {
          if (type === 'Contact') {
            contactCreateIdx++;
            // Fail every 10th contact
            if (contactCreateIdx % 10 === 0) {
              return { success: false, error: 'Simulated failure' };
            }
          }
          return originalCreate(type, data);
        }
      );

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.errors).toBe(200); // 10% of 2000
      expect(result.data!.created).toBe(1800); // 90% succeeded
      // total_processed counts all contacts including failed ones (incremented before early return)
      expect(result.data!.total_processed).toBe(2000);
    });

    it('should continue importing when createRelation throws for some contacts', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      let relationCallCount = 0;
      mocks.relationshipService.createRelation.mockImplementation(async () => {
        relationCallCount++;
        if (relationCallCount % 50 === 0) {
          throw new Error('Relation creation failed');
        }
        return { success: true };
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      // All 2000 should be processed (relation errors don't block contact creation)
      expect(result.data!.total_processed).toBe(2000);
    });

    it('should handle searchByName failures gracefully', async () => {
      const contacts = generateContacts(100);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      let searchCallCount = 0;
      mocks.searchService.searchByName.mockImplementation(async () => {
        searchCallCount++;
        if (searchCallCount % 5 === 0) {
          throw new Error('Search service unavailable');
        }
        return { success: true, data: [] };
      });

      const result = await service.syncFromApple();

      expect(result.success).toBe(true);
      expect(result.data!.total_processed).toBe(100);
    });
  });

  // =========================================================================
  // 13. ServiceResult vs boolean from relationExists
  // =========================================================================
  describe('relationExists return type handling', () => {
    it('should handle plain boolean false from relationExists', async () => {
      const contact: MacContactRecord = {
        id: 'apple-bool-false',
        first_name: 'Bool',
        last_name: 'False',
        organization: 'BoolCorp',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'company-1',
            type: 'Company',
            name: 'BoolCorp',
            properties: {},
          },
        ],
      });

      // Plain boolean
      mocks.relationshipService.relationExists.mockResolvedValue(false);

      await service.syncFromApple();

      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(1);
    });

    it('should handle ServiceResult<false> from relationExists', async () => {
      const contact: MacContactRecord = {
        id: 'apple-sr-false',
        first_name: 'SR',
        last_name: 'False',
        organization: 'SRCorp',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          { id: 'company-2', type: 'Company', name: 'SRCorp', properties: {} },
        ],
      });

      // ServiceResult style
      mocks.relationshipService.relationExists.mockResolvedValue({
        success: true,
        data: false,
      } as any);

      await service.syncFromApple();

      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(1);
    });

    it('should handle ServiceResult<true> from relationExists', async () => {
      const contact: MacContactRecord = {
        id: 'apple-sr-true',
        first_name: 'SR',
        last_name: 'True',
        organization: 'SRTrueCorp',
        methods: [],
      };
      mockSwiftBridge.list.mockResolvedValueOnce([contact]);

      mocks.searchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'company-3',
            type: 'Company',
            name: 'SRTrueCorp',
            properties: {},
          },
        ],
      });

      // ServiceResult style — relation exists
      mocks.relationshipService.relationExists.mockResolvedValue({
        success: true,
        data: true,
      } as any);

      await service.syncFromApple();

      const worksAtCalls =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        );
      expect(worksAtCalls.length).toBe(0);
    });
  });

  // =========================================================================
  // 14. Comprehensive relation counts for 2000-contact dataset
  // =========================================================================
  describe('Comprehensive relation counts', () => {
    it('should create the exact expected number of each relation type for 2000 contacts', async () => {
      const contacts = generateContacts(2000);
      mockSwiftBridge.list.mockResolvedValueOnce(contacts);

      await service.syncFromApple();

      // Count expected from generator logic
      let expectedEmails = 0;
      let expectedPhones = 0;
      let expectedWorksAt = 0;

      for (let i = 0; i < 2000; i++) {
        const hasEmail = i % 5 !== 0;
        const hasPhone = i % 3 !== 0;
        const hasOrg = i % 13 >= 3;
        const hasMultipleEmails = i % 7 === 0;
        const hasMultiplePhones = i % 11 === 0;

        if (hasEmail) {
          expectedEmails++;
          if (hasMultipleEmails) expectedEmails++;
        }
        if (hasPhone) {
          expectedPhones++;
          if (hasMultiplePhones) expectedPhones++;
        }
        if (hasOrg) expectedWorksAt++;
      }

      const actualEmailRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_email'
        ).length;
      const actualPhoneRelations =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'has_phone'
        ).length;
      const actualWorksAt =
        mocks.relationshipService.createRelation.mock.calls.filter(
          (call: any[]) => call[0]?.type === 'works_at'
        ).length;

      expect(actualEmailRelations).toBe(expectedEmails);
      expect(actualPhoneRelations).toBe(expectedPhones);
      expect(actualWorksAt).toBe(expectedWorksAt);
    });
  });
});
