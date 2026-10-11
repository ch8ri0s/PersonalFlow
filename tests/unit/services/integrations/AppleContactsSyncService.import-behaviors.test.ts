// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Behavioral import tests for AppleContactsSyncService.
 *
 * Exercises the full import pipeline against MOCKED repositories/services and
 * asserts on the transformations the service performs — entity creation,
 * email/phone/company relation wiring, Apple-label mapping, batch chunking,
 * error isolation, deduplication, and the update path.
 *
 * NOTE: repositories are mocked, so fixtures are kept small (~25). Batch
 * chunking is proven with a single case that crosses the real default batch
 * size (50) — larger fixtures prove nothing extra and only slow the suite.
 */
import {
  grantedMacContactsConsent,
  makeMacContactsSettingsFake,
} from '../../../helpers/consent-stub';
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
// Fixture generation
// ---------------------------------------------------------------------------

/** Small fixture size — mocked repos make larger datasets pointless. */
const FIXTURE_SIZE = 25;
/** Real default batch size in AppleContactsImportSync.syncFromApple. */
const DEFAULT_BATCH_SIZE = 50;

const COMPANIES = [
  'Acme Corp',
  'Globex',
  'Initech',
  'Umbrella',
  'Cyberdyne',
  'Stark Industries',
  'Wayne Enterprises',
  'Oscorp',
];

const JOB_TITLES = ['Engineer', 'Designer', 'Manager', 'Director', 'VP'];

const EMAIL_LABELS = ['_$!<Work>!$_', '_$!<Home>!$_', 'work', 'home'];
const PHONE_LABELS = ['_$!<Mobile>!$_', '_$!<Work>!$_', 'mobile', 'iPhone'];

interface GeneratorFlags {
  hasEmail: boolean;
  hasPhone: boolean;
  hasOrg: boolean;
  hasSecondEmail: boolean;
  hasSecondPhone: boolean;
}

/** Deterministic per-index flags — shared by the generator and expectations. */
function flagsFor(index: number): GeneratorFlags {
  return {
    hasEmail: index % 5 !== 0, // 80%
    hasPhone: index % 3 !== 0, // 67%
    hasOrg: index % 4 !== 0, // 75%
    hasSecondEmail: index % 7 === 0, // ~14%
    hasSecondPhone: index % 11 === 0, // ~9%
  };
}

