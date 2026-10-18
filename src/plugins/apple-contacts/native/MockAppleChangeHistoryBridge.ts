// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Scriptable, native-module-free stand-in for `AppleChangeHistoryBridge`
 * (Story 53.4). Used off-darwin and in ALL unit tests (project rule: unit
 * tests are native-module-free -- MEMORY.md). Fluent scripting API mirrors
 * the 53.3 `FakeAppleChangeHistoryConnector`
 * (`tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts`)
 * so the two stay interchangeable in spirit; the per-event shape
 * (type/contact_id/contact) is asserted identical to that fixture by the
 * shared-shape test (Task 5.3).
 *
 * Kept out of `tests/` because it is also the production off-darwin
 * implementation (Task 3.2/3.3), not merely a test double.
 *
 * @module plugins/apple-contacts/native/MockAppleChangeHistoryBridge
 */
import { EventEmitter } from 'node:events';
import type {
  AppleChangeHistoryBridge as IAppleChangeHistoryBridge,
  AppleChangeHistoryContactRecord,
  AppleChangeHistoryErrorCode,
  AppleChangeHistoryEvent,
  AppleChangeHistoryFetchResult,
} from './AppleChangeHistoryBridge.types';

export class MockAppleChangeHistoryBridge
  extends EventEmitter
  implements IAppleChangeHistoryBridge
{
  /** Coalesced pending incremental events, keyed by contact_id (last write wins). */
  private readonly pending = new Map<string, AppleChangeHistoryEvent>();
  /** "Current truth" of the on-device store, for full enumeration. */
  private readonly contactState = new Map<
    string,
    AppleChangeHistoryContactRecord | null
  >();
  private readonly containerOf = new Map<string, string>();
  private groupEventsPending = 0;
  /** True until the first drain -- empty token == full enumeration (AC4). */
  private needsFullEnumeration = true;
  private pendingError: AppleChangeHistoryErrorCode | null = null;
  private token: string | null = 'apple-change-history-token-v1';
  /** Story 53.7 (AC4): whether the live watch is active (enable/disable). */
  private watching = false;
  /** How many times {@link enable} was called -- lets tests assert the watch
   * was started exactly once without reaching into private state. */
  private enableCallCount = 0;

  /** Script an add/update event (coalesces with any not-yet-drained event for the same id). */
  change(event: {
    type: 'add' | 'update';
    contact_id: string;
    container_id?: string | null;
    contact: Partial<AppleChangeHistoryContactRecord>;
  }): this {
    const contact: AppleChangeHistoryContactRecord = {
      id: event.contact_id,
      // P9: the real Swift `cnToRecord` (main.swift) ALWAYS emits `methods`
      // and `addresses` as arrays (possibly empty), never omits/nulls them.
      // Defaulting them here keeps the mock's emitted shape structurally
      // consistent with the real wire payload so the shared-shape/backstop
      // test (Task 5.3) is asserting something meaningful, not an
      // intentionally-looser mock shape.
      methods: [],
      addresses: [],
      ...event.contact,
    };
    this.contactState.set(event.contact_id, contact);
    if (event.container_id)
      this.containerOf.set(event.contact_id, event.container_id);
    this.pending.set(event.contact_id, {
      type: event.type,
      contact_id: event.contact_id,
      contact,
      container_id:
        event.container_id ?? this.containerOf.get(event.contact_id) ?? null,
    });
    return this;
  }

  /** Script an identifier-only delete tombstone (coalesces with any pending event). */
  delete(contactId: string): this {
    this.contactState.set(contactId, null);
    this.pending.set(contactId, {
      type: 'delete',
      contact_id: contactId,
      contact: null,
      container_id: null,
    });
    return this;
  }

  /** Script a surfaced-but-ignorable group change-history event (AC2). */
  group(): this {
    this.groupEventsPending += 1;
    this.pending.set(`__group__${this.groupEventsPending}`, {
      type: 'group',
      contact_id: null,
      contact: null,
      container_id: null,
    });
    return this;
  }

  /**
   * Script a `CNChangeHistoryDropEverythingEvent`: the NEXT `getChanges()`
   * call succeeds (not a typed error) but returns a `dropEverything` event
   * followed by `add` events for the full current contact state -- the SAME
   * shape as an empty/nil `sinceToken` (AC4), distinct from `expireToken()`.
   */
  dropEverything(): this {
    this.needsFullEnumeration = true;
    this.pending.clear(); // superseded by the authoritative full listing
    return this;
  }

  /**
   * Script `change-history-expired`/`invalid-anchor`/`unavailable`: the NEXT
   * `getChanges()` call returns a typed error result (AC7), never a thrown
   * crash. The call AFTER that resumes as a full enumeration.
   */
  expireToken(
    code: AppleChangeHistoryErrorCode = 'change-history-expired'
  ): this {
    this.pendingError = code;
    return this;
  }

  /** Script the opaque change-history token returned after a successful call. */
  finalToken(token: string | null): this {
    this.token = token;
    return this;
  }

  /** Test/dev hook: fire the AC6 wake-up ping without a real observer. */
  simulateChangeNotification(): void {
    this.emit('changed');
  }

  /**
   * Story 53.7 (AC4): mirror the real bridge's `enable()` seam (authorize +
   * watchChanges). No subprocess here -- just flips the watch flag so tests can
   * assert the plugin started the watch when permission was granted.
   */
  async enable(): Promise<void> {
    this.enableCallCount += 1;
    this.watching = true;
  }

  /** Mirror the real bridge's `stopWatching()` (DW-260): stop the watch and
   * keep every `changed` listener, so a later `enable()` resumes it. */
  stopWatching(): Promise<void> {
    this.watching = false;
    return Promise.resolve();
  }

  /** Mirror the real bridge's `disable()`: stop the watch, drop listeners. */
  async disable(): Promise<void> {
    this.watching = false;
    this.removeAllListeners('changed');
  }

  /** True once {@link enable} has run and neither {@link stopWatching} nor
   * {@link disable} has run since. */
  isWatching(): boolean {
    return this.watching;
  }

  /** Number of times {@link enable} was called (AC4 watch-start assertions). */
  getEnableCallCount(): number {
    return this.enableCallCount;
  }

  async getChanges(
    _sinceToken?: string
  ): Promise<AppleChangeHistoryFetchResult> {
    if (this.pendingError !== null) {
      const code = this.pendingError;
      this.pendingError = null; // one-shot
      this.needsFullEnumeration = true; // next call resumes as full enumeration
      return { error: code };
    }

    if (this.needsFullEnumeration) {
      this.needsFullEnumeration = false;
      this.pending.clear(); // superseded by the authoritative full listing
      const events: AppleChangeHistoryEvent[] = [
        {
          type: 'dropEverything',
          contact_id: null,
          contact: null,
          container_id: null,
        },
      ];
      for (const [id, contact] of this.contactState) {
        if (contact !== null) {
          events.push({
            type: 'add',
            contact_id: id,
            contact,
            container_id: this.containerOf.get(id) ?? null,
          });
        }
      }
      return { events, new_token: this.token };
    }

    const events = Array.from(this.pending.values());
    this.pending.clear();
    return { events, new_token: this.token };
  }
}
