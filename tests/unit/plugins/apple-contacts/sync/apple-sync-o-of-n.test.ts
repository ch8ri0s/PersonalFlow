/**
 * Story 53.5 Task 5.4 (AC6, NFR-AR5) -- O(N-changed) work, not O(store).
 *
 * Scripts a 5,000-contact store, syncs once (first-ever sync is O(store) by
 * definition -- full enumeration), then scripts exactly 3 changes and syncs
 * again. Asserts CALL COUNTS on the fake bridge and local store -- never
 * wall-clock timing (project rule).
 */
import { describe, it, expect, vi } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../../../../unit/services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../../unit/services/kg/sync/fakes/FakeStatusStore';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  AppleSyncConnector,
  type AppleContactWritePort,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { ConnectorEvent } from '../../../../../src/services/kg/sync/SyncConnector.types';

function makeWritePort(): AppleContactWritePort {
  return {
    async create() {
      return { id: 'unused' };
    },
    async update() {
      return { id: 'unused' };
    },
    async delete() {
      return true;
    },
  };
}

const STORE_SIZE = 5000;
const CHANGED_COUNT = 3;

describe('AppleSyncConnector O(N-changed) work (Story 53.5 AC6)', () => {
  it('touches ~N-changed records on an incremental run, not the full store size', async () => {
    const status = new FakeStatusStore();
    const local = new FakeLocalStore();
    const engine = new SyncEngine({ statusRepo: status, localStore: local });
    const bridge = new MockAppleChangeHistoryBridge();
    const getChangesSpy = vi.spyOn(bridge, 'getChanges');

    for (let i = 0; i < STORE_SIZE; i++) {
      bridge.change({
        type: 'add',
        contact_id: `c${i}`,
        contact: { first_name: `First${i}` },
      });
    }
    const connector = new AppleSyncConnector(bridge, makeWritePort());

    const first = await engine.run(connector); // first-ever sync: O(store), by definition
    expect(first.applied).toBe(STORE_SIZE);
    expect(local.writes).toHaveLength(STORE_SIZE);

    const writesBeforeSecondRun = local.writes.length;
    const getChangesCallsBeforeSecondRun = getChangesSpy.mock.calls.length;

    // F8 (review PATCH): thread the connector's real cursor-advance between
    // runs -- exactly what `runAppleSyncOnce` does in production
    // (`composeAppleSyncEngine.ts`) -- so the incremental call below is
    // genuinely a "since-cursor" fetch, not an artifact of never advancing.
    connector.advanceToken(first.newToken);

    // Wrap (never replace the behavior of) the connector's own listChanges()
    // stream so this test asserts what it actually FETCHES from Apple, not
    // merely what the engine WRITES downstream of it -- the two could
    // diverge if a future change re-introduced an O(store) fetch that then
    // got filtered down to N-changed writes.
    let secondRunFetchedEvents = 0;
    const drainListChanges = connector.listChanges.bind(connector);
    connector.listChanges = (): AsyncIterable<ConnectorEvent> => {
      return (async function* (): AsyncIterable<ConnectorEvent> {
        for await (const event of drainListChanges()) {
          secondRunFetchedEvents += 1;
          yield event;
        }
      })();
    };

    for (let i = 0; i < CHANGED_COUNT; i++) {
      bridge.change({
        type: 'update',
        contact_id: `c${i}`,
        contact: { first_name: `Updated${i}` },
      });
    }

    const second = await engine.run(connector);

    // Exactly one more bridge fetch this run (not N-changed separate fetches,
    // not a full re-scan call per item).
    expect(
      getChangesSpy.mock.calls.length - getChangesCallsBeforeSecondRun
    ).toBe(1);
    // The connector's own listChanges() stream -- the FETCH path -- yields
    // exactly CHANGED_COUNT events this run, never STORE_SIZE: the incremental
    // fetch is genuinely exercised, not just its downstream write effect.
    expect(secondRunFetchedEvents).toBe(CHANGED_COUNT);
    expect(secondRunFetchedEvents).not.toBe(STORE_SIZE);
    // The local store's own write() call count grows by exactly N-changed,
    // never by the store size -- the engine's REFRESH branch for the other
    // 4,997 unchanged idents never calls localStore.write() at all.
    expect(local.writes.length - writesBeforeSecondRun).toBe(CHANGED_COUNT);
    expect(second.applied).toBe(CHANGED_COUNT);
    expect(second.skipped).toBe(STORE_SIZE - CHANGED_COUNT);
  });
});
