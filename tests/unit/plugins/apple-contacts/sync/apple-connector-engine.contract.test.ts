/**
 * Story 53.5 Task 5.3/5.6 -- AppleSyncConnector proves it passes the 53.3
 * Apple contract scenario matrix (resync / zero-dup / zero-loss / conflict
 * dedup) on the SHARED, UNMODIFIED `SyncEngine` (AC5, AC7). Mirrors
 * `tests/unit/services/kg/sync/contract/apple-change-history.contract.test.ts`
 * structurally, swapping the 53.3 fixture (`FakeAppleChangeHistoryConnector`)
 * for the real Story 53.5 connector driven by `MockAppleChangeHistoryBridge`
 * (53.4) -- proving the REAL translation layer, not just the fixture's.
 *
 * Native-module-free: no darwin requirement, no real ContactsHelper.
 */
import { describe, it, expect } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../../../../unit/services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../../unit/services/kg/sync/fakes/FakeStatusStore';
import { FakeConflictSink } from '../../../../unit/services/kg/sync/fakes/FakeConflictSink';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  AppleSyncConnector,
  AppleChangeHistoryTokenError,
  type AppleContactWritePort,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';

const SOURCE = 'apple';

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function makeWritePort(): AppleContactWritePort & {
  creates: Array<Record<string, unknown>>;
  uploads: Array<{ id: string; fields: Record<string, unknown> }>;
  deletes: string[];
} {
  const creates: Array<Record<string, unknown>> = [];
  const uploads: Array<{ id: string; fields: Record<string, unknown> }> = [];
  const deletes: string[] = [];
  return {
    creates,
    uploads,
    deletes,
    async create(contact) {
      // The real MacContactsBridge.create() never receives a client-supplied
      // ident -- Apple assigns its own identifier at creation time (a known,
      // documented limitation of this story's identity model, see Dev Agent
      // Record). Tracked separately from `uploads` (which key on a known
      // Apple ident) for that reason.
      creates.push(contact);
      return { id: 'apple-assigned' };
    },
    async update(id, fields) {
      uploads.push({ id, fields });
      return { id };
    },
    async delete(id) {
      deletes.push(id);
      return true;
    },
  };
}

