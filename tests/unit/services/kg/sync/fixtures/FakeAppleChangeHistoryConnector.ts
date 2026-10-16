// SPDX-License-Identifier: EUPL-1.2
/**
 * Provider contract fixture (ADR-E2, Story 53.3). Real connectors (Apple
 * 53.5, Outlook Epic 54) must pass this scenario matrix without modifying
 * SyncEngine.ts.
 *
 * Models Apple `CNChangeHistoryFetchRequest` semantics (reference doc §2
 * "Apple: CNChangeHistoryFetchRequest"), mirroring the REAL Swift bridge
 * output shape verbatim from `native/mac/ContactsHelper/Sources/main.swift`
 * (`handleGetChanges`/`ChangeEvent`/`ChangeResult`) so Story 53.5's real
 * connector can reuse this exact translation layer:
 *
 *   struct ChangeEvent { type: "add"|"update"|"delete", contact_id, contact }
 *   struct ChangeResult { token, full_sync, changes, contacts }
 *
 *  - Empty token -> `full_sync: true` + full enumeration (`contacts[]`).
 *    Initial sync and resync are the SAME code path (reference doc invariant
 *    #3): this connector starts in that mode by default.
 *  - Add/Update/Delete events (delete = identifier-only tombstone,
 *    `contact: null`). The system COALESCES redundant events -- scripting the
 *    same `contact_id` twice before a drain overwrites the pending entry
 *    (last write wins), never appends a duplicate.
 *  - `CNChangeHistoryDropEverythingEvent`: delivered THROUGH a otherwise-
 *    successful fetch (not an error) -- the next drain is a full
 *    enumeration, same as the empty-token case.
 *  - `changeHistoryExpired` / `changeHistoryInvalidAnchor` (`CNError.Code`):
 *    a HARD failure raised immediately, before any enumeration -- the
 *    following drain resumes as a full enumeration.
 *
 * Apple has no per-contact revision stamp (unlike Graph's `changeKey`), so
 * this fixture's translator uses the normalized content hash as the
 * `remoteVersion` -- the engine's own `isChanged()` then reduces to "did the
 * content actually change", matching what CNChangeHistory already guarantees
 * (it only reports genuine changes).
 *
 * Recovery contract (token expiry, Open Question 1 -- resolved): both
 * `changeHistoryExpired`/`changeHistoryInvalidAnchor` and
 * `CNChangeHistoryDropEverythingEvent` are modeled the SAME way this
 * fixture's Graph sibling models `410 Gone`: the connector THROWS
 * (`AppleChangeHistoryError`) or otherwise signals loss of continuity out of
 * `listChanges()`/its next call, the caller RE-RUNS the engine, and
 * `isFullResync()` reports `true` on that re-run -- initial sync and resync
 * are the SAME code path, never a special "reimport" branch. See
 * `SyncConnector.isFullResync()` and `SyncEngine.ts`'s seam comment.
 *
 * @module sync/fixtures/FakeAppleChangeHistoryConnector
 */

