// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Node-facing contract for the Story 53.4 CNChangeHistory native capability.
 *
 * Field names crossing the RPC boundary are pinned to the Swift helper's new
 * `ChangeHistoryEvent`/`ChangeHistoryResult` structs (source of truth:
 * native/mac/ContactsHelper/Sources/main.swift, `handleGetChangeHistory`) --
 * an ADDITIVE RPC surface, separate from the legacy `getChanges`/`ChangeEvent`
 * wire contract `MacContactsChangeDetector` already depends on (which stays
 * on unified-contact identity; see main.swift's Task-0 comment).
 *
 * The per-event shape (`type`/`contact_id`/`contact`) intentionally mirrors
 * the 53.3 provider-contract fixture
 * (`tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts`,
 * `AppleChangeEvent`/`AppleContactRecord`) so Story 53.5's real connector can
 * reuse that fixture's translation logic verbatim -- see the shared-shape
 * test (Task 5.3) in
 * tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.mock.test.ts.
 *
 * This story stops at this interface + its mock: no engine changes, no
 * `sync_status`/token persistence, no `ConnectorEvent` translation (53.5).
 *
 * @module plugins/apple-contacts/native/AppleChangeHistoryBridge.types
 */

/** Mirrors Swift `MethodEntry` (main.swift). */
export interface AppleChangeHistoryMethodEntry {
  method_type: string;
  subtype?: string | null;
  value: string;
  is_primary: boolean;
}

/** Mirrors Swift `AddressEntry` (main.swift). */
export interface AppleChangeHistoryAddressEntry {
  label?: string | null;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  iso_country_code?: string | null;
}

/** Mirrors Swift `ContactRecord` (main.swift) / fixture `AppleContactRecord`. */
export interface AppleChangeHistoryContactRecord {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  middle_name?: string | null;
  organization?: string | null;
  job_title?: string | null;
  department?: string | null;
  note?: string | null;
  birthday?: string | null;
  methods?: AppleChangeHistoryMethodEntry[];
  addresses?: AppleChangeHistoryAddressEntry[];
}

/**
 * Typed event kind (AC2). `dropEverything` and `group` carry no
 * `contact`/`contact_id` -- delete carries `contact_id` only (identifier-only
 * tombstone, AC2); add/update carry the full per-container record + the
 * container id it was fetched from (AC3).
 */
export type AppleChangeHistoryEventType =
  | 'add'
  | 'update'
  | 'delete'
  | 'dropEverything'
  | 'group';

/** Mirrors Swift `ChangeHistoryEvent`. */
export interface AppleChangeHistoryEvent {
  type: AppleChangeHistoryEventType;
  contact_id: string | null;
  contact: AppleChangeHistoryContactRecord | null;
  /**
   * `null` here is legitimate/expected for `delete`/`dropEverything`/`group`
   * events (not applicable). For `add`/`update` events it is NEVER a silent
   * "resolution missed" -- when the Swift side (`main.swift`,
   * `handleGetChangeHistory`) cannot resolve a container id for a
   * contact-bearing event, it ships {@link APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID}
   * instead of `null`, so a miss is observable/assertable rather than
   * indistinguishable from a legitimately-resolved-to-nothing case (P4 --
   * matters for 53.5's per-container identity, FR-AR24).
   */
  container_id: string | null;
}

/**
 * P4 sentinel: mirrors the Swift `unresolvedContainerId` constant
 * (`main.swift`). An add/update `ChangeHistoryEvent.container_id` carries
 * this value, never `null`, when container resolution genuinely misses.
 */
export const APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID =
  '__container_unresolved__';

/**
 * A successful `getChanges` result. Per AC4, an empty/nil `sinceToken`
 * produces a `dropEverything` event followed by `add` events for the full
 * per-container enumeration -- the SAME event vocabulary as an in-band
 * `CNChangeHistoryDropEverythingEvent`, never a separate initial-import shape.
 */
export interface AppleChangeHistoryResult {
  events: AppleChangeHistoryEvent[];
  new_token: string | null;
}

/**
 * Typed error codes for token invalidation (AC7) -- `CNError.Code`
 * `changeHistoryExpired`/`changeHistoryInvalidAnchor`, invalid base64/
 * unarchivable tokens, and the enumerator selector being unavailable on the
 * running OS. Never an opaque/localized string or a thrown crash.
 */
export type AppleChangeHistoryErrorCode =
  | 'change-history-expired'
  | 'invalid-anchor'
  | 'unavailable';

export interface AppleChangeHistoryTypedError {
  error: AppleChangeHistoryErrorCode;
}

export type AppleChangeHistoryFetchResult =
  | AppleChangeHistoryResult
  | AppleChangeHistoryTypedError;

export function isAppleChangeHistoryTypedError(
  result: AppleChangeHistoryFetchResult
): result is AppleChangeHistoryTypedError {
  return 'error' in result;
}

/**
 * Node-facing interface. The real bridge (darwin-only, backed by the Swift
 * subprocess) and `MockAppleChangeHistoryBridge` (used off-darwin and in ALL
 * unit tests) both implement this -- callers (53.5's connector) depend on the
 * interface, never a concrete implementation.
 */
export interface AppleChangeHistoryBridge {
  /**
   * Fetch changes since `sinceToken` (or a full per-container enumeration
   * when omitted/empty -- AC4). Returns a typed error result rather than
   * throwing for the known, recoverable `CNError` cases (AC7); other
   * transport-level failures (helper unavailable, RPC timeout) still reject.
   */
  getChanges(sinceToken?: string): Promise<AppleChangeHistoryFetchResult>;

  /** AC6: a wake-up ping when the on-device Contacts store changes. No state in the payload. */
  on(event: 'changed', listener: () => void): this;
  /**
   * Required (F7, Story 53.5 review PATCH): an optional `off?()` let a
   * caller's `bridge.off?.('changed', listener)` silently no-op when an
   * implementer omitted it, leaking the listener forever after "unwire".
   * Both concrete implementers (`AppleChangeHistoryBridge`,
   * `MockAppleChangeHistoryBridge`) already `extends EventEmitter`, which
   * provides a real `off()` -- making it required costs nothing and closes
   * the leak path for any future implementer too.
   */
  off(event: 'changed', listener: () => void): this;
}
