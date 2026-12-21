// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.3 -- Graph-delta provider contract (ADR-E2). Proves the shared
 * SyncEngine converges correctly when driven by a fixture faithful to
 * Microsoft Graph's real `contacts/delta` semantics: idempotent replays,
 * `@removed` tombstone propagation + status-row GC, a mid-stream `410
 * Gone`/`syncStateNotFound` -> resync with ZERO duplicate entities and ZERO
 * data loss, the StorageEmpty-vs-legitimate-resync distinction (NFR-AR4 /
 * AC5), the hold on a resync that transiently lists nothing (DW-46), and
 * exactly-one-open-conflict under provider replay (53.2 AC2).
 *
 * Blocking CI suite (AC7): native-module-free, pure in-memory fakes, no
 * `--coverage`. This directory + `*.contract.test.ts` naming is the ADR-E2
 * contract guard -- Epic 54's real Outlook connector must pass this same
 * scenario matrix without SyncEngine.ts changing underneath it.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../fakes/FakeLocalStore';
import { FakeStatusStore } from '../fakes/FakeStatusStore';
import { FakeConflictSink } from '../fakes/FakeConflictSink';
import {
  FakeGraphDeltaConnector,
  Graph410Error,
} from '../fixtures/FakeGraphDeltaConnector';

const SOURCE = 'outlook:test-account';

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

