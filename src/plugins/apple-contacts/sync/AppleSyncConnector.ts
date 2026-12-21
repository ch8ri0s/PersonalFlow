// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleSyncConnector -- the real `SyncConnector` (Story 53.1) for Apple
 * Contacts, translating the Story 53.4 `AppleChangeHistoryBridge`'s typed
 * change-history events into the shared engine's `ConnectorEvent` stream
 * (Story 53.5, AC1/AC2/AC3/AC5/AC7).
 *
 * Depends ONLY on the `AppleChangeHistoryBridge` INTERFACE (53.4) -- never
 * the concrete darwin addon -- so every unit test drives it through
 * `MockAppleChangeHistoryBridge` (native-module-free, project rule).
 *
 * Ships DARK (AC8): this file is complete and tested, but nothing in
 * production `onLoad()` constructs/runs it yet -- see
 * `composeAppleSyncEngine.ts` and Story 53.6.
 *
 * @module plugins/apple-contacts/sync/AppleSyncConnector
 */

import { contentHash } from '../../../services/kg/sync/contentHash';
import type {
  ConnectorEvent,
  RawRecord,
  SyncConnector,
} from '../../../services/kg/sync/SyncConnector.types';
import {
  isAppleChangeHistoryTypedError,
  APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID,
  type AppleChangeHistoryBridge,
  type AppleChangeHistoryContactRecord,
  type AppleChangeHistoryEvent,
} from '../native/AppleChangeHistoryBridge.types';
import {
  InMemoryAppleIdentMapStore,
  type AppleIdentMapPersistence,
} from './AppleIdentMapStore';

/** Every write PersonalFLOW makes to Apple carries this tag (AC3). Combined
 * with the 53.4 fetch-side `excludedTransactionAuthors: ["PersonalFLOW"]`,
 * PersonalFLOW's own write-backs never re-import as remote changes. */
export const PERSONALFLOW_TRANSACTION_AUTHOR = 'PersonalFLOW';

/** Raised for `change-history-expired` / `invalid-anchor` (AC5/AC7): the
 * token is invalid, the CURRENT run yields nothing, and the token is cleared
 * so the NEXT `listChanges()` call resumes as a full enumeration -- initial
 * sync and resync are the same code path (mirrors the 53.3 fixture). */
export class AppleChangeHistoryTokenError extends Error {
  constructor(readonly code: 'change-history-expired' | 'invalid-anchor') {
    super(`Apple change-history token invalid (${code}): clearing + resync`);
    this.name = 'AppleChangeHistoryTokenError';
  }
}

/** Raised for `unavailable` (AC7): a genuine, non-recoverable capability gap
 * (e.g. the enumerator selector is missing on this OS version) -- NOT a
 * token problem, so the token is left untouched and no resync is implied. */
export class AppleChangeHistoryUnavailableError extends Error {
  constructor() {
    super('Apple change-history capability unavailable on this OS');
    this.name = 'AppleChangeHistoryUnavailableError';
  }
}

/**
 * The write-side dependency `upload`/`deleteRemote` call through. Deliberately
 * NOT `import type { MacContactsBridge }` -- a narrow structural port so unit
 * tests inject a plain fake instead of the real subprocess-backed singleton.
 * `MacContactsBridge` (once extended, Task 1.3/AC3) satisfies this shape.
 */
export interface AppleContactWritePort {
  create(
    contact: Record<string, unknown>,
    options?: { transactionAuthor?: string }
  ): Promise<{ id: string } | null>;
  update(
    id: string,
    fields: Record<string, unknown>,
    options?: { transactionAuthor?: string }
  ): Promise<{ id: string } | null>;
  delete(
    id: string,
    options?: { transactionAuthor?: string }
  ): Promise<boolean>;
  /**
   * DW-160: live "may PersonalFLOW write to Apple right now" check, re-read on
   * every call (`AppleRemoteWriteGate.gateAppleWritePort` supplies it in
   * production). Optional: a port without it is treated as always writable,
   * which keeps plain test fakes unchanged.
   */
  isWriteAllowed?(): Promise<boolean>;
}

/** The stored raw-record READ shape for one email/phone entry (mirrors
 * `AppleChangeHistoryMethodEntry` / `MacContactRecord.methods`). */
interface RawRecordMethodEntry {
  method_type: string;
  subtype?: string | null;
  value: string;
  is_primary?: boolean;
}

