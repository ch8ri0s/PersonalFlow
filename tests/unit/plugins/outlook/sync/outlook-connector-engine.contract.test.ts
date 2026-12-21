// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 54.2 — the REAL `OutlookSyncConnector` passes the 53.3 Graph-delta
 * provider contract on the SHARED, UNMODIFIED `SyncEngine` (ADR-E2).
 *
 * Mirrors `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts`
 * scenario by scenario, swapping the 53.3 fixture (`FakeGraphDeltaConnector`)
 * for the production connector — through the real `OutlookGraphClient` —
 * driven by `FakeGraphMailbox` at the HTTP level (documented per-folder
 * routes, immutable ids). So the real translation layer (folder walk,
 * versioned cursor, re-walk rule, netted removals) is what is proven, not
 * the fixture's.
 *
 * Two deliberate, documented differences from the fixture:
 *  - Outlook recovers from a `410`/`syncStateNotFound` INSIDE the same run
 *    (the re-walk rule) instead of failing it and resyncing on the next one.
 *  - Outlook v1 is read-only: a local-only record (impossible in production —
 *    only this sync writes the `outlook:<account>` source) is never swept,
 *    and the engine's attempt to upload it is refused, never faked.
 *
 * Native-module-free: pure in-memory fakes.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../../../services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../services/kg/sync/fakes/FakeStatusStore';
import { FakeConflictSink } from '../../../services/kg/sync/fakes/FakeConflictSink';
import {
  OutlookSyncConnector,
  contactsDeltaPath,
} from '../../../../../src/plugins/outlook/sync/OutlookSyncConnector';
import { GraphGoneError } from '../../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import { FakeGraphMailbox } from './fakes/FakeGraphMailbox';

const SOURCE = 'outlook:test-account';

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

