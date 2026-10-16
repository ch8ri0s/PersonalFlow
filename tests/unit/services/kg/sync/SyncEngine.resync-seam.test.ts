// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.3 — the `isFullResync` engine seam (AC4/AC5). Unit-level proof,
 * independent of the provider fixtures: a full-resync run authoritatively
 * sweeps a previously-synced remote-present ident that the fresh
 * enumeration does not reassert, and the StorageEmpty rail (NFR-AR4) does
 * not treat that sweep as the glitch it otherwise guards against.
 *
 * DW-46 — an EMPTY full resync is not trusted on the seam alone: a full
 * re-listing of zero remote items against a base that still holds remote
 * rows aborts with `full-resync-empty` (nothing written, cursor withheld)
 * unless the connector opts in via `confirmsGenuineEmpty()`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { contentHash } from '../../../../../src/services/kg/sync/contentHash';
import type {
  ConnectorEvent,
  RawRecord,
  SyncStatusRow,
} from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from './fakes/FakeConnector';
import { FakeLocalStore } from './fakes/FakeLocalStore';
import { FakeStatusStore } from './fakes/FakeStatusStore';

const SOURCE = 'test:resync-seam';

const P_A: RawRecord = { ident: 'a', name: 'alice' };
const P_B: RawRecord = { ident: 'b', name: 'bob' };
const P_C: RawRecord = { ident: 'c', name: 'cara' };

function h(record: RawRecord): string {
  return contentHash(record);
}

function baseRow(
  partial: Partial<SyncStatusRow> & { ident: string }
): SyncStatusRow {
  return {
    source: SOURCE,
    ident: partial.ident,
    remote_ref: partial.remote_ref ?? null,
    remote_version: partial.remote_version ?? null,
    local_version: partial.local_version ?? null,
    content_hash_remote: partial.content_hash_remote ?? null,
    content_hash_local: partial.content_hash_local ?? null,
    tombstoned_at: partial.tombstoned_at ?? null,
  };
}

/** The created event a full re-listing emits for an unchanged item. */
function reassert(payload: RawRecord): ConnectorEvent {
  return {
    kind: 'created',
    ident: payload.ident,
    remoteVersion: 'rv1',
    payload,
  };
}

