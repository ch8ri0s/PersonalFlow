// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.3 -- Apple change-history provider contract (ADR-E2). Proves the
 * shared SyncEngine converges correctly when driven by a fixture faithful to
 * `CNChangeHistoryFetchRequest` semantics: coalesced add/update/delete
 * events, identifier-only delete tombstones (+ status-row GC),
 * `CNChangeHistoryDropEverythingEvent` -> full enumeration,
 * `changeHistoryExpired`/`changeHistoryInvalidAnchor` -> resync with ZERO
 * duplicate entities and ZERO data loss, the StorageEmpty-vs-legitimate-
 * resync distinction (NFR-AR4 / AC5), the hold on a full enumeration that
 * transiently lists nothing (DW-46), and exactly-one-open-conflict under
 * provider replay (53.2 AC2).
 *
 * Blocking CI suite (AC7): native-module-free, pure in-memory fakes, no
 * `--coverage`. This directory + `*.contract.test.ts` naming is the ADR-E2
 * contract guard -- Story 53.5's real Apple connector must pass this same
 * scenario matrix without SyncEngine.ts changing underneath it.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../fakes/FakeLocalStore';
import { FakeStatusStore } from '../fakes/FakeStatusStore';
import { FakeConflictSink } from '../fakes/FakeConflictSink';
import {
  AppleChangeHistoryError,
  FakeAppleChangeHistoryConnector,
  translateAppleChangeResult,
} from '../fixtures/FakeAppleChangeHistoryConnector';

const SOURCE = 'apple:test-container';

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

