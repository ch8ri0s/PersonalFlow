// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.4, Task 5.1 -- MockAppleChangeHistoryBridge behavior, entirely
 * native-module-free (never spawns the real darwin-only ContactsHelper).
 * Pins the typed-event vocabulary (AC2), the empty-token/dropEverything
 * full-enumeration contract (AC4), typed error results (AC7), and
 * per-container id presence (AC3).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  isAppleChangeHistoryTypedError,
  type AppleChangeHistoryResult,
} from '../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';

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

describe('MockAppleChangeHistoryBridge', () => {
  let bridge: MockAppleChangeHistoryBridge;

  beforeEach(() => {
    bridge = new MockAppleChangeHistoryBridge();
  });

  describe('empty/nil token -> dropEverything + full enumeration (AC4)', () => {
    it('emits a leading dropEverything event with no token scripted yet', async () => {
      const result = expectSuccess(await bridge.getChanges());
      expect(result.events).toHaveLength(1);
      expect(result.events[0]).toEqual({
        type: 'dropEverything',
        contact_id: null,
        contact: null,
        container_id: null,
      });
    });

    it('follows dropEverything with add events for every current contact', async () => {
      bridge.change({
        type: 'add',
        contact_id: 'c1',
        container_id: 'container-icloud',
        contact: { first_name: 'Ada' },
      });
      bridge.change({
        type: 'add',
        contact_id: 'c2',
        container_id: 'container-exchange',
        contact: { first_name: 'Bob' },
      });

      const result = expectSuccess(await bridge.getChanges());
      expect(result.events[0].type).toBe('dropEverything');
      const adds = result.events.slice(1);
      expect(adds).toHaveLength(2);
      expect(adds.every((e) => e.type === 'add')).toBe(true);
      // AC3: every contact-bearing event carries its per-container id.
      expect(adds.map((e) => e.container_id).sort()).toEqual([
        'container-exchange',
        'container-icloud',
      ]);
    });
  });

  describe('typed events (AC2)', () => {
    it('coalesces add/update/delete scripting into typed incremental events', async () => {
      await bridge.getChanges(); // drain initial full enumeration first

      bridge
        .change({
          type: 'update',
          contact_id: 'c1',
          contact: { last_name: 'Lovelace' },
        })
        .delete('c2');

      const result = expectSuccess(await bridge.getChanges());
      const byId = new Map(result.events.map((e) => [e.contact_id, e]));
      expect(byId.get('c1')).toMatchObject({
        type: 'update',
        contact_id: 'c1',
      });
      expect(byId.get('c2')).toEqual({
        type: 'delete',
        contact_id: 'c2',
        contact: null,
        container_id: null,
      });
    });

    it('surfaces group events as their own ignorable type', async () => {
      await bridge.getChanges();
      bridge.group();
      const result = expectSuccess(await bridge.getChanges());
      expect(result.events).toHaveLength(1);
      expect(result.events[0].type).toBe('group');
      expect(result.events[0].contact_id).toBeNull();
    });

    it('coalesces repeated scripting for the same contact_id (last write wins)', async () => {
      await bridge.getChanges();
      bridge
        .change({
          type: 'add',
          contact_id: 'c1',
          contact: { first_name: 'First' },
        })
        .change({
          type: 'update',
          contact_id: 'c1',
          contact: { first_name: 'Second' },
        });

      const result = expectSuccess(await bridge.getChanges());
      expect(result.events).toHaveLength(1);
      expect(result.events[0].type).toBe('update');
      expect(result.events[0].contact?.first_name).toBe('Second');
    });
  });

  describe('typed error results (AC7)', () => {
    it.each([
      ['change-history-expired'],
      ['invalid-anchor'],
      ['unavailable'],
    ] as const)(
      'returns a typed %s error, not a thrown crash',
      async ([code]) => {
        bridge.expireToken(code);
        const result = await bridge.getChanges('some-token');
        expect(isAppleChangeHistoryTypedError(result)).toBe(true);
        if (isAppleChangeHistoryTypedError(result)) {
          expect(result.error).toBe(code);
        }
      }
    );

    it('resumes as a full enumeration on the call after an expiry', async () => {
      bridge.change({ type: 'add', contact_id: 'c1', contact: {} });
      await bridge.getChanges(); // drain initial full enumeration
      bridge.expireToken('change-history-expired');

      const errorResult = await bridge.getChanges('stale-token');
      expect(isAppleChangeHistoryTypedError(errorResult)).toBe(true);

      const resumed = expectSuccess(await bridge.getChanges());
      expect(resumed.events[0].type).toBe('dropEverything');
    });
  });

  // NOTE (test-debt review, Epic 53): the former "token chain" describe block
  // only asserted the mock's own scripting DSL (finalToken() echoes back what
  // was scripted) — deleted as self-testing the test double. Real token-chain
  // behavior is covered by AppleSyncConnector/composeAppleSyncEngine tests.

  // TODO(53.7): in production the 'changed' ping can never fire today —
  // `AppleChangeHistoryBridge.enable()` is never called (the change-watch is
  // dead wiring; see the pin test in AppleContactsPlugin.test.ts). This case
  // covers the mock's simulate helper so the 53.7 story that enables the
  // watch inherits a working wake-up contract.
  describe('AC6 -- change notification wake-up ping', () => {
    it('emits "changed" with no payload/state via simulateChangeNotification()', () => {
      const calls: unknown[][] = [];
      bridge.on('changed', (...args: unknown[]) => calls.push(args));
      bridge.simulateChangeNotification();
      expect(calls).toEqual([[]]);
    });
  });

  // DW-260: mirrors the real bridge -- stopWatching() ends the watch but,
  // unlike disable(), keeps the wake-up listeners.
  describe('stopWatching vs disable', () => {
    it('stopWatching() stops the watch and keeps the changed listeners', async () => {
      const listener = (): void => undefined;
      bridge.on('changed', listener);
      await bridge.enable();

      await bridge.stopWatching();

      expect(bridge.isWatching()).toBe(false);
      expect(bridge.listenerCount('changed')).toBe(1);
    });

    it('disable() stops the watch and drops the changed listeners', async () => {
      bridge.on('changed', () => undefined);
      await bridge.enable();

      await bridge.disable();

      expect(bridge.isWatching()).toBe(false);
      expect(bridge.listenerCount('changed')).toBe(0);
    });
  });
});
