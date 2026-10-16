// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-160 — the engine's additive per-write capability check
 * (`SyncConnector.canWriteRemote`). A connector that declines a write DEFERS
 * it: no connector call, no base-row change, no failure, and the cursor still
 * advances. The ident is re-decided on the next run. Connectors without the
 * check behave exactly as before.
 *
 * Native-module-free: driven by the in-memory fakes. Seeds a surviving
 * "anchor" item wherever a local delete would otherwise trip the StorageEmpty
 * rail (exercised separately in SyncEngine.storage-empty.test.ts).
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
import { RemoteWriteRefusedError } from '../../../../../src/services/kg/sync/remoteWriteRefused';

const SOURCE = 'test:src';
const TOKEN = 'tok-next';
const ANCHOR: RawRecord = { ident: 'anchor', name: 'anchor' };
const DOOMED: RawRecord = { ident: 'doomed', name: 'doomed' };
const LOCAL_ONLY: RawRecord = { ident: 'local-only', name: 'local only' };
const REMOTE_ADD: RawRecord = { ident: 'remote-add', name: 'remote add' };

/** A FakeConnector that answers the DW-160 per-write check from a script. */
class GatedFakeConnector extends FakeConnector {
  allowWrites = false;
  rejectWith: Error | null = null;
  checks = 0;

  // eslint-disable-next-line @typescript-eslint/require-await
  async canWriteRemote(): Promise<boolean> {
    this.checks += 1;
    if (this.rejectWith) throw this.rejectWith;
    return this.allowWrites;
  }
}

/**
 * The gate flips between `canWriteRemote()` (allowed) and the write: the
 * gated port then refuses on its own (PR #966).
 */
class FlippingGateConnector extends GatedFakeConnector {
  refuseWrites = true;
  writeAttempts = 0;

  async upload(
    ident: string,
    payload: RawRecord
  ): ReturnType<FakeConnector['upload']> {
    this.writeAttempts += 1;
    if (this.refuseWrites) throw new RemoteWriteRefusedError('refused');
    return super.upload(ident, payload);
  }

  async deleteRemote(ident: string): Promise<void> {
    this.writeAttempts += 1;
    if (this.refuseWrites) throw new RemoteWriteRefusedError('refused');
    return super.deleteRemote(ident);
  }
}

function syncedRow(ident: string, payload: RawRecord): SyncStatusRow {
  return {
    source: SOURCE,
    ident,
    remote_ref: `rref-${ident}`,
    remote_version: `rv-${ident}`,
    local_version: `lv-${ident}`,
    content_hash_remote: contentHash(payload),
    content_hash_local: contentHash(payload),
    tombstoned_at: null,
  };
}

