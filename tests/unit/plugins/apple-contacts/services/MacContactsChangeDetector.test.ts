// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for MacContactsChangeDetector — pins the incremental-sync token
 * round-trip introduced for issue #591:
 *
 * - the persisted store-wide change-history token is loaded from settings
 *   (key `macContacts.changeHistoryToken`) and passed to the bridge
 * - the bridge's `nextToken` is persisted back after a successful run
 * - a full-sync bootstrap pass seeds the per-contact baseline (hash +
 *   field_snapshot) instead of flooding the change queue with empty-diff
 *   'new_fields' entries (import writes neither)
 * - genuine incremental changes still queue diffs / deletes as before
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  MacContactsChangeDetector,
  CHANGE_HISTORY_TOKEN_KEY,
} from '../../../../../src/plugins/apple-contacts/services/MacContactsChangeDetector';
import type {
  MacContactRecord,
  MacContactsChanges,
} from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';
import type { SyncState } from '../../../../../src/types/sync';

const CONTACT: MacContactRecord = {
  id: 'apple-1',
  first_name: 'Ada',
  last_name: 'Lovelace',
  organization: 'Analytical Engines',
  job_title: 'Engineer',
  methods: [
    { method_type: 'email', value: 'ada@example.com' },
    { method_type: 'phone', value: '+41791234567' },
  ],
};

function makeSyncState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    id: '5f0f7a3e-0000-4000-8000-000000000001',
    contact_id: 'c0ffee00-0000-4000-8000-000000000001',
    apple_identifier: 'apple-1',
    change_token: null,
    last_synced: new Date('2026-07-01T00:00:00.000Z'),
    sync_status: 'synced',
    sync_direction: 'from_apple',
    conflict_data: null,
    metadata: {},
    ...overrides,
  };
}

function makeHarness(options: {
  bridgeResult?: MacContactsChanges;
  syncState?: SyncState | null;
  storedToken?: string;
}) {
  const getChanges = vi
    .fn<(sinceToken?: string) => Promise<MacContactsChanges>>()
    .mockResolvedValue(
      options.bridgeResult ?? { contacts: [], deletes: [], fullSync: false }
    );

  const syncStateRepo = {
    findByAppleId: vi.fn().mockResolvedValue(options.syncState ?? null),
    save: vi.fn().mockResolvedValue(undefined),
    findAll: vi.fn().mockResolvedValue([]),
  };

  const changeQueueRepo = {
    save: vi.fn().mockResolvedValue(undefined),
  };

  const tokenStore = {
    getSetting: vi.fn().mockResolvedValue({
      success: options.storedToken !== undefined,
      data: options.storedToken,
    }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
  };

  const detector = new MacContactsChangeDetector(
    { getChanges },
    syncStateRepo as any,
    changeQueueRepo as any,
    tokenStore
  );

  return { detector, getChanges, syncStateRepo, changeQueueRepo, tokenStore };
}

describe('MacContactsChangeDetector — change-history token round-trip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes the persisted change-history token to the bridge', async () => {
    const h = makeHarness({ storedToken: 'STORED_TOKEN' });

    await h.detector.detectChanges();

    expect(h.tokenStore.getSetting).toHaveBeenCalledWith(
      CHANGE_HISTORY_TOKEN_KEY
    );
    expect(h.getChanges).toHaveBeenCalledWith('STORED_TOKEN');
  });

  it('requests a full sync (undefined token) when nothing is persisted', async () => {
    const h = makeHarness({});

    await h.detector.detectChanges();

    expect(h.getChanges).toHaveBeenCalledWith(undefined);
  });

  it('persists the returned nextToken after a successful run', async () => {
    const h = makeHarness({
      bridgeResult: {
        contacts: [],
        deletes: [],
        nextToken: 'NEW_TOKEN',
        fullSync: true,
      },
    });

    await h.detector.detectChanges();

    expect(h.tokenStore.setSetting).toHaveBeenCalledWith({
      key: CHANGE_HISTORY_TOKEN_KEY,
      value: 'NEW_TOKEN',
      category: 'integrations',
    });
  });

  it('does not persist a token when the bridge returns none', async () => {
    const h = makeHarness({
      bridgeResult: { contacts: [], deletes: [], fullSync: false },
    });

    await h.detector.detectChanges();

    expect(h.tokenStore.setSetting).not.toHaveBeenCalled();
  });

  it('does not persist a token when the bridge call throws', async () => {
    const h = makeHarness({});
    h.getChanges.mockRejectedValue(new Error('helper crashed'));

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(0);
    expect(h.tokenStore.setSetting).not.toHaveBeenCalled();
  });
});

