/**
 * Story 53.5 code-review PATCH verification (F1, F1-BOUNDARY, F2) -- these
 * tests were called out in the review as still missing and are added here to
 * PROVE the production fixes actually hold when driven through the REAL,
 * UNMODIFIED `SyncEngine` + `AppleSyncConnector` (never a fixture) -- same
 * harness as `apple-connector-engine.contract.test.ts`: `FakeStatusStore` +
 * `FakeLocalStore` + `MockAppleChangeHistoryBridge`.
 *
 * F1 (duplicate-create regression): `AppleSyncConnector.upload()`'s
 * create-vs-update branch must route a SECOND local edit of an
 * already-pushed local-only contact to `writePort.update()` against Apple's
 * own assigned id, never a second `writePort.create()` -- the durable
 * `AppleIdentMapStore` rekey index is what makes that possible.
 *
 * F1-BOUNDARY (post-restart duplicate-create fix): a FRESH `AppleSyncConnector`
 * instance (simulating a process restart) sharing the SAME durable
 * `identMapStore` must ALSO route a subsequent edit to `writePort.update()`,
 * never re-create -- for BOTH a rekeyed local-origin ident and a
 * remote-origin ident (whose engine `ident` IS the Apple id, observed via a
 * prior `listChanges()`). `upload()`'s create-vs-update decision now consults
 * `isKnownOnApple()`, which resolves durably via `identMapStore` rather than
 * only the in-memory `knownRemoteIdents` Set (empty on a fresh instance).
 *
 * F2 (create-failure not silent): a falsy `writePort.create()` result
 * (permission revoked, RPC failure) must throw so the shared engine's
 * per-ident try/catch (`SyncEngine.run`) marks the ident FAILED and withholds
 * `newToken` -- never silently reports success.
 */
import { describe, it, expect } from 'vitest';
import { SyncEngine } from '../../../../../src/services/kg/sync/SyncEngine';
import { FakeLocalStore } from '../../../../unit/services/kg/sync/fakes/FakeLocalStore';
import { FakeStatusStore } from '../../../../unit/services/kg/sync/fakes/FakeStatusStore';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  AppleSyncConnector,
  type AppleContactWritePort,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import { InMemoryAppleIdentMapStore } from '../../../../../src/plugins/apple-contacts/sync/AppleIdentMapStore';

const SOURCE = 'apple';
const APPLE_ASSIGNED_ID = 'apple-assigned-id';

function makeWritePort(): AppleContactWritePort & {
  createCalls: Array<Record<string, unknown>>;
  updateCalls: Array<{ id: string; fields: Record<string, unknown> }>;
} {
  const createCalls: Array<Record<string, unknown>> = [];
  const updateCalls: Array<{ id: string; fields: Record<string, unknown> }> =
    [];
  return {
    createCalls,
    updateCalls,
    async create(contact) {
      createCalls.push(contact);
      return { id: APPLE_ASSIGNED_ID };
    },
    async update(id, fields) {
      updateCalls.push({ id, fields });
      return { id };
    },
    async delete() {
      return true;
    },
  };
}

/** A writePort whose create() always returns null (permission revoked / RPC
 * failure, F2) -- update()/delete() are unused by the F2 scenario below but
 * kept functional so the shape stays a valid `AppleContactWritePort`. */
function makeCreateFailingWritePort(): AppleContactWritePort & {
  createCalls: number;
} {
  return {
    createCalls: 0,
    async create() {
      (this as { createCalls: number }).createCalls += 1;
      return null;
    },
    async update(id) {
      return { id };
    },
    async delete() {
      return true;
    },
  };
}

