// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 — StorageEmpty rail (AC7 / NFR-AR4). A side that was non-empty in
 * the base snapshot suddenly listing zero items aborts the run writing
 * nothing; empty-to-empty and first-ever runs do NOT abort.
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

describe('SyncEngine StorageEmpty rail (AC7)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
  });

  it('aborts (writing nothing) when the remote side suddenly goes empty', async () => {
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
    // Remote wipes both — the account-glitch scenario the rail guards against.
    const connector = new FakeConnector(SOURCE, {
      events: [
        { kind: 'deleted', ident: 'a' },
        { kind: 'deleted', ident: 'b' },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'remote',
    });
    // Nothing written on either side.
    expect(local.tombstones).toHaveLength(0);
    expect(local.writes).toHaveLength(0);
    expect(connector.deletes).toHaveLength(0);
    expect(status.upsertCalls).toBe(0);
    expect(status.getOne(SOURCE, 'a')?.tombstoned_at ?? null).toBeNull();
  });

  it('aborts when the local side suddenly goes empty', async () => {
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
    // local storage returns empty; remote unchanged (no events)
    const connector = new FakeConnector(SOURCE, { events: [] });

    const summary = await engine.run(connector);

    expect(summary.aborted).toEqual({
      reason: 'storage-empty',
      source: SOURCE,
      side: 'local',
    });
    expect(connector.deletes).toHaveLength(0);
    expect(status.upsertCalls).toBe(0);
  });

  it('does NOT abort on an empty-to-empty run (side already empty in base)', async () => {
    // Base row already tombstoned => base has zero present items on both sides.
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: 'x',
        content_hash_local: 'x',
        tombstoned_at: 'tombstoned',
      }),
    ]);
    const connector = new FakeConnector(SOURCE, { events: [] });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
  });

  it('does NOT abort on a first-ever run (no prior status)', async () => {
    const connector = new FakeConnector(SOURCE, { events: [] });

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(summary.applied).toBe(0);
  });
});
