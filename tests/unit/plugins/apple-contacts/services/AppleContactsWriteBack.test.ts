// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit coverage for AppleContactsWriteBack — the module that writes
 * PersonalFLOW changes back into the REAL macOS address book. Today this
 * path is integration-test-only (see
 * tests/integration/apple-contacts-writeback-queue.test.ts, which only
 * exercises the *enqueue* side). This file is the first unit-level guard on
 * the actual write decision logic: which records get written, which get
 * skipped, what happens on partial batch failure, and — most importantly —
 * that a failed native write never leaves `apple_sync_state` marked
 * `synced`.
 *
 * The native Contacts bridge is a hard boundary: `MacContactsBridge` is
 * mocked at the module level (never the real singleton) so no test can ever
 * touch the user's real address book, mirroring the pattern established in
 * AppleContactsImportSync.baseline.test.ts.
 *
 * Story 53.7 (AC2) union-safe email/phone diffing is covered by the
 * `mapKgTypeToAppleLabel`, `computeContactMethodsDiff`, and
 * `syncContactToApple -- Story 53.7 AC2 integration` suites at the bottom of
 * this file. These assert the reviewed ADDITIVE-UNION semantics (Apple-only
 * entries preserved, empty hydration never clears a family, same-value
 * different-label duplicates preserved) — NOT destructive replacement.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockBridge = {
  getStatus: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
};

vi.mock(
  '../../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => mockBridge),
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

import {
  syncContactToApple,
  processWriteBackQueue,
  getWriteBackQueueStats,
  computeFieldDiff,
  computeContactMethodsDiff,
  mapKgTypeToAppleLabel,
  isPermissionRevokedError,
  FIELD_MAP,
  PRIVACY_CONSENT_REQUIRED_ERROR,
  type WriteBackDeps,
  type AppleSyncUploadPort,
} from '../../../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';
import { PRIVACY_CONSENT_UNAVAILABLE_ERROR } from '../../../../../src/plugins/apple-contacts/services/appleConsentGate';
import { AppleRemoteWriteRefusedError } from '../../../../../src/plugins/apple-contacts/sync/AppleRemoteWriteGate';
import type { MacContactRecord } from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';
import type {
  HydratedEmail,
  HydratedPhone,
} from '../../../../../src/services/kg/contacts/ContactHydrationService';
import type { SyncState } from '../../../../../src/types/sync';
import type { ContactSourceRecord } from '../../../../../src/repositories/ContactSourceRecordRepository';

const CONTACT_ID = 'contact-1';
const APPLE_IDENT = 'apple-ident-1';

function makeSyncState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    id: 'sync-state-1',
    contact_id: CONTACT_ID,
    apple_identifier: APPLE_IDENT,
    change_token: null,
    last_synced: new Date('2026-01-01T00:00:00Z'),
    sync_status: 'pending',
    sync_direction: 'from_apple',
    conflict_data: null,
    metadata: {} as SyncState['metadata'],
    ...overrides,
  };
}

function makeSourceRecord(
  overrides: Partial<ContactSourceRecord> = {}
): ContactSourceRecord {
  return {
    id: 'src-1',
    entityId: CONTACT_ID,
    connector: 'apple',
    remoteId: APPLE_IDENT,
    payload: {},
    provenance: {},
    observedAt: 0,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

/** Builds a full deps object; individual tests override specific fields. */
function makeDeps(overrides: Partial<WriteBackDeps> = {}): {
  deps: WriteBackDeps;
} & {
  entityGetEntity: ReturnType<typeof vi.fn>;
  syncStateFindByContactId: ReturnType<typeof vi.fn>;
  syncStateSave: ReturnType<typeof vi.fn>;
  sourceRecordGetByEntity: ReturnType<typeof vi.fn>;
  conflictGetOpen: ReturnType<typeof vi.fn>;
  isWriteBackEnabled: ReturnType<typeof vi.fn>;
  checkMacContactsConsent: ReturnType<typeof vi.fn>;
  writeBackRepo: {
    dequeue: ReturnType<typeof vi.fn>;
    markCompleted: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
    requeue: ReturnType<typeof vi.fn>;
    getQueueStats: ReturnType<typeof vi.fn>;
  };
} {
  const entityGetEntity = vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: CONTACT_ID,
      type: 'Contact',
      name: 'Ada Lovelace',
      properties: { first_name: 'Ada', last_name: 'Lovelace' },
      confidence: 1,
      is_current: 1,
      deleted_at: null,
    },
  });
  const syncStateFindByContactId = vi.fn().mockResolvedValue(makeSyncState());
  const syncStateSave = vi.fn().mockResolvedValue(undefined);
  const sourceRecordGetByEntity = vi.fn().mockReturnValue([]);
  // Gap 1: no open conflict by default.
  const conflictGetOpen = vi.fn().mockReturnValue(undefined);
  // Gap 2: consent granted by default.
  const isWriteBackEnabled = vi.fn().mockResolvedValue(true);
  // Story 62.4: the mac_contacts consent gate ALLOWS by default.
  const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');
  const writeBackRepo = {
    dequeue: vi.fn().mockResolvedValue([]),
    markCompleted: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
    requeue: vi.fn(async (ids: readonly string[]) => ids.length),
    getQueueStats: vi.fn().mockResolvedValue({
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      total: 0,
    }),
  };

  const deps: WriteBackDeps = {
    entityService: {
      getEntity: entityGetEntity,
    } as unknown as WriteBackDeps['entityService'],
    syncStateRepo: {
      findByContactId: syncStateFindByContactId,
      save: syncStateSave,
    } as unknown as WriteBackDeps['syncStateRepo'],
    sourceRecordRepo: {
      getByEntity: sourceRecordGetByEntity,
    } as unknown as WriteBackDeps['sourceRecordRepo'],
    writeBackRepo: writeBackRepo as unknown as WriteBackDeps['writeBackRepo'],
    connector: null,
    conflictRepo: {
      getOpen: conflictGetOpen,
    } as unknown as WriteBackDeps['conflictRepo'],
    isWriteBackEnabled,
    checkMacContactsConsent,
    isMacOS: () => true,
    ...overrides,
  };

  return {
    deps,
    entityGetEntity,
    syncStateFindByContactId,
    syncStateSave,
    sourceRecordGetByEntity,
    conflictGetOpen,
    isWriteBackEnabled,
    checkMacContactsConsent,
    writeBackRepo,
  };
}