/** Project the stored READ-shape `methods` of one family into the WRITE-shape
 * labeled array `applyFields()` reads (`{label, value}[]`, main.swift). The
 * wire protocol is asymmetric read-vs-write for emails/phones (see
 * `MacContactRecord` doc), so the connector MUST translate on upload rather
 * than pass `methods` straight through -- the Swift side ignores a `methods`
 * key entirely, so without this the KG-projected emails/phones would silently
 * never land on the card (Story 53.7 F1). */
function methodsToLabeledValues(
  methods: RawRecordMethodEntry[],
  methodType: 'email' | 'phone'
): Array<{ label: string; value: string }> {
  return methods
    .filter((m) => m.method_type === methodType)
    .map((m) => ({ label: m.subtype ?? 'other', value: m.value }));
}

/** Strip identity/container fields, and translate the READ-shape `methods`
 * array into the WRITE-shape `emails`/`phones` labeled arrays the Swift helper
 * consumes, before handing a payload to the write port (Story 53.7 F1).
 * A family key is included ONLY when it has at least one entry: `applyFields()`
 * does a FULL replace of `emailAddresses`/`phoneNumbers` whenever the key is
 * present, so emitting an empty array would wrongly CLEAR that family -- the
 * union computed upstream (AppleWriteBackTap / AppleContactsWriteBack) already
 * guarantees the array carries the complete desired set when non-empty. */
function rawRecordToContactFields(payload: RawRecord): Record<string, unknown> {
  const {
    ident: _ident,
    container_id: _containerId,
    container_identifier: _containerIdentifier,
    methods: rawMethods,
    ...fields
  } = payload;

  const methods: RawRecordMethodEntry[] = Array.isArray(rawMethods)
    ? (rawMethods as RawRecordMethodEntry[])
    : [];
  const emails = methodsToLabeledValues(methods, 'email');
  const phones = methodsToLabeledValues(methods, 'phone');
  if (emails.length > 0) fields.emails = emails;
  if (phones.length > 0) fields.phones = phones;
  return fields;
}

/**
 * Normalize the 53.4 P4 sentinel to `null` (F3). The Swift side ships
 * `APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID` -- never `null` -- when
 * container resolution genuinely misses, so the miss stays observable at the
 * bridge boundary; but persisting that sentinel STRING as if it were a real
 * `container_id` on the stored raw record would corrupt identity: a later run
 * where the SAME contact's container legitimately resolves would then look
 * like a real content change (a spurious update/conflict) purely because the
 * placeholder string differs from the real container id, not because
 * anything the user cares about changed.
 */
function normalizeContainerId(containerId: string | null): string | null {
  return containerId === APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID
    ? null
    : containerId;
}

/** Maps 53.4's per-container contact record onto the engine's opaque `RawRecord`. */
function appleContactToRawRecord(
  contactId: string,
  containerId: string | null,
  contact: AppleChangeHistoryContactRecord
): RawRecord {
  return {
    ident: contactId,
    container_id: normalizeContainerId(containerId),
    container_identifier: contactId,
    first_name: contact.first_name ?? null,
    last_name: contact.last_name ?? null,
    middle_name: contact.middle_name ?? null,
    organization: contact.organization ?? null,
    job_title: contact.job_title ?? null,
    department: contact.department ?? null,
    note: contact.note ?? null,
    birthday: contact.birthday ?? null,
    methods: contact.methods ?? [],
    addresses: contact.addresses ?? [],
  };
}

/** The stable ident an add/update event keys on: `contact_id` when present,
 * else the contact record's own `id` (defensive fallback -- never `null`
 * when `contact` is non-null). */
function resolveContactId(event: AppleChangeHistoryEvent): string | null {
  if (event.contact_id) return event.contact_id;
  return event.contact?.id ?? null;
}

/**
 * Translate one 53.4 typed event into a `ConnectorEvent`, or `null` for an
 * event the caller handles separately (`dropEverything`/`group`, AC2) or a
 * malformed event with no usable ident to key on (dropped, never thrown --
 * the native bridge is untrusted input).
 */