describe('Story 53.5 review PATCH verification (F1/F2)', () => {
  describe('F1: durable create-vs-update rekey (no duplicate create on a second local edit)', () => {
    it('a second local edit of an already-pushed local-only contact routes to update() against the Apple-assigned id, not a second create() (same connector instance)', async () => {
      const status = new FakeStatusStore();
      const local = new FakeLocalStore();
      const engine = new SyncEngine({ statusRepo: status, localStore: local });
      const bridge = new MockAppleChangeHistoryBridge();
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);

      local.seed([
        {
          ident: 'local-only-1',
          version: 'lv1',
          payload: { ident: 'local-only-1', first_name: 'Cara' },
        },
      ]);

      const first = await engine.run(connector);
      expect(first.applied).toBe(1);
      expect(writePort.createCalls).toHaveLength(1); // exactly ONE create call
      expect(writePort.updateCalls).toHaveLength(0);
      // The durable rekey index now maps the local ident to Apple's assigned id.
      expect(status.getOne(SOURCE, 'local-only-1')?.remote_ref).toBe(
        `apple:${APPLE_ASSIGNED_ID}`
      );

      // A second, independent local edit of the SAME ident.
      local.seed([
        {
          ident: 'local-only-1',
          version: 'lv2',
          payload: { ident: 'local-only-1', first_name: 'Cara Updated' },
        },
      ]);

      const second = await engine.run(connector);
      expect(second.applied).toBe(1);
      // The regression this guards against: without the F1 fix,
      // AppleSyncConnector.upload() would fail to recognize 'local-only-1' as
      // already having a real Apple counterpart and would call create() again,
      // duplicating the contact on Apple's side.
      expect(writePort.createCalls).toHaveLength(1); // still just 1 -- NOT a duplicate
      expect(writePort.updateCalls).toHaveLength(1);
      expect(writePort.updateCalls[0].id).toBe(APPLE_ASSIGNED_ID);
    });

    it("F1-BOUNDARY fix (local-origin): a FRESH connector instance sharing the SAME durable identMapStore routes a rekeyed local-origin ident's later edit to update() against the Apple-assigned id, never a second create()", async () => {
      // `AppleSyncConnector.upload()`'s create-vs-update decision now consults
      // `isKnownOnApple()`, which resolves DURABLY via the shared
      // `identMapStore` (a rekey entry's VALUE is the Apple id, so it is
      // found on a full scan of the map) -- not just the in-memory
      // `knownRemoteIdents` Set, which starts empty on a brand-new connector
      // instance (e.g. after a process restart, mirrored here by constructing
      // a second `AppleSyncConnector` sharing the same `identMapStore`).
      const status = new FakeStatusStore();
      const local = new FakeLocalStore();
      const engine = new SyncEngine({ statusRepo: status, localStore: local });
      const writePort = makeWritePort();
      const identMapStore = new InMemoryAppleIdentMapStore();

      local.seed([
        {
          ident: 'local-only-2',
          version: 'lv1',
          payload: { ident: 'local-only-2', first_name: 'Bo' },
        },
      ]);

      const bridge = new MockAppleChangeHistoryBridge();
      const connector1 = new AppleSyncConnector(
        bridge,
        writePort,
        undefined,
        identMapStore
      );
      const first = await engine.run(connector1);
      expect(first.applied).toBe(1);
      expect(writePort.createCalls).toHaveLength(1);

      // Simulate a restart: a brand-new connector instance, the SAME durable
      // identMapStore (what `composeAppleSyncEngine` wires via the
      // settings-backed `AppleIdentMapStore`), the same underlying bridge
      // (Apple's change-history state survives an app restart) and the
      // persisted cursor -- mirroring the remote-origin case below. A FRESH
      // empty bridge would instead model a full re-enumeration listing zero
      // contacts right after the create, which the engine now holds as
      // `full-resync-empty` (DW-46) rather than sweeping.
      local.seed([
        {
          ident: 'local-only-2',
          version: 'lv2',
          payload: { ident: 'local-only-2', first_name: 'Bo Updated' },
        },
      ]);
      const connector2 = new AppleSyncConnector(
        bridge,
        writePort,
        connector1.getNewToken(),
        identMapStore
      );

      const second = await engine.run(connector2);

      // Fixed behavior: NO second create() fires -- the fresh instance
      // resolves "known on Apple" durably through the shared identMapStore,
      // so the edit routes to update() against the Apple-assigned id instead
      // of duplicating the contact.
      expect(second.applied).toBe(1);
      expect(writePort.createCalls).toHaveLength(1); // still just 1 -- no duplicate
      expect(writePort.updateCalls).toHaveLength(1);
      expect(writePort.updateCalls[0].id).toBe(APPLE_ASSIGNED_ID);
    });

    it('F1-BOUNDARY fix (remote-origin): a FRESH connector instance sharing the SAME durable identMapStore routes a later edit of a remote-origin ident (engine ident IS the Apple id) to update(), never create()', async () => {
      // Remote-origin: the contact originates on Apple's side and is first
      // learned about via a `listChanges()` add event, so the engine's
      // `ident` for it IS ALREADY the real Apple id (no create-time rekey
      // ever runs for it -- `rememberAppleId` is only reached from the
      // create branch). Durability here comes entirely from
      // `trackKnownIdent()`'s NEW durable self-entry write
      // (`appleId -> appleId`) inside `listChanges()`, persisted to the
      // SAME shared `identMapStore` a fresh connector instance reads back.
      const status = new FakeStatusStore();
      const local = new FakeLocalStore();
      const engine = new SyncEngine({ statusRepo: status, localStore: local });
      const writePort = makeWritePort();
      const identMapStore = new InMemoryAppleIdentMapStore();
      const REMOTE_ID = 'apple-remote-origin-id';

      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: REMOTE_ID,
        contact: { first_name: 'Remo' },
      });
      const connector1 = new AppleSyncConnector(
        bridge,
        writePort,
        undefined,
        identMapStore
      );

      // First run: remote-only (no local record yet) -- COPY_REMOTE_TO_LOCAL,
      // never touches the write port at all.
      const first = await engine.run(connector1);
      expect(first.applied).toBe(1);
      expect(writePort.createCalls).toHaveLength(0);
      expect(writePort.updateCalls).toHaveLength(0);

      // Simulate a restart: a brand-new connector instance, same underlying
      // bridge (Apple's own change-history state/token is unaffected by an
      // app restart) and the SAME durable identMapStore, picking up the
      // previously-persisted cursor exactly like `composeAppleSyncEngine`
      // does via `AppleSyncTokenStore`.
      const persistedToken = connector1.getNewToken();
      const connector2 = new AppleSyncConnector(
        bridge,
        writePort,
        persistedToken,
        identMapStore
      );

      // A local edit to the same ident, with no new remote change this run.
      local.seed([
        {
          ident: REMOTE_ID,
          version: 'lv2',
          payload: { ident: REMOTE_ID, first_name: 'Remo Updated' },
        },
      ]);

      const second = await engine.run(connector2);

      // Fixed behavior: the fresh instance recognizes REMOTE_ID as already
      // known on Apple via the durable self-entry, so the edit routes to
      // update() against REMOTE_ID -- never a create() (which would wrongly
      // duplicate a contact Apple already has).
      expect(second.applied).toBe(1);
      expect(writePort.createCalls).toHaveLength(0);
      expect(writePort.updateCalls).toHaveLength(1);
      expect(writePort.updateCalls[0].id).toBe(REMOTE_ID);
    });
  });

  describe('F2: a falsy create() result fails the item and withholds the token', () => {
    it('create() returning null marks the ident FAILED and withholds newToken so the next run retries, instead of silently reporting success', async () => {
      const status = new FakeStatusStore();
      const local = new FakeLocalStore();
      const engine = new SyncEngine({ statusRepo: status, localStore: local });
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.finalToken('token-that-must-not-persist');
      const writePort = makeCreateFailingWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);

      local.seed([
        {
          ident: 'fail-1',
          version: 'lv1',
          payload: { ident: 'fail-1', first_name: 'Fay' },
        },
      ]);

      const summary = await engine.run(connector);

      expect(writePort.createCalls).toBe(1);
      expect(summary.failed).toBeGreaterThanOrEqual(1);
      expect(summary.failures).toEqual([
        expect.objectContaining({ ident: 'fail-1' }),
      ]);
      // Never a silent "success": nothing applied for the failed ident, and
      // the base snapshot was never upserted for it.
      expect(summary.applied).toBe(0);
      expect(status.getOne(SOURCE, 'fail-1')).toBeUndefined();
      // The token is withheld (undefined), never advanced/persisted, so the
      // NEXT run re-derives the same delta and retries the failed ident --
      // `AppleSyncConnector.getNewToken()` itself would have returned
      // 'token-that-must-not-persist', but `SyncEngine.run()` must not surface
      // it here because `summary.failed > 0`.
      expect(summary.newToken).toBeUndefined();

      // Retry proof: a fresh connector over the SAME bridge (the write port is
      // a constructor dependency, so "fix the write port" means a new
      // connector in this harness) syncs the previously-failed ident
      // successfully on the very next run -- proving the withheld token
      // actually enables a retry rather than skipping the item forever.
      const workingWritePort = makeWritePort();
      const retryConnector = new AppleSyncConnector(bridge, workingWritePort);
      const retry = await engine.run(retryConnector);
      expect(retry.failed).toBe(0);
      expect(retry.applied).toBe(1);
      expect(workingWritePort.createCalls).toHaveLength(1);
    });
  });
});
