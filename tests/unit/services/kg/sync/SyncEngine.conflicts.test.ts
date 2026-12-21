// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2 -- the engine's ConflictSink wiring (AC2/AC6). The engine
 * records a both-changed-different outcome via the injected sink, refreshes
 * (never duplicates) it on repeat, supersedes it when the sides converge
 * externally, and never lets an open conflict block the rest of the run.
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
import { FakeConflictSink } from './fakes/FakeConflictSink';

const SOURCE = 'test:src';
const ANCHOR: RawRecord = { ident: 'anchor', name: 'anchor' };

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

describe('SyncEngine ConflictSink wiring (Story 53.2, AC2/AC6)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let sink: FakeConflictSink;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    sink = new FakeConflictSink();
    engine = new SyncEngine({ statusRepo: status, localStore: local, sink });
  });

  /** Seed a surviving item present+unchanged on both sides (keeps sides non-empty). */
  function seedAnchor(): void {
    status.seed([
      baseRow({
        ident: 'anchor',
        remote_version: 'arv1',
        local_version: 'alv1',
        content_hash_remote: h(ANCHOR),
        content_hash_local: h(ANCHOR),
      }),
    ]);
    local.seed([{ ident: 'anchor', version: 'alv1', payload: ANCHOR }]);
  }

  it('records a conflict via the sink on both-changed-different', async () => {
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew: RawRecord = { ident: 'd', name: 'dave matthews' };
    status.seed([
      baseRow({
        ident: 'd',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'd', version: 'lv2', payload: localNew }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'd',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.conflicts).toBe(1);
    expect(sink.recordCalls).toHaveLength(1);
    const outcome = sink.recordCalls[0];
    expect(outcome.source).toBe(SOURCE);
    expect(outcome.ident).toBe('d');
    expect(outcome.local).toEqual(localNew);
    expect(outcome.remote).toEqual(remoteNew);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
  });

  it('refreshes (never duplicates) the sink record when the conflict recurs unresolved', async () => {
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew1: RawRecord = { ident: 'd', name: 'dave matthews' };
    const remoteNew2: RawRecord = { ident: 'd', name: 'dave matthews band' };
    status.seed([
      baseRow({
        ident: 'd',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'd', version: 'lv2', payload: localNew }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'd',
          remoteVersion: 'rv2',
          payload: remoteNew1,
        },
      ],
    });

    await engine.run(connector);
    expect(sink.recordCalls).toHaveLength(1);

    // Base snapshot is untouched by a conflict (53.1 behavior), so the next
    // run against the SAME unadvanced base sees both-changed-different again
    // -- the sink must refresh (call record again), not skip it.
    connector.setEvents([
      {
        kind: 'updated',
        ident: 'd',
        remoteVersion: 'rv3',
        payload: remoteNew2,
      },
    ]);
    await engine.run(connector);

    expect(sink.recordCalls).toHaveLength(2);
    expect(sink.recordCalls[1].remote).toEqual(remoteNew2);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
  });

  it('supersedes a previously-open conflict when both sides converge externally', async () => {
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew: RawRecord = { ident: 'd', name: 'dave matthews' };
    status.seed([
      baseRow({
        ident: 'd',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'd', version: 'lv2', payload: localNew }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'd',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
      ],
    });
    await engine.run(connector);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);

    // Both sides now agree on the SAME new content (converged externally,
    // e.g. the user resolved it by hand on both ends outside PersonalFlow).
    const converged: RawRecord = { ident: 'd', name: 'dave converged' };
    local.seed([{ ident: 'd', version: 'lv3', payload: converged }]);
    connector.setEvents([
      { kind: 'updated', ident: 'd', remoteVersion: 'rv3', payload: converged },
    ]);

    const summary = await engine.run(connector);

    expect(summary.conflicts).toBe(0);
    expect(sink.supersedeCalls).toEqual([{ source: SOURCE, ident: 'd' }]);
    expect(sink.isOpen(SOURCE, 'd')).toBe(false);
  });

  it('an open conflict never blocks the rest of the run -- other idents still apply, and conflicts/failed stay distinct counts', async () => {
    seedAnchor();
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew: RawRecord = { ident: 'd', name: 'dave matthews' };
    status.seed([
      baseRow({
        ident: 'd',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'd', version: 'lv2', payload: localNew }]);
    local.failWriteOn.add('z');

    const zLocalOld: RawRecord = { ident: 'z', name: 'zed' };
    status.seed([
      baseRow({
        ident: 'z',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(zLocalOld),
        content_hash_local: h(zLocalOld),
      }),
    ]);
    const zRemoteNew: RawRecord = { ident: 'z', name: 'zed updated' };

    const otherLocalOld: RawRecord = { ident: 'y', name: 'yara' };
    const otherRemoteNew: RawRecord = { ident: 'y', name: 'yara updated' };
    status.seed([
      baseRow({
        ident: 'y',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(otherLocalOld),
        content_hash_local: h(otherLocalOld),
      }),
    ]);
    local.seed([{ ident: 'y', version: 'lv1', payload: otherLocalOld }]);

    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'd',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
        {
          kind: 'updated',
          ident: 'z',
          remoteVersion: 'rv2',
          payload: zRemoteNew,
        },
        {
          kind: 'updated',
          ident: 'y',
          remoteVersion: 'rv2',
          payload: otherRemoteNew,
        },
      ],
    });

    const summary = await engine.run(connector);

    // Conflict on 'd' does not stop 'y' from applying or 'z' from failing --
    // and the two counts are tracked distinctly, never conflated into one.
    expect(summary.conflicts).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.failures.map((f) => f.ident)).toEqual(['z']);
    expect(local.read('y')?.payload).toEqual(otherRemoteNew);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
  });

  it('HOLDS an ident with an unresolved open conflict from a silent one-sided overwrite when the remote event is NOT redelivered (data-loss guard)', async () => {
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew: RawRecord = { ident: 'd', name: 'dave matthews' };
    status.seed([
      baseRow({
        ident: 'd',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'd', version: 'lv2', payload: localNew }]);

    // Run 1: both changed to different content -> conflict recorded (open).
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'd',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
      ],
    });
    await engine.run(connector);
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);

    // Run 2: the delta cursor advanced past the remote change, so it is NOT
    // redelivered. Local is unchanged (still lv2). Against the stale base the
    // engine would pick COPY_LOCAL_TO_REMOTE and overwrite the server -- the
    // pre-fix data-loss bug. The open-conflict guard must HOLD it instead.
    connector.setEvents([]);
    const summary = await engine.run(connector);

    // No upload happened for 'd' -> the divergent remote content is preserved.
    expect(connector.uploads.map((u) => u.ident)).not.toContain('d');
    expect(summary.applied).toBe(0);
    // The conflict is still open, awaiting policy/user resolution.
    expect(sink.isOpen(SOURCE, 'd')).toBe(true);
  });

  it('fails a created/updated event that carries no payload instead of overwriting local with a stub', async () => {
    const localOld: RawRecord = {
      ident: 'p',
      name: 'priya sharma',
      email: 'p@x.io',
    };
    status.seed([
      baseRow({
        ident: 'p',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(localOld),
        content_hash_local: h(localOld),
      }),
    ]);
    local.seed([{ ident: 'p', version: 'lv1', payload: localOld }]);

    // Connector-contract violation: an 'updated' event with no payload.
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'updated', ident: 'p', remoteVersion: 'rv2' }],
    });

    const summary = await engine.run(connector);

    // The malformed event is a per-item failure (cursor held, retried), NOT a
    // COPY_REMOTE_TO_LOCAL that wipes the full local record with `{ ident }`.
    expect(summary.failed).toBe(1);
    expect(summary.failures[0].ident).toBe('p');
    expect(summary.newToken).toBeUndefined();
    expect(local.read('p')?.payload).toEqual(localOld);
  });
});