function makeAppleRecord(
  overrides: Partial<MacContactRecord> = {}
): MacContactRecord {
  return {
    id: APPLE_IDENT,
    first_name: 'Ada',
    last_name: 'Lovelace',
    ...overrides,
  };
}

function hydratedEmail(overrides: Partial<HydratedEmail> = {}): HydratedEmail {
  return {
    id: 'email-1',
    address: 'a@example.com',
    is_primary: false,
    type: 'work',
    ...overrides,
  };
}

function hydratedPhone(overrides: Partial<HydratedPhone> = {}): HydratedPhone {
  return {
    id: 'phone-1',
    number: '+15551234567',
    is_primary: false,
    type: 'mobile',
    ...overrides,
  };
}

function appleContact(
  methods: NonNullable<MacContactRecord['methods']> = []
): MacContactRecord {
  return { id: 'APPLE-1', methods };
}

describe('isPermissionRevokedError', () => {
  it.each([
    ['-1743 in message', { message: 'errAEEventNotPermitted (-1743)' }, true],
    [
      'errAEEventNotPermitted string',
      { message: 'errAEEventNotPermitted' },
      true,
    ],
    [
      'not authorized string',
      { message: 'Contacts access not authorized' },
      true,
    ],
    ['unrelated message', { message: 'ECONNRESET' }, false],
    ['no message', {}, false],
  ])('%s -> %s', (_label, error, expected) => {
    expect(isPermissionRevokedError(error)).toBe(expected);
  });
});

describe('computeFieldDiff', () => {
  it('reports no diff and no synced fields when KG and Apple values match', () => {
    const result = computeFieldDiff(
      { first_name: 'Ada', last_name: 'Lovelace' },
      makeAppleRecord()
    );
    expect(result).toEqual({ changedFields: {}, syncedFieldNames: [] });
  });

  it('diffs only changed fields, mapping KG snake_case names to Apple field names', () => {
    const result = computeFieldDiff(
      {
        first_name: 'Augusta',
        last_name: 'Lovelace',
        company: 'Analytical Engines',
      },
      makeAppleRecord({
        first_name: 'Ada',
        organization: '',
      } as MacContactRecord)
    );
    expect(result.changedFields).toEqual({
      first_name: 'Augusta',
      organization: 'Analytical Engines',
    });
    expect(result.syncedFieldNames.sort()).toEqual(['company', 'first_name']);
  });

  it('treats empty-string and missing values as equal (no false-positive diff)', () => {
    const result = computeFieldDiff({ middle_name: undefined }, {
      id: APPLE_IDENT,
      middle_name: '',
    } as unknown as MacContactRecord);
    expect(result).toEqual({ changedFields: {}, syncedFieldNames: [] });
  });

  it('covers every KG field declared in FIELD_MAP', () => {
    const kgProps = Object.fromEntries(
      Object.keys(FIELD_MAP).map((f) => [f, `new-${f}`])
    );
    const result = computeFieldDiff(kgProps, makeAppleRecord());
    expect(result.syncedFieldNames.sort()).toEqual(
      Object.keys(FIELD_MAP).sort()
    );
  });
});