describe('AppleSyncConnector on the unmodified SyncEngine (Story 53.5, ADR-E2)', () => {
  it('AC7: coalesces redundant add/update events into a single write, same as the 53.3 fixture', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'anchor',
      contact: { first_name: 'Ann' },
    });
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    connector.advanceToken((await engine.run(connector)).newToken);

    bridge
      .change({ type: 'add', contact_id: 'g', contact: { first_name: 'Gina' } })
      .change({
        type: 'update',
        contact_id: 'g',
        contact: { first_name: 'Gina', last_name: 'Haas' },
      });

    const second = await engine.run(connector);
    expect(second.applied).toBe(1); // one coalesced write, anchor is unchanged/REFRESH
    expect(local.writes.map((w) => w.ident)).toEqual(['anchor', 'g']);
    expect(local.read('g')?.payload).toMatchObject({ last_name: 'Haas' });
  });

  it('AC5: DropEverything -> full enumeration infers a silent deletion (no explicit event)', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge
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
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    await engine.run(connector);

    bridge.delete('p1').dropEverything();
    const resync = await engine.run(connector);

    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.tombstones).toEqual(['p1']);
    expect(status.getOne(SOURCE, 'anchor')?.tombstoned_at).toBeNull();
  });

  it('AC5/AC7: change-history-expired fails the run hard, then the next run resyncs with zero duplicates', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'anchor',
      contact: { first_name: 'Ann' },
    });
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    await engine.run(connector);

    bridge.expireToken('change-history-expired');
    await expect(engine.run(connector)).rejects.toThrow(
      AppleChangeHistoryTokenError
    );
    expect(local.writes).toHaveLength(1); // nothing committed on the failed run

    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(1); // anchor unchanged -> REFRESH, no new write
  });

  it('AC5: invalid-anchor -> resync yields zero duplicates and zero data loss (local-only item survives + uploads)', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    const writePort = makeWritePort();
    const connector = new AppleSyncConnector(bridge, writePort);
    await engine.run(connector);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);

    // A local-only KG contact never synced to Apple (must survive, FR-AR23).
    local.seed([
      { ident: 'c', version: 'lv-c', payload: { ident: 'c', name: 'Cara' } },
    ]);

    bridge.expireToken('invalid-anchor');
    await expect(engine.run(connector)).rejects.toThrow(
      AppleChangeHistoryTokenError
    );
    expect(local.writes).toHaveLength(2);

    bridge.finalToken('token-post-expiry');
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(2); // zero duplicates: a/b are REFRESH-only
    expect(local.tombstones).toHaveLength(0);
    // Zero data loss: the local-only item 'c' was pushed to Apple (a create,
    // since the connector never saw an Apple-side event for 'c').
    expect(writePort.creates).toHaveLength(1);
    expect(writePort.creates[0]).toMatchObject({ name: 'Cara' });
    expect(writePort.uploads).toHaveLength(0);
    expect(resync.newToken).toBe('token-post-expiry');
  });

  it('AC5: a real resync proceeds; a genuine glitch with no resync signal still aborts (StorageEmpty rail, NFR-AR4)', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    await engine.run(connector);

    bridge.dropEverything();
    const resync = await engine.run(connector);
    expect(resync.aborted).toBeNull();

    // Genuine glitch: a SEPARATE source reports both contacts deleted via
    // ORDINARY incremental events -- no DropEverything, no expired token.
    const glitchStatus = new FakeStatusStore();
    const glitchLocal = new FakeLocalStore();
    const glitchEngine = new SyncEngine({
      statusRepo: glitchStatus,
      localStore: glitchLocal,
    });
    const glitchBridge = new MockAppleChangeHistoryBridge();
    glitchBridge
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    const glitchConnector = new AppleSyncConnector(
      glitchBridge,
      makeWritePort()
    );
    await glitchEngine.run(glitchConnector);
    glitchBridge.delete('a').delete('b');

    const glitch = await glitchEngine.run(glitchConnector);
    expect(glitch.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(glitchConnector.isFullResync()).toBe(false);
    expect(glitch.newToken).toBeUndefined();
  });

  it('DW-46: the real connector does not vouch for an EMPTY DropEverything enumeration -- the engine holds it (full-resync-empty), sweeping nothing', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge
      .change({
        type: 'add',
        contact_id: 'a',
        contact: { first_name: 'Alice' },
      })
      .change({ type: 'add', contact_id: 'b', contact: { first_name: 'Bob' } });
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    await engine.run(connector);

    // The store enumerates EMPTY after a DropEverything. The connector can
    // only observe that, not prove it, so it does not opt in via
    // confirmsGenuineEmpty() -- the fail-safe default.
    bridge.delete('a').delete('b').dropEverything();
    const held = await engine.run(connector);

    expect(connector.isFullResync()).toBe(true);
    expect('confirmsGenuineEmpty' in connector).toBe(false);
    expect(held.aborted).toEqual({
      reason: 'full-resync-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(held.newToken).toBeUndefined();
    expect(local.tombstones).toHaveLength(0);
    expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
    expect(status.getOne(SOURCE, 'b')?.tombstoned_at).toBeNull();
  });

  it('AC6/53.2: both-changed-different under provider replay still yields exactly ONE open conflict, not N', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const sink = new FakeConflictSink();
    const engine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      sink,
    });
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'd',
      contact: { first_name: 'Dave' },
    });
    const connector = new AppleSyncConnector(bridge, makeWritePort());
    await engine.run(connector); // seeds base with both sides present

    local.seed([
      {
        ident: 'd',
        version: 'lv-2',
        payload: { ident: 'd', name: 'Dave Grohl' },
      },
    ]);
    bridge.change({
      type: 'update',
      contact_id: 'd',
      contact: { first_name: 'Dave', last_name: 'Matthews' },
    });

    const first = await engine.run(connector);
    expect(first.conflicts).toBe(1);
    expect(sink.countOpen(SOURCE)).toBe(1);

    bridge.change({
      type: 'update',
      contact_id: 'd',
      contact: { first_name: 'Dave', last_name: 'Matthews' },
    });
    const second = await engine.run(connector);
    expect(second.conflicts).toBe(1);
    expect(sink.countOpen(SOURCE)).toBe(1); // refreshed, never duplicated
  });
});
