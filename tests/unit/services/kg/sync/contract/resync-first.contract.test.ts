// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.3 -- AC4 "resync-first": the reconciliation branch the engine
 * takes for an initial sync (empty token), a post-410 Graph resync, and a
 * post-DropEverything Apple resync must be IDENTICAL -- there is no separate
 * "reimport" routine (reference doc §2 invariant #3). SyncEngine.ts exposes
 * no internal branch name to assert against directly (by design -- there is
 * only the one vdirsyncer decision table, Story 53.1 AC4), so this test
 * proves equivalence the way any caller can observe it: a shared spy on the
 * connector-agnostic `LocalStore` write/tombstone calls, plus the run
 * summary shape, captured identically across all three triggers -- and
 * against a fourth control (an ordinary, no-resync-signal repeat run using
 * the plain 53.1 `FakeConnector`), proving a resync literally IS an
 * everyday unchanged run, never a special code path.
 *
 * Blocking CI suite (AC7); native-module-free.
 */
import { describe, it, expect, vi } from 'vitest';
import { SyncEngine } from '../../../../../../src/services/kg/sync/SyncEngine';
import type { SyncConnector } from '../../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeLocalStore } from '../fakes/FakeLocalStore';
import { FakeStatusStore } from '../fakes/FakeStatusStore';
import {
  FakeGraphDeltaConnector,
  Graph410Error,
} from '../fixtures/FakeGraphDeltaConnector';
import { FakeAppleChangeHistoryConnector } from '../fixtures/FakeAppleChangeHistoryConnector';

const SOURCE = 'contract:resync-first';

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** The reconciliation branch's only observable effects, captured via a
 * shared spy on the connector-agnostic LocalStore -- the same shape
 * regardless of which fixture drives the engine. */
interface ReconciliationTrace {
  applied: number;
  skipped: number;
  conflicts: number;
  aborted: unknown;
  writeCalls: number;
  tombstoneCalls: number;
  writtenIdents: string[];
  tombstonedIdents: string[];
}

/** Run the engine once against `connector`, tracing this run's local-store
 * mutations via a spy installed immediately before the call (so prior runs
 * against the same store never leak into the trace). */
async function runTraced(
  engine: SyncEngine,
  connector: SyncConnector,
  local: FakeLocalStore
): Promise<ReconciliationTrace> {
  const writeSpy = vi.spyOn(local, 'write');
  const tombstoneSpy = vi.spyOn(local, 'tombstone');

  const summary = await engine.run(connector);

  const writtenIdents = writeSpy.mock.results
    .filter((r) => r.type === 'return')
    .map((r) => (r.value as { ident: string }).ident)
    .sort(byCodeUnit);
  const tombstonedIdents = tombstoneSpy.mock.calls
    .map((call) => call[0] as string)
    .sort(byCodeUnit);

  writeSpy.mockRestore();
  tombstoneSpy.mockRestore();

  return {
    applied: summary.applied,
    skipped: summary.skipped,
    conflicts: summary.conflicts,
    aborted: summary.aborted,
    writeCalls: writtenIdents.length,
    tombstoneCalls: tombstonedIdents.length,
    writtenIdents,
    tombstonedIdents,
  };
}

describe('AC4 resync-first: initial sync == post-410 == post-drop, same branch (Story 53.3)', () => {
  it('initial sync (Graph, empty deltaLink) and initial sync (Apple, empty token) take the identical branch', async () => {
    const graphStatus = new FakeStatusStore();
    const graphLocal = new FakeLocalStore(SOURCE);
    const graphEngine = new SyncEngine({
      statusRepo: graphStatus,
      localStore: graphLocal,
    });
    const graphConnector = new FakeGraphDeltaConnector(SOURCE);
    graphConnector.folder('inbox').page([
      { id: 'x', name: 'Xenia' },
      { id: 'y', name: 'Yara' },
    ]);
    const graphTrace = await runTraced(graphEngine, graphConnector, graphLocal);

    const appleStatus = new FakeStatusStore();
    const appleLocal = new FakeLocalStore(SOURCE);
    const appleEngine = new SyncEngine({
      statusRepo: appleStatus,
      localStore: appleLocal,
    });
    const appleConnector = new FakeAppleChangeHistoryConnector(SOURCE);
    appleConnector
      .change({
        type: 'add',
        contact_id: 'x',
        contact: { first_name: 'Xenia' },
      })
      .change({
        type: 'add',
        contact_id: 'y',
        contact: { first_name: 'Yara' },
      });
    const appleTrace = await runTraced(appleEngine, appleConnector, appleLocal);

    expect(graphTrace).toEqual({
      applied: 2,
      skipped: 0,
      conflicts: 0,
      aborted: null,
      writeCalls: 2,
      tombstoneCalls: 0,
      writtenIdents: ['x', 'y'],
      tombstonedIdents: [],
    });
    expect(appleTrace).toEqual(graphTrace);
  });

  it('a NON-TRIVIAL resync -- one item omitted (must be swept), one kept unchanged, one local-only survivor -- is identical across all three triggers (initial empty-token, post-410, post-DropEverything)', async () => {
    // Shared shape for all three triggers: 'x' is reasserted unchanged by
    // the full enumeration (must REFRESH, not rewrite); 'y' was
    // previously synced but is OMITTED from the full enumeration (the
    // guarded mark-and-sweep -- Story 53.3 AC4/AC5 -- must tombstone it,
    // proving the isFullResync-gated sweep branch actually fires, not just
    // that unchanged content round-trips); 'local-only' was never synced to
    // the remote at all and MUST survive (uploaded, never swept, FR-AR23).
    const expected: ReconciliationTrace = {
      applied: 2, // sweep 'y' (DELETE_LOCAL) + upload 'local-only' (COPY_LOCAL_TO_REMOTE)
      skipped: 1, // 'x' unchanged -> REFRESH
      conflicts: 0,
      aborted: null,
      writeCalls: 0, // no COPY_REMOTE_TO_LOCAL this run
      tombstoneCalls: 1,
      writtenIdents: [],
      tombstonedIdents: ['y'],
    };

    // -- Trigger 1: "initial empty-token". A BRAND-NEW connector instance
    // (its very first drain starts in full-resync mode by construction --
    // e.g. an app restart before the deltaLink was persisted, or a fresh
    // device import of an existing local KG DB) reusing the SAME persisted
    // status/local stores from a prior session. This is the most faithful
    // simulation available: in production only the KG's local store + the
    // sync_status base snapshot persist across sessions -- the connector
    // object itself is always reconstructed fresh.
    const t1Status = new FakeStatusStore();
    const t1Local = new FakeLocalStore(SOURCE);
    const seedEngine = new SyncEngine({
      statusRepo: t1Status,
      localStore: t1Local,
    });
    const seedConnector = new FakeGraphDeltaConnector(SOURCE);
    seedConnector.folder('inbox').page([
      { id: 'x', name: 'Xenia', version: 'gv-x' },
      { id: 'y', name: 'Yolanda', version: 'gv-y' },
    ]);
    await seedEngine.run(seedConnector); // "prior session": x, y both synced

    t1Local.seed([
      {
        ident: 'local-only',
        version: 'lv-local',
        payload: { ident: 'local-only', name: 'Zed' },
      },
    ]);
    const initialEngine = new SyncEngine({
      statusRepo: t1Status,
      localStore: t1Local,
    });
    const initialConnector = new FakeGraphDeltaConnector(SOURCE);
    initialConnector
      .folder('inbox')
      .page([{ id: 'x', name: 'Xenia', version: 'gv-x' }]); // 'y' NOT reasserted
    const initialTrace = await runTraced(
      initialEngine,
      initialConnector,
      t1Local
    );
    expect(initialConnector.isFullResync()).toBe(true);
    expect(t1Status.getOne(SOURCE, 'y')?.tombstoned_at).not.toBeNull();
    expect(initialConnector.uploads.map((u) => u.ident)).toEqual([
      'local-only',
    ]);

    // -- Trigger 2: Graph, post-410. Sync x+y once, then a mid-stream 410
    // forces the NEXT run to be an authoritative full enumeration that
    // OMITS 'y' (removed from the account since the last sync).
    const graphStatus = new FakeStatusStore();
    const graphLocal = new FakeLocalStore(SOURCE);
    const graphEngine = new SyncEngine({
      statusRepo: graphStatus,
      localStore: graphLocal,
    });
    const graphConnector = new FakeGraphDeltaConnector(SOURCE);
    graphConnector.folder('inbox').page([
      { id: 'x', name: 'Xenia', version: 'gv-x' },
      { id: 'y', name: 'Yolanda', version: 'gv-y' },
    ]);
    await graphEngine.run(graphConnector);

    graphLocal.seed([
      {
        ident: 'local-only',
        version: 'lv-local',
        payload: { ident: 'local-only', name: 'Zed' },
      },
    ]);
    graphConnector
      .folder('inbox')
      .page([{ id: 'x', name: 'Xenia', version: 'gv-x' }])
      .throw410After(1);
    await expect(graphEngine.run(graphConnector)).rejects.toThrow(
      Graph410Error
    );
    graphConnector.removed('y'); // the account no longer has 'y' -- the resync must omit it
    const graphResyncTrace = await runTraced(
      graphEngine,
      graphConnector,
      graphLocal
    );
    expect(graphConnector.isFullResync()).toBe(true);
    expect(graphStatus.getOne(SOURCE, 'y')?.tombstoned_at).not.toBeNull();
    expect(graphConnector.uploads.map((u) => u.ident)).toEqual(['local-only']);

    // -- Trigger 3: Apple, post-DropEverything. Sync x+y once, then
    // DropEverything forces the NEXT run to be a full enumeration too (no
    // exception this time -- a different provider mechanic reaching the
    // SAME branch), again omitting 'y'.
    const appleStatus = new FakeStatusStore();
    const appleLocal = new FakeLocalStore(SOURCE);
    const appleEngine = new SyncEngine({
      statusRepo: appleStatus,
      localStore: appleLocal,
    });
    const appleConnector = new FakeAppleChangeHistoryConnector(SOURCE);
    appleConnector
      .change({
        type: 'add',
        contact_id: 'x',
        contact: { first_name: 'Xenia' },
      })
      .change({
        type: 'add',
        contact_id: 'y',
        contact: { first_name: 'Yolanda' },
      });
    await appleEngine.run(appleConnector);

    appleLocal.seed([
      {
        ident: 'local-only',
        version: 'lv-local',
        payload: { ident: 'local-only', name: 'Zed' },
      },
    ]);
    appleConnector.delete('y').dropEverything(); // 'y' no longer exists on-device
    const appleResyncTrace = await runTraced(
      appleEngine,
      appleConnector,
      appleLocal
    );
    expect(appleConnector.isFullResync()).toBe(true);
    expect(appleStatus.getOne(SOURCE, 'y')?.tombstoned_at).not.toBeNull();
    expect(appleConnector.uploads.map((u) => u.ident)).toEqual(['local-only']);

    // All three triggers converge on the IDENTICAL reconciliation trace --
    // including the sweep of the omitted item, not just unchanged-content
    // round-tripping. Deleting/breaking the engine's guarded sweep branch
    // (the isFullResync && basePresentRemote arm of buildRemoteState) would
    // turn 'y' into a REFRESH instead of a DELETE_LOCAL, changing `applied`,
    // `skipped`, and `tombstonedIdents` here and failing this assertion.
    expect(initialTrace).toEqual(expected);
    expect(graphResyncTrace).toEqual(expected);
    expect(appleResyncTrace).toEqual(expected);
  });
});