describe('SyncEngine remote-write gate (DW-160)', () => {
  let status: FakeStatusStore;
  let local: FakeLocalStore;
  let engine: SyncEngine;

  beforeEach(() => {
    status = new FakeStatusStore();
    local = new FakeLocalStore(SOURCE);
    engine = new SyncEngine({ statusRepo: status, localStore: local });
  });

  /** A local-only row (never synced) plus a brand-new remote add. */
  function gatedLocalOnlyRun(): GatedFakeConnector {
    local.seed([{ ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY }]);
    return new GatedFakeConnector(SOURCE, {
      newToken: TOKEN,
      events: [
        {
          kind: 'created',
          ident: 'remote-add',
          remoteVersion: 'rv-add',
          payload: REMOTE_ADD,
        },
      ],
    });
  }

  /** Two synced rows; `doomed` was deleted locally since the last run. */
  function seedLocalDelete(): void {
    status.seed([syncedRow('anchor', ANCHOR), syncedRow('doomed', DOOMED)]);
    local.seed([{ ident: 'anchor', version: 'lv-anchor', payload: ANCHOR }]);
  }

  it('a declined upload is deferred: no upload, remote add imported, no base row, cursor advances', async () => {
    const connector = gatedLocalOnlyRun();

    const summary = await engine.run(connector);

    expect(connector.uploads).toEqual([]);
    expect(local.read('remote-add')?.payload).toEqual(REMOTE_ADD); // read half intact
    expect(summary.deferred).toBe(1);
    expect(summary.failed).toBe(0);
    expect(summary.failures).toEqual([]);
    expect(summary.applied).toBe(1); // only the remote add
    expect(status.getOne(SOURCE, 'local-only')).toBeUndefined();
    expect(status.getOne(SOURCE, 'remote-add')).toBeDefined();
    expect(summary.newToken).toBe(TOKEN);
  });

  it('once allowed, the previously deferred row uploads exactly once and gains a base row', async () => {
    const connector = gatedLocalOnlyRun();
    await engine.run(connector);
    connector.setEvents([]); // the remote add was consumed with the cursor

    connector.allowWrites = true;
    const allowed = await engine.run(connector);

    expect(connector.uploads).toEqual([
      { ident: 'local-only', payload: LOCAL_ONLY },
    ]);
    expect(allowed.deferred).toBe(0);
    expect(allowed.applied).toBe(1);
    expect(status.getOne(SOURCE, 'local-only')).toMatchObject({
      remote_ref: 'rref-local-only',
      content_hash_local: contentHash(LOCAL_ONLY),
      tombstoned_at: null,
    });

    const settled = await engine.run(connector);
    expect(connector.uploads).toHaveLength(1); // never re-uploaded
    expect(settled.deferred).toBe(0);
  });

  it('a declined remote delete leaves the base un-tombstoned; a later allowed run deletes and tombstones', async () => {
    seedLocalDelete();
    const connector = new GatedFakeConnector(SOURCE, { newToken: TOKEN });

    const refused = await engine.run(connector);

    expect(connector.deletes).toEqual([]);
    expect(refused.deferred).toBe(1);
    expect(refused.failed).toBe(0);
    expect(refused.newToken).toBe(TOKEN);
    expect(status.getOne(SOURCE, 'doomed')?.tombstoned_at).toBeNull();

    connector.allowWrites = true;
    const allowed = await engine.run(connector);

    expect(connector.deletes).toEqual(['doomed']);
    expect(allowed.deferred).toBe(0);
    expect(allowed.applied).toBe(1);
    expect(status.getOne(SOURCE, 'doomed')?.tombstoned_at).not.toBeNull();
  });

  it('repeated deferral never quarantines and never bumps the failure counter', async () => {
    const connector = gatedLocalOnlyRun();

    for (let run = 1; run <= 7; run += 1) {
      const summary = await engine.run(connector);
      expect(summary.deferred).toBe(1);
      expect(summary.failed).toBe(0);
      expect(summary.quarantinedNew).toBe(0);
      expect(summary.quarantinedSkipped).toBe(0);
      expect(summary.newToken).toBe(TOKEN);
    }

    expect(connector.uploads).toEqual([]);
    expect(status.failureCount(SOURCE, 'local-only')).toBe(0);
    expect(status.getQuarantined(SOURCE).size).toBe(0);
    expect(status.getOne(SOURCE, 'local-only')).toBeUndefined();
  });

  it('a rejecting check is a per-item failure: counted, cursor held, no write', async () => {
    const connector = gatedLocalOnlyRun();
    connector.rejectWith = new Error('gate exploded');

    const summary = await engine.run(connector);

    expect(connector.uploads).toEqual([]);
    expect(summary.failed).toBe(1);
    expect(summary.failures).toEqual([
      { ident: 'local-only', error: 'gate exploded' },
    ]);
    expect(summary.deferred).toBe(0);
    expect(summary.newToken).toBeUndefined();
    expect(status.failureCount(SOURCE, 'local-only')).toBe(1);
    expect(status.getOne(SOURCE, 'local-only')).toBeUndefined();
  });

  it('consults the check only for remote writes, once per write', async () => {
    const connector = gatedLocalOnlyRun();
    connector.allowWrites = true;

    await engine.run(connector);

    // Two decisions: COPY_REMOTE_TO_LOCAL (remote-add) and
    // COPY_LOCAL_TO_REMOTE (local-only). Only the upload asks the gate.
    expect(connector.checks).toBe(1);
    expect(connector.uploads).toHaveLength(1);

    const pullOnly = new GatedFakeConnector(SOURCE, {
      newToken: TOKEN,
      events: [
        {
          kind: 'updated',
          ident: 'remote-add',
          remoteVersion: 'rv-add-2',
          payload: { ...REMOTE_ADD, name: 'renamed' },
        },
      ],
    });
    const summary = await engine.run(pullOnly);
    expect(pullOnly.checks).toBe(0);
    expect(summary.deferred).toBe(0);
  });

  it('a connector without the check still uploads and deletes unconditionally', async () => {
    seedLocalDelete();
    local.seed([{ ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY }]);
    const connector = new FakeConnector(SOURCE, { newToken: TOKEN });

    const summary = await engine.run(connector);

    expect(connector.uploads).toEqual([
      { ident: 'local-only', payload: LOCAL_ONLY },
    ]);
    expect(connector.deletes).toEqual(['doomed']);
    expect(summary.deferred).toBe(0);
    expect(summary.applied).toBe(2);
  });

  describe('gate flips between the check and the write (PR #966)', () => {
    it('an upload the port refuses is a deferral: no base row, no failure, cursor advances', async () => {
      local.seed([
        { ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY },
      ]);
      const connector = new FlippingGateConnector(SOURCE, { newToken: TOKEN });
      connector.allowWrites = true;

      const summary = await engine.run(connector);

      expect(connector.writeAttempts).toBe(1);
      expect(connector.uploads).toEqual([]);
      expect(summary.deferred).toBe(1);
      expect(summary.failed).toBe(0);
      expect(summary.failures).toEqual([]);
      expect(summary.newToken).toBe(TOKEN);
      expect(status.getOne(SOURCE, 'local-only')).toBeUndefined();
      expect(status.failureCount(SOURCE, 'local-only')).toBe(0);
    });

    it('a delete the port refuses is a deferral; the next allowed run deletes and tombstones', async () => {
      seedLocalDelete();
      const connector = new FlippingGateConnector(SOURCE, { newToken: TOKEN });
      connector.allowWrites = true;

      const refused = await engine.run(connector);

      expect(refused.deferred).toBe(1);
      expect(refused.failed).toBe(0);
      expect(status.getOne(SOURCE, 'doomed')?.tombstoned_at).toBeNull();

      connector.refuseWrites = false;
      const allowed = await engine.run(connector);

      expect(connector.deletes).toEqual(['doomed']);
      expect(allowed.deferred).toBe(0);
      expect(status.getOne(SOURCE, 'doomed')?.tombstoned_at).not.toBeNull();
    });

    it('repeated port refusals never grow a failure streak or quarantine', async () => {
      local.seed([
        { ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY },
      ]);
      const connector = new FlippingGateConnector(SOURCE, { newToken: TOKEN });
      connector.allowWrites = true;

      for (let run = 1; run <= 7; run += 1) {
        const summary = await engine.run(connector);
        expect(summary.deferred).toBe(1);
        expect(summary.quarantinedNew).toBe(0);
      }

      expect(status.failureCount(SOURCE, 'local-only')).toBe(0);
      expect(status.getQuarantined(SOURCE).size).toBe(0);
    });

    it('any other write error is still a per-item failure', async () => {
      local.seed([
        { ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY },
      ]);
      const connector = new GatedFakeConnector(SOURCE, { newToken: TOKEN });
      connector.allowWrites = true;
      connector.upload = async () => {
        throw new Error('rpc broke');
      };

      const summary = await engine.run(connector);

      expect(summary.failed).toBe(1);
      expect(summary.deferred).toBe(0);
      expect(status.failureCount(SOURCE, 'local-only')).toBe(1);
    });

    it('an error carrying only the refusal marker is recognised too', async () => {
      local.seed([
        { ident: 'local-only', version: 'lv1', payload: LOCAL_ONLY },
      ]);
      const connector = new GatedFakeConnector(SOURCE, { newToken: TOKEN });
      connector.allowWrites = true;
      connector.upload = async () => {
        throw Object.assign(new Error('refused'), { remoteWriteRefused: true });
      };

      const summary = await engine.run(connector);

      expect(summary.deferred).toBe(1);
      expect(summary.failed).toBe(0);
    });
  });
});
