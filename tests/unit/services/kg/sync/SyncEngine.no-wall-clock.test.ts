// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 — AC9 / NFR-AR3. The engine must decide everything from version
 * stamps, content hashes, and presence — never a wall clock. Running the full
 * engine with a forbidden clock (Date.now spy that throws) must still
 * converge.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { contentHash } from '../../../../../src/services/kg/sync/contentHash';
import type {
  RawRecord,
  SyncStatusRow,
} from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeConnector } from './fakes/FakeConnector';
import { FakeLocalStore } from './fakes/FakeLocalStore';
import { FakeStatusStore } from './fakes/FakeStatusStore';

const SOURCE = 'test:src';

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

describe('SyncEngine forbids wall clocks (AC9)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore();
    engine = new SyncEngine({ statusRepo: status, localStore: local });
    vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('wall clock forbidden in sync decisions (NFR-AR3)');
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converges a mixed change set with Date.now poisoned to throw', async () => {
    const oldA: RawRecord = { ident: 'a', name: 'alice' };
    const newA: RawRecord = { ident: 'a', name: 'alice cooper' };
    const oldB: RawRecord = { ident: 'b', name: 'bob' };
    const newB: RawRecord = { ident: 'b', name: 'bob dylan' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(oldA),
        content_hash_local: h(oldA),
      }),
      baseRow({
        ident: 'b',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(oldB),
        content_hash_local: h(oldB),
      }),
    ]);
    local.seed([
      { ident: 'a', version: 'lv1', payload: oldA }, // unchanged locally
      { ident: 'b', version: 'lv2', payload: newB }, // changed locally
    ]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        { kind: 'updated', ident: 'a', remoteVersion: 'rv2', payload: newA },
      ],
    });

    // Must not throw despite Date.now being poisoned.
    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(summary.applied).toBe(2); // a copied to local, b uploaded to remote
    expect(local.read('a')?.payload).toEqual(newA);
    expect(connector.uploads.map((u) => u.ident)).toEqual(['b']);
  });
});
