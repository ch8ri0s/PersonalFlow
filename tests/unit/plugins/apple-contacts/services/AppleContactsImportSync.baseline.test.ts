// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for the #591 ROOT fix: AppleContactsImportSync writes the per-contact
 * change-detection baseline (content hash in `change_token` + `field_snapshot`
 * in metadata) at import/write-back time, using the SAME shared implementation
 * (services/contact-baseline.ts) as MacContactsChangeDetector.
 *
 * - share-one-implementation proof: the sync state a fresh import saves has
 *   exactly the change_token / field_snapshot the detector would compute for
 *   the same bridge record
 * - regression: after an import, a detector pass over the unchanged contact
 *   queues ZERO changes and never invokes the self-heal seeding save — on an
 *   incremental-style pass (where seeding is unavailable) AND on a full-sync
 *   pass (where seeding would otherwise mask a missing baseline)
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
import { MacContactsChangeDetector } from '../../../../../src/plugins/apple-contacts/services/MacContactsChangeDetector';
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

/** Detector instance used ONLY as the reference implementation oracle. */
function makeReferenceDetector(): MacContactsChangeDetector {
  return new MacContactsChangeDetector(
    { getChanges: vi.fn() },
    {} as any,
    {} as any
  );
}

function makeDeps(overrides: Partial<importSync.ImportSyncDeps> = {}) {
  let idCounter = 0;
  const savedStates: SyncState[] = [];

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
    getContactMethods: vi
      .fn()
      .mockResolvedValue({ success: true, data: { emails: [], phones: [] } }),
    getSyncStates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    ...overrides,
  };

  return { deps, savedStates };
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
  it('syncFromApple saves a sync state whose change_token/field_snapshot match the detector for the same record', async () => {
    const { deps, savedStates } = makeDeps();
    const detector = makeReferenceDetector();

    const result = await importSync.syncFromApple(deps);

    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    const state = savedStates[0];

    // Share-one-implementation proof: exact match with the DETECTOR's own
    // computation over the raw bridge record.
    expect(state.change_token).toBe(detector.computeContactHash(RECORD));
    expect(state.metadata.field_snapshot).toEqual(
      detector.buildContactSnapshot(RECORD)
    );
    expect(state.sync_direction).toBe('from_apple');
  });

  it('mapAppleContact saves the same detector-computed baseline', async () => {
    const { deps, savedStates } = makeDeps();
    const detector = makeReferenceDetector();
    const appleContact = formatConversion.macRecordToAppleContact(RECORD);

    const result = await importSync.mapAppleContact(deps, appleContact);

    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    expect(savedStates[0].change_token).toBe(
      detector.computeContactHash(RECORD)
    );
    expect(savedStates[0].metadata.field_snapshot).toEqual(
      detector.buildContactSnapshot(RECORD)
    );
  });

  it('syncToApple writes a baseline reflecting the pushed contact content', async () => {
    const { deps, savedStates } = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: CONTACT_ID,
            type: 'Contact',
            name: 'Grace Hopper',
            properties: {
              first_name: 'Grace',
              last_name: 'Hopper',
              company: 'US Navy',
              title: 'Admiral',
              apple_identifier: 'apple-id-2',
            },
          },
        }),
      } as any,
      getContactMethods: vi.fn().mockResolvedValue({
        success: true,
        data: {
          emails: [
            { properties: { address: 'grace@example.com', type: 'work' } },
          ],
          phones: [
            { properties: { number: '+1 555 010 1906', type: 'mobile' } },
          ],
        },
      }),
    });
    const detector = makeReferenceDetector();

    const result = await importSync.syncToApple(deps, CONTACT_ID);

    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    const state = savedStates[0];

    // Non-circular oracle: equivalent bridge-shaped record written by hand.
    const equivalentRecord: MacContactRecord = {
      id: 'apple-id-2',
      first_name: 'Grace',
      last_name: 'Hopper',
      organization: 'US Navy',
      job_title: 'Admiral',
      methods: [
        { method_type: 'email', value: 'grace@example.com' },
        { method_type: 'phone', value: '+1 555 010 1906' },
      ],
    };
    expect(state.change_token).toBe(
      detector.computeContactHash(equivalentRecord)
    );
    expect(state.metadata.field_snapshot).toEqual({
      given_name: 'Grace',
      family_name: 'Hopper',
      organization_name: 'US Navy',
      job_title: 'Admiral',
      emails: ['grace@example.com'],
      phones: ['+1 555 010 1906'],
    });
    expect(state.sync_direction).toBe('to_apple');
  });
});

describe('AppleContactsImportSync + MacContactsChangeDetector — regression: no self-heal needed after import', () => {
  async function importAndGetState(): Promise<SyncState> {
    const { deps, savedStates } = makeDeps();
    const result = await importSync.syncFromApple(deps);
    expect(result.success).toBe(true);
    expect(savedStates).toHaveLength(1);
    return savedStates[0];
  }

  function makeDetectorHarness(importedState: SyncState, fullSync: boolean) {
    const syncStateRepo = {
      findByAppleId: vi.fn().mockResolvedValue(importedState),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const changeQueueRepo = { save: vi.fn().mockResolvedValue(undefined) };
    const detector = new MacContactsChangeDetector(
      {
        getChanges: vi.fn().mockResolvedValue({
          contacts: [RECORD],
          deletes: [],
          nextToken: 'TOK',
          fullSync,
        }),
      },
      syncStateRepo as any,
      changeQueueRepo as any
    );
    return { detector, syncStateRepo, changeQueueRepo };
  }

  it('queues zero changes on an incremental pass, where the seeding safety net is unavailable', async () => {
    const importedState = await importAndGetState();
    // Incremental pass: the full-sync self-heal branch CANNOT fire here, so a
    // baseline-less state would queue an empty-diff 'new_fields' entry
    // (pinned by the detector's own tests). The import-written baseline must
    // carry this on its own.
    const h = makeDetectorHarness(importedState, false);

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(0);
    expect(h.changeQueueRepo.save).not.toHaveBeenCalled();
    // No sync-state write at all: the seeding path did not run.
    expect(h.syncStateRepo.save).not.toHaveBeenCalled();
  });

  it('does not re-seed on a full-sync pass (baseline already present from import)', async () => {
    const importedState = await importAndGetState();
    const h = makeDetectorHarness(importedState, true);

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(0);
    expect(h.changeQueueRepo.save).not.toHaveBeenCalled();
    expect(h.syncStateRepo.save).not.toHaveBeenCalled();
  });

  it('still detects a REAL Apple-side edit after import (field_update with diffs, not new_fields)', async () => {
    const importedState = await importAndGetState();
    const edited: MacContactRecord = { ...RECORD, first_name: 'Adah' };
    const syncStateRepo = {
      findByAppleId: vi.fn().mockResolvedValue(importedState),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const changeQueueRepo = { save: vi.fn().mockResolvedValue(undefined) };
    const detector = new MacContactsChangeDetector(
      {
        getChanges: vi.fn().mockResolvedValue({
          contacts: [edited],
          deletes: [],
          nextToken: 'TOK',
          fullSync: false,
        }),
      },
      syncStateRepo as any,
      changeQueueRepo as any
    );

    const result = await detector.detectChanges();

    expect(result.total).toBe(1);
    expect(changeQueueRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        change_type: 'field_update',
        field_diffs: [
          expect.objectContaining({
            field_name: 'given_name',
            old_value: 'Ada',
            new_value: 'Adah',
          }),
        ],
      })
    );
  });
});
