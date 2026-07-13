// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.4, Task 5.3 -- shared-shape test. Asserts
 * `MockAppleChangeHistoryBridge`'s typed events carry the SAME
 * {type, contact_id, contact, container_id} information as the 53.3
 * provider-contract fixture (`FakeAppleChangeHistoryConnector` /
 * `AppleChangeEvent`), that they round-trip through the fixture's own
 * `translateAppleChangeResult` translator (add/update/delete) -- so Story
 * 53.5's real connector is a true drop-in over that translator rather than a
 * re-derivation of it -- and (P8, code review) that a hand-built,
 * representative REAL-Swift-shaped payload stays structurally in sync with
 * both the TS types and the mock's own emitted shape (the drift backstop).
 *
 * The two shapes (bridge vs. fixture) are framed differently (this bridge
 * emits a flat typed event stream with a leading `dropEverything` marker;
 * the fixture uses a `full_sync` flag + separate `contacts`/`changes`
 * arrays) because AC2 explicitly asks for `dropEverything` as an event, not
 * a side flag. A small adapter below proves the two framings carry
 * equivalent information.
 */
import { describe, it, expect } from 'vitest';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  isAppleChangeHistoryTypedError,
  type AppleChangeHistoryContactRecord,
  type AppleChangeHistoryEvent,
  type AppleChangeHistoryFetchResult,
  type AppleChangeHistoryResult,
  type AppleChangeHistoryTypedError,
} from '../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';
import {
  FakeAppleChangeHistoryConnector,
  translateAppleChangeResult,
  type AppleChangeEvent,
  type AppleChangeResult,
} from '../../../services/kg/sync/fixtures/FakeAppleChangeHistoryConnector';
import type { ConnectorEvent } from '../../../../../src/services/kg/sync/SyncConnector.types';

function expectSuccess(
  result: Awaited<ReturnType<MockAppleChangeHistoryBridge['getChanges']>>
): AppleChangeHistoryResult {
  if (isAppleChangeHistoryTypedError(result)) {
    throw new Error(
      `expected a success result, got typed error: ${result.error}`
    );
  }
  return result;
}

/**
 * Reframes the bridge's flat `{ events, new_token }` stream into the
 * fixture's `{ token, full_sync, changes, contacts }` shape. A leading
 * `dropEverything` event maps to `full_sync: true` (the fixture's own
 * modeling of the same "discard local state, refetch everything" contract);
 * otherwise it's an incremental `changes` array. Group events carry no
 * `contact_id` and have no fixture equivalent, so they're dropped here --
 * they are "surfaced but ignorable" per AC2 and the fixture never models them.
 */
function toFixtureShape(result: AppleChangeHistoryResult): AppleChangeResult {
  const isFullSync = result.events[0]?.type === 'dropEverything';
  const rest = result.events.filter(
    (e) => e.type !== 'dropEverything' && e.type !== 'group'
  );

  if (isFullSync) {
    const contacts = rest
      .filter(
        (
          e
        ): e is AppleChangeHistoryEvent & {
          contact: NonNullable<AppleChangeHistoryEvent['contact']>;
        } => e.type === 'add' && e.contact !== null
      )
      .map((e) => e.contact);
    return {
      token: result.new_token,
      full_sync: true,
      changes: null,
      contacts,
    };
  }

  const changes: AppleChangeEvent[] = rest.map((e) => ({
    type: e.type as 'add' | 'update' | 'delete',
    contact_id: e.contact_id as string,
    contact: e.contact,
  }));
  return { token: result.new_token, full_sync: false, changes, contacts: null };
}