describe('Apple change-history provider contract (Story 53.3, ADR-E2)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;
  let connector: FakeAppleChangeHistoryConnector;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
    connector = new FakeAppleChangeHistoryConnector(SOURCE);
  });

  it('AC3(a): the system coalesces redundant add/update events into a single write', async () => {
    // Empty token -> full_sync == true (reference doc §2): seeds an anchor so
    // the incremental branch below is exercised, not another full sync.
    connector.change({
      type: 'add',
      contact_id: 'anchor',
      contact: { first_name: 'Ann' },
    });
    await engine.run(connector);

    // Two redundant events for the SAME contact before any drain -- CNContact
    // coalesces these server-side; our pending map coalesces identically.
    connector
      .change({ type: 'add', contact_id: 'g', contact: { first_name: 'Gina' } })
      .change({
        type: 'update',
        contact_id: 'g',
        contact: { first_name: 'Gina', last_name: 'Haas' },
      });
    connector.finalToken('change-token-v2');

    const second = await engine.run(connector);
    expect(second.applied).toBe(1); // one coalesced write, not two (anchor is unchanged/REFRESH)
    expect(local.writes.map((w) => w.ident)).toEqual(['anchor', 'g']);
    expect(local.read('g')?.payload).toMatchObject({ last_name: 'Haas' });
    // PATCH-D: a clean, non-aborted, zero-failure run advances the cursor to
    // exactly the scripted token.
    expect(second.newToken).toBe('change-token-v2');
  });

  it('AC3(b): identifier-only delete tombstone propagates, then converges to status-row GC', async () => {
    connector
      .change({
        type: 'add',
        contact_id: 'anchor',
        contact: { first_name: 'Ann' },
      })
      .change({
        type: 'add',
        contact_id: 'p1',
        contact: { first_name: 'Pat' },
      });
    await engine.run(connector);
    expect(local.read('p1')).toBeDefined();

    connector.delete('p1');
    const second = await engine.run(connector);
    expect(second.aborted).toBeNull();
    expect(local.tombstones).toEqual(['p1']);
    expect(status.getOne(SOURCE, 'p1')?.tombstoned_at).not.toBeNull();

    const third = await engine.run(connector);
    expect(third.aborted).toBeNull();
    expect(status.getOne(SOURCE, 'p1')).toBeUndefined();
    expect(status.getOne(SOURCE, 'anchor')).toBeDefined(); // untouched
  });

  it('AC2/AC5: DropEverythingEvent -> full enumeration infers a silent deletion (no explicit event)', async () => {
    connector
      .change({
        type: 'add',
        contact_id: 'anchor',
        contact: { first_name: 'Ann' },
      })
      .change({
        type: 'add',
        contact_id: 'p1',
        contact: { first_name: 'Pat' },
      });
    await engine.run(connector);

    // DropEverything: the on-device store no longer has p1 -- but unlike an
    // ordinary delete event, nothing explicitly SAYS so; the full
    // re-enumeration simply doesn't reassert it (silence = gone, guarded
    // mark-and-sweep, AC5).
    connector.delete('p1').dropEverything();
    const resync = await engine.run(connector);

    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.tombstones).toEqual(['p1']);
    expect(status.getOne(SOURCE, 'anchor')?.tombstoned_at).toBeNull(); // untouched
  });

  it('AC2: changeHistoryExpired fails the call hard, then the next call resyncs', async () => {
    connector.change({
      type: 'add',
      contact_id: 'anchor',
      contact: { first_name: 'Ann' },
    });
    await engine.run(connector);

    connector.expireToken('changeHistoryExpired');
    await expect(engine.run(connector)).rejects.toThrow(
      AppleChangeHistoryError
    );
    expect(local.writes).toHaveLength(1); // nothing committed on the failed run

    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(1); // anchor unchanged -> REFRESH, no new write
  });

  it('AC3(c)/AC5: changeHistoryInvalidAnchor -> resync yields zero duplicates and zero data loss (local-only item survives)', async () => {
    connector
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    await engine.run(connector);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);

    // A local-only KG contact never synced to Apple (must survive, FR-AR23).
    local.seed([
      { ident: 'c', version: 'lv-c', payload: { ident: 'c', name: 'Cara' } },
    ]);

    connector.expireToken('changeHistoryInvalidAnchor');
    await expect(engine.run(connector)).rejects.toThrow(
      AppleChangeHistoryError
    );
    expect(local.writes).toHaveLength(2);

    connector.finalToken('change-token-post-expiry');
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(2); // zero duplicates: a/b are REFRESH-only
    expect(local.tombstones).toHaveLength(0);
    expect(connector.uploads.map((u) => u.ident)).toEqual(['c']); // zero data loss
    // PATCH-D: the failed run above rejected outright (no summary at all);
    // the clean resync that follows now advances the cursor to the scripted
    // token, proving the round trip resumes correctly after the failure.
    expect(resync.newToken).toBe('change-token-post-expiry');
  });

  it('AC5: a real resync (DropEverything/expired) proceeds; a genuine glitch with NO resync signal still aborts', async () => {
    connector
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    await engine.run(connector);

    connector.dropEverything();
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();

    // Genuine glitch: a SEPARATE container reports both contacts deleted via
    // ORDINARY incremental events -- no DropEverything, no expired token.
    const glitchStatus = new FakeStatusStore();
    const glitchLocal = new FakeLocalStore(SOURCE);
    const glitchEngine = new SyncEngine({
      statusRepo: glitchStatus,
      localStore: glitchLocal,
    });
    const glitchConnector = new FakeAppleChangeHistoryConnector(SOURCE);
    glitchConnector
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    await glitchEngine.run(glitchConnector);
    glitchConnector.delete('a').delete('b');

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

  it('DW-46: a DropEverything whose enumeration transiently lists ZERO contacts is held (full-resync-empty), and the next enumeration converges with zero data loss', async () => {
    connector
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    await engine.run(connector);

    connector
      .dropEverything()
      .emptyNextFullEnumeration()
      .finalToken('change-token-must-not-persist');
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

    // The next drain re-enumerates the real store: nothing lost, nothing
    // duplicated, and the cursor finally advances.
    connector.finalToken('change-token-post-recovery');
    const recovered = await engine.run(connector);
    expect(recovered.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(2);
    expect(local.tombstones).toHaveLength(0);
    expect(recovered.newToken).toBe('change-token-post-recovery');
  });

  it('AC6: both-changed-different under provider replay still yields exactly ONE open conflict, not N', async () => {
    const sink = new FakeConflictSink();
    const conflictEngine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      sink,
    });

    connector.change({
      type: 'add',
      contact_id: 'd',
      contact: { first_name: 'Dave' },
    });
    await conflictEngine.run(connector); // seeds base with both sides present

    // Local independently edited...
    local.seed([
      {
        ident: 'd',
        version: 'lv-2',
        payload: { ident: 'd', name: 'Dave Grohl' },
      },
    ]);
    // ...while Apple reports a DIFFERENT edit.
    connector.change({
      type: 'update',
      contact_id: 'd',
      contact: { first_name: 'Dave', last_name: 'Matthews' },
    });

    const first = await conflictEngine.run(connector);
    expect(first.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(1);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
    // PATCH-C: the real AC6 invariant is the OPEN-conflict count, not the
    // record-call count -- a real sink that INSERTs per call would still
    // pass a recordCalls-length assertion while producing N duplicate rows.
    expect(sink.countOpen(SOURCE)).toBe(1);

    // Replay: the token wasn't advanced properly and the SAME edit reports
    // again on the next incremental fetch. Base is untouched by a conflict
    // (53.1 behavior), so the same both-changed-different resurfaces.
    connector.change({
      type: 'update',
      contact_id: 'd',
      contact: { first_name: 'Dave', last_name: 'Matthews' },
    });
    const second = await conflictEngine.run(connector);
    expect(second.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(2); // refreshed, never duplicated
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
    // Still exactly ONE open row after the refresh -- never two.
    expect(sink.countOpen(SOURCE)).toBe(1);
  });

  it('PATCH-E: a null-contact add/update event does not throw and is treated as a delete-by-ident', () => {
    // A malformed/defensive native-bridge shape: `type: 'add'|'update'` but
    // `contact: null`. Story 53.5's real connector will receive whatever the
    // native bridge actually sends, so the translator must never deref a
    // null contact for this case -- it carries no usable payload, so the
    // only safe reading is an identifier-only tombstone (same shape a real
    // delete event already carries).
    const addEvents = translateAppleChangeResult({
      token: null,
      full_sync: false,
      changes: [{ type: 'add', contact_id: 'ghost', contact: null }],
      contacts: null,
    });
    expect(addEvents).toEqual([{ kind: 'deleted', ident: 'ghost' }]);

    const updateEvents = translateAppleChangeResult({
      token: null,
      full_sync: false,
      changes: [{ type: 'update', contact_id: 'ghost2', contact: null }],
      contacts: null,
    });
    expect(updateEvents).toEqual([{ kind: 'deleted', ident: 'ghost2' }]);
  });

  it('AC5 (Story 53.7): an Apple poison contact holds the change-token for its failing runs, then quarantines so the token advances', async () => {
    // Seed an anchor via the initial full_sync; the poison runs below are
    // genuine INCREMENTAL change events re-offering the same failing contact.
    connector.change({
      type: 'add',
      contact_id: 'anchor',
      contact: { first_name: 'Ann' },
    });
    await engine.run(connector);
    expect(connector.isFullResync()).toBe(true);

    local.failWriteOn.add('p'); // 'p' can never be written into the local store

    // Runs 1..5: the contact is re-reported each incremental fetch; every run
    // fails and HOLDS the change-token until the cap is reached.
    for (let run = 1; run <= 5; run += 1) {
      connector.change({
        type: 'update',
        contact_id: 'p',
        contact: { first_name: 'Poison' },
      });
      const summary = await engine.run(connector);
      expect(connector.isFullResync()).toBe(false);
      expect(summary.failed).toBe(1);
      expect(summary.newToken).toBeUndefined(); // change-token pinned
    }
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    // Post-quarantine: 'p' is excluded before per-item work, the anchor
    // REFRESHes, and the change-token finally advances to the scripted token.
    connector
      .change({
        type: 'update',
        contact_id: 'p',
        contact: { first_name: 'Poison' },
      })
      .finalToken('change-token-post-quarantine');
    const advanced = await engine.run(connector);
    expect(advanced.failed).toBe(0);
    expect(advanced.quarantinedSkipped).toBe(1);
    expect(advanced.newToken).toBe('change-token-post-quarantine');
    expect(local.tombstones).toHaveLength(0); // the poison item acked nothing
  });
});
