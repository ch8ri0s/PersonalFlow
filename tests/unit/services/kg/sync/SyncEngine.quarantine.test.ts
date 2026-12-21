// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 — Task 5 (AC5): poison-item quarantine. A per-item that fails
 * every run would otherwise HOLD the connector cursor forever (53.1: any
 * per-item failure withholds `newToken`), starving every healthy item behind
 * it. After `quarantineCap` consecutive failed runs the engine parks the item
 * and lets the cursor advance.
 *
 * NO wall clocks in the decision (NFR-AR3): the engine quarantines on a COUNT
 * reaching the cap and excludes on `quarantined_at IS NOT NULL` — never a time
 * comparison.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import type {
  ConnectorEvent,
  RawRecord,
} from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from './fakes/FakeConnector';
import { FakeLocalStore } from './fakes/FakeLocalStore';
import { FakeStatusStore } from './fakes/FakeStatusStore';

const SOURCE = 'test:src';

const anchor: RawRecord = { ident: 'a', name: 'anchor' };
const poison: RawRecord = { ident: 'p', name: 'poison' };

/** A stream that re-offers the same anchor + poison item every run. */
function poisonStream(): ConnectorEvent[] {
  return [
    { kind: 'created', ident: 'a', remoteVersion: 'rv-a', payload: anchor },
    { kind: 'created', ident: 'p', remoteVersion: 'rv-p', payload: poison },
  ];
}

describe('SyncEngine poison-item quarantine (Story 53.7 AC5)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
  });

  it('quarantines a poison item on the 5th failed run, excludes it on the 6th, and the cursor ADVANCES (was pinned before)', async () => {
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    local.failWriteOn.add('p'); // p can never be copied into the local store
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok-advanced',
      events: poisonStream(),
    });

    // Runs 1..4: p fails, the cursor is HELD (existing 53.1 behaviour).
    for (let run = 1; run <= 4; run += 1) {
      const summary = await engine.run(connector);
      expect(summary.failed).toBe(1);
      expect(summary.quarantinedNew).toBe(0);
      expect(summary.newToken).toBeUndefined(); // pinned
      expect(status.getQuarantined(SOURCE).size).toBe(0);
      expect(status.failureCount(SOURCE, 'p')).toBe(run);
    }

    // Run 5: the counter reaches the cap (5) — p is quarantined. p still
    // "failed" this run, so the cursor is still held.
    const fifth = await engine.run(connector);
    expect(fifth.failed).toBe(1);
    expect(fifth.quarantinedNew).toBe(1);
    expect(fifth.newToken).toBeUndefined();
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    // Run 6: p is EXCLUDED before any per-item work. It no longer fails, the
    // anchor REFRESHes cleanly, and the cursor finally advances — the headline.
    const sixth = await engine.run(connector);
    expect(sixth.failed).toBe(0);
    expect(sixth.quarantinedNew).toBe(0);
    expect(sixth.quarantinedSkipped).toBe(1);
    expect(sixth.newToken).toBe('tok-advanced'); // advanced!

    // The anchor synced fine throughout; the poison item never wrote locally.
    expect(local.read('a')).toBeDefined();
    expect(local.read('p')).toBeUndefined();
  });

  it("a quarantined ident's remote event tombstones/acks nothing — no local write, no delete, no base-row advance", async () => {
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    local.failWriteOn.add('p');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok',
      events: poisonStream(),
    });

    for (let run = 1; run <= 5; run += 1) await engine.run(connector);
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    const writesBefore = local.writes.length;
    const excluded = await engine.run(connector); // p present in the stream, excluded

    expect(excluded.quarantinedSkipped).toBe(1);
    expect(local.writes).toHaveLength(writesBefore); // no new write for p
    expect(local.tombstones).toEqual([]); // never tombstoned
    expect(connector.deletes).toEqual([]); // never deleted remotely
    expect(status.getOne(SOURCE, 'p')).toBeUndefined(); // no base row advanced
  });

  it('success on run 3 resets the failure counter to 0 (streak broken, never quarantined)', async () => {
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    local.failWriteOn.add('p');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok',
      events: poisonStream(),
    });

    await engine.run(connector); // fail 1
    await engine.run(connector); // fail 2
    expect(status.failureCount(SOURCE, 'p')).toBe(2);

    local.failWriteOn.delete('p'); // p heals
    const third = await engine.run(connector);
    expect(third.failed).toBe(0);
    expect(local.read('p')).toBeDefined();
    expect(status.failureCount(SOURCE, 'p')).toBe(0); // reset
    expect(status.getQuarantined(SOURCE).size).toBe(0);
  });

  it('an un-quarantined item participates again on the next run', async () => {
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    local.failWriteOn.add('p');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok',
      events: poisonStream(),
    });

    for (let run = 1; run <= 5; run += 1) await engine.run(connector);
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));

    // A handler clears the quarantine (repo.clearQuarantine → resetFailure) and
    // the underlying fault is fixed.
    status.resetFailure(SOURCE, 'p');
    local.failWriteOn.delete('p');

    const resumed = await engine.run(connector);
    expect(resumed.quarantinedSkipped).toBe(0);
    expect(resumed.failed).toBe(0);
    expect(local.read('p')).toBeDefined(); // synced this time
    expect(status.getQuarantined(SOURCE).size).toBe(0);
  });

  it('honours a custom cap: quarantines after 2 failed runs', async () => {
    const engine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      quarantineCap: 2,
    });
    local.failWriteOn.add('p');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok',
      events: poisonStream(),
    });

    const first = await engine.run(connector);
    expect(first.quarantinedNew).toBe(0);
    const second = await engine.run(connector);
    expect(second.quarantinedNew).toBe(1);
    expect(status.getQuarantined(SOURCE)).toEqual(new Set(['p']));
  });

  it('quarantineEnabled: false reverts to pure 53.1 — a poison item pins the cursor forever, never quarantined', async () => {
    const engine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      quarantineEnabled: false,
    });
    local.failWriteOn.add('p');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok',
      events: poisonStream(),
    });

    for (let run = 1; run <= 6; run += 1) {
      const summary = await engine.run(connector);
      expect(summary.failed).toBe(1); // p keeps failing
      expect(summary.quarantinedNew).toBe(0);
      expect(summary.quarantinedSkipped).toBe(0);
      expect(summary.newToken).toBeUndefined(); // pinned forever
    }
    expect(status.getQuarantined(SOURCE).size).toBe(0);
    expect(status.failureCount(SOURCE, 'p')).toBe(0); // never even counted
  });
});