describe('SyncEngine isFullResync seam (Story 53.3 AC4/AC5)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  /** Seed base rows for items converged on both sides at v1. */
  function seedBase(payloads: RawRecord[]): void {
    status.seed(
      payloads.map((payload) =>
        baseRow({
          ident: payload.ident,
          remote_version: 'rv1',
          local_version: 'lv1',
          content_hash_remote: h(payload),
          content_hash_local: h(payload),
        })
      )
    );
  }

  /** Seed base rows AND the matching local records (fully converged). */
  function seedSynced(payloads: RawRecord[]): void {
    seedBase(payloads);
    local.seed(
      payloads.map((payload) => ({
        ident: payload.ident,
        version: 'lv1',
        payload,
      }))
    );
  }

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
  });

  it('sweeps an unreasserted remote item during a full resync whose listing is NOT empty (propagates delete locally)', async () => {
    seedSynced([P_A, P_B]);
    // Full resync stream reasserts 'b' but NOTHING for 'a' -- 'a' was deleted
    // remotely while the token was invalid. No explicit @removed/tombstone
    // event arrives (the provider doesn't know what's missing); the engine
    // must infer it from the authoritative full listing's silence.
    const confirmsGenuineEmpty = vi.fn(() => true);
    const connector = new FakeConnector(SOURCE, {
      events: [reassert(P_B)],
      isFullResync: true,
      newToken: 'tok-after-resync',
      confirmsGenuineEmpty,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones).toEqual(['a']);
    expect(status.getOne(SOURCE, 'a')?.tombstoned_at).not.toBeNull();
    expect(status.getOne(SOURCE, 'b')?.tombstoned_at).toBeNull();
    expect(summary.applied).toBe(1);
    expect(summary.newToken).toBe('tok-after-resync');
    // The DW-46 proof is consulted only for an EMPTY listing.
    expect(confirmsGenuineEmpty).not.toHaveBeenCalled();
  });

  it('does NOT sweep on an ordinary incremental run (no event = unchanged, existing 53.1 behavior)', async () => {
    seedSynced([P_A]);
    const connector = new FakeConnector(SOURCE, {
      events: [],
      isFullResync: false,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones).toEqual([]);
    expect(summary.applied).toBe(0);
    expect(summary.skipped).toBe(1);
  });

  describe('DW-46: a full resync that enumerates ZERO remote items', () => {
    it.each([
      ['does not implement confirmsGenuineEmpty()', undefined],
      ['answers false', () => false],
      ['resolves false', () => Promise.resolve(false)],
    ])(
      'aborts with full-resync-empty, writing nothing, when the connector %s',
      async (_label, confirmsGenuineEmpty) => {
        seedSynced([P_A, P_B]);
        // A local-only item that would otherwise be uploaded: proves the
        // abort holds the WHOLE run, not just the sweep.
        local.seed([{ ident: 'c', version: 'lv-c', payload: P_C }]);
        // The transient-glitch shape: a full re-listing that comes back
        // empty while the base still owns two remote-present rows.
        const connector = new FakeConnector(SOURCE, {
          events: [],
          isFullResync: true,
          newToken: 'tok-must-not-persist',
          confirmsGenuineEmpty,
        });

        const summary = await engine.run(connector);

        expect(summary.aborted).toEqual({
          reason: 'full-resync-empty',
          source: SOURCE,
          side: 'remote',
        });
        // Nothing committed on either side, and the cursor is withheld so
        // the next run re-lists from the same point.
        expect(local.tombstones).toEqual([]);
        expect(local.writes).toEqual([]);
        expect(connector.uploads).toEqual([]);
        expect(connector.deletes).toEqual([]);
        expect(status.upsertCalls).toBe(0);
        expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
        expect(status.getOne(SOURCE, 'b')?.tombstoned_at).toBeNull();
        expect(summary.applied).toBe(0);
        expect(summary.newToken).toBeUndefined();
      }
    );

    it('sweeps every previously-synced item once the connector confirms the remote is genuinely empty (opt-in)', async () => {
      seedSynced([P_A, P_B]);
      const confirmsGenuineEmpty = vi.fn(() => Promise.resolve(true));
      const connector = new FakeConnector(SOURCE, {
        events: [],
        isFullResync: true,
        newToken: 'tok-after-resync',
        confirmsGenuineEmpty,
      });

      const summary = await engine.run(connector);

      expect(confirmsGenuineEmpty).toHaveBeenCalledTimes(1);
      expect(summary.aborted).toBeNull();
      expect(local.tombstones.sort()).toEqual(['a', 'b']);
      expect(status.getOne(SOURCE, 'a')?.tombstoned_at).not.toBeNull();
      expect(status.getOne(SOURCE, 'b')?.tombstoned_at).not.toBeNull();
      expect(summary.applied).toBe(2);
      expect(summary.newToken).toBe('tok-after-resync');
    });

    it('a confirmed-empty remote still trips the LOCAL StorageEmpty rail when the local side emptied too', async () => {
      seedBase([P_A]); // no local records: the local side listed zero
      const connector = new FakeConnector(SOURCE, {
        events: [],
        isFullResync: true,
        confirmsGenuineEmpty: () => true,
      });

      const summary = await engine.run(connector);

      expect(summary.aborted).toEqual({
        reason: 'storage-empty',
        source: SOURCE,
        side: 'local',
      });
      expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
    });

    it('a rejected confirmsGenuineEmpty() rejects the run before any write', async () => {
      seedSynced([P_A]);
      const connector = new FakeConnector(SOURCE, {
        events: [],
        isFullResync: true,
        confirmsGenuineEmpty: () => Promise.reject(new Error('probe failed')),
      });

      await expect(engine.run(connector)).rejects.toThrow('probe failed');

      expect(local.tombstones).toEqual([]);
      expect(status.upsertCalls).toBe(0);
      expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
    });
  });

  it('trips the StorageEmpty rail for a genuine remote-empty glitch with NO resync signal', async () => {
    seedSynced([P_A]);
    // Genuine glitch: the remote side actually reports 'a' gone -- via an
    // EXPLICIT deleted event (the only way to drive remote presence to zero
    // without the resync seam; silent no-event absence just mirrors base,
    // per buildRemoteState) -- through an ORDINARY incremental delta
    // (isFullResync: false). This is the shape the rail (NFR-AR4) must
    // catch: no resync signal accompanies the disappearance.
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'a' }],
      isFullResync: false,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(local.tombstones).toEqual([]); // aborted -- nothing committed
  });

  it('confirmsGenuineEmpty() cannot override the ordinary StorageEmpty rail on an incremental run', async () => {
    seedSynced([P_A]);
    const confirmsGenuineEmpty = vi.fn(() => true);
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'a' }],
      isFullResync: false,
      confirmsGenuineEmpty,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(confirmsGenuineEmpty).not.toHaveBeenCalled();
    expect(local.tombstones).toEqual([]);
  });

  it('the SAME remote-gone event under isFullResync is held with a DISTINCT reason (full-resync-empty), and swept once the connector confirms -- the seam still distinguishes resync from the glitch above', async () => {
    // Identical connector event script to the glitch test above -- ONLY
    // isFullResync flips from false to true. Proves the seam, not the event
    // shape, decides which rail answers: an empty resync is reported as
    // `full-resync-empty`, never as the ordinary `storage-empty` glitch.
    seedSynced([P_A]);
    const held = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'a' }],
      isFullResync: true,
    });

    const heldSummary = await engine.run(held);

    expect(heldSummary.aborted).toEqual({
      reason: 'full-resync-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(local.tombstones).toEqual([]);

    const confirmed = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'a' }],
      isFullResync: true,
      confirmsGenuineEmpty: () => true,
    });

    const summary = await engine.run(confirmed);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones).toEqual(['a']);
    expect(summary.applied).toBe(1);
  });

  it('local-only item (never synced to remote) survives a full resync untouched', async () => {
    const local1: RawRecord = { ident: 'local-only', name: 'zed' };
    // No base row at all for 'local-only' -- it was never synced.
    local.seed([{ ident: 'local-only', version: 'lv1', payload: local1 }]);
    const connector = new FakeConnector(SOURCE, {
      events: [],
      isFullResync: true,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones).toEqual([]);
    // It gets uploaded (seeded to remote), not swept.
    expect(connector.uploads.map((u) => u.ident)).toEqual(['local-only']);
    expect(summary.applied).toBe(1);
  });
});