/** Generate a deterministic MacContactRecord */
function generateContact(index: number): MacContactRecord {
  const f = flagsFor(index);
  const methods: NonNullable<MacContactRecord['methods']> = [];

  if (f.hasEmail) {
    methods.push({
      method_type: 'email',
      subtype: EMAIL_LABELS[index % EMAIL_LABELS.length],
      value: `contact${index}@company${index % COMPANIES.length}.com`,
      is_primary: true,
    });
    if (f.hasSecondEmail) {
      methods.push({
        method_type: 'email',
        subtype: '_$!<Home>!$_',
        value: `personal${index}@gmail.com`,
        is_primary: false,
      });
    }
  }

  if (f.hasPhone) {
    methods.push({
      method_type: 'phone',
      subtype: PHONE_LABELS[index % PHONE_LABELS.length],
      value: `+1555${String(index).padStart(7, '0')}`,
      is_primary: true,
    });
    if (f.hasSecondPhone) {
      methods.push({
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
    organization: f.hasOrg ? COMPANIES[index % COMPANIES.length] : undefined,
    job_title: f.hasOrg ? JOB_TITLES[index % JOB_TITLES.length] : undefined,
    methods,
  };
}

function generateContacts(count: number): MacContactRecord[] {
  return Array.from({ length: count }, (_, i) => generateContact(i));
}

/** Expected relation/entity counts derived from the same generator flags. */
function expectedCounts(count: number) {
  let emails = 0;
  let phones = 0;
  let worksAt = 0;
  for (let i = 0; i < count; i++) {
    const f = flagsFor(i);
    if (f.hasEmail) {
      emails++;
      if (f.hasSecondEmail) emails++;
    }
    if (f.hasPhone) {
      phones++;
      if (f.hasSecondPhone) phones++;
    }
    if (f.hasOrg) worksAt++;
  }
  return { emails, phones, worksAt };
}

// ---------------------------------------------------------------------------
// Mock services
// ---------------------------------------------------------------------------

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
      data: { id: 'entity-1', type: 'Contact', name: 'Test', properties: {} },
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
  const mockDb = { prepare: prepareMock, db: { prepare: prepareMock } };

  return {
    entityService: mockEntityService,
    relationshipService: mockRelationshipService,
    searchService: mockSearchService,
    transactionManager: mockTransactionManager,
    platformChecker: mockPlatformChecker,
    db: mockDb,
  };
}

type Mocks = ReturnType<typeof createMockServices>;

function createService(mocks: Mocks) {
  const service = new AppleContactsSyncService(
    mocks.db as any,
    mocks.entityService as any,
    mocks.relationshipService as any,
    mocks.searchService as any,
    mocks.transactionManager as any,
    mocks.platformChecker as any,
    grantedMacContactsConsent
  );
  // Story 62.4: syncFromApple is consent-gated. These tests exercise the
  // IMPORT mechanics, so consent is granted and the settings fake switches on
  // the key -- an absent settings port would be CONSENT_UNAVAILABLE, not
  // "unsealed, therefore allowed".
  service.setSettingsService(makeMacContactsSettingsFake() as any);
  return service;
}

/**
 * Run one import against a fresh set of mocks. `configure` runs before the
 * import so tests can wire up DB rows, search results, or failing entities.
 */
async function runImport(
  contacts: MacContactRecord[],
  opts: { options?: any; configure?: (mocks: Mocks) => void } = {}
) {
  const mocks = createMockServices();
  opts.configure?.(mocks);
  const service = createService(mocks);
  mockSwiftBridge.list.mockResolvedValueOnce(contacts);
  const result = await service.syncFromApple(opts.options);
  return { result, mocks };
}

// Filter helpers over mock.calls
const entityCreatesOfType = (mocks: Mocks, type: string) =>
  mocks.entityService.createEntity.mock.calls.filter(
    (call: any[]) => call[0] === type
  );
const relationsOfType = (mocks: Mocks, type: string) =>
  mocks.relationshipService.createRelation.mock.calls.filter(
    (call: any[]) => call[0]?.type === type
  );

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AppleContactsSyncService — import behaviors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncStateRepo.findByAppleId.mockResolvedValue(null);
    mockSyncStateRepo.save.mockResolvedValue(undefined);
  });

  // 1. Totals & summary reporting -------------------------------------------
  it('reports consistent created/updated/errors totals and a Contact per contact', async () => {
    const contacts = generateContacts(FIXTURE_SIZE);
    const { result, mocks } = await runImport(contacts);

    expect(result.success).toBe(true);
    expect(result.data!.total_processed).toBe(FIXTURE_SIZE);
    expect(result.data!.created).toBe(FIXTURE_SIZE);
    expect(result.data!.updated).toBe(0);
    expect(result.data!.errors).toBe(0);
    expect(
      result.data!.created +
        result.data!.updated +
        (result.data!.errors as number)
    ).toBe(FIXTURE_SIZE);
    expect(result.data!.processing_time_ms).toBeGreaterThanOrEqual(0);
    expect(entityCreatesOfType(mocks, 'Contact')).toHaveLength(FIXTURE_SIZE);
  });

  // 2. Entity + relation counts track the source data -----------------------
  it('creates Email/Phone entities and has_email/has_phone/works_at relations matching the dataset', async () => {
    const contacts = generateContacts(FIXTURE_SIZE);
    const expected = expectedCounts(FIXTURE_SIZE);
    const { mocks } = await runImport(contacts);

    // One Email/Phone entity per method, one relation per created entity.
    expect(entityCreatesOfType(mocks, 'Email')).toHaveLength(expected.emails);
    expect(entityCreatesOfType(mocks, 'Phone')).toHaveLength(expected.phones);
    expect(relationsOfType(mocks, 'has_email')).toHaveLength(expected.emails);
    expect(relationsOfType(mocks, 'has_phone')).toHaveLength(expected.phones);

    // One works_at per contact carrying an organization.
    const contactsWithOrg = contacts.filter((c) => c.organization).length;
    expect(relationsOfType(mocks, 'works_at')).toHaveLength(contactsWithOrg);
    expect(relationsOfType(mocks, 'works_at')).toHaveLength(expected.worksAt);
  });

  // 3. Field mapping + relation endpoints + multiple methods ----------------
  it('maps a rich contact: apple_identifier, label→type, multi-method, works_at props, relation endpoints', async () => {
    const contact: MacContactRecord = {
      id: 'apple-rich',
      first_name: 'Rich',
      last_name: 'Contact',
      organization: 'RichCorp',
      job_title: 'Engineer',
      methods: [
        {
          method_type: 'email',
          subtype: '_$!<Work>!$_',
          value: 'work@rich.com',
          is_primary: true,
        },
        {
          method_type: 'email',
          subtype: '_$!<Home>!$_',
          value: 'home@rich.com',
          is_primary: false,
        },
        {
          method_type: 'email',
          subtype: 'CustomLabel',
          value: 'custom@rich.com',
          is_primary: false,
        },
        {
          method_type: 'phone',
          subtype: '_$!<Mobile>!$_',
          value: '+15559990000',
          is_primary: true,
        },
      ],
    };
    const { mocks } = await runImport([contact]);

    // apple_identifier stored on the Contact entity
    const contactCreate = entityCreatesOfType(mocks, 'Contact')[0];
    expect(contactCreate[1].apple_identifier).toBe('apple-rich');

    // Email entities: label → type mapping, address + source
    const emailCreates = entityCreatesOfType(mocks, 'Email');
    expect(emailCreates).toHaveLength(3);
    expect(emailCreates.map((c: any[]) => c[1].type).sort()).toEqual([
      'home',
      'other',
      'work',
    ]);
    expect(emailCreates[0][1].address).toBe('work@rich.com');
    expect(emailCreates[0][1].source).toBe('apple_contacts');

    // Phone entity: mobile mapping
    const phoneCreates = entityCreatesOfType(mocks, 'Phone');
    expect(phoneCreates).toHaveLength(1);
    expect(phoneCreates[0][1].type).toBe('mobile');

    // Relation counts + endpoint shapes
    expect(relationsOfType(mocks, 'has_email')).toHaveLength(3);
    expect(relationsOfType(mocks, 'has_phone')).toHaveLength(1);
    const worksAt = relationsOfType(mocks, 'works_at');
    expect(worksAt).toHaveLength(1);
    expect(worksAt[0][0].properties.is_current).toBe(true);
    expect(worksAt[0][0].properties.job_title).toBe('Engineer');

    for (const call of mocks.relationshipService.createRelation.mock.calls) {
      expect(call[0].from).toMatch(/^entity-contact-/);
      expect(call[0].to).toMatch(/^entity-(email|phone|company)-/);
    }
    expect(relationsOfType(mocks, 'has_email')[0][0].properties.source).toBe(
      'apple_contacts'
    );
  });

  // 4. Batch chunking crosses the real batch boundary -----------------------
  it('processes a dataset that crosses the default batch boundary (batchSize + 1)', async () => {
    const contacts = generateContacts(DEFAULT_BATCH_SIZE + 1); // 51 → chunks [50, 1]
    const { result, mocks } = await runImport(contacts);

    expect(result.success).toBe(true);
    expect(result.data!.total_processed).toBe(DEFAULT_BATCH_SIZE + 1);
    expect(result.data!.created).toBe(DEFAULT_BATCH_SIZE + 1);
    expect(entityCreatesOfType(mocks, 'Contact')).toHaveLength(
      DEFAULT_BATCH_SIZE + 1
    );
  });

  // 5. Company deduplication (case-insensitive reuse) -----------------------
  it('reuses an existing Company via case-insensitive searchByName instead of duplicating', async () => {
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
    const { mocks } = await runImport(contacts, {
      configure: (m) => {
        m.searchService.searchByName.mockImplementation(async (name: string) =>
          name === 'ACME CORP'
            ? {
                success: true,
                data: [
                  {
                    id: 'company-acme',
                    type: 'Company',
                    name: 'Acme Corp',
                    properties: {},
                  },
                ],
              }
            : { success: true, data: [] }
        );
      },
    });

    // Only the first 'Acme Corp' creates a Company; the second reuses it.
    expect(entityCreatesOfType(mocks, 'Company')).toHaveLength(1);
    expect(relationsOfType(mocks, 'works_at')).toHaveLength(2);
  });

  // 6. works_at skip + relationExists return-type shapes --------------------
  it('creates works_at for boolean/ServiceResult false and skips for true', async () => {
    const contact: MacContactRecord = {
      id: 'apple-rel-exists',
      first_name: 'Rel',
      last_name: 'Exists',
      organization: 'RelCorp',
      methods: [],
    };
    const cases: Array<{ value: any; expected: number }> = [
      { value: false, expected: 1 },
      { value: { success: true, data: false }, expected: 1 },
      { value: { success: true, data: true }, expected: 0 },
      { value: true, expected: 0 },
    ];

    for (const { value, expected } of cases) {
      const { mocks } = await runImport([contact], {
        configure: (m) =>
          m.relationshipService.relationExists.mockResolvedValue(value),
      });
      expect(relationsOfType(mocks, 'works_at')).toHaveLength(expected);
    }
  });

  // 7. Email deduplication against an existing Email entity ------------------
  it('links to an existing Email entity and skips the relation when already linked', async () => {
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
    const existingEmailRow = () => ({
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

    // relationExists false → link to the existing entity, do not create a new one.
    const linked = await runImport([contact], {
      configure: (m) => m.db.db.prepare.mockReturnValue(existingEmailRow()),
    });
    expect(entityCreatesOfType(linked.mocks, 'Email')).toHaveLength(0);
    const linkRelations = relationsOfType(linked.mocks, 'has_email');
    expect(linkRelations).toHaveLength(1);
    expect(linkRelations[0][0].to).toBe('existing-email-entity');

    // relationExists true → skip the relation entirely.
    const skipped = await runImport([contact], {
      configure: (m) => {
        m.db.db.prepare.mockReturnValue(existingEmailRow());
        m.relationshipService.relationExists.mockResolvedValue(true);
      },
    });
    expect(relationsOfType(skipped.mocks, 'has_email')).toHaveLength(0);
  });

  // 8. Error isolation — a failing syncContactMethods must not abort ---------
  it('isolates a syncContactMethods failure: company link + sync state still created, error logged', async () => {
    const contacts: MacContactRecord[] = [
      {
        id: 'apple-err',
        first_name: 'Err',
        last_name: 'One',
        organization: 'ErrCorp',
        job_title: 'Tester',
        methods: [
          {
            method_type: 'email',
            subtype: 'work',
            value: 'err@test.com',
            is_primary: true,
          },
        ],
      },
      {
        id: 'apple-ok',
        first_name: 'Ok',
        last_name: 'Two',
        organization: 'OkCorp',
        methods: [],
      },
    ];
    const { result, mocks } = await runImport(contacts, {
      configure: (m) =>
        m.db.db.prepare.mockReturnValue({
          all: vi.fn().mockImplementation(() => {
            throw new Error('Database query failed');
          }),
          run: vi.fn(),
          get: vi.fn(),
        }),
    });

    // Both contacts processed and created despite the method-sync error.
    expect(result.success).toBe(true);
    expect(result.data!.total_processed).toBe(2);
    expect(result.data!.created).toBe(2);

    // Company relation still created for the failing contact.
    const worksAt = relationsOfType(mocks, 'works_at');
    expect(worksAt).toHaveLength(2);
    expect(
      worksAt.some((c: any[]) => c[0].properties.job_title === 'Tester')
    ).toBe(true);

    // Sync state persisted and the failure was logged.
    expect(mockSyncStateRepo.save).toHaveBeenCalled();
    const errorCalls = (logger.error as ReturnType<typeof vi.fn>).mock.calls;
    expect(
      errorCalls.some(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('contact methods')
      )
    ).toBe(true);
  });

  // 9. Entity creation failure — count errors, wire no relations ------------
  it('increments errors and creates no relations when Contact creation fails', async () => {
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
    const { result, mocks } = await runImport([contact], {
      configure: (m) =>
        m.entityService.createEntity.mockResolvedValue({
          success: false,
          error: 'Creation failed',
        }),
    });

    expect(result.success).toBe(true);
    expect(result.data!.errors).toBe(1);
    expect(result.data!.created).toBe(0);
    expect(mocks.relationshipService.createRelation).not.toHaveBeenCalled();
  });

  // 10. Update path — existing sync state updates instead of creating -------
  it('updates contacts that already have a sync state and handles a mixed create/update set', async () => {
    const contacts = generateContacts(10);
    // First 4 apple ids resolve to an existing sync state → update path.
    mockSyncStateRepo.findByAppleId.mockImplementation(
      async (appleId: string) => {
        const idx = parseInt(appleId.replace('apple-', ''), 10);
        return idx < 4
          ? {
              id: `sync-${idx}`,
              contact_id: `existing-${idx}`,
              apple_identifier: appleId,
              sync_status: 'synced',
              last_synced: new Date(),
              sync_direction: 'from_apple',
              metadata: {},
            }
          : null;
      }
    );

    const { result, mocks } = await runImport(contacts);

    expect(result.success).toBe(true);
    expect(result.data!.total_processed).toBe(10);
    expect(result.data!.updated).toBe(4);
    expect(result.data!.created).toBe(6);
    expect(mocks.entityService.updateEntity).toHaveBeenCalledWith(
      'existing-0',
      expect.objectContaining({ apple_identifier: 'apple-0' })
    );
  });

  // 11. Edge cases — sparse contacts and an empty import --------------------
  it('handles missing names, missing/empty/address-only methods, and an empty import', async () => {
    // No names — still processed via organization.
    const noNames = await runImport([
      { id: 'apple-no-names', organization: 'NamelessCorp', methods: [] },
    ]);
    expect(noNames.result.data!.total_processed).toBe(1);

    // Undefined methods array — no method entities.
    const noMethods = await runImport([
      { id: 'apple-no-methods', first_name: 'No', last_name: 'Methods' },
    ]);
    expect(noMethods.result.data!.total_processed).toBe(1);
    expect(entityCreatesOfType(noMethods.mocks, 'Email')).toHaveLength(0);

    // Address-only methods are ignored (no Email/Phone entities).
    const addressOnly = await runImport([
      {
        id: 'apple-address',
        first_name: 'Addr',
        last_name: 'Only',
        methods: [
          {
            method_type: 'address',
            subtype: 'home',
            value: '123 Main St',
            is_primary: true,
          },
        ],
      },
    ]);
    expect(entityCreatesOfType(addressOnly.mocks, 'Email')).toHaveLength(0);
    expect(entityCreatesOfType(addressOnly.mocks, 'Phone')).toHaveLength(0);

    // Empty import.
    const empty = await runImport([]);
    expect(empty.result.success).toBe(true);
    expect(empty.result.data!.total_processed).toBe(0);
    expect(empty.result.data!.created).toBe(0);
  });

  // 12. Resilience — partial failures don't abort the run -------------------
  it('continues through failed entity creates and thrown relation/search errors', async () => {
    const contacts = generateContacts(FIXTURE_SIZE);

    // (a) Every 5th Contact create fails → errors counted, run continues.
    const failing = await runImport(contacts, {
      configure: (m) => {
        let contactIdx = 0;
        const base = m.entityService.createEntity.getMockImplementation()!;
        m.entityService.createEntity.mockImplementation(
          async (type: string, data: any) => {
            if (type === 'Contact') {
              contactIdx++;
              if (contactIdx % 5 === 0) {
                return { success: false, error: 'Simulated failure' };
              }
            }
            return base(type, data);
          }
        );
      },
    });
    const failed = Math.floor(FIXTURE_SIZE / 5);
    expect(failing.result.success).toBe(true);
    expect(failing.result.data!.total_processed).toBe(FIXTURE_SIZE);
    expect(failing.result.data!.errors).toBe(failed);
    expect(failing.result.data!.created).toBe(FIXTURE_SIZE - failed);

    // (b) createRelation and searchByName throwing must not abort the import.
    const throwing = await runImport(contacts, {
      configure: (m) => {
        let relCount = 0;
        m.relationshipService.createRelation.mockImplementation(async () => {
          relCount++;
          if (relCount % 7 === 0) throw new Error('Relation creation failed');
          return { success: true };
        });
        let searchCount = 0;
        m.searchService.searchByName.mockImplementation(async () => {
          searchCount++;
          if (searchCount % 3 === 0) throw new Error('Search unavailable');
          return { success: true, data: [] };
        });
      },
    });
    expect(throwing.result.success).toBe(true);
    expect(throwing.result.data!.total_processed).toBe(FIXTURE_SIZE);
  });
});