describe('syncContactToApple', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBridge.getStatus.mockResolvedValue({ authorized: true });
  });

  it('refuses immediately when not running on macOS, never touching the bridge or entity service', async () => {
    const { deps, entityGetEntity } = makeDeps({ isMacOS: () => false });

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({ success: false, error: 'Not running on macOS' });
    expect(entityGetEntity).not.toHaveBeenCalled();
    expect(mockBridge.getById).not.toHaveBeenCalled();
  });

  it('fails when the contact does not exist in the KG', async () => {
    const { deps } = makeDeps();
    (
      deps.entityService.getEntity as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: false,
      error: 'not found',
    });

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: `Contact not found: ${CONTACT_ID}`,
    });
  });

  it('fails when getEntity succeeds but returns no data (ServiceResult.data is not discriminated)', async () => {
    const { deps } = makeDeps();
    (
      deps.entityService.getEntity as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: undefined,
    });

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: `Contact not found: ${CONTACT_ID}`,
    });
  });

  it('prefers the engine live source-record ident over the legacy apple_sync_state identifier', async () => {
    const { deps, sourceRecordGetByEntity } = makeDeps();
    sourceRecordGetByEntity.mockReturnValue([
      makeSourceRecord({ remoteId: 'live-engine-ident' }),
    ]);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ id: 'live-engine-ident' })
    );

    await syncContactToApple(deps, CONTACT_ID);

    expect(mockBridge.getById).toHaveBeenCalledWith('live-engine-ident');
  });

  it('falls back to the legacy apple_identifier when the source record is tombstoned', async () => {
    const { deps, sourceRecordGetByEntity } = makeDeps();
    sourceRecordGetByEntity.mockReturnValue([
      makeSourceRecord({
        remoteId: 'deleted-ident',
        provenance: { deleted: true },
      }),
    ]);
    mockBridge.getById.mockResolvedValue(makeAppleRecord());

    await syncContactToApple(deps, CONTACT_ID);

    expect(mockBridge.getById).toHaveBeenCalledWith(APPLE_IDENT);
  });

  it('falls back to the legacy apple_identifier when no source record exists for another connector', async () => {
    const { deps, sourceRecordGetByEntity } = makeDeps();
    sourceRecordGetByEntity.mockReturnValue([
      makeSourceRecord({
        connector: 'linkedin' as ContactSourceRecord['connector'],
      }),
    ]);
    mockBridge.getById.mockResolvedValue(makeAppleRecord());

    await syncContactToApple(deps, CONTACT_ID);

    expect(mockBridge.getById).toHaveBeenCalledWith(APPLE_IDENT);
  });

  it('fails with "No Apple sync record found" when neither a live source record nor a legacy identifier exists', async () => {
    const { deps, syncStateFindByContactId } = makeDeps();
    syncStateFindByContactId.mockResolvedValue(null);

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: `No Apple sync record found for contact ${CONTACT_ID}`,
    });
    expect(mockBridge.getById).not.toHaveBeenCalled();
  });

  it('fails when the Apple contact cannot be found on the live bridge lookup', async () => {
    const { deps } = makeDeps();
    mockBridge.getById.mockResolvedValue(null);

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: `Apple contact not found: ${APPLE_IDENT}`,
    });
  });

  it('is a true no-op when there is no field diff: no bridge write, no connector upload, no sync-state save', async () => {
    const { deps, syncStateSave } = makeDeps();
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Ada', last_name: 'Lovelace' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({ success: true, data: { synced_fields: [] } });
    expect(mockBridge.update).not.toHaveBeenCalled();
    expect(syncStateSave).not.toHaveBeenCalled();
  });

  it('routes the write through the engine connector.upload — not the direct bridge — when a connector is wired', async () => {
    const upload = vi.fn().mockResolvedValue({
      remoteRef: `apple:${APPLE_IDENT}`,
      remoteVersion: 'v1',
    });
    const deleteRemote = vi.fn();
    const connector: AppleSyncUploadPort = { upload, deleteRemote };
    const { deps } = makeDeps({ connector });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(upload).toHaveBeenCalledWith(APPLE_IDENT, {
      ident: APPLE_IDENT,
      first_name: 'Ada',
    });
    expect(mockBridge.update).not.toHaveBeenCalled();
    expect(result).toEqual({
      success: true,
      data: { synced_fields: ['first_name'] },
    });
  });

  it('falls back to the direct bridge.update when no connector is wired (pre-cutover / non-macOS test doubles)', async () => {
    const { deps } = makeDeps({ connector: null });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(mockBridge.update).toHaveBeenCalledWith(APPLE_IDENT, {
      first_name: 'Ada',
    });
    expect(result.success).toBe(true);
  });

  it('fails, and never marks sync state as synced, when the direct bridge.update returns falsy (silent native failure)', async () => {
    const { deps, syncStateSave } = makeDeps({ connector: null });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(null);

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: 'Failed to update Apple contact',
    });
    expect(syncStateSave).not.toHaveBeenCalled();
  });

  it('persists sync_status: synced and sync_direction: to_apple on the existing sync-state row after a successful write', async () => {
    const state = makeSyncState({ sync_status: 'pending' });
    const { deps, syncStateSave } = makeDeps();
    (
      deps.syncStateRepo.findByContactId as ReturnType<typeof vi.fn>
    ).mockResolvedValue(state);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    await syncContactToApple(deps, CONTACT_ID);

    expect(syncStateSave).toHaveBeenCalledTimes(1);
    const saved = syncStateSave.mock.calls[0][0];
    const { last_synced: _oldLastSynced, ...stateWithoutTimestamp } = state;
    expect(saved).toMatchObject({
      ...stateWithoutTimestamp,
      sync_direction: 'to_apple',
      sync_status: 'synced',
    });
    expect(saved.last_synced).toBeInstanceOf(Date);
  });

  it('does not touch sync-state when the contact was synced only through the engine (no legacy row)', async () => {
    const {
      deps,
      syncStateSave,
      sourceRecordGetByEntity,
      syncStateFindByContactId,
    } = makeDeps();
    syncStateFindByContactId.mockResolvedValue(null);
    sourceRecordGetByEntity.mockReturnValue([
      makeSourceRecord({ remoteId: 'engine-only-ident' }),
    ]);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ id: 'engine-only-ident', first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(
      makeAppleRecord({ id: 'engine-only-ident', first_name: 'Ada' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: true,
      data: { synced_fields: ['first_name'] },
    });
    expect(syncStateSave).not.toHaveBeenCalled();
  });

  it('maps a permission-revoked bridge exception to the friendly re-authorize message and never marks sync state as synced', async () => {
    const { deps, syncStateSave } = makeDeps();
    mockBridge.getById.mockRejectedValue(
      new Error('errAEEventNotPermitted (-1743)')
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: 'Permission revoked. Please re-authorize Apple Contacts access.',
    });
    expect(syncStateSave).not.toHaveBeenCalled();
  });

  it('surfaces a generic connector failure as its own message and never marks sync state as synced', async () => {
    const upload = vi.fn().mockRejectedValue(new Error('RPC timeout'));
    const { deps, syncStateSave } = makeDeps({
      connector: { upload, deleteRemote: vi.fn() },
    });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({ success: false, error: 'RPC timeout' });
    expect(syncStateSave).not.toHaveBeenCalled();
  });

  it('re-consults open sync conflicts and SKIPS the write — never touching the bridge — when the engine flagged this ident', async () => {
    // Gap 1 (Story 53.2 re-consult): a contact with an OPEN, unresolved
    // `sync_conflicts` row for its ident must NOT be blindly overwritten. The
    // write-back queries the conflict repo for ('apple', ident) BEFORE any
    // bridge access; an open conflict short-circuits to a clear skip status
    // and the bridge/connector are never called.
    const upload = vi.fn().mockResolvedValue({
      remoteRef: `apple:${APPLE_IDENT}`,
      remoteVersion: 'v2',
    });
    const { deps, conflictGetOpen } = makeDeps({
      connector: { upload, deleteRemote: vi.fn() },
    });
    conflictGetOpen.mockReturnValue({ status: 'open' });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Changed-On-Apple-Since-Last-Sync' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(conflictGetOpen).toHaveBeenCalledWith('apple', APPLE_IDENT);
    expect(result).toEqual({
      success: false,
      error: `Open sync conflict for contact ${CONTACT_ID}; write-back skipped until resolved`,
    });
    // Hard boundary: the conflicted ident's live Apple record is never read
    // or written.
    expect(mockBridge.getById).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('proceeds with the write when the conflict lookup reports no open conflict for this ident', async () => {
    // Complement to the skip case: getOpen → undefined (the makeDeps default)
    // means the ident is clean, so the normal field-diff write runs.
    const upload = vi.fn().mockResolvedValue({
      remoteRef: `apple:${APPLE_IDENT}`,
      remoteVersion: 'v2',
    });
    const { deps, conflictGetOpen } = makeDeps({
      connector: { upload, deleteRemote: vi.fn() },
    });
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(conflictGetOpen).toHaveBeenCalledWith('apple', APPLE_IDENT);
    expect(result.success).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('enforces the write-back consent gate first thing — refusing before any entity or bridge access when disabled', async () => {
    // Gap 2 (main-process consent gate): the `macContacts.writeBackEnabled`
    // eligibility check now lives in the service entry point too, not only the
    // IPC handler. A direct call with consent revoked is refused with a clear
    // ServiceResult and never reaches the KG or the native bridge.
    const { deps, entityGetEntity, isWriteBackEnabled } = makeDeps();
    isWriteBackEnabled.mockResolvedValue(false);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: 'Write-back is not enabled',
    });
    expect(isWriteBackEnabled).toHaveBeenCalledTimes(1);
    expect(entityGetEntity).not.toHaveBeenCalled();
    expect(mockBridge.getById).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('performs the write when the consent gate is enabled', async () => {
    // Complement to the refusal case: with consent granted (makeDeps default)
    // the live write proceeds normally.
    const { deps, isWriteBackEnabled } = makeDeps();
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(isWriteBackEnabled).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect(mockBridge.update).toHaveBeenCalled();
  });

  it('Story 62.4: refuses the write when the consent gate returns CONSENT_REQUIRED — before any entity or bridge access', async () => {
    const { deps, entityGetEntity, checkMacContactsConsent } = makeDeps();
    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error:
        'Privacy consent for mac_contacts is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
    expect(entityGetEntity).not.toHaveBeenCalled();
    expect(mockBridge.getById).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('Story 62.4: an UNREADABLE store refuses with the distinct CONSENT_UNAVAILABLE identity', async () => {
    const { deps, checkMacContactsConsent } = makeDeps();
    checkMacContactsConsent.mockResolvedValue('CONSENT_UNAVAILABLE');

    const result = await syncContactToApple(deps, CONTACT_ID);

    expect(result).toEqual({
      success: false,
      error: 'Privacy consent for mac_contacts could not be read',
      code: 'CONSENT_UNAVAILABLE',
    });
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('Story 62.4: consults the consent gate at CALL time — a re-grant lets the very next call proceed', async () => {
    const { deps, checkMacContactsConsent } = makeDeps();
    checkMacContactsConsent
      .mockResolvedValueOnce('CONSENT_REQUIRED')
      .mockResolvedValueOnce('allow');
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const rejected = await syncContactToApple(deps, CONTACT_ID);
    expect(rejected.success).toBe(false);
    expect(mockBridge.update).not.toHaveBeenCalled();

    const allowed = await syncContactToApple(deps, CONTACT_ID);
    expect(allowed.success).toBe(true);
    expect(mockBridge.update).toHaveBeenCalledTimes(1);
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(2);
  });
});

/**
 * AC6 — the four-combination write-back table, pinned by refusal IDENTITY at
 * BOTH real write entrypoints. Row 4 is the trap: asserting only
 * `success === false` there proves nothing about the consent gate, because
 * the write-back flag alone already produces that result.
 */
describe('AC6 — consent × writeBackEnabled at both write entrypoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBridge.getStatus.mockResolvedValue({ authorized: true });
  });

  const WRITE_BACK_OFF = { success: false, error: 'Write-back is not enabled' };
  const CONSENT_REFUSED = {
    success: false,
    error: 'Privacy consent for mac_contacts is missing or has been withdrawn',
    code: 'CONSENT_REQUIRED',
  };

  it('row 1 — allow + enabled: the write is attempted and the queue is dequeued', async () => {
    const { deps, writeBackRepo } = makeDeps();
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    expect((await syncContactToApple(deps, CONTACT_ID)).success).toBe(true);
    expect(mockBridge.update).toHaveBeenCalledTimes(1);

    expect((await processWriteBackQueue(deps)).success).toBe(true);
    expect(writeBackRepo.dequeue).toHaveBeenCalledTimes(1);
  });

  it('row 2 — allow + disabled: the write-back error, and NO consent code', async () => {
    const { deps, writeBackRepo, checkMacContactsConsent, isWriteBackEnabled } =
      makeDeps();
    isWriteBackEnabled.mockResolvedValue(false);

    const single = await syncContactToApple(deps, CONTACT_ID);
    const drain = await processWriteBackQueue(deps);

    expect(single).toEqual(WRITE_BACK_OFF);
    expect(drain).toEqual(WRITE_BACK_OFF);
    expect(single).not.toHaveProperty('code');
    expect(drain).not.toHaveProperty('code');
    // Checked FIRST, so the consent gate is never even consulted.
    expect(checkMacContactsConsent).not.toHaveBeenCalled();
    expect(writeBackRepo.dequeue).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('row 3 — consent refuses + enabled: CONSENT_REQUIRED, and the flag alone never authorises the write', async () => {
    const { deps, writeBackRepo, checkMacContactsConsent } = makeDeps();
    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');

    expect(await syncContactToApple(deps, CONTACT_ID)).toEqual(CONSENT_REFUSED);
    expect(await processWriteBackQueue(deps)).toEqual(CONSENT_REFUSED);
    expect(writeBackRepo.dequeue).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('row 4 — consent refuses + disabled: the write-back error wins, because it is evaluated first', async () => {
    const { deps, writeBackRepo, checkMacContactsConsent, isWriteBackEnabled } =
      makeDeps();
    isWriteBackEnabled.mockResolvedValue(false);
    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');

    const single = await syncContactToApple(deps, CONTACT_ID);
    const drain = await processWriteBackQueue(deps);

    // The exact refusal, not merely `success === false` — the ordering is the
    // property under test, and both refusals are falsy.
    expect(single).toEqual(WRITE_BACK_OFF);
    expect(drain).toEqual(WRITE_BACK_OFF);
    expect(single).not.toHaveProperty('code');
    expect(drain).not.toHaveProperty('code');
    expect(checkMacContactsConsent).not.toHaveBeenCalled();
    expect(writeBackRepo.dequeue).not.toHaveBeenCalled();
  });
});

describe('processWriteBackQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBridge.getStatus.mockResolvedValue({ authorized: true });
  });

  it('Story 62.4: rejects the drain when the consent gate refuses — before any dequeue, leaving the queue intact', async () => {
    const { deps, writeBackRepo, checkMacContactsConsent } = makeDeps();
    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: CONTACT_ID },
    ]);

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: false,
      error:
        'Privacy consent for mac_contacts is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });
    // No dequeue, no completion/failure marking: the entry survives the
    // rejection so a consent re-grant resumes cleanly.
    expect(writeBackRepo.dequeue).not.toHaveBeenCalled();
    expect(writeBackRepo.markCompleted).not.toHaveBeenCalled();
    expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('passes the default batch size of 10 to dequeue when none is provided', async () => {
    const { deps, writeBackRepo } = makeDeps();

    await processWriteBackQueue(deps);

    expect(writeBackRepo.dequeue).toHaveBeenCalledWith(10);
  });

  it('forwards a custom batch_size to dequeue', async () => {
    const { deps, writeBackRepo } = makeDeps();

    await processWriteBackQueue(deps, { batch_size: 3 });

    expect(writeBackRepo.dequeue).toHaveBeenCalledWith(3);
  });

  it('returns all-zero counts and never touches the entity service when the queue is empty', async () => {
    const { deps, entityGetEntity } = makeDeps();

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 0, succeeded: 0, failed: 0, deferred: 0 },
    });
    expect(entityGetEntity).not.toHaveBeenCalled();
  });

  it('marks each successfully synced entry completed and tallies succeeded correctly', async () => {
    const { deps, writeBackRepo } = makeDeps();
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: CONTACT_ID },
    ]);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 1, succeeded: 1, failed: 0, deferred: 0 },
    });
    expect(writeBackRepo.markCompleted).toHaveBeenCalledWith('q1');
    expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
  });

  it('marks a per-entry business failure (non-throwing) as failed with the returned error, and keeps processing later entries', async () => {
    const { deps, writeBackRepo, entityGetEntity } = makeDeps();
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'missing-contact' },
      { id: 'q2', contact_id: CONTACT_ID },
    ]);
    entityGetEntity.mockImplementation(async (id: string) =>
      id === 'missing-contact'
        ? { success: false, error: 'gone' }
        : {
            success: true,
            data: {
              id,
              type: 'Contact',
              name: 'Ada',
              properties: { first_name: 'Ada' },
              confidence: 1,
              is_current: 1,
              deleted_at: null,
            },
          }
    );
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(makeAppleRecord({ first_name: 'Ada' }));

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 2, succeeded: 1, failed: 1, deferred: 0 },
    });
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q1',
      'Contact not found: missing-contact'
    );
    expect(writeBackRepo.markCompleted).toHaveBeenCalledWith('q2');
  });

  it('aborts the rest of the batch on a mid-batch permission revocation — later entries are never attempted against the bridge', async () => {
    // Gap 3: a permission-revoked failure at entry N now bulk-fails entries
    // N+1… instead of re-attempting each one. `attemptSyncToApple` classifies
    // the revoked-permission error (permissionRevoked: true) rather than
    // burying it in an ordinary falsy result, so processQueueEntries can react
    // to the FIRST occurrence and short-circuit the remainder.
    const { deps, writeBackRepo, entityGetEntity, checkMacContactsConsent } =
      makeDeps();
    const entries = [
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
      { id: 'q3', contact_id: 'c3' },
    ];
    writeBackRepo.dequeue.mockResolvedValue(entries);
    const upload = vi
      .fn()
      .mockRejectedValue(new Error('Contacts access not authorized'));
    (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await processWriteBackQueue(deps);

    // Only the first entry was actually attempted; the revocation short-circuits
    // the rest (no getEntity, no bridge lookup for c2/c3).
    expect(entityGetEntity).toHaveBeenCalledTimes(1);
    expect(mockBridge.getById).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      success: true,
      data: { processed: 3, succeeded: 0, failed: 3, deferred: 0 },
    });
    // The offending entry carries the friendly re-authorize message…
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q1',
      'Permission revoked. Please re-authorize Apple Contacts access.'
    );
    // …and the bulk-aborted remainder is marked with the batch reason.
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q2',
      'Permission revoked'
    );
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q3',
      'Permission revoked'
    );
    expect(writeBackRepo.markFailed).toHaveBeenCalledTimes(3);
    // The pre-dequeue gate only: the halt stops the loop before any
    // consent re-check for q2.
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['CONSENT_REQUIRED', PRIVACY_CONSENT_REQUIRED_ERROR],
    ['CONSENT_UNAVAILABLE', PRIVACY_CONSENT_UNAVAILABLE_ERROR],
  ] as const)(
    'DW-169: a mid-drain %s re-check requeues the current and every later entry, retry count unchanged — they are never read or written',
    async (decision, message) => {
      const { deps, writeBackRepo, entityGetEntity, checkMacContactsConsent } =
        makeDeps();
      const upload = vi
        .fn()
        .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' });
      (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };
      writeBackRepo.dequeue.mockResolvedValue([
        { id: 'q1', contact_id: 'c1' },
        { id: 'q2', contact_id: 'c2' },
        { id: 'q3', contact_id: 'c3' },
        { id: 'q4', contact_id: 'c4' },
      ]);
      // The pre-dequeue gate (covering q1) and the re-check before q2 allow;
      // the re-check before q3 refuses — so the halt lands past index 1.
      checkMacContactsConsent
        .mockResolvedValueOnce('allow')
        .mockResolvedValueOnce('allow')
        .mockResolvedValueOnce(decision);
      mockBridge.getById.mockResolvedValue(
        makeAppleRecord({ first_name: 'Old' })
      );

      const result = await processWriteBackQueue(deps);

      expect(result).toEqual({
        success: true,
        data: { processed: 4, succeeded: 2, failed: 0, deferred: 2 },
      });
      expect(writeBackRepo.markCompleted.mock.calls).toEqual([['q1'], ['q2']]);
      // PR #966: a refusal never burns a retry — the rest go back to pending
      // and replay once consent is granted again.
      expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
      expect(writeBackRepo.requeue.mock.calls).toEqual([[['q3', 'q4']]]);
      expect(message.length).toBeGreaterThan(0);
      // c3 and c4 are never read, from the KG or from Apple, nor written.
      expect(entityGetEntity.mock.calls).toEqual([['c1'], ['c2']]);
      expect(mockBridge.getById).toHaveBeenCalledTimes(2);
      expect(upload).toHaveBeenCalledTimes(2);
      // The gate plus re-checks before q2 and q3 — none after the halt.
      expect(checkMacContactsConsent).toHaveBeenCalledTimes(3);
    }
  );

  it('PR #966: write-back switched off mid-drain requeues the rest — the raw bridge fallback never writes them', async () => {
    const { deps, writeBackRepo, entityGetEntity, isWriteBackEnabled } =
      makeDeps();
    // No engine port: the legacy raw `bridge.update` fallback path.
    (deps as WriteBackDeps).connector = null as never;
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
      { id: 'q3', contact_id: 'c3' },
    ]);
    // The pre-dequeue gate allows; the re-check before q2 sees the toggle off.
    isWriteBackEnabled.mockResolvedValueOnce(true).mockResolvedValue(false);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    mockBridge.update.mockResolvedValue(true);

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 3, succeeded: 1, failed: 0, deferred: 2 },
    });
    expect(mockBridge.update).toHaveBeenCalledTimes(1);
    expect(entityGetEntity.mock.calls).toEqual([['c1']]);
    expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
    expect(writeBackRepo.requeue.mock.calls).toEqual([[['q2', 'q3']]]);
  });

  it('PR #966: the gated port refusing mid-drain (gate flipped after the check) requeues that entry and the rest, no failure', async () => {
    const { deps, writeBackRepo } = makeDeps();
    const upload = vi
      .fn()
      .mockResolvedValueOnce({ remoteRef: 'apple:x', remoteVersion: 'v1' })
      .mockRejectedValue(new AppleRemoteWriteRefusedError('update'));
    (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
      { id: 'q3', contact_id: 'c3' },
    ]);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 3, succeeded: 1, failed: 0, deferred: 2 },
    });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
    expect(writeBackRepo.requeue.mock.calls).toEqual([[['q2', 'q3']]]);
  });

  it('PR #966: a gate read that throws mid-drain fails closed — the rest are requeued', async () => {
    const { deps, writeBackRepo, isWriteBackEnabled } = makeDeps();
    const upload = vi
      .fn()
      .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' });
    (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
    ]);
    isWriteBackEnabled
      .mockResolvedValueOnce(true)
      .mockRejectedValue(new Error('settings gone'));
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    await processWriteBackQueue(deps);

    expect(upload).toHaveBeenCalledTimes(1);
    expect(writeBackRepo.requeue.mock.calls).toEqual([[['q2']]]);
  });

  it('PR #966: a failed requeue falls back to markFailed, so no row is left processing', async () => {
    const { deps, writeBackRepo, checkMacContactsConsent } = makeDeps();
    (deps as WriteBackDeps).connector = {
      upload: vi
        .fn()
        .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' }),
      deleteRemote: vi.fn(),
    };
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
    ]);
    checkMacContactsConsent
      .mockResolvedValueOnce('allow')
      .mockResolvedValue('CONSENT_REQUIRED');
    writeBackRepo.requeue.mockRejectedValue(new Error('db locked'));
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 2, succeeded: 1, failed: 1, deferred: 0 },
    });
    // `dequeue` reads only pending: the row must leave `processing` as failed,
    // which "Retry failed" recovers.
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q2',
      PRIVACY_CONSENT_REQUIRED_ERROR
    );
  });

  it('PR #966: one markFailed rejecting after a permission halt keeps the count of the rows that were marked', async () => {
    const { deps, writeBackRepo } = makeDeps();
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
      { id: 'q3', contact_id: 'c3' },
    ]);
    (deps as WriteBackDeps).connector = {
      upload: vi
        .fn()
        .mockRejectedValue(new Error('Contacts access not authorized')),
      deleteRemote: vi.fn(),
    };
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );
    writeBackRepo.markFailed.mockImplementation(async (id: string) => {
      if (id === 'q2') throw new Error('db locked');
    });

    const result = await processWriteBackQueue(deps);

    // q1 (the attempted entry) + q3 marked; q2's mark rejected.
    expect(result).toEqual({
      success: true,
      data: { processed: 3, succeeded: 0, failed: 2, deferred: 0 },
    });
    expect(writeBackRepo.markFailed).toHaveBeenCalledWith(
      'q3',
      'Permission revoked'
    );
  });

  it('PR #966: the write-back toggle is re-read before every later entry too', async () => {
    const { deps, writeBackRepo, isWriteBackEnabled } = makeDeps();
    (deps as WriteBackDeps).connector = {
      upload: vi
        .fn()
        .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' }),
      deleteRemote: vi.fn(),
    };
    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
      { id: 'q3', contact_id: 'c3' },
    ]);
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    await processWriteBackQueue(deps);

    // The pre-dequeue gate plus one re-check before q2 and q3.
    expect(isWriteBackEnabled).toHaveBeenCalledTimes(3);
  });

  it.each([1, 4])(
    'DW-169: while consent holds, a %i-entry drain reads consent once per entry — the gate, then one re-check before each later entry',
    async (n) => {
      const { deps, writeBackRepo, checkMacContactsConsent } = makeDeps();
      const upload = vi
        .fn()
        .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' });
      (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };
      writeBackRepo.dequeue.mockResolvedValue(
        Array.from({ length: n }, (_, i) => ({
          id: `q${i + 1}`,
          contact_id: `c${i + 1}`,
        }))
      );
      mockBridge.getById.mockResolvedValue(
        makeAppleRecord({ first_name: 'Old' })
      );

      const result = await processWriteBackQueue(deps);

      expect(result).toEqual({
        success: true,
        data: { processed: n, succeeded: n, failed: 0, deferred: 0 },
      });
      expect(upload).toHaveBeenCalledTimes(n);
      expect(writeBackRepo.markFailed).not.toHaveBeenCalled();
      expect(checkMacContactsConsent).toHaveBeenCalledTimes(n);
    }
  );

  it('drains every entry through connector.upload when the engine port is wired — bridge.update is NEVER touched (Story 53.6 AC3)', async () => {
    // The production path since 53.6: deps.connector is the engine's
    // AppleSyncConnector port, whose upload() tags every write with
    // transactionAuthor: 'PersonalFLOW' (proven in AppleSyncConnector.test.ts
    // — this seam only sees the port, so the tag itself is applied inside
    // the connector, not visible here). The load-bearing assertions: each
    // drained entry lands on connector.upload with its resolved ident and
    // changed fields, and the legacy bridge.update fallback is never used.
    const { deps, writeBackRepo, entityGetEntity } = makeDeps();
    const upload = vi
      .fn()
      .mockResolvedValue({ remoteRef: 'apple:x', remoteVersion: 'v1' });
    (deps as WriteBackDeps).connector = { upload, deleteRemote: vi.fn() };

    writeBackRepo.dequeue.mockResolvedValue([
      { id: 'q1', contact_id: 'c1' },
      { id: 'q2', contact_id: 'c2' },
    ]);
    entityGetEntity.mockImplementation(async (id: string) => ({
      success: true,
      data: {
        id,
        type: 'Contact',
        name: 'Ada',
        properties: { first_name: id === 'c1' ? 'Ada' : 'Grace' },
        confidence: 1,
        is_current: 1,
        deleted_at: null,
      },
    }));
    mockBridge.getById.mockResolvedValue(
      makeAppleRecord({ first_name: 'Old' })
    );

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: true,
      data: { processed: 2, succeeded: 2, failed: 0, deferred: 0 },
    });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenNthCalledWith(
      1,
      APPLE_IDENT,
      expect.objectContaining({ ident: APPLE_IDENT, first_name: 'Ada' })
    );
    expect(upload).toHaveBeenNthCalledWith(
      2,
      APPLE_IDENT,
      expect.objectContaining({ ident: APPLE_IDENT, first_name: 'Grace' })
    );
    expect(mockBridge.update).not.toHaveBeenCalled();
    expect(writeBackRepo.markCompleted).toHaveBeenCalledWith('q1');
    expect(writeBackRepo.markCompleted).toHaveBeenCalledWith('q2');
  });

  it('refuses the whole queue up front — never dequeuing — when the consent gate is disabled', async () => {
    // Gap 2 at the batch entry point: the consent gate is enforced before
    // dequeue, so a disabled write-back never pulls or processes any entry.
    const { deps, writeBackRepo, isWriteBackEnabled } = makeDeps();
    isWriteBackEnabled.mockResolvedValue(false);

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({
      success: false,
      error: 'Write-back is not enabled',
    });
    expect(writeBackRepo.dequeue).not.toHaveBeenCalled();
  });

  it('returns a failure ServiceResult (not a throw) when dequeue itself fails', async () => {
    const { deps, writeBackRepo } = makeDeps();
    writeBackRepo.dequeue.mockRejectedValue(new Error('SQLITE_BUSY'));

    const result = await processWriteBackQueue(deps);

    expect(result).toEqual({ success: false, error: 'SQLITE_BUSY' });
  });
});

