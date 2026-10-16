/**
 * Story 53.5 Task 5.1/5.2 -- AppleSyncConnector unit tests.
 *
 * Native-module-free: drives `AppleSyncConnector` through
 * `MockAppleChangeHistoryBridge` (53.4) + a plain fake write port. No real
 * ContactsHelper subprocess, no darwin requirement.
 */
import { describe, it, expect, vi } from 'vitest';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  AppleSyncConnector,
  AppleChangeHistoryTokenError,
  AppleChangeHistoryUnavailableError,
  PERSONALFLOW_TRANSACTION_AUTHOR,
  type AppleContactWritePort,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { ConnectorEvent } from '../../../../../src/services/kg/sync/SyncConnector.types';
import type { AppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';

function makeWritePort(): AppleContactWritePort & {
  createCalls: Array<{ contact: Record<string, unknown>; options?: unknown }>;
  updateCalls: Array<{
    id: string;
    fields: Record<string, unknown>;
    options?: unknown;
  }>;
  deleteCalls: Array<{ id: string; options?: unknown }>;
} {
  const createCalls: Array<{
    contact: Record<string, unknown>;
    options?: unknown;
  }> = [];
  const updateCalls: Array<{
    id: string;
    fields: Record<string, unknown>;
    options?: unknown;
  }> = [];
  const deleteCalls: Array<{ id: string; options?: unknown }> = [];
  return {
    createCalls,
    updateCalls,
    deleteCalls,
    async create(contact, options) {
      createCalls.push({ contact, options });
      return { id: 'apple-assigned-id' };
    },
    async update(id, fields, options) {
      updateCalls.push({ id, fields, options });
      return { id };
    },
    async delete(id, options) {
      deleteCalls.push({ id, options });
      return true;
    },
  };
}

async function drain(connector: AppleSyncConnector): Promise<ConnectorEvent[]> {
  const events: ConnectorEvent[] = [];
  for await (const event of connector.listChanges()) events.push(event);
  return events;
}

describe('AppleSyncConnector', () => {
  describe('event -> ConnectorEvent mapping (AC1, Task 5.1)', () => {
    it('maps add -> created and update -> updated with a content-hash remoteVersion', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'c1',
        container_id: 'container-1',
        contact: { first_name: 'Ann' },
      });
      const connector = new AppleSyncConnector(bridge, makeWritePort());

      const events = await drain(connector);
      expect(events).toHaveLength(1); // the dropEverything sentinel itself yields no ConnectorEvent
      const created = events.find((e) => e.ident === 'c1');
      expect(created).toMatchObject({ kind: 'created', ident: 'c1' });
      expect(created?.payload).toMatchObject({
        ident: 'c1',
        container_id: 'container-1',
        container_identifier: 'c1',
        first_name: 'Ann',
      });
      expect(typeof created?.remoteVersion).toBe('string');
    });

    it('maps a later update event to kind "updated"', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'anchor', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector); // first drain: full enumeration, consumes the anchor

      bridge.change({
        type: 'update',
        contact_id: 'anchor',
        container_id: 'container-1',
        contact: { first_name: 'Ann', last_name: 'Lee' },
      });
      const events = await drain(connector);
      expect(events).toEqual([
        expect.objectContaining({ kind: 'updated', ident: 'anchor' }),
      ]);
    });

    it('maps delete -> deleted with an identifier-only tombstone (no payload)', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'p1', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector);

      bridge.delete('p1');
      const events = await drain(connector);
      expect(events).toEqual([{ kind: 'deleted', ident: 'p1' }]);
    });

    it('ignores "group" events entirely (AC2 -- surfaced but ignorable)', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'anchor', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector);

      bridge.group();
      const events = await drain(connector);
      expect(events).toEqual([]);
    });

    it('dropEverything -> full enumeration, isFullResync() true, no ConnectorEvent for the sentinel itself', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());

      const events = await drain(connector);
      expect(events).toEqual([
        expect.objectContaining({ kind: 'created', ident: 'a' }),
      ]);
      expect(connector.isFullResync()).toBe(true);
    });

    it('a delete for a never-seen id still maps to an identifier-only tombstone (defensive, never throws)', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector); // consume the initial empty full enumeration

      bridge.delete('ghost');
      const events = await drain(connector);
      expect(events).toEqual([{ kind: 'deleted', ident: 'ghost' }]);
    });
  });

  describe('null-contact add/update (transient fetch miss, sync-stack hardening B3)', () => {
    // The MockAppleChangeHistoryBridge always fabricates a full contact for
    // change(), so the malformed shape is driven through a minimal stub
    // bridge instead. Pre-fix, these events became 'deleted' tombstones --
    // a transient Swift-side fetch miss silently tombstoned a LIVE contact's
    // source record. They must instead surface as payload-less
    // created/updated events, which the engine's connector-contract guard
    // turns into a per-item failure (token held, item retried next run).
    function makeNullContactBridge(
      type: 'add' | 'update'
    ): AppleChangeHistoryBridge {
      const bridge = {
        async getChanges() {
          return {
            events: [
              {
                type,
                contact_id: 'c-null',
                contact: null,
                container_id: null,
              },
            ],
            new_token: 'tok-after-null',
          };
        },
        on() {
          return bridge;
        },
        off() {
          return bridge;
        },
      };
      return bridge as unknown as AppleChangeHistoryBridge;
    }

    it('translates an add with a null contact into a payload-less created event, never a tombstone', async () => {
      const connector = new AppleSyncConnector(
        makeNullContactBridge('add'),
        makeWritePort()
      );

      const events = await drain(connector);

      expect(events).toEqual([{ kind: 'created', ident: 'c-null' }]);
      expect(events[0].payload).toBeUndefined();
    });

    it('translates an update with a null contact into a payload-less updated event, never a tombstone', async () => {
      const connector = new AppleSyncConnector(
        makeNullContactBridge('update'),
        makeWritePort()
      );

      const events = await drain(connector);

      expect(events).toEqual([{ kind: 'updated', ident: 'c-null' }]);
      expect(events[0].payload).toBeUndefined();
    });
  });

  describe('lazy iteration (Task 1.2)', () => {
    it('yields events one at a time without requiring the whole batch to be consumed', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge
        .change({ type: 'add', contact_id: 'a', contact: {} })
        .change({ type: 'add', contact_id: 'b', contact: {} })
        .change({ type: 'add', contact_id: 'c', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());

      const iterator = connector.listChanges()[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.done).toBe(false);
      expect(first.value.kind).toBe('created');
      // Stop consuming early -- must not have thrown or required full drain.
    });
  });

  describe('token persistence (AC2, Task 5.1)', () => {
    it('getNewToken() reflects the bridge-scripted token after a successful drain', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      bridge.finalToken('token-v2');
      const connector = new AppleSyncConnector(bridge, makeWritePort());

      await drain(connector);
      expect(connector.getNewToken()).toBe('token-v2');
    });

    it('passes the connector-owned token back into bridge.getChanges on the next call', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      bridge.finalToken('token-v2');
      const spy = vi.spyOn(bridge, 'getChanges');
      const connector = new AppleSyncConnector(bridge, makeWritePort());

      await drain(connector);
      connector.advanceToken('token-v2');
      bridge.change({ type: 'update', contact_id: 'a', contact: {} });
      await drain(connector);

      expect(spy.mock.calls[0][0]).toBeUndefined();
      expect(spy.mock.calls[1][0]).toBe('token-v2');
    });
  });

  describe('typed errors (AC5/AC7)', () => {
    it('change-history-expired throws AppleChangeHistoryTokenError; the next call resyncs', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector);

      bridge.expireToken('change-history-expired');
      await expect(drain(connector)).rejects.toThrow(
        AppleChangeHistoryTokenError
      );

      const events = await drain(connector);
      expect(connector.isFullResync()).toBe(true);
      expect(events).toEqual([
        expect.objectContaining({ kind: 'created', ident: 'a' }),
      ]);
    });

    it('invalid-anchor also throws AppleChangeHistoryTokenError', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector);

      bridge.expireToken('invalid-anchor');
      await expect(drain(connector)).rejects.toThrow(
        AppleChangeHistoryTokenError
      );
    });

    it('unavailable throws AppleChangeHistoryUnavailableError, not a token error', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      const connector = new AppleSyncConnector(bridge, makeWritePort());
      await drain(connector);

      bridge.expireToken('unavailable');
      await expect(drain(connector)).rejects.toThrow(
        AppleChangeHistoryUnavailableError
      );
    });
  });

  describe('canWriteRemote (DW-160 per-write gate seam)', () => {
    it('is always true for a write port without a gate (plain fakes unchanged)', async () => {
      const connector = new AppleSyncConnector(
        new MockAppleChangeHistoryBridge(),
        makeWritePort()
      );

      await expect(connector.canWriteRemote()).resolves.toBe(true);
    });

    it("delegates to the write port's live isWriteAllowed() on every call", async () => {
      const isWriteAllowed = vi
        .fn()
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      const connector = new AppleSyncConnector(
        new MockAppleChangeHistoryBridge(),
        { ...makeWritePort(), isWriteAllowed }
      );

      await expect(connector.canWriteRemote()).resolves.toBe(false);
      await expect(connector.canWriteRemote()).resolves.toBe(true);
      expect(isWriteAllowed).toHaveBeenCalledTimes(2);
    });

    it('propagates a rejecting gate so the engine counts the item failed', async () => {
      const connector = new AppleSyncConnector(
        new MockAppleChangeHistoryBridge(),
        {
          ...makeWritePort(),
          isWriteAllowed: vi.fn().mockRejectedValue(new Error('gate down')),
        }
      );

      await expect(connector.canWriteRemote()).rejects.toThrow('gate down');
    });
  });

  describe('echo-suppression round trip (AC3, Task 5.2)', () => {
    it('upload() sets transactionAuthor: "PersonalFLOW" on an update call', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);
      await drain(connector); // learn about 'a' so upload() takes the update path

      await connector.upload('a', { ident: 'a', first_name: 'Ann' });

      expect(writePort.updateCalls).toHaveLength(1);
      expect(writePort.updateCalls[0].options).toEqual({
        transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR,
      });
    });

    it('upload() translates READ-shape methods into WRITE-shape emails/phones for the write port (F1)', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);
      await drain(connector); // learn 'a' so upload() updates

      await connector.upload('a', {
        ident: 'a',
        container_id: 'c1',
        first_name: 'Ann',
        methods: [
          { method_type: 'email', subtype: 'work', value: 'ann@work.test' },
          { method_type: 'phone', subtype: 'mobile', value: '+15551234567' },
          { method_type: 'address', value: '1 Main St' }, // non-email/phone dropped
        ],
      } as unknown as Parameters<typeof connector.upload>[1]);

      expect(writePort.updateCalls).toHaveLength(1);
      const { fields } = writePort.updateCalls[0];
      // Identity/container stripped; methods split into labeled WRITE arrays.
      expect(fields).not.toHaveProperty('ident');
      expect(fields).not.toHaveProperty('container_id');
      expect(fields).not.toHaveProperty('methods');
      expect(fields.emails).toEqual([
        { label: 'work', value: 'ann@work.test' },
      ]);
      expect(fields.phones).toEqual([
        { label: 'mobile', value: '+15551234567' },
      ]);
    });

    it('upload() omits emails/phones keys entirely when the family is empty (never clears via a full-replace)', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'a', contact: {} });
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);
      await drain(connector);

      await connector.upload('a', {
        ident: 'a',
        first_name: 'Ann',
        methods: [],
      } as unknown as Parameters<typeof connector.upload>[1]);

      const { fields } = writePort.updateCalls[0];
      expect(fields).not.toHaveProperty('emails');
      expect(fields).not.toHaveProperty('phones');
    });

    it('upload() sets transactionAuthor on a create call for a never-before-seen ident', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);

      await connector.upload('local-only', {
        ident: 'local-only',
        first_name: 'Cara',
      });

      expect(writePort.createCalls).toHaveLength(1);
      expect(writePort.createCalls[0].options).toEqual({
        transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR,
      });
    });

    it('deleteRemote() sets transactionAuthor', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);

      await connector.deleteRemote('a');

      expect(writePort.deleteCalls).toEqual([
        {
          id: 'a',
          options: { transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR },
        },
      ]);
    });

    it('a write tagged PersonalFLOW that the bridge never re-reports yields zero events on the next drain', async () => {
      // The native CNChangeHistoryFetchRequest.excludedTransactionAuthors
      // filter (53.4 AC5, main.swift) is what actually suppresses a
      // PersonalFLOW-tagged write from re-appearing -- that native filtering
      // itself is macOS-CI-gated, not exercised by this JS-level test. What
      // IS asserted here, end to end at the connector's own boundary: (1)
      // the write sets transactionAuthor (proven above), and (2) given the
      // bridge legitimately reports nothing new for that ident (as the
      // native filter guarantees in production), the connector's read side
      // does not independently reintroduce it -- no polling/caching path
      // resurfaces a write as an incoming change.
      const bridge = new MockAppleChangeHistoryBridge();
      const writePort = makeWritePort();
      const connector = new AppleSyncConnector(bridge, writePort);
      await drain(connector); // consume the initial empty full enumeration

      await connector.upload('local-only', {
        ident: 'local-only',
        first_name: 'Cara',
      });
      expect(writePort.createCalls[0].options).toEqual({
        transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR,
      });

      // Discriminating event (test-debt review STRENGTHEN #1): a genuinely
      // NEW remote change for a DIFFERENT ident arrives after the upload.
      // The drain must stay live — only the suppressed ident is absent. An
      // implementation that "passes" by dropping the whole drain (instead of
      // just not resurfacing the tagged write) fails here.
      bridge.change({
        type: 'add',
        contact_id: 'other',
        contact: { first_name: 'Omar' },
      });

      // Nothing was `.change()`-scripted on the bridge for 'local-only' --
      // the real native filter's job is precisely to keep it that way.
      const events = await drain(connector);
      expect(events.map((e) => e.ident)).toEqual(['other']);
    });
  });
});