describe('shared shape: MockAppleChangeHistoryBridge <-> FakeAppleChangeHistoryConnector (53.3)', () => {
  it('an add event has the same {type, contact_id, contact} fields as the fixture AppleChangeEvent, plus its own container_id (AC3)', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      container_id: 'container-icloud',
      contact: { first_name: 'Ada', last_name: 'Lovelace' },
    });
    const result = expectSuccess(await bridge.getChanges());
    const addEvent = result.events.find((e) => e.type === 'add');
    expect(addEvent).toBeDefined();

    // AC3: the bridge's own event carries the per-container id -- the
    // fixture's `AppleChangeEvent` predates AC3 and has no such field, so
    // this is asserted directly on the bridge event, not the fixture-shaped
    // adapter output below.
    expect(addEvent!.container_id).toBe('container-icloud');

    const asFixtureEvent: AppleChangeEvent = {
      type: addEvent!.type as 'add',
      contact_id: addEvent!.contact_id as string,
      contact: addEvent!.contact,
    };
    expect(asFixtureEvent).toEqual({
      type: 'add',
      contact_id: 'c1',
      contact: {
        id: 'c1',
        first_name: 'Ada',
        last_name: 'Lovelace',
        // P9: the mock now defaults these to match the real Swift
        // `cnToRecord`'s always-array shape (never omitted/null).
        methods: [],
        addresses: [],
      },
    });
  });

  it('a delete event is an identifier-only tombstone, matching the fixture shape exactly', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    await bridge.getChanges(); // drain the initial full enumeration
    bridge.delete('c9');
    const result = expectSuccess(await bridge.getChanges());
    expect(result.events).toEqual([
      { type: 'delete', contact_id: 'c9', contact: null, container_id: null },
    ]);
  });

  it('round-trips full-enumeration events through the fixture translateAppleChangeResult()', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ada' },
    });
    bridge.change({
      type: 'add',
      contact_id: 'c2',
      contact: { first_name: 'Bob' },
    });

    const result = expectSuccess(await bridge.getChanges());
    const connectorEvents = translateAppleChangeResult(toFixtureShape(result));

    expect(connectorEvents).toHaveLength(2);
    expect(connectorEvents.every((e) => e.kind === 'created')).toBe(true);
    expect(connectorEvents.map((e) => e.ident).sort()).toEqual(['c1', 'c2']);
  });

  it('round-trips incremental delete events through translateAppleChangeResult() as deleted tombstones', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    await bridge.getChanges(); // drain initial full enumeration
    bridge.delete('c9');

    const result = expectSuccess(await bridge.getChanges());
    const [connectorEvent] = translateAppleChangeResult(toFixtureShape(result));
    expect(connectorEvent).toEqual({ kind: 'deleted', ident: 'c9' });
  });

  it('round-trips an incremental update event through translateAppleChangeResult() as an updated ConnectorEvent (P8)', async () => {
    // Previously only add (full-sync) and delete were exercised here --
    // `update` shares `translateAppleChangeEvent`'s non-delete branch with
    // `add` (both hash the contact payload as `remoteVersion`) but produces
    // a DIFFERENT `kind` ('updated' vs 'created'), so it needs its own
    // coverage rather than being assumed to follow from the add case.
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c7',
      contact: { first_name: 'Grace' },
    });
    await bridge.getChanges(); // drain initial full enumeration (c7 now "exists")

    bridge.change({
      type: 'update',
      contact_id: 'c7',
      contact: { first_name: 'Grace', last_name: 'Hopper' },
    });
    const result = expectSuccess(await bridge.getChanges());
    expect(result.events).toEqual([
      {
        type: 'update',
        contact_id: 'c7',
        contact: {
          id: 'c7',
          first_name: 'Grace',
          last_name: 'Hopper',
          methods: [],
          addresses: [],
        },
        container_id: null,
      },
    ]);

    const [connectorEvent] = translateAppleChangeResult(toFixtureShape(result));
    expect(connectorEvent.kind).toBe('updated');
    expect(connectorEvent.ident).toBe('c7');
    if (connectorEvent.kind === 'updated') {
      expect(connectorEvent.payload).toMatchObject({
        first_name: 'Grace',
        last_name: 'Hopper',
      });
    }
  });

  it('agrees with FakeAppleChangeHistoryConnector on empty-token/resync-first semantics', async () => {
    const fake = new FakeAppleChangeHistoryConnector('apple:test');
    fake.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ada' },
    });

    const fakeEvents: ConnectorEvent[] = [];
    for await (const event of fake.listChanges()) fakeEvents.push(event);
    expect(fake.isFullResync()).toBe(true);

    const mock = new MockAppleChangeHistoryBridge();
    mock.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ada' },
    });
    const mockResult = expectSuccess(await mock.getChanges());

    // The native bridge's equivalent of `isFullResync() === true` is a
    // leading `dropEverything` event (AC4) -- both connectors agree an
    // untouched/empty token is a full resync, not a special first-run mode.
    expect(mockResult.events[0].type).toBe('dropEverything');
    expect(fakeEvents.map((e) => e.ident)).toEqual(['c1']);
  });

  describe('drift backstop: representative real-Swift getChangeHistory payload (P8)', () => {
    /**
     * Hand-built, NOT captured off a live macOS run (no darwin harness
     * output is available to embed in a portable unit test) -- but built
     * field-for-field from the REAL Swift structs it represents
     * (`ChangeHistoryEvent`/`ChangeHistoryResult`/`ContactRecord` in
     * `native/mac/ContactsHelper/Sources/main.swift`), covering one of
     * EVERY event type `handleGetChangeHistory` can emit: `dropEverything`,
     * `add` (with `container_id`), `update`, and an identifier-only
     * `delete`.
     *
     * This is the drift backstop: because the constants below are typed
     * directly with the real `AppleChangeHistory*` interfaces, `tsc` itself
     * fails the moment the Swift-mirroring TS types and this fixture
     * diverge (requirement (i): "parses into the TS types"). The key-set
     * assertions after it further compare this fixture against what
     * `MockAppleChangeHistoryBridge` actually emits at runtime (requirement
     * (ii): "carries the same field set the mock produces") -- so a drift
     * between Swift, the TS types, AND the mock trips at least one of the
     * two checks.
     */
    const realSwiftContact: AppleChangeHistoryContactRecord = {
      id: 'contact-real-1',
      first_name: 'Ada',
      last_name: 'Lovelace',
      middle_name: null,
      organization: 'Analytical Engines Ltd',
      job_title: 'Mathematician',
      department: null,
      note: null,
      birthday: '1815-12-10',
      methods: [
        {
          method_type: 'email',
          subtype: 'work',
          value: 'ada@example.com',
          is_primary: false,
        },
      ],
      addresses: [],
    };

    const realSwiftSuccessResult: AppleChangeHistoryResult = {
      events: [
        {
          type: 'dropEverything',
          contact_id: null,
          contact: null,
          container_id: null,
        },
        {
          type: 'add',
          contact_id: 'contact-real-1',
          contact: realSwiftContact,
          container_id: 'container-icloud-real',
        },
        {
          type: 'update',
          contact_id: 'contact-real-2',
          contact: {
            ...realSwiftContact,
            id: 'contact-real-2',
            first_name: 'Grace',
            last_name: 'Hopper',
          },
          container_id: 'container-icloud-real',
        },
        {
          type: 'delete',
          contact_id: 'contact-real-3',
          contact: null,
          container_id: null,
        },
      ],
      new_token: 'QUJDMTIzREVGR0hJ==',
    };

    const realSwiftTypedError: AppleChangeHistoryTypedError = {
      error: 'change-history-expired',
    };

    it('(i) parses into the TS AppleChangeHistory* types via a JSON wire round-trip', () => {
      // Simulate what actually crosses the RPC boundary: JSON.stringify on
      // the Swift/Node side, JSON.parse on ours.
      const parsedSuccess = JSON.parse(
        JSON.stringify(realSwiftSuccessResult)
      ) as AppleChangeHistoryFetchResult;
      const parsedError = JSON.parse(
        JSON.stringify(realSwiftTypedError)
      ) as AppleChangeHistoryFetchResult;

      expect(isAppleChangeHistoryTypedError(parsedSuccess)).toBe(false);
      expect(isAppleChangeHistoryTypedError(parsedError)).toBe(true);
      if (!isAppleChangeHistoryTypedError(parsedSuccess)) {
        expect(parsedSuccess.events).toHaveLength(4);
        expect(parsedSuccess.events.map((e) => e.type)).toEqual([
          'dropEverything',
          'add',
          'update',
          'delete',
        ]);
      }
      if (isAppleChangeHistoryTypedError(parsedError)) {
        expect(parsedError.error).toBe('change-history-expired');
      }
    });

    it('(ii) carries the same field set MockAppleChangeHistoryBridge actually produces, per event type', async () => {
      // Real Swift's `cnToRecord` always emits EVERY `ContactRecord` field
      // (nulls for absent optionals -- `JSONEncoder`'s default synthesized
      // Codable behavior, never an omitted key). The mock only materializes
      // whatever fields are explicitly scripted (plus the P9 `methods`/
      // `addresses` defaults) -- a Partial by design (Task 3.2), not a
      // fidelity gap this test should paper over. So this comparison
      // scripts the mock with the SAME full field set as `realSwiftContact`
      // to make the key-set comparison meaningful rather than comparing a
      // deliberately-partial mock script against a fully-populated sample.
      const fullContactFields: Omit<AppleChangeHistoryContactRecord, 'id'> = {
        first_name: 'Ada',
        last_name: 'Lovelace',
        middle_name: null,
        organization: 'Analytical Engines Ltd',
        job_title: 'Mathematician',
        department: null,
        note: null,
        birthday: '1815-12-10',
        methods: [],
        addresses: [],
      };

      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'm1',
        container_id: 'container-x',
        contact: fullContactFields,
      });
      const fullEnum = expectSuccess(await bridge.getChanges());
      const mockDropEvent = fullEnum.events.find(
        (e) => e.type === 'dropEverything'
      );
      const mockAddEvent = fullEnum.events.find((e) => e.type === 'add');
      expect(mockDropEvent).toBeDefined();
      expect(mockAddEvent).toBeDefined();

      bridge
        .change({
          type: 'update',
          contact_id: 'm1',
          contact: fullContactFields,
        })
        .delete('m2');
      const incremental = expectSuccess(await bridge.getChanges());
      const mockUpdateEvent = incremental.events.find(
        (e) => e.type === 'update'
      );
      const mockDeleteEvent = incremental.events.find(
        (e) => e.type === 'delete'
      );
      expect(mockUpdateEvent).toBeDefined();
      expect(mockDeleteEvent).toBeDefined();

      const [sampleDrop, sampleAdd, sampleUpdate, sampleDelete] =
        realSwiftSuccessResult.events;

      expect(Object.keys(sampleDrop).sort()).toEqual(
        Object.keys(mockDropEvent!).sort()
      );
      expect(Object.keys(sampleAdd).sort()).toEqual(
        Object.keys(mockAddEvent!).sort()
      );
      expect(Object.keys(sampleAdd.contact!).sort()).toEqual(
        Object.keys(mockAddEvent!.contact!).sort()
      );
      expect(Object.keys(sampleUpdate).sort()).toEqual(
        Object.keys(mockUpdateEvent!).sort()
      );
      expect(Object.keys(sampleUpdate.contact!).sort()).toEqual(
        Object.keys(mockUpdateEvent!.contact!).sort()
      );
      expect(Object.keys(sampleDelete).sort()).toEqual(
        Object.keys(mockDeleteEvent!).sort()
      );

      // Top-level result shape ({ events, new_token }).
      expect(Object.keys(realSwiftSuccessResult).sort()).toEqual(
        Object.keys(fullEnum).sort()
      );
      // Typed-error shape ({ error }).
      const bridgeError = { error: 'change-history-expired' as const };
      expect(Object.keys(realSwiftTypedError).sort()).toEqual(
        Object.keys(bridgeError).sort()
      );
    });
  });
});