describe('getWriteBackQueueStats', () => {
  it('returns the repository stats on success', async () => {
    const { writeBackRepo } = makeDeps();
    writeBackRepo.getQueueStats.mockResolvedValue({
      pending: 2,
      processing: 1,
      completed: 5,
      failed: 1,
      total: 9,
    });

    const result = await getWriteBackQueueStats(
      writeBackRepo as unknown as WriteBackDeps['writeBackRepo']
    );

    expect(result).toEqual({
      success: true,
      data: { pending: 2, processing: 1, completed: 5, failed: 1, total: 9 },
    });
  });

  it('returns a failure ServiceResult when the repository throws', async () => {
    const { writeBackRepo } = makeDeps();
    writeBackRepo.getQueueStats.mockRejectedValue(new Error('SQLITE_CORRUPT'));

    const result = await getWriteBackQueueStats(
      writeBackRepo as unknown as WriteBackDeps['writeBackRepo']
    );

    expect(result).toEqual({ success: false, error: 'SQLITE_CORRUPT' });
  });
});

// ---------------------------------------------------------------------------
// Story 53.7 (AC2): union-safe email/phone diffing. These suites assert the
// reviewed ADDITIVE-UNION semantics -- Apple-only entries preserved, empty
// hydration never clears a family, same-value/different-label duplicates
// preserved -- which deliberately REPLACE the earlier destructive-replacement
// behavior. This is the user-approved write path.
// ---------------------------------------------------------------------------

