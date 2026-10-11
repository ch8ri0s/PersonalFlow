// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.3 — the `isFullResync` engine seam (AC4/AC5). Unit-level proof,
 * independent of the provider fixtures: a full-resync run authoritatively
 * sweeps a previously-synced remote-present ident that the fresh
 * enumeration does not reassert, and the StorageEmpty rail (NFR-AR4) does
 * not treat that sweep as the glitch it otherwise guards against.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { contentHash } from '../../../../../src/services/kg/sync/contentHash';
import type {
  RawRecord,
  SyncStatusRow,
} from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from './fakes/FakeConnector';
import { FakeLocalStore } from './fakes/FakeLocalStore';
import { FakeStatusStore } from './fakes/FakeStatusStore';

const SOURCE = 'test:resync-seam';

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

describe('SyncEngine isFullResync seam (Story 53.3 AC4/AC5)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
  });

  it('sweeps an unreasserted remote item during a full resync (propagates delete locally)', async () => {
    const p1: RawRecord = { ident: 'a', name: 'alice' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p1),
        content_hash_local: h(p1),
      }),
    ]);
    local.seed([{ ident: 'a', version: 'lv1', payload: p1 }]);
    // Full resync stream reasserts NOTHING for 'a' -- it was deleted remotely
    // while the token was invalid. No explicit @removed/tombstone event
    // arrives (the provider doesn't know what's missing); the engine must
    // infer it from the authoritative full listing's silence.
    const connector = new FakeConnector(SOURCE, {
      events: [],
      isFullResync: true,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones).toEqual(['a']);
    expect(summary.applied).toBe(1);
  });

  it('does NOT sweep on an ordinary incremental run (no event = unchanged, existing 53.1 behavior)', async () => {
    const p1: RawRecord = { ident: 'a', name: 'alice' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p1),
        content_hash_local: h(p1),
      }),
    ]);
    local.seed([{ ident: 'a', version: 'lv1', payload: p1 }]);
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

  it('does not trip the StorageEmpty rail when a full resync legitimately re-enumerates to zero remote items', async () => {
    const p1: RawRecord = { ident: 'a', name: 'alice' };
    const p2: RawRecord = { ident: 'b', name: 'bob' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p1),
        content_hash_local: h(p1),
      }),
      baseRow({
        ident: 'b',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p2),
        content_hash_local: h(p2),
      }),
    ]);
    local.seed([
      { ident: 'a', version: 'lv1', payload: p1 },
      { ident: 'b', version: 'lv1', payload: p2 },
    ]);
    // Authoritative full resync: nothing reasserted for either ident.
    const connector = new FakeConnector(SOURCE, {
      events: [],
      isFullResync: true,
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(local.tombstones.sort()).toEqual(['a', 'b']);
  });

  it('trips the StorageEmpty rail for a genuine remote-empty glitch with NO resync signal', async () => {
    const p1: RawRecord = { ident: 'a', name: 'alice' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p1),
        content_hash_local: h(p1),
      }),
    ]);
    local.seed([{ ident: 'a', version: 'lv1', payload: p1 }]);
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

  it('the SAME remote-gone event is swept (not aborted) once isFullResync is true -- the seam is the ONLY thing distinguishing legitimate resync from the glitch above', async () => {
    const p1: RawRecord = { ident: 'a', name: 'alice' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(p1),
        content_hash_local: h(p1),
      }),
    ]);
    local.seed([{ ident: 'a', version: 'lv1', payload: p1 }]);
    // Identical connector event script to the glitch test above -- ONLY
    // isFullResync flips from false to true. Proves the seam, not the event
    // shape, is what distinguishes a legitimate resync from the glitch.
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'a' }],
      isFullResync: true,
    });

    const summary = await engine.run(connector);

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