function translateEvent(event: AppleChangeHistoryEvent): ConnectorEvent | null {
  if (event.type === 'dropEverything' || event.type === 'group') return null;

  const contactId = resolveContactId(event);
  if (!contactId) return null;

  if (event.type === 'delete') {
    // Identifier-only tombstone (AC2).
    return { kind: 'deleted', ident: contactId };
  }

  if (event.contact === null) {
    // An add/update whose fetched contact is null is a transient Swift-side
    // fetch miss, NOT a deletion -- translating it into a tombstone (the
    // pre-hardening behavior) destroyed a live contact's source record.
    // Emit the created/updated event WITHOUT a payload instead: the engine's
    // connector-contract guard (`SyncEngine.guardedDecision`) fails exactly
    // that item, holds the cursor (`newToken` stays undefined), and retries
    // it on the next run -- per-item failure isolation, no data loss.
    return {
      kind: event.type === 'add' ? 'created' : 'updated',
      ident: contactId,
    };
  }
  const payload = appleContactToRawRecord(
    contactId,
    event.container_id,
    event.contact
  );
  return {
    kind: event.type === 'add' ? 'created' : 'updated',
    ident: contactId,
    // Apple has no per-contact revision stamp; the normalized content hash
    // stands in for `remoteVersion` (Dev Notes) -- the engine's own
    // `isChanged()` then reduces to "did the content actually change".
    remoteVersion: contentHash(payload),
    payload,
  };
}

/** F5: collapse an empty string to `undefined` wherever a cursor token
 * flows -- `SyncCursorStore.load()` already treats a stored `''` as
 * absent, so a connector that kept `''` as a distinct "empty but defined"
 * token would round-trip inconsistently (same-process vs. after a
 * save()/load() through the settings store), forcing an extra, unnecessary
 * full resync the next time the token is reloaded from disk. */
function normalizeToken(token: string | null | undefined): string | undefined {
  return token || undefined;
}

export class AppleSyncConnector implements SyncConnector {
  readonly source = 'apple';

  private currentToken: string | undefined;
  private newToken: string | undefined;
  private lastRunWasFullResync = false;
  private identMapCache: Map<string, string> | null = null;

  /**
   * Idents this connector has itself seen reported by Apple (via
   * `listChanges()`) or has itself created there (via `upload()`) --
   * disambiguates `upload()`'s create-vs-update decision without guessing
   * from a write-port failure. In-memory only (reset each process restart);
   * it is purely a same-run/same-process FAST PATH. Correctness across a
   * restart comes from `identMapStore` (F1, and the F1-BOUNDARY fix below):
   * every Apple id this connector ever learns about -- whether via a
   * create-time rekey (`rememberAppleId`) or observed directly through
   * `listChanges()` (`trackKnownIdent`) -- is durably recorded there, so a
   * FRESH connector instance sharing the same store reconstructs "known on
   * Apple" via `isKnownOnApple()` instead of starting from an empty Set.
   */
  private readonly knownRemoteIdents = new Set<string>();

  constructor(
    private readonly bridge: AppleChangeHistoryBridge,
    private readonly writePort: AppleContactWritePort,
    initialToken?: string,
    private readonly identMapStore: AppleIdentMapPersistence = new InMemoryAppleIdentMapStore(),
    /**
     * Story 53.6 Patch C (HIGH — write-back-before-first-resync duplicate):
     * an optional, synchronous "is this Apple id already known" check backed
     * by the 52.1 raw layer (`contact_source_records`) / engine `sync_status`
     * rather than only this connector's own in-memory/durable rekey state.
     * A queued write-back can drain BEFORE the engine's first post-cutover
     * resync ever runs — at that point `knownRemoteIdents` is empty and
     * `identMapStore` has never learned this ident either, so without this
     * check `upload()` would wrongly route to `writePort.create()` and
     * fabricate a duplicate Apple contact for a contact Apple already has.
     * Optional (defaults to "never known via this source") so every existing
     * 2/3/4-arg call site keeps working unchanged.
     */
    private readonly isKnownOnAppleSource?: (appleId: string) => boolean
  ) {
    this.currentToken = normalizeToken(initialToken);
  }

  /** Provider-neutral resync seam (53.1 AC4/AC5): true iff the drain just
   * completed was an authoritative full enumeration (dropEverything/expiry). */
  isFullResync(): boolean {
    return this.lastRunWasFullResync;
  }

  /** DW-160 per-write capability check (`SyncConnector.canWriteRemote`): the
   * engine defers an upload/delete when this resolves `false`. Delegates to
   * the write port's live gate on every call; a port without one is always
   * writable. */
  async canWriteRemote(): Promise<boolean> {
    if (!this.writePort.isWriteAllowed) return true;
    return this.writePort.isWriteAllowed();
  }