describe('MacContactsChangeDetector — full-sync bootstrap baseline seeding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('seeds hash + field_snapshot instead of queueing new_fields on full sync without a baseline', async () => {
    const syncState = makeSyncState();
    const h = makeHarness({
      bridgeResult: {
        contacts: [CONTACT],
        deletes: [],
        nextToken: 'TOK',
        fullSync: true,
      },
      syncState,
    });

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(0);
    expect(h.changeQueueRepo.save).not.toHaveBeenCalled();
    expect(h.syncStateRepo.save).toHaveBeenCalledTimes(1);
    expect(h.syncStateRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: syncState.id,
        apple_identifier: 'apple-1',
        change_token: h.detector.computeContactHash(CONTACT),
        metadata: expect.objectContaining({
          field_snapshot: expect.objectContaining({
            given_name: 'Ada',
            family_name: 'Lovelace',
            organization_name: 'Analytical Engines',
            emails: ['ada@example.com'],
          }),
        }),
      })
    );
  });

  it('does not re-seed or queue when the stored hash matches the contact', async () => {
    const h0 = makeHarness({});
    const hash = h0.detector.computeContactHash(CONTACT);
    const h = makeHarness({
      bridgeResult: {
        contacts: [CONTACT],
        deletes: [],
        nextToken: 'TOK',
        fullSync: true,
      },
      syncState: makeSyncState({ change_token: hash }),
    });

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(0);
    expect(h.changeQueueRepo.save).not.toHaveBeenCalled();
    expect(h.syncStateRepo.save).not.toHaveBeenCalled();
  });

  it('still queues new_fields for an incremental change with no baseline', async () => {
    const h = makeHarness({
      bridgeResult: {
        contacts: [CONTACT],
        deletes: [],
        nextToken: 'TOK',
        fullSync: false,
      },
      syncState: makeSyncState(),
    });

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(1);
    expect(h.changeQueueRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        change_type: 'new_fields',
        contact_id: 'c0ffee00-0000-4000-8000-000000000001',
        field_diffs: [],
      })
    );
    expect(h.syncStateRepo.save).not.toHaveBeenCalled();
  });
});

describe('MacContactsChangeDetector — diff and delete behavior preserved', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('queues field_update diffs when a snapshot exists', async () => {
    const syncState = makeSyncState({
      metadata: {
        field_snapshot: {
          given_name: 'Adah',
          family_name: 'Lovelace',
          organization_name: 'Analytical Engines',
          job_title: 'Engineer',
          emails: ['ada@example.com'],
          phones: ['+41791234567'],
        },
      },
    });
    const h = makeHarness({
      bridgeResult: {
        contacts: [CONTACT],
        deletes: [],
        nextToken: 'TOK',
        fullSync: false,
      },
      syncState,
    });

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(1);
    expect(h.changeQueueRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        change_type: 'field_update',
        field_diffs: expect.arrayContaining([
          expect.objectContaining({
            field_name: 'given_name',
            old_value: 'Adah',
            new_value: 'Ada',
          }),
        ]),
      })
    );
  });

  it('queues a deleted change for delete events', async () => {
    const h = makeHarness({
      bridgeResult: {
        contacts: [],
        deletes: ['apple-1'],
        nextToken: 'TOK',
        fullSync: false,
      },
      syncState: makeSyncState(),
    });

    const result = await h.detector.detectChanges();

    expect(result.total).toBe(1);
    expect(h.changeQueueRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        change_type: 'deleted',
        contact_id: 'c0ffee00-0000-4000-8000-000000000001',
      })
    );
  });
});