describe('mapKgTypeToAppleLabel', () => {
  it.each(['work', 'home', 'mobile', 'main'])(
    'passes known label %s through unchanged',
    (type) => {
      expect(mapKgTypeToAppleLabel(type)).toBe(type);
    }
  );

  it('defaults an unrecognized KG type to "other"', () => {
    expect(mapKgTypeToAppleLabel('assistant')).toBe('other');
  });

  it('defaults undefined to "other"', () => {
    expect(mapKgTypeToAppleLabel(undefined)).toBe('other');
  });
});

describe('computeContactMethodsDiff', () => {
  it('never touches emails/phones when hydration is not wired (null)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'old@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      null
    );

    expect(changedFields).toEqual({});
    expect(syncedFieldNames).toEqual([]);
  });

  it('adds a brand-new KG email with a KG-derived label', () => {
    const apple = appleContact([]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'new@example.com', type: 'home' })],
        phones: [],
      }
    );

    expect(changedFields.emails).toEqual([
      { label: 'home', value: 'new@example.com' },
    ]);
    expect(syncedFieldNames).toContain('emails');
  });

  it('preserves an existing Apple entry custom label untouched when values match (no-op)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Assistant', value: 'a@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'a@example.com', type: 'work' })],
        phones: [],
      }
    );

    // Value set unchanged -> not included in the write payload at all.
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('preserves a custom Apple label when adding a second, brand-new KG email', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Assistant', value: 'a@example.com' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [
        hydratedEmail({ address: 'a@example.com', type: 'work' }),
        hydratedEmail({ address: 'b@example.com', type: 'home' }),
      ],
      phones: [],
    });

    expect(changedFields.emails).toEqual(
      expect.arrayContaining([
        { label: 'Assistant', value: 'a@example.com' }, // preserved, not coerced to 'work'
        { label: 'home', value: 'b@example.com' },
      ])
    );
    expect(changedFields.emails).toHaveLength(2);
  });

  it('matches emails case-insensitively / trims whitespace for label preservation', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Custom', value: 'A@Example.com' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: ' a@example.com ', type: 'work' })],
      phones: [],
    });

    // Same email once normalized -> label preserved, value unchanged too
    // (set is effectively unchanged so nothing is written).
    expect(changedFields.emails).toBeUndefined();
  });

  it('preserves an Apple-only email that KG no longer has (empty KG never clears the family — F2a/F2b)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'gone@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [],
      }
    );

    // Union semantics: an empty KG list appends nothing and clears nothing, so
    // the family is not part of the write payload at all (deletion propagation
    // is out of scope).
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('appends a new KG email while keeping an Apple-only entry KG lacks (additive union — F2a)', () => {
    const apple = appleContact([
      {
        method_type: 'email',
        subtype: 'work',
        value: 'appleonly@example.com',
      },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: 'fromkg@example.com', type: 'home' })],
      phones: [],
    });

    expect(changedFields.emails).toEqual([
      { label: 'work', value: 'appleonly@example.com' }, // preserved, not dropped
      { label: 'home', value: 'fromkg@example.com' }, // appended
    ]);
  });

  it('preserves two Apple entries that normalize to the same value under different labels (F2c)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      { method_type: 'email', subtype: 'home', value: 'a@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'a@example.com', type: 'work' })],
        phones: [],
      }
    );

    // The old Map-by-key collapsed the two same-value/different-label entries
    // to the last one, silently dropping the 'work' dupe on the next write.
    // Union semantics keep BOTH; the KG value is already present so nothing is
    // appended and no write happens.
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('adds a brand-new phone and preserves formatting-insensitive matches for existing ones', () => {
    const apple = appleContact([
      { method_type: 'phone', subtype: 'Work Direct', value: '(555) 123-4567' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [
          hydratedPhone({ number: '5551234567', type: 'mobile' }), // same digits, different formatting
          hydratedPhone({ number: '+15559876543', type: 'main' }),
        ],
      }
    );

    expect(changedFields.phones).toEqual(
      expect.arrayContaining([
        // Matched by digits-only key -- existing entry passed through
        // VERBATIM (label AND original Apple formatting), no spurious
        // rewrite for a purely cosmetic formatting difference.
        { label: 'Work Direct', value: '(555) 123-4567' },
        { label: 'main', value: '+15559876543' },
      ])
    );
    expect(syncedFieldNames).toContain('phones');
  });

  it('is a no-op for phones when the desired set exactly matches the current set', () => {
    const apple = appleContact([
      { method_type: 'phone', subtype: 'mobile', value: '+15551234567' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [hydratedPhone({ number: '+15551234567', type: 'mobile' })],
      }
    );

    expect(changedFields.phones).toBeUndefined();
    expect(syncedFieldNames).not.toContain('phones');
  });

  it('never mixes emails changes into the phones key or vice versa', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      { method_type: 'phone', subtype: 'mobile', value: '+15551234567' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: 'new@example.com', type: 'work' })],
      phones: [hydratedPhone({ number: '+15551234567', type: 'mobile' })], // unchanged
    });

    expect(changedFields.emails).toBeDefined();
    expect(changedFields.phones).toBeUndefined();
  });
});