  async *listChanges(): AsyncIterable<ConnectorEvent> {
    const result = await this.bridge.getChanges(this.currentToken);

    if (isAppleChangeHistoryTypedError(result)) {
      if (result.error === 'unavailable') {
        throw new AppleChangeHistoryUnavailableError();
      }
      // change-history-expired | invalid-anchor: clear the token so the NEXT
      // call resumes as a full enumeration (AC5).
      this.currentToken = undefined;
      throw new AppleChangeHistoryTokenError(result.error);
    }

    this.newToken = normalizeToken(result.new_token);
    let sawDropEverything = false;

    // Hydrate the durable map once up front so `trackKnownIdent` can mutate
    // it in-loop (synchronously) and this generator persists it (at most)
    // once per drain -- never a load/save round trip per event.
    const map = await this.ensureIdentMap();
    let mapDirty = false;

    // Yield lazily off the resolved batch (Task 1.2) -- never materialize an
    // intermediate ConnectorEvent[] before the caller starts consuming.
    for (const event of result.events) {
      if (event.type === 'dropEverything') {
        sawDropEverything = true;
        continue;
      }
      if (event.type === 'group') continue; // surfaced-but-ignorable (AC2)

      if (this.trackKnownIdent(event, map)) mapDirty = true;

      const translated = translateEvent(event);
      if (translated) yield translated;
    }
    this.lastRunWasFullResync = sawDropEverything;
    if (mapDirty) await this.identMapStore.save(map);
  }

  /**
   * Update `knownRemoteIdents` (fast path) AND the durable `map` (F1-BOUNDARY
   * fix) from an add/update/delete event -- extracted out of `listChanges()`'s
   * loop to keep its complexity in budget. A remote-origin ident's engine
   * `ident` IS already the Apple id, so a durable self-entry (`appleId ->
   * appleId`) is what lets a FRESH connector instance (after a restart)
   * recognize it as known via `isKnownOnApple()` without ever having run a
   * create-time rekey for it. Returns whether `map` was mutated, so the
   * caller persists it at most once per drain.
   */
  private trackKnownIdent(
    event: AppleChangeHistoryEvent,
    map: Map<string, string>
  ): boolean {
    const contactId = resolveContactId(event);
    if (!contactId) return false;
    if (event.type === 'add' || event.type === 'update') {
      this.knownRemoteIdents.add(contactId);
      if (map.get(contactId) === contactId) return false;
      map.set(contactId, contactId);
      return true;
    }
    if (event.type === 'delete') {
      this.knownRemoteIdents.delete(contactId);
      if (map.get(contactId) !== contactId) return false;
      map.delete(contactId);
      return true;
    }
    return false;
  }

  /** The cursor to persist after a successful, non-aborted run (AC2). */
  getNewToken(): string | undefined {
    return this.newToken;
  }

  /**
   * Advance this connector's OWN cursor for its next `listChanges()` call.
   * Composition code (`composeAppleSyncEngine.ts`) calls this after
   * persisting `SyncRunSummary.newToken` via `SyncCursorStore` (AC2) --
   * the engine itself never touches connector-owned state.
   */
  advanceToken(token: string | undefined): void {
    this.currentToken = normalizeToken(token);
  }

  /** Lazily hydrate the durable rekey/known-id index once per connector
   * instance, then serve every later call off the in-memory cache (F1,
   * F1-BOUNDARY). */
  private async ensureIdentMap(): Promise<Map<string, string>> {
    if (this.identMapCache) return this.identMapCache;
    const loaded = await this.identMapStore.load();
    this.identMapCache = loaded;
    return loaded;
  }

  /** Resolve `ident` (the local ident the ENGINE always passes -- it never
   * threads `remote_ref`/base state into `upload()`/`deleteRemote()`, see
   * `AppleIdentMapStore`'s module doc) to the real Apple id: itself when it
   * IS already a known Apple id, else the durably-remembered create-time
   * rekey, else `ident` unchanged (never-before-seen). */
  private async resolveAppleId(ident: string): Promise<string> {
    if (this.knownRemoteIdents.has(ident)) return ident;
    const map = await this.ensureIdentMap();
    return map.get(ident) ?? ident;
  }

  /**
   * The DURABLE answer to "does `appleId` already exist on Apple" -- the
   * correctness-bearing check `upload()`'s create-vs-update decision must
   * use (F1-BOUNDARY fix), not just the in-memory `knownRemoteIdents` fast
   * path (which is empty on a fresh connector instance after a restart).
   *
   * `map`'s values cover BOTH origins durably: a local-origin ident's
   * create-time rekey (`rememberAppleId`, `localIdent -> appleId`) and a
   * remote-origin ident's self-entry (`trackKnownIdent`, `appleId ->
   * appleId`) both put `appleId` in `map.values()` -- so one scan answers
   * "known" for either case without the caller needing to know which kind
   * of ident it started from. Populates `knownRemoteIdents` on a durable hit
   * so a repeat call within the same run/process skips the scan.
   */
  private async isKnownOnApple(appleId: string): Promise<boolean> {
    if (this.knownRemoteIdents.has(appleId)) return true;
    // Patch C: a live, non-tombstoned source-record/status row for this
    // Apple id is authoritative for "known on Apple" regardless of what this
    // connector instance has itself observed — robust across a process
    // restart AND across a write-back that drains before the engine's first
    // resync (see the constructor doc comment).
    if (this.isKnownOnAppleSource?.(appleId)) {
      this.knownRemoteIdents.add(appleId);
      return true;
    }
    const map = await this.ensureIdentMap();
    for (const value of map.values()) {
      if (value === appleId) {
        this.knownRemoteIdents.add(appleId);
        return true;
      }
    }
    return false;
  }

