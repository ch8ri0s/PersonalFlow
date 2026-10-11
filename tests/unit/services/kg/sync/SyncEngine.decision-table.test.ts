// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 — one test per vdirsyncer decision-table branch (AC4), plus the
 * AC5 cosmetic-rewrite no-op and AC10 replay / duplicate-event idempotency.
 * Entirely native-module-free: driven by in-memory fakes (AC11).
 *
 * NOTE: branches that delete/resurrect a single item seed an extra surviving
 * "anchor" item so the run never trips the global StorageEmpty rail (AC7),
 * which is exercised separately in SyncEngine.storage-empty.test.ts. This
 * isolates the per-ident decision logic from the whole-side-empty safety net.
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

describe('SyncEngine decision table (AC4)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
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

  it('one side changed (remote), other unchanged -> copy remote to local', async () => {
    const localPayload: RawRecord = { ident: 'a', name: 'alice' };
    const remoteNew: RawRecord = { ident: 'a', name: 'alice cooper' };
    status.seed([
      baseRow({
        ident: 'a',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(localPayload),
        content_hash_local: h(localPayload),
      }),
    ]);
    local.seed([{ ident: 'a', version: 'lv1', payload: localPayload }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'a',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(local.writes.map((w) => w.ident)).toEqual(['a']);
    expect(local.read('a')?.payload).toEqual(remoteNew);
    const row = status.getOne(SOURCE, 'a')!;
    expect(row.content_hash_remote).toBe(h(remoteNew));
    expect(row.content_hash_local).toBe(h(remoteNew));
    expect(row.remote_version).toBe('rv2');
    expect(connector.uploads).toHaveLength(0);
  });

  it('one side changed (local), other unchanged -> upload local to remote', async () => {
    const old: RawRecord = { ident: 'b', name: 'bob' };
    const localNew: RawRecord = { ident: 'b', name: 'bob dylan' };
    status.seed([
      baseRow({
        ident: 'b',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'b', version: 'lv2', payload: localNew }]);
    const connector = new FakeConnector(SOURCE, { events: [] });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(connector.uploads).toEqual([{ ident: 'b', payload: localNew }]);
    expect(local.writes).toHaveLength(0);
    const row = status.getOne(SOURCE, 'b')!;
    expect(row.content_hash_remote).toBe(h(localNew));
    expect(row.content_hash_local).toBe(h(localNew));
    expect(row.remote_ref).toBe('rref-b');
  });

  it('both changed, equal content -> converged no-op (refresh stamps only)', async () => {
    const old: RawRecord = { ident: 'c', name: 'carol' };
    const converged: RawRecord = { ident: 'c', name: 'carol king' };
    status.seed([
      baseRow({
        ident: 'c',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'c', version: 'lv2', payload: converged }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'c',
          remoteVersion: 'rv2',
          payload: converged,
        },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(0);
    expect(summary.conflicts).toBe(0);
    expect(local.writes).toHaveLength(0);
    expect(connector.uploads).toHaveLength(0);
    const row = status.getOne(SOURCE, 'c')!;
    expect(row.content_hash_remote).toBe(h(converged));
    expect(row.content_hash_local).toBe(h(converged));
    expect(row.remote_version).toBe('rv2');
    expect(row.local_version).toBe('lv2');
  });

  it('both changed, different content -> conflict (never silent merge)', async () => {
    const old: RawRecord = { ident: 'd', name: 'dave' };
    const localNew: RawRecord = { ident: 'd', name: 'dave grohl' };
    const remoteNew: RawRecord = { ident: 'd', name: 'dave matthews' };
    const seededBase = baseRow({
      ident: 'd',
      remote_version: 'rv1',
      local_version: 'lv1',
      content_hash_remote: h(old),
      content_hash_local: h(old),
    });
    status.seed([seededBase]);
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
    expect(summary.applied).toBe(0);
    expect(local.writes).toHaveLength(0);
    expect(connector.uploads).toHaveLength(0);
    const outcome = summary.conflictOutcomes[0];
    expect(outcome.ident).toBe('d');
    expect(outcome.local).toEqual(localNew);
    expect(outcome.remote).toEqual(remoteNew);
    expect(outcome.localVersion).toBe('lv2');
    expect(outcome.remoteVersion).toBe('rv2');
    expect(outcome.base).toEqual(seededBase);
    // Base snapshot untouched so the conflict re-surfaces until 53.2 resolves.
    expect(status.getOne(SOURCE, 'd')).toEqual(seededBase);
  });

  it('present-remote / missing-local + remote changed -> resurrection (copy to local)', async () => {
    seedAnchor();
    const old: RawRecord = { ident: 'e', name: 'eve' };
    const remoteNew: RawRecord = { ident: 'e', name: 'eve online' };
    status.seed([
      baseRow({
        ident: 'e',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    // local deleted (not seeded)
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'e',
          remoteVersion: 'rv2',
          payload: remoteNew,
        },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(local.writes.map((w) => w.ident)).toEqual(['e']);
    expect(connector.deletes).toHaveLength(0);
  });

  it('missing-remote / present-local + local changed -> resurrection (upload)', async () => {
    seedAnchor();
    const old: RawRecord = { ident: 'f', name: 'frank' };
    const localNew: RawRecord = { ident: 'f', name: 'frank zappa' };
    status.seed([
      baseRow({
        ident: 'f',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(old),
        content_hash_local: h(old),
      }),
    ]);
    local.seed([{ ident: 'f', version: 'lv2', payload: localNew }]);
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'f' }],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(connector.uploads.map((u) => u.ident)).toEqual(['f']);
    expect(local.tombstones).toHaveLength(0);
  });

  it('present-remote / missing-local + remote unchanged -> propagate local deletion (delete remote)', async () => {
    seedAnchor();
    const content: RawRecord = { ident: 'g', name: 'grace' };
    status.seed([
      baseRow({
        ident: 'g',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(content),
        content_hash_local: h(content),
      }),
    ]);
    // local deleted; remote unchanged (no event)
    const connector = new FakeConnector(SOURCE, { events: [] });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(connector.deletes).toEqual(['g']);
    const row = status.getOne(SOURCE, 'g')!;
    expect(row.tombstoned_at).not.toBeNull();
  });

  it('missing-remote / present-local + local unchanged -> propagate remote deletion (delete local)', async () => {
    seedAnchor();
    const content: RawRecord = { ident: 'hh', name: 'hank' };
    status.seed([
      baseRow({
        ident: 'hh',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(content),
        content_hash_local: h(content),
      }),
    ]);
    local.seed([{ ident: 'hh', version: 'lv1', payload: content }]);
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'hh' }],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(local.tombstones).toEqual(['hh']);
    const row = status.getOne(SOURCE, 'hh')!;
    expect(row.tombstoned_at).not.toBeNull();
  });

  it('both missing -> GC the status row', async () => {
    seedAnchor();
    const content: RawRecord = { ident: 'i', name: 'ivan' };
    status.seed([
      baseRow({
        ident: 'i',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(content),
        content_hash_local: h(content),
      }),
    ]);
    // local deleted; remote deleted
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'deleted', ident: 'i' }],
    });

    const summary = await engine.run(connector);

    expect(status.getOne(SOURCE, 'i')).toBeUndefined();
    expect(connector.deletes).toHaveLength(0);
    expect(local.tombstones).toHaveLength(0);
  });

  it('AC5 cosmetic rewrite: version bump + identical content -> no propagation, refresh version only', async () => {
    const localPayload: RawRecord = { ident: 'j', phone: '+1 (555) 000-1111' };
    const cosmetic: RawRecord = { ident: 'j', phone: '+1 555 000 1111' };
    // Same digits => identical content hash despite cosmetic reformatting.
    expect(h(localPayload)).toBe(h(cosmetic));
    status.seed([
      baseRow({
        ident: 'j',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: h(localPayload),
        content_hash_local: h(localPayload),
      }),
    ]);
    local.seed([{ ident: 'j', version: 'lv1', payload: localPayload }]);
    const connector = new FakeConnector(SOURCE, {
      events: [
        {
          kind: 'updated',
          ident: 'j',
          remoteVersion: 'rv2',
          payload: cosmetic,
        },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(0);
    expect(summary.conflicts).toBe(0);
    expect(local.writes).toHaveLength(0);
    expect(connector.uploads).toHaveLength(0);
    // Version stamp refreshed so the bump does not re-trigger next run.
    expect(status.getOne(SOURCE, 'j')!.remote_version).toBe('rv2');
  });

  it('AC10 replay: running the same stream twice makes zero extra writes', async () => {
    const payload: RawRecord = { ident: 'k', name: 'kate' };
    const connector = new FakeConnector(SOURCE, {
      events: [{ kind: 'created', ident: 'k', remoteVersion: 'rv1', payload }],
    });

    const first = await engine.run(connector);
    expect(first.applied).toBe(1);
    expect(local.writes).toHaveLength(1);
    const upsertsAfterFirst = status.upsertCalls;
    const rowAfterFirst = status.getOne(SOURCE, 'k');

    const second = await engine.run(connector);
    expect(second.applied).toBe(0);
    expect(local.writes).toHaveLength(1); // no new local write
    expect(status.upsertCalls).toBe(upsertsAfterFirst); // zero extra writes
    expect(status.getOne(SOURCE, 'k')).toEqual(rowAfterFirst);
  });

  it('AC10 duplicate events for the same ident coalesce to one write', async () => {
    const payload: RawRecord = { ident: 'k', name: 'kate' };
    const connector = new FakeConnector(SOURCE, {
      events: [
        { kind: 'created', ident: 'k', remoteVersion: 'rv1', payload },
        { kind: 'updated', ident: 'k', remoteVersion: 'rv1', payload },
      ],
    });

    const summary = await engine.run(connector);

    expect(summary.applied).toBe(1);
    expect(local.writes).toHaveLength(1);
  });

  describe('source binding assertion (Story 54.0 AC6)', () => {
    it('throws when the local store is scoped to a different source', async () => {
      const mismatched = new SyncEngine({
        statusRepo: new FakeStatusStore(),
        localStore: new FakeLocalStore('apple'),
      });
      const connector = new FakeConnector('outlook:acct-a', { events: [] });

      await expect(mismatched.run(connector)).rejects.toThrow(
        /Sync source mismatch/
      );
    });

    it('runs normally when the sources agree', async () => {
      const matched = new SyncEngine({
        statusRepo: new FakeStatusStore(),
        localStore: new FakeLocalStore('apple'),
      });
      const connector = new FakeConnector('apple', { events: [] });

      await expect(matched.run(connector)).resolves.toMatchObject({
        applied: 0,
      });
    });
  });
});
