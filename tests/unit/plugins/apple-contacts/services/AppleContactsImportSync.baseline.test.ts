// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for the #591 ROOT fix: AppleContactsImportSync writes the per-contact
 * change-detection baseline (content hash in `change_token` + `field_snapshot`
 * in metadata) at import/write-back time, using services/contact-baseline.ts.
 *
 * Story 53.6: the hash-fallback `MacContactsChangeDetector` this baseline was
 * originally shared with has been removed (superseded by the engine's
 * CNChangeHistory-based change feed, Story 53.4/53.5) — contact-baseline.ts
 * itself is UNCHANGED and still the baseline AppleContactsImportSync writes,
 * so this file now asserts against contact-baseline.ts's exports directly
 * instead of through the deleted detector's thin delegating wrapper. The
 * former "regression: no self-heal needed after import" describe block
 * tested the now-deleted detector's own re-seeding behavior and has been
 * removed along with it — nothing in the codebase seeds/reads that baseline
 * for change *detection* anymore, only for the import-time write proven below.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the Swift bridge singleton used inside syncFromApple
const mockSwiftBridge = {
  getStatus: vi.fn(),
  list: vi.fn(),
};

vi.mock(
  '../../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => mockSwiftBridge),
    },
  })
);

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import * as importSync from '../../../../../src/plugins/apple-contacts/services/AppleContactsImportSync';
import * as formatConversion from '../../../../../src/plugins/apple-contacts/services/AppleContactsFormatConversion';
import * as contactBaseline from '../../../../../src/plugins/apple-contacts/services/contact-baseline';
import type { MacContactRecord } from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';
import type { SyncState } from '../../../../../src/types/sync';

const CONTACT_ID = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

/** Raw bridge record — includes a non-email/phone method to prove the
 * AppleContact round-trip still hashes identically to the raw record. */
const RECORD: MacContactRecord = {
  id: 'apple-id-1',
  first_name: 'Ada',
  last_name: 'Lovelace',
  organization: 'Analytical Engines',
  job_title: 'Engineer',
  methods: [
    { method_type: 'email', subtype: 'work', value: 'ada@example.com' },
    { method_type: 'phone', subtype: 'mobile', value: '+41 79 123 45 67' },
    { method_type: 'address', subtype: 'home', value: '1 Byron Street' },
  ],
};

function makeDeps(overrides: Partial<importSync.ImportSyncDeps> = {}) {
  let idCounter = 0;
  const savedStates: SyncState[] = [];
  const upsertedRecords: Array<{
    entityId: string;
    remoteId: string | null;
    payload: unknown;
  }> = [];

  const deps: importSync.ImportSyncDeps = {
    entityService: {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: CONTACT_ID, type: 'Contact', name: 'Test', properties: {} },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: CONTACT_ID, type: 'Contact', name: 'Test', properties: {} },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: CONTACT_ID, type: 'Contact', name: 'Test', properties: {} },
      }),
    } as any,
    relationshipService: {
      createRelation: vi.fn().mockResolvedValue({ success: true }),
      relationExists: vi.fn().mockResolvedValue(false),
    } as any,
    searchService: {
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any,
    transactionManager: {
      executeWithRetry: vi.fn().mockImplementation(async (fn: any) => fn()),
      withTransaction: vi.fn().mockImplementation(async (fn: any) => fn()),
    } as any,
    executeQuery: vi.fn().mockReturnValue([]),
    isMacOS: () => true,
    generateId: () =>
      `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    macRecordToAppleContact: (record) =>
      formatConversion.macRecordToAppleContact(record),
    getSyncStateByAppleId: vi.fn().mockResolvedValue(null),
    saveSyncState: vi.fn().mockImplementation(async (state: SyncState) => {
      savedStates.push(state);
    }),
    getSyncStates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    sourceRecordRepo: {
      upsert: vi.fn(
        (record: {
          entityId: string;
          remoteId: string | null;
          payload: unknown;
        }) => {
          upsertedRecords.push({
            entityId: record.entityId,
            remoteId: record.remoteId,
            payload: record.payload,
          });
        }
      ),
    },
    ...overrides,
  };

  return { deps, savedStates, upsertedRecords };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSwiftBridge.getStatus.mockResolvedValue({
    platform: 'darwin',
    supported: true,
    authorized: true,
    connected: true,
  });
  mockSwiftBridge.list.mockResolvedValue([RECORD]);
});

describe('AppleContactsImportSync — baseline written at import time (#591 root fix)', () => {
  it('syncFromApple saves a sync state whose change_token/field_snapshot match contact-baseline.ts for the same record', async () => {
    const { deps, savedStates } = makeDeps();

    const result = await importSync.syncFromApple(deps);

    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    const state = savedStates[0];

    // Share-one-implementation proof: exact match with contact-baseline.ts's
    // own computation over the raw bridge record.
    expect(state.change_token).toBe(contactBaseline.computeContactHash(RECORD));
    expect(state.metadata.field_snapshot).toEqual(
      contactBaseline.buildContactSnapshot(RECORD)
    );
    expect(state.sync_direction).toBe('from_apple');
  });

  it('mapAppleContact saves the same contact-baseline.ts-computed baseline', async () => {
    const { deps, savedStates } = makeDeps();
    const appleContact = formatConversion.macRecordToAppleContact(RECORD);

    const result = await importSync.mapAppleContact(deps, appleContact);

    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    expect(savedStates[0].change_token).toBe(
      contactBaseline.computeContactHash(RECORD)
    );
    expect(savedStates[0].metadata.field_snapshot).toEqual(
      contactBaseline.buildContactSnapshot(RECORD)
    );
  });
});

describe('AppleContactsImportSync — engine raw-layer link (Settings Import)', () => {
  it('syncFromApple upserts an apple contact_source_records row so the engine can reuse the contact', async () => {
    const { deps, upsertedRecords } = makeDeps();

    const result = await importSync.syncFromApple(deps);

    expect(result.success).toBe(true);
    expect(upsertedRecords).toHaveLength(1);
    expect(upsertedRecords[0]).toMatchObject({
      entityId: CONTACT_ID,
      remoteId: 'apple-id-1',
    });
    expect(upsertedRecords[0].payload).toEqual(
      contactBaseline.appleContactToEnginePayload(
        formatConversion.macRecordToAppleContact(RECORD)
      )
    );
    const payload = upsertedRecords[0].payload as {
      methods: Array<{ method_type: string; value: string }>;
    };
    expect(payload.methods).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          method_type: 'email',
          value: 'ada@example.com',
        }),
      ])
    );
  });

  it('mapAppleContact upserts the same engine payload', async () => {
    const { deps, upsertedRecords } = makeDeps();
    const appleContact = formatConversion.macRecordToAppleContact(RECORD);

    const result = await importSync.mapAppleContact(deps, appleContact);

    expect(result.success).toBe(true);
    expect(upsertedRecords).toEqual([
      {
        entityId: CONTACT_ID,
        remoteId: 'apple-id-1',
        payload: contactBaseline.appleContactToEnginePayload(appleContact),
      },
    ]);
  });

  it('still succeeds when the raw-layer upsert throws (KG contact already written)', async () => {
    const { deps } = makeDeps({
      sourceRecordRepo: {
        upsert: vi.fn(() => {
          throw new Error('UNIQUE constraint failed');
        }),
      },
    });

    const result = await importSync.syncFromApple(deps);

    expect(result.success).toBe(true);
    expect(result.data?.created).toBe(1);
    expect(result.data?.errors).toBe(0);
  });
});