describe('Graph-delta provider contract (Story 53.3, ADR-E2)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;
  let connector: FakeGraphDeltaConnector;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
    connector = new FakeGraphDeltaConnector(SOURCE);
  });

  it('AC3(a): idempotent replays -- resending the same delta entries makes zero extra writes', async () => {
    connector
      .folder('inbox')
      .page([{ id: 'e', name: 'Elaine', email: 'elaine@example.com' }])
      .folder('sent')
      .page([{ id: 'f', name: 'Frank', email: 'frank@example.com' }]);

    const first = await engine.run(connector);
    expect(first.applied).toBe(2);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'e',
      'f',
    ]);

    // "No ordering guarantee, entities can repeat -- must be prepared for
    // replays" (reference doc §2): Graph resends the SAME entries verbatim.
    connector
      .folder('inbox')
      .page([{ id: 'e', name: 'Elaine', email: 'elaine@example.com' }])
      .folder('sent')
      .page([{ id: 'f', name: 'Frank', email: 'frank@example.com' }]);
    connector.finalToken('deltaLink-v2');

    const second = await engine.run(connector);
    expect(second.applied).toBe(0);
    expect(second.skipped).toBe(2);
    expect(local.writes).toHaveLength(2); // no new writes
    expect(connector.uploads).toHaveLength(0);
    // PATCH-D: a clean, non-aborted, zero-failure run advances the cursor to
    // exactly the scripted token -- the round trip the connector persists.
    expect(second.newToken).toBe('deltaLink-v2');
  });

  it('AC3(b): @removed tombstone propagates (delete local), then converges to status-row GC', async () => {
    connector.folder('inbox').page([
      { id: 'p1', name: 'Pat' },
      { id: 'anchor', name: 'Ann' }, // keeps remote non-empty so the StorageEmpty rail stays quiet
    ]);
    await engine.run(connector);
    expect(local.read('p1')).toBeDefined();

    connector.folder('inbox').removed('p1');
    const second = await engine.run(connector);
    expect(second.aborted).toBeNull();
    expect(local.tombstones).toEqual(['p1']);
    expect(status.getOne(SOURCE, 'p1')?.tombstoned_at).not.toBeNull();

    // Third run: both sides now agree the item is gone -- GC the status row.
    const third = await engine.run(connector);
    expect(third.aborted).toBeNull();
    expect(status.getOne(SOURCE, 'p1')).toBeUndefined();
    expect(status.getOne(SOURCE, 'anchor')).toBeDefined(); // untouched
  });

  it('AC3(c)/AC5: mid-stream 410 -> resync yields zero duplicates and zero data loss (local-only item survives)', async () => {
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }])
      .folder('sent')
      .page([{ id: 'b', name: 'Bob', version: 'gv-b' }]);
    await engine.run(connector);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);

    // A local-only KG contact that has never synced to Graph (guarded
    // mark-and-sweep must never touch it -- FR-AR23).
    local.seed([
      { ident: 'c', version: 'lv-c', payload: { ident: 'c', name: 'Cara' } },
    ]);

    // Mid-stream 410: the page walk fails hard; nothing this run commits.
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }]) // unchanged content
      .throw410After(1);
    await expect(engine.run(connector)).rejects.toThrow(Graph410Error);
    expect(local.writes).toHaveLength(2); // nothing committed on the failed run
    expect(status.upsertCalls).toBe(2);

    // Resync run: connector resumes from an empty deltaLink -- authoritative
    // full enumeration of Graph's CURRENT truth (a, b unchanged).
    connector.finalToken('deltaLink-post-410');
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    // Zero duplicates: a/b get no NEW local writes (converged -> REFRESH only).
    expect(local.writes).toHaveLength(2);
    expect(local.tombstones).toHaveLength(0);
    // Zero data loss: the local-only item survives -- uploaded, never swept.
    expect(connector.uploads.map((u) => u.ident)).toEqual(['c']);
    // PATCH-D: the failed run above rejected outright (no summary at all --
    // production code must keep whatever token it had already persisted);
    // the clean resync that follows now advances the cursor to the scripted
    // token, proving the round trip resumes correctly after the failure.
    expect(resync.newToken).toBe('deltaLink-post-410');
  });

  it('AC5: a real 410-driven resync proceeds; a genuine glitch with NO resync signal still aborts', async () => {
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }])
      .folder('sent')
      .page([{ id: 'b', name: 'Bob', version: 'gv-b' }]);
    await engine.run(connector);

    // -- Real 410: drop-then-resync legitimately re-enumerates to the SAME
    // two items; the StorageEmpty rail must NOT read this as the glitch.
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }])
      .throw410After(1);
    await expect(engine.run(connector)).rejects.toThrow(Graph410Error);
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();

    // -- Genuine glitch: a SEPARATE account reports both items @removed via
    // an ORDINARY incremental delta -- no 410, no resync signal. This is
    // exactly the account-glitch shape the rail (NFR-AR4) guards against.
    const glitchStatus = new FakeStatusStore();
    const glitchLocal = new FakeLocalStore(SOURCE);
    const glitchEngine = new SyncEngine({
      statusRepo: glitchStatus,
      localStore: glitchLocal,
    });
    const glitchConnector = new FakeGraphDeltaConnector(SOURCE);
    glitchConnector.folder('inbox').page([
      { id: 'a', name: 'Alice', version: 'gv-a' },
      { id: 'b', name: 'Bob', version: 'gv-b' },
    ]);
    await glitchEngine.run(glitchConnector);
    glitchConnector.folder('inbox').removed('a').removed('b');

    const glitch = await glitchEngine.run(glitchConnector);
    expect(glitch.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(glitchConnector.isFullResync()).toBe(false);
    // PATCH-D: an aborted run withholds the cursor -- production must NOT
    // persist a new token when nothing was written this run.
    expect(glitch.newToken).toBeUndefined();
  });

  it('DW-46: a 410-driven resync whose enumeration transiently lists ZERO items is held (full-resync-empty), and the next resync converges with zero data loss', async () => {
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }])
      .folder('sent')
      .page([{ id: 'b', name: 'Bob', version: 'gv-b' }]);
    await engine.run(connector);

    // A mid-stream 410 forces a resync -- whose enumeration then comes back
    // empty although Graph still holds both contacts.
    connector
      .folder('inbox')
      .page([{ id: 'a', name: 'Alice', version: 'gv-a' }])
      .throw410After(1);
    await expect(engine.run(connector)).rejects.toThrow(Graph410Error);
    connector.emptyNextFullListing().finalToken('deltaLink-must-not-persist');

    const held = await engine.run(connector);
    expect(connector.isFullResync()).toBe(true);
    expect(held.aborted).toEqual({
      reason: 'full-resync-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(held.newToken).toBeUndefined();
    expect(local.tombstones).toHaveLength(0);
    expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
    expect(status.getOne(SOURCE, 'b')?.tombstoned_at).toBeNull();

    // The next run re-walks and lists the real account: nothing lost,
    // nothing duplicated, and the cursor finally advances.
    connector.finalToken('deltaLink-post-recovery');
    const recovered = await engine.run(connector);
    expect(recovered.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(2);
    expect(local.tombstones).toHaveLength(0);
    expect(recovered.newToken).toBe('deltaLink-post-recovery');
  });

  it('AC6: both-changed-different under provider replay still yields exactly ONE open conflict, not N', async () => {
    const sink = new FakeConflictSink();
    const conflictEngine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      sink,
    });

    connector
      .folder('inbox')
      .page([{ id: 'd', name: 'Dave', version: 'gv-1' }]);
    await conflictEngine.run(connector); // seeds base with both sides present

    // Local independently edited...
    local.seed([
      {
        ident: 'd',
        version: 'lv-2',
        payload: { ident: 'd', name: 'Dave Grohl' },
      },
    ]);
    // ...while Graph reports a DIFFERENT edit, replayed within the SAME page
    // walk ("no ordering guarantee, entities repeat").
    connector
      .folder('inbox')
      .page([{ id: 'd', name: 'Dave Matthews', version: 'gv-2' }])
      .page([{ id: 'd', name: 'Dave Matthews', version: 'gv-2' }]);

    const first = await conflictEngine.run(connector);
    expect(first.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(1); // in-run replay coalesces for free
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
    // PATCH-C: the real AC6 invariant is the OPEN-conflict count, not the
    // record-call count -- a real sink that INSERTs per call would still
    // pass a recordCalls-length assertion while producing N duplicate rows.
    expect(sink.countOpen(SOURCE)).toBe(1);

    // Next run: the base snapshot is untouched by a conflict (53.1
    // behavior), so the SAME both-changed-different resurfaces -- and Graph
    // replays the same entry again.
    connector
      .folder('inbox')
      .page([{ id: 'd', name: 'Dave Matthews', version: 'gv-2' }]);
    const second = await conflictEngine.run(connector);
    expect(second.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(2); // refreshed, never duplicated
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
    // Still exactly ONE open row after the refresh -- never two.
    expect(sink.countOpen(SOURCE)).toBe(1);
  });

  it('AC1 (PATCH-F): an INCREMENTAL run walks multi-page, multi-folder deltas and merges a same-ident-across-folders/pages collision via last-write-wins into a flat ident space', async () => {
    // Consume the connector's initial full-resync first (it "starts in
    // full-resync mode" per its own docblock) so the run under test below is
    // genuinely the INCREMENTAL branch -- otherwise per-folder paging +
    // replay + flat-ident-merge (AC1) is never actually exercised, only the
    // full-resync flattening path is.
    connector.folder('inbox').page([{ id: 'seed', name: 'Seed' }]);
    await engine.run(connector);
    expect(connector.isFullResync()).toBe(true); // that first run WAS the resync branch

    // Two folders, two pages each. The SAME id ('shared') appears in an
    // early page (folder 'inbox') AND a later page (folder 'archive') with a
    // LATER, divergent version+content -- last write wins into the flat
    // (source, ident) space regardless of which folder it came from.
    connector
      .folder('inbox')
      .page([{ id: 'p1', name: 'Page1' }])
      .page([{ id: 'shared', name: 'Inbox Shared', version: 'gv-early' }])
      .folder('archive')
      .page([{ id: 'p2', name: 'Page2' }])
      .page([{ id: 'shared', name: 'Archive Shared', version: 'gv-late' }]);

    const trace = await engine.run(connector);
    expect(connector.isFullResync()).toBe(false); // this run WAS the incremental branch
    expect(connector.foldersSeen).toEqual(new Set(['inbox', 'archive']));

    expect(trace.applied).toBe(3); // p1, p2, shared -- ONE write for shared, last-write-wins
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'p1',
      'p2',
      'seed',
      'shared',
    ]);
    // The LATER (archive) folder's content won, not the earlier (inbox) one.
    expect(local.read('shared')?.payload).toMatchObject({
      name: 'Archive Shared',
    });
  });

  it('AC1 (PATCH-F): throw410After fires mid full-resync enumeration too (models a first-call/first-resync-attempt 410), and rejects n < 1', () => {
    expect(() => connector.throw410After(0)).toThrow();
    expect(() => connector.throw410After(-1)).toThrow();
  });

  it('AC1 (PATCH-F): a 410 during the VERY FIRST (full-resync) drain still recovers via the same resync-first seam', async () => {
    connector
      .folder('inbox')
      .page([
        { id: 'a', name: 'Alice' },
        { id: 'b', name: 'Bob' },
      ])
      .throw410After(1);

    // The initial drain IS a full-resync (connector starts that way) and
    // fails mid-enumeration -- nothing this run commits.
    await expect(engine.run(connector)).rejects.toThrow(Graph410Error);
    expect(local.writes).toHaveLength(0);

    // The connector resumes as a full resync on the very next call -- the
    // identical seam a mid-stream incremental 410 uses.
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);
  });

  it('AC5 (Story 53.7): a Graph poison item pins the deltaLink for its failing runs, then quarantines so the cursor advances', async () => {
    // Seed an anchor via the connector's initial full-resync; the poison runs
    // below are genuine INCREMENTAL deltas re-offering the same failing id.
    connector.folder('inbox').page([{ id: 'a', name: 'Anchor' }]);
    await engine.run(connector);
    expect(connector.isFullResync()).toBe(true);

    local.failWriteOn.add('p'); // 'p' can never be written locally

    // Runs 1..5: Graph re-delivers 'p' each incremental page; every run fails
    // and HOLDS the deltaLink (existing behaviour) until the cap is reached.
    for (let run = 1; run <= 5; run += 1) {
      connector
        .folder('inbox')
        .page([{ id: 'p', name: 'Poison', version: 'gv-p' }]);
      const summary = await engine.run(connector);
      expect(connector.isFullResync()).toBe(false);
      expect(summary.failed).toBe(1);
      expect(summary.newToken).toBeUndefined(); // deltaLink pinned
    }
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    // Post-quarantine: 'p' is excluded before per-item work, the anchor
    // REFRESHes, and the deltaLink finally advances to the scripted token.
    connector
      .folder('inbox')
      .page([{ id: 'p', name: 'Poison', version: 'gv-p' }])
      .finalToken('deltaLink-post-quarantine');
    const advanced = await engine.run(connector);
    expect(advanced.failed).toBe(0);
    expect(advanced.quarantinedSkipped).toBe(1);
    expect(advanced.newToken).toBe('deltaLink-post-quarantine');
    expect(local.tombstones).toHaveLength(0); // the poison item acked nothing
  });
});