  /** Durably remember a create-time `localIdent -> appleId` rekey (F1) so a
   * LATER edit to the SAME local-only ident resolves back to the real Apple
   * contact instead of re-hitting the create branch and duplicating it. */
  private async rememberAppleId(
    localIdent: string,
    appleId: string
  ): Promise<void> {
    const map = await this.ensureIdentMap();
    map.set(localIdent, appleId);
    await this.identMapStore.save(map);
    this.knownRemoteIdents.add(appleId);
  }

  /** Drop a rekey entry AND any durable known-record once its Apple contact
   * is deleted (never leak a mapping to -- or a "known" record for -- an id
   * that no longer exists on Apple; requirement 3 of the F1-BOUNDARY fix).
   * Removes the `localIdent -> appleId` rekey entry (create-time local-origin
   * case) and the `appleId -> appleId` self-entry (remote-origin case, or a
   * local-origin id also durably self-recorded via a later `listChanges()`)
   * independently -- either, both, or neither may exist for a given call. */
  private async forgetIdentMapping(
    localIdent: string,
    appleId: string
  ): Promise<void> {
    const map = await this.ensureIdentMap();
    let dirty = false;
    if (localIdent !== appleId && map.has(localIdent)) {
      map.delete(localIdent);
      dirty = true;
    }
    if (map.get(appleId) === appleId) {
      map.delete(appleId);
      dirty = true;
    }
    if (dirty) await this.identMapStore.save(map);
  }

  async upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }> {
    const fields = rawRecordToContactFields(payload);
    const author = { transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR };
    const appleId = await this.resolveAppleId(ident);

    if (await this.isKnownOnApple(appleId)) {
      const updated = await this.writePort.update(appleId, fields, author);
      if (!updated) {
        // F2: a falsy result is a silent write failure (permission revoked,
        // RPC error) -- throw so the ENGINE (which wraps `applyItem` in a
        // try/catch per ident, `SyncEngine.run`) marks this ident FAILED and
        // retries next run, instead of committing a "synced" status row for
        // a write that never actually landed on Apple.
        throw new Error(
          `AppleSyncConnector.upload: update failed for Apple contact '${appleId}' (ident '${ident}')`
        );
      }
      return {
        remoteRef: `apple:${appleId}`,
        remoteVersion: contentHash(payload),
      };
    }

    // No known Apple counterpart -- a local-only item, first push. Apple
    // assigns its own identifier at creation time; this connector cannot
    // force it to equal `ident` (a local/KG-origin key). F1: the assigned id
    // is durably rekeyed against `ident` via `identMapStore` so a LATER edit
    // to the SAME local-only ident resolves back to the real Apple id above
    // instead of re-hitting this create branch and duplicating the contact.
    const created = await this.writePort.create(fields, author);
    if (!created) {
      // F2: same silent-failure guard as the update branch above.
      throw new Error(
        `AppleSyncConnector.upload: create failed for ident '${ident}' (permission revoked or RPC failure)`
      );
    }
    await this.rememberAppleId(ident, created.id);
    return {
      remoteRef: `apple:${created.id}`,
      remoteVersion: contentHash(payload),
    };
  }

  async deleteRemote(ident: string): Promise<void> {
    const appleId = await this.resolveAppleId(ident);
    const deleted = await this.writePort.delete(appleId, {
      transactionAuthor: PERSONALFLOW_TRANSACTION_AUTHOR,
    });
    if (!deleted) {
      // F2: same silent-failure guard as `upload()` -- a falsy delete result
      // must fail the item so the engine retries rather than tombstoning a
      // status row for a delete that never happened on Apple.
      throw new Error(
        `AppleSyncConnector.deleteRemote: delete failed for Apple contact '${appleId}' (ident '${ident}')`
      );
    }
    this.knownRemoteIdents.delete(appleId);
    await this.forgetIdentMapping(ident, appleId);
  }
}