import { contentHash } from '../../../../../../src/services/kg/sync/contentHash';
import type {
  ConnectorEvent,
  RawRecord,
  SyncConnector,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

/** Mirrors Swift `ContactRecord` (main.swift). */
export interface AppleContactRecord {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  middle_name?: string | null;
  organization?: string | null;
  job_title?: string | null;
  department?: string | null;
  note?: string | null;
  birthday?: string | null;
  methods?: unknown[];
  addresses?: unknown[];
}

export type AppleChangeEventType = 'add' | 'update' | 'delete';

/** Mirrors Swift `ChangeEvent`. */
export interface AppleChangeEvent {
  type: AppleChangeEventType;
  contact_id: string;
  contact: AppleContactRecord | null;
}

/** Mirrors Swift `ChangeResult` (the exact `handleGetChanges` response shape). */
export interface AppleChangeResult {
  token: string | null;
  full_sync: boolean;
  changes: AppleChangeEvent[] | null;
  contacts: AppleContactRecord[] | null;
}

/** Raised for `changeHistoryExpired` / `changeHistoryInvalidAnchor` (`CNError.Code`). */
export class AppleChangeHistoryError extends Error {
  constructor(
    readonly code: 'changeHistoryExpired' | 'changeHistoryInvalidAnchor'
  ) {
    super(`CNError.Code.${code}: token invalid, clear + resync`);
    this.name = 'AppleChangeHistoryError';
  }
}

function appleContactToRawRecord(contact: AppleContactRecord): RawRecord {
  return { ident: contact.id, ...contact };
}

/**
 * Pure translation layer: Apple's `{ events[]|contacts[], full_sync }` shape
 * into the engine's `ConnectorEvent` stream. Exported standalone (not just a
 * private method) so Story 53.5's real connector -- which will receive this
 * exact `AppleChangeResult` shape from the native bridge -- can import and
 * reuse it verbatim instead of re-deriving the translation.
 */
export function translateAppleChangeResult(
  result: AppleChangeResult
): ConnectorEvent[] {
  if (result.full_sync) {
    return (result.contacts ?? []).map((contact) => {
      const payload = appleContactToRawRecord(contact);
      return {
        kind: 'created' as const,
        ident: contact.id,
        remoteVersion: contentHash(payload),
        payload,
      };
    });
  }
  return (result.changes ?? []).map(translateAppleChangeEvent);
}

function translateAppleChangeEvent(event: AppleChangeEvent): ConnectorEvent {
  // Defensive guard: an add/update event with a null `contact` carries no
  // usable payload (should never happen per CNChangeHistory semantics, but
  // Story 53.5's real native bridge is untrusted input). Never deref a null
  // contact -- treat it as an identifier-only tombstone (the same shape a
  // real delete event carries), the only ConnectorEvent kind that needs no
  // payload.
  if (event.type === 'delete' || event.contact === null) {
    return { kind: 'deleted', ident: event.contact_id };
  }
  const payload = appleContactToRawRecord(event.contact);
  return {
    kind: event.type === 'add' ? 'created' : 'updated',
    ident: event.contact_id,
    remoteVersion: contentHash(payload),
    payload,
  };
}

/**
 * Fluent, scriptable Apple change-history connector:
 * `.change({ type, contact_id, contact }).delete(id).dropEverything()`.
 * Native-module-free, pure in-memory -- extends the 53.1 `FakeConnector`
 * scripting design rather than inventing a parallel harness.
 */
export class FakeAppleChangeHistoryConnector implements SyncConnector {
  readonly source: string;

  /** Coalesced pending incremental events, keyed by contact_id (last write wins,
   * insertion order preserved -- mirrors the system's own coalescing). */
  private readonly pending = new Map<string, AppleChangeEvent>();

  /** Materialized "current truth" of the on-device store, for full enumeration. */
  private readonly contactState = new Map<string, AppleContactRecord | null>();

  /** True until the first drain -- empty token == full_sync == resync (reference doc §2). */
  private needsFullSync = true;
  private lastDrainWasFullSync = false;
  private pendingExpiry:
    'changeHistoryExpired' | 'changeHistoryInvalidAnchor' | null = null;
  private newToken: string | undefined = 'change-token-v1';
  /** The next full enumeration transiently lists nothing (DW-46); one-shot. */
  private emptyNextFull = false;

  readonly uploads: Array<{ ident: string; payload: RawRecord }> = [];
  readonly deletes: string[] = [];

  constructor(source: string) {
    this.source = source;
  }

  /** Script an add/update event (coalesces with any not-yet-drained event for the same id). */
  change(event: {
    type: 'add' | 'update';
    contact_id: string;
    contact: Partial<AppleContactRecord>;
  }): this {
    const contact: AppleContactRecord = {
      id: event.contact_id,
      ...event.contact,
    };
    this.contactState.set(event.contact_id, contact);
    this.pending.set(event.contact_id, {
      type: event.type,
      contact_id: event.contact_id,
      contact,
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
    });
    return this;
  }

  /**
   * Script a `CNChangeHistoryDropEverythingEvent`: the NEXT `listChanges()`
   * call succeeds (no throw) but performs a full enumeration of the current
   * contact state instead of draining the incremental queue -- distinct from
   * `expireToken()`, which fails the call outright.
   */
  dropEverything(): this {
    this.needsFullSync = true;
    this.pending.clear(); // superseded by the authoritative full listing
    return this;
  }

  /**
   * Script `changeHistoryExpired`/`changeHistoryInvalidAnchor`: the NEXT
   * `listChanges()` call throws immediately (no partial enumeration),
   * mirroring the token failing to unarchive before any fetch happens. The
   * call AFTER that resumes as a full enumeration.
   */
  expireToken(
    code:
      | 'changeHistoryExpired'
      | 'changeHistoryInvalidAnchor' = 'changeHistoryExpired'
  ): this {
    this.pendingExpiry = code;
    return this;
  }

  /** Script the opaque change-history token returned after a successful run. */
  finalToken(token: string | undefined): this {
    this.newToken = token;
    return this;
  }

  /**
   * DW-46 glitch: the NEXT `full_sync` enumeration returns `contacts: []`
   * although the store is unchanged (e.g. a store that is momentarily
   * unreadable mid-iCloud re-login). One-shot. That run persists no token, so
   * the call after it re-enumerates -- this time listing the real store.
   */
  emptyNextFullEnumeration(): this {
    this.emptyNextFull = true;
    return this;
  }

  isFullResync(): boolean {
    return this.lastDrainWasFullSync;
  }

  async *listChanges(): AsyncIterable<ConnectorEvent> {
    if (this.pendingExpiry !== null) {
      const code = this.pendingExpiry;
      this.pendingExpiry = null; // one-shot
      this.needsFullSync = true; // next call resumes as a full enumeration
      this.lastDrainWasFullSync = false;
      throw new AppleChangeHistoryError(code);
    }

    if (this.needsFullSync) {
      this.needsFullSync = false;
      this.lastDrainWasFullSync = true;
      this.pending.clear(); // superseded by the authoritative full listing
      const contacts: AppleContactRecord[] = [];
      if (this.emptyNextFull) {
        this.emptyNextFull = false; // one-shot
        this.needsFullSync = true; // no token persisted: re-enumerate next call
      } else {
        for (const contact of this.contactState.values()) {
          if (contact !== null) contacts.push(contact);
        }
      }
      yield* translateAppleChangeResult({
        token: null,
        full_sync: true,
        changes: null,
        contacts,
      });
      return;
    }

    this.lastDrainWasFullSync = false;
    const changes = Array.from(this.pending.values());
    this.pending.clear();
    yield* translateAppleChangeResult({
      token: null,
      full_sync: false,
      changes,
      contacts: null,
    });
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }> {
    this.uploads.push({ ident, payload });
    const contact: AppleContactRecord = { id: ident, ...payload };
    this.contactState.set(ident, contact);
    return { remoteRef: `apple:${ident}`, remoteVersion: contentHash(payload) };
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async deleteRemote(ident: string): Promise<void> {
    this.deletes.push(ident);
    this.contactState.set(ident, null);
  }

  getNewToken(): string | undefined {
    return this.newToken;
  }
}
