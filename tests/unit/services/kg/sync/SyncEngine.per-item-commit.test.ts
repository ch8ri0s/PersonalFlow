// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 — AC8. Each ident's status mutation commits independently; a
 * failure on one item is isolated (logged, counted, rolled back) and the run
 * continues. The failed item retries on the next run without corrupting the
 * others.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import type {
  RawRecord,
  TransactionRunner,
} from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from './fakes/FakeConnector';
import { FakeLocalStore } from './fakes/FakeLocalStore';
import { FakeStatusStore } from './fakes/FakeStatusStore';

const SOURCE = 'test:src';

describe('SyncEngine per-item commit + failure isolation (AC8)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let txCalls: number;
  let withTransaction: TransactionRunner;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    txCalls = 0;
    withTransaction = (fn) => {
      txCalls += 1;
      return fn();
    };
    engine = new SyncEngine({
      statusRepo: status,
      localStore: local,
      withTransaction,
    });
  });

  it('isolates a failing item, applies the others, and retries next run', async () => {
    const px: RawRecord = { ident: 'x', name: 'xavier' };
    const py: RawRecord = { ident: 'y', name: 'yolanda' };
    local.failWriteOn.add('x');
    const connector = new FakeConnector(SOURCE, {
      newToken: 'tok-advanced',
      events: [
        { kind: 'created', ident: 'x', remoteVersion: 'rv1', payload: px },
        { kind: 'created', ident: 'y', remoteVersion: 'rv1', payload: py },
      ],
    });

    const first = await engine.run(connector);

    expect(first.applied).toBe(1);
    expect(first.failed).toBe(1);
    expect(first.failures.map((f) => f.ident)).toEqual(['x']);
    // Only the good item was written / committed.
    expect(local.writes.map((w) => w.ident)).toEqual(['y']);
    expect(txCalls).toBe(1); // failed item never reached its commit
    expect(status.getOne(SOURCE, 'x')).toBeUndefined(); // base not advanced
    expect(status.getOne(SOURCE, 'y')).toBeDefined();
    // Cursor HELD while an item is unretried, so the delta re-delivers (AC8).
    expect(first.newToken).toBeUndefined();

    // Fix the store and rerun the same stream: only the failed item retries.
    local.failWriteOn.delete('x');
    const second = await engine.run(connector);

    expect(second.applied).toBe(1); // just x this time
    expect(second.failed).toBe(0);
    expect(local.read('x')?.payload).toEqual(px);
    expect(status.getOne(SOURCE, 'x')).toBeDefined();
    // Clean run advances the cursor.
    expect(second.newToken).toBe('tok-advanced');
  });
});