describe('syncContactToApple -- Story 53.7 AC2 integration', () => {
  // Scoped deps helper for the AC2 email/phone integration cases. Includes the
  // reconciled Side A guarantees (`conflictRepo` open-conflict re-consult +
  // `isWriteBackEnabled` consent gate) so the write path reaches the union
  // diffing rather than short-circuiting: no open conflict, consent granted.
  function makeDeps(overrides: Partial<WriteBackDeps> = {}): WriteBackDeps {
    return {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: { first_name: 'Jonathan' } },
        }),
      } as unknown as WriteBackDeps['entityService'],
      syncStateRepo: {
        findByContactId: vi.fn().mockResolvedValue({
          id: 's1',
          contact_id: 'c1',
          apple_identifier: 'APPLE-1',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          last_synced: new Date(),
          metadata: {},
        }),
        save: vi.fn(),
      } as unknown as WriteBackDeps['syncStateRepo'],
      sourceRecordRepo: {
        getByEntity: vi.fn().mockReturnValue([]),
      } as unknown as WriteBackDeps['sourceRecordRepo'],
      writeBackRepo: {} as WriteBackDeps['writeBackRepo'],
      connector: null,
      conflictRepo: {
        getOpen: vi.fn().mockReturnValue(undefined),
      } as unknown as WriteBackDeps['conflictRepo'],
      isWriteBackEnabled: vi.fn().mockResolvedValue(true),
      // Story 62.4: consent allows, so the write path is reachable.
      checkMacContactsConsent: vi.fn().mockResolvedValue('allow'),
      isMacOS: () => true,
      contactHydration: null,
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes emails/phones through the engine connector when contactHydration is wired', async () => {
    mockBridge.getById.mockResolvedValue(appleContact([]));
    const upload = vi
      .fn()
      .mockResolvedValue({ remoteRef: 'APPLE-1', remoteVersion: 'v1' });

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} }, // no scalar changes
        }),
      } as unknown as WriteBackDeps['entityService'],
      connector: { upload, deleteRemote: vi.fn() },
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: {
              emails: [
                hydratedEmail({ address: 'new@example.com', type: 'home' }),
              ],
              phones: [
                hydratedPhone({ number: '+15551234567', type: 'mobile' }),
              ],
            },
          },
        }),
      },
    });

    const result = await syncContactToApple(deps, 'c1');

    expect(result.success).toBe(true);
    expect(result.data?.synced_fields).toEqual(
      expect.arrayContaining(['emails', 'phones'])
    );
    expect(upload).toHaveBeenCalledWith(
      'APPLE-1',
      expect.objectContaining({
        emails: [{ label: 'home', value: 'new@example.com' }],
        phones: [{ label: 'mobile', value: '+15551234567' }],
      })
    );
  });

  it('never includes emails/phones keys in the update payload when contactHydration is absent', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'kept@example.com' },
      ])
    );
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({ contactHydration: null }); // scalar first_name differs (Jonathan vs unset)

    await syncContactToApple(deps, 'c1');

    expect(mockBridge.update).toHaveBeenCalledTimes(1);
    const [, payload] = mockBridge.update.mock.calls[0];
    expect(payload).not.toHaveProperty('emails');
    expect(payload).not.toHaveProperty('phones');
    // The unmanaged Apple-side email must never be touched/cleared.
    expect(payload.first_name).toBe('Jonathan');
  });

  it('falls back to bridge.update with emails/phones when no engine connector is wired', async () => {
    mockBridge.getById.mockResolvedValue(appleContact([]));
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} },
        }),
      } as unknown as WriteBackDeps['entityService'],
      connector: null,
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: { emails: [hydratedEmail()], phones: [] },
          },
        }),
      },
    });

    await syncContactToApple(deps, 'c1');

    expect(mockBridge.update).toHaveBeenCalledWith(
      'APPLE-1',
      expect.objectContaining({
        emails: [{ label: 'work', value: 'a@example.com' }],
      })
    );
  });

  it('is a no-op (no bridge call) when neither scalar fields nor contact methods changed', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      ])
    );

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} },
        }),
      } as unknown as WriteBackDeps['entityService'],
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: {
              emails: [
                hydratedEmail({ address: 'a@example.com', type: 'work' }),
              ],
              phones: [],
            },
          },
        }),
      },
    });

    const result = await syncContactToApple(deps, 'c1');

    expect(result.data?.synced_fields).toEqual([]);
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('skips emails/phones diffing gracefully when hydration reports failure', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'kept@example.com' },
      ])
    );
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({
      contactHydration: {
        hydrateContact: vi
          .fn()
          .mockResolvedValue({ success: false, error: 'boom' }),
      },
    });

    await syncContactToApple(deps, 'c1');

    const [, payload] = mockBridge.update.mock.calls[0];
    expect(payload).not.toHaveProperty('emails');
  });
});