describe('OutlookSyncConnector on the unmodified SyncEngine (Story 54.2, ADR-E2)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;
  let mailbox: FakeGraphMailbox;
  /** The persisted cursor, carried the way the host carries it. */
  let cursor: string | null;
  let connector: OutlookSyncConnector;

  async function run(target: SyncEngine = engine) {
    connector = new OutlookSyncConnector({
      source: SOURCE,
      graph: mailbox.client(),
      cursor,
    });
    const summary = await target.run(connector);
    if (summary.newToken !== undefined) cursor = summary.newToken;
    return summary;
  }

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
    mailbox = new FakeGraphMailbox().addFolder('inbox').addFolder('sent');
    cursor = null;
  });

  it('AC3(a): idempotent replays -- resending the same delta entries makes zero extra writes', async () => {
    mailbox
      .upsert('inbox', 'e', {
        givenName: 'Elaine',
        emailAddresses: [{ address: 'elaine@example.com' }],
      })
      .upsert('sent', 'f', {
        givenName: 'Frank',
        emailAddresses: [{ address: 'frank@example.com' }],
      });

    const first = await run();
    expect(first.applied).toBe(2);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'e',
      'f',
    ]);

    // Graph resends the SAME entries verbatim, in both folders.
    mailbox.replayNext('inbox').replayNext('sent');
    mailbox.requests.length = 0;
    const second = await run();
    expect(second.applied).toBe(0);
    expect(second.skipped).toBe(2);
    expect(local.writes).toHaveLength(2); // no new writes
    // A clean, zero-failure run hands back the cursor the host persists.
    expect(second.newToken).toBeDefined();
    expect(cursor).toBe(second.newToken);
  });

  it('AC3(b): @removed tombstone propagates (delete local), then converges to status-row GC', async () => {
    mailbox
      .upsert('inbox', 'p1', { givenName: 'Pat' })
      .upsert('inbox', 'anchor', { givenName: 'Ann' });
    await run();
    expect(local.read('p1')).toBeDefined();

    mailbox.remove('inbox', 'p1');
    const second = await run();
    expect(second.aborted).toBeNull();
    expect(local.tombstones).toEqual(['p1']);
    expect(status.getOne(SOURCE, 'p1')?.tombstoned_at).not.toBeNull();

    const third = await run();
    expect(third.aborted).toBeNull();
    expect(status.getOne(SOURCE, 'p1')).toBeUndefined();
    expect(status.getOne(SOURCE, 'anchor')).toBeDefined();
  });

  it('AC3(c)/AC5: a mid-stream 410 re-walks in the same run with zero duplicates and zero data loss', async () => {
    mailbox
      .upsert('inbox', 'a', { givenName: 'Alice' })
      .upsert('sent', 'b', { givenName: 'Bob' });
    await run();
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);

    // inbox delivers a page, then sent's stored link is dead.
    mailbox.upsert('inbox', 'a', { givenName: 'Alice' });
    mailbox.expire('sent');
    const resync = await run();

    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes).toHaveLength(2); // converged -> REFRESH only
    expect(local.tombstones).toHaveLength(0);
    expect(resync.newToken).toBeDefined();
  });

  it('AC3(c) read-only: a local-only record is never swept by a full re-walk, and its upload is refused', async () => {
    mailbox.upsert('inbox', 'a', { givenName: 'Alice' });
    await run();
    local.seed([
      {
        ident: 'c',
        version: 'lv-c',
        payload: { ident: 'c', first_name: 'Cara' },
      },
    ]);

    mailbox.expire('inbox');
    const resync = await run();

    expect(connector.isFullResync()).toBe(true);
    expect(local.tombstones).toHaveLength(0);
    expect(local.read('c')).toBeDefined();
    expect(resync.failures).toEqual([
      { ident: 'c', error: expect.stringContaining('read-only') },
    ]);
  });

  it('AC5: a real 410-driven re-walk proceeds; a genuine glitch with NO resync signal still aborts', async () => {
    mailbox
      .upsert('inbox', 'a', { givenName: 'Alice' })
      .upsert('sent', 'b', { givenName: 'Bob' });
    await run();

    mailbox.expire('inbox').expire('sent');
    const resync = await run();
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);

    // Genuine glitch: every contact @removed through an ORDINARY delta.
    mailbox.remove('inbox', 'a').remove('sent', 'b');
    const glitch = await run();
    expect(glitch.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(connector.isFullResync()).toBe(false);
    expect(glitch.newToken).toBeUndefined();
  });

  it('DW-46: a re-walk that lists ZERO contacts the account had is held (full-resync-empty) -- nothing swept, cursor kept', async () => {
    mailbox
      .upsert('inbox', 'a', { givenName: 'Alice' })
      .upsert('sent', 'b', { givenName: 'Bob' });
    await run();
    const cursorBefore = cursor;

    // Both stored links die and the re-walk from empty lists nothing. The
    // connector can only observe the empty mailbox, not prove it, so it
    // does not opt in via confirmsGenuineEmpty() -- the fail-safe default.
    mailbox.remove('inbox', 'a').remove('sent', 'b');
    mailbox.expire('inbox').expire('sent');
    const held = await run();

    expect(connector.isFullResync()).toBe(true);
    expect('confirmsGenuineEmpty' in connector).toBe(false);
    expect(held.aborted).toEqual({
      reason: 'full-resync-empty',
      source: SOURCE,
      side: 'remote',
    });
    expect(held.newToken).toBeUndefined();
    expect(cursor).toBe(cursorBefore);
    expect(local.tombstones).toHaveLength(0);
    expect(status.getOne(SOURCE, 'a')?.tombstoned_at).toBeNull();
    expect(status.getOne(SOURCE, 'b')?.tombstoned_at).toBeNull();
  });

  it('AC6: both-changed-different under provider replay still yields exactly ONE open conflict', async () => {
    const sink = new FakeConflictSink();
    const conflictEngine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      sink,
    });
    mailbox.upsert('inbox', 'd', { givenName: 'Dave' });
    await run(conflictEngine);

    local.seed([
      {
        ident: 'd',
        version: 'lv-2',
        payload: { ident: 'd', first_name: 'Dave Grohl' },
      },
    ]);
    mailbox.upsert('inbox', 'd', { givenName: 'Dave Matthews' });
    mailbox.replayNext('inbox');

    const first = await run(conflictEngine);
    expect(first.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(1);
    expect(sink.countOpen(SOURCE)).toBe(1);

    mailbox.replayNext('inbox');
    mailbox.upsert('inbox', 'd', { givenName: 'Dave Matthews' });
    const second = await run(conflictEngine);
    expect(second.conflicts).toBe(1);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
    expect(sink.countOpen(SOURCE)).toBe(1);
  });

  it('AC1: an INCREMENTAL run walks multi-page, multi-folder deltas and merges a same-ident-across-folders collision via last-write-wins into a flat ident space', async () => {
    mailbox.upsert('inbox', 'seed', { givenName: 'Seed' });
    await run();
    expect(connector.isFullResync()).toBe(true);

    mailbox.pageSize = 1;
    mailbox
      .upsert('inbox', 'p1', { givenName: 'Page1' })
      .upsert('inbox', 'shared', { givenName: 'Inbox Shared' })
      .upsert('sent', 'p2', { givenName: 'Page2' });
    // With immutable ids one contact lives in one folder, so the same ident
    // reaches two folders' deltas in ONE run only when it is moved (and
    // edited) in Outlook after inbox was walked and before sent is.
    mailbox.onRequest = (path) => {
      if (path.startsWith('/fake/contacts/sent')) {
        mailbox.onRequest = null;
        mailbox
          .move('shared', 'inbox', 'sent')
          .upsert('sent', 'shared', { givenName: 'Sent Shared' });
      }
    };

    const trace = await run();
    expect(connector.isFullResync()).toBe(false);
    expect(trace.applied).toBe(3); // ONE write for shared
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'p1',
      'p2',
      'seed',
      'shared',
    ]);
    // The folder walked later wins.
    expect(local.read('shared')?.payload).toMatchObject({
      first_name: 'Sent Shared',
    });
  });

  it('AC1: a 410 during the VERY FIRST (full) walk fails the run; the next run recovers from empty', async () => {
    mailbox
      .upsert('inbox', 'a', { givenName: 'Alice' })
      .upsert('inbox', 'b', { givenName: 'Bob' });
    mailbox.failOn(contactsDeltaPath('inbox'), {
      status: 410,
      code: 'SyncStateNotFound',
    });

    await expect(run()).rejects.toThrow(GraphGoneError);
    expect(local.writes).toHaveLength(0);
    expect(cursor).toBeNull();

    const resync = await run();
    expect(resync.aborted).toBeNull();
    expect(connector.isFullResync()).toBe(true);
    expect(local.writes.map((w) => w.ident).sort(byCodeUnit)).toEqual([
      'a',
      'b',
    ]);
  });

  it('AC5 (Story 53.7): a poison item pins the cursor for its failing runs, then quarantines so it advances', async () => {
    mailbox.upsert('inbox', 'a', { givenName: 'Anchor' });
    await run();
    const pinned = cursor;

    local.failWriteOn.add('p');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      mailbox.upsert('inbox', 'p', { givenName: `Poison ${attempt}` });
      const summary = await run();
      expect(connector.isFullResync()).toBe(false);
      expect(summary.failed).toBe(1);
      expect(summary.newToken).toBeUndefined();
      expect(cursor).toBe(pinned);
    }
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    mailbox.upsert('inbox', 'p', { givenName: 'Poison again' });
    const advanced = await run();
    expect(advanced.failed).toBe(0);
    expect(advanced.quarantinedSkipped).toBe(1);
    expect(advanced.newToken).toBeDefined();
    expect(cursor).not.toBe(pinned);
    expect(local.tombstones).toHaveLength(0);
  });
});
