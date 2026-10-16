// SPDX-License-Identifier: EUPL-1.2
/**
 * Provider contract fixture (ADR-E2, Story 53.3). Real connectors (Apple
 * 53.5, Outlook Epic 54) must pass this scenario matrix without modifying
 * SyncEngine.ts.
 *
 * Models Microsoft Graph `contacts/delta` semantics (reference doc §2
 * "Outlook: Microsoft Graph delta query"):
 *  - Per-folder deltas, walked as `@odata.nextLink` pages, merged into ONE
 *    flat `(source, ident)` space -- folder id is connector-side bookkeeping
 *    only (Open Question 3: flat ident space; folder never leaks into ident).
 *  - Creates = full resource; updates = id + changed props; deletes =
 *    `@removed` identifier-only tombstones.
 *  - "No ordering guarantees, entities can repeat -- your application must be
 *    prepared for replays": scripted pages may re-list the same id; the
 *    engine's own last-write-wins drain (SyncEngine.drainRemote) absorbs it.
 *  - `410 Gone` / `syncStateNotFound` guaranteed, not an edge case: raised
 *    MID-STREAM as a thrown error (mirrors a real HTTP failure aborting the
 *    page walk); the connector then resumes from an empty `deltaLink`, so
 *    the NEXT `listChanges()` call performs a full enumeration and
 *    `isFullResync()` reports true for that run (Story 53.3 AC4/AC5 seam,
 *    `SyncConnector.isFullResync()`). Initial sync == resync with empty
 *    token, so the connector also STARTS in full-resync mode.
 *  - Incremental delta entries are translated with `kind: 'updated'`
 *    (deliberate, not a gap) -- the engine is kind-agnostic (`created` and
 *    `updated` are handled identically by `buildRemoteState`/`decide()`);
 *    only `deleted` carries distinct meaning. Real Graph `created` vs
 *    `updated` distinction is not modeled because the engine never reads it.
 *
 * Recovery contract (token expiry, Open Question 1 -- resolved): `410
 * Gone`/`syncStateNotFound` is modeled uniformly with Apple's
 * `changeHistoryExpired`/`DropEverything` (see the sibling
 * `FakeAppleChangeHistoryConnector` docblock): the connector THROWS
 * (`Graph410Error`) out of `listChanges()`, the caller RE-RUNS the engine,
 * and `isFullResync()` reports `true` on that re-run -- initial sync and
 * resync are the SAME code path, never a special "reimport" branch.
 *
 * @module sync/fixtures/FakeGraphDeltaConnector
 */

import type {
  ConnectorEvent,
  RawRecord,
  SyncConnector,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

/** One Graph delta-page entry: a full/partial resource, or an `@removed` tombstone. */
export interface GraphChangeEntry {
  id: string;
  /** Presence (regardless of value) marks this entry an `@removed` tombstone. */
  removed?: boolean;
  /** Graph's `changeKey` equivalent; auto-assigned when omitted. */
  version?: string;
  [key: string]: unknown;
}

interface ScriptedPage {
  folder: string;
  entries: GraphChangeEntry[];
}

/** Raised when a scripted page walk hits the mid-stream `410 Gone` / `syncStateNotFound`. */
export class Graph410Error extends Error {
  readonly code = 'syncStateNotFound';
  constructor() {
    super('410 Gone: syncStateNotFound -- resume from empty deltaLink');
    this.name = 'Graph410Error';
  }
}

interface RemoteTruth {
  payload: RawRecord;
  version: string;
}

function toRawRecord(entry: GraphChangeEntry): RawRecord {
  const { removed: _removed, version: _version, id, ...rest } = entry;
  return { ident: id, ...rest };
}

/**
 * Fluent, scriptable Graph-delta connector: `.folder('a').page([...]).removed(id).throw410After(n)`.
 * Native-module-free, pure in-memory -- extends the 53.1 `FakeConnector` scripting
 * design rather than inventing a parallel harness.
 */
export class FakeGraphDeltaConnector implements SyncConnector {
  readonly source: string;

  /** Flat, script-ordered queue of pages (folder walk order); drained by listChanges(). */
  private drainQueue: ScriptedPage[] = [];
  private currentFolder = 'default';
  /** Every folder `.folder()` has named, for per-folder-modeling assertions. */
  readonly foldersSeen = new Set<string>();

  /** Materialized "current truth" of the remote account -- what a full
   * enumeration (initial sync / post-410 resync) would return. Updated at
   * script time, independent of whether the incremental queue already
   * delivered it -- a full resync always reflects the CURRENT account state,
   * not merely whatever was left undrained when the 410 hit. */
  private readonly remoteTruth = new Map<string, RemoteTruth | null>();
  private versionCounter = 0;

  /** Monotonic version stamp — assignment extracted from the call sites so it
   * isn't embedded in a template-literal expression (S1121). */
  private nextVersion(prefix: string): string {
    this.versionCounter += 1;
    return `${prefix}-${this.versionCounter}`;
  }

  /** Throws Graph410Error after this many pages drain in a single call; one-shot. */
  private throwAfterPages: number | null = null;
  /** The next full enumeration transiently lists nothing (DW-46); one-shot. */
  private emptyNextFull = false;
  /** True until the first drain -- initial sync == resync-from-empty-token (reference doc §2). */
  private needsFullResync = true;
  private lastDrainWasFullResync = false;
  private newToken: string | undefined = 'deltaLink-v1';

  readonly uploads: Array<{ ident: string; payload: RawRecord }> = [];
  readonly deletes: string[] = [];

  constructor(source: string) {
    this.source = source;
  }

  /** Switch the folder context for subsequent `.page()`/`.removed()` calls. */
  folder(name: string): this {
    this.currentFolder = name;
    this.foldersSeen.add(name);
    return this;
  }

  /** Script one delta page for the current folder (creates/updates). */
  page(entries: GraphChangeEntry[]): this {
    const resolved = entries.map((entry) => this.materialize(entry));
    this.drainQueue.push({ folder: this.currentFolder, entries: resolved });
    return this;
  }

  /** Script an `@removed` identifier-only tombstone page for the current folder. */
  removed(id: string): this {
    this.remoteTruth.set(id, null);
    this.drainQueue.push({
      folder: this.currentFolder,
      entries: [{ id, removed: true }],
    });
    return this;
  }

  /**
   * Schedule a mid-stream `410 Gone`/`syncStateNotFound` after N pages
   * drain (incremental branch) or N entries yielded (full-resync branch --
   * models a first-call/first-resync-attempt 410, e.g. a transient failure
   * partway through the authoritative full enumeration itself). One-shot.
   * `n` must be >= 1: "throw before anything drains" is a distinct, already
   * well-defined script (don't queue any pages/truth and throw synchronously
   * from the test instead) -- treating 0 as "before the first page" here
   * would silently collide with "after the first page" under an off-by-one
   * reading, so it's rejected rather than left ambiguous.
   */
  throw410After(n: number): this {
    if (n < 1) {
      throw new Error('FakeGraphDeltaConnector.throw410After: n must be >= 1');
    }
    this.throwAfterPages = n;
    return this;
  }

  /** Script the opaque `deltaLink` token returned after a successful run. */
  finalToken(token: string | undefined): this {
    this.newToken = token;
    return this;
  }

  /**
   * DW-46 glitch: the NEXT full enumeration lists ZERO entries although the
   * account's truth is unchanged (a throttled or half-provisioned mailbox
   * answering an empty first page). One-shot. That run persists no
   * deltaLink, so the call after it re-walks from empty again -- this time
   * listing the real account.
   */
  emptyNextFullListing(): this {
    this.emptyNextFull = true;
    return this;
  }

  /** Record (or refresh) an entry's materialized remote truth; auto-versions. */
  private materialize(entry: GraphChangeEntry): GraphChangeEntry {
    if (entry.removed) {
      this.remoteTruth.set(entry.id, null);
      return entry;
    }
    const payload = toRawRecord(entry);
    const version = entry.version ?? this.nextVersion('gv');
    this.remoteTruth.set(entry.id, { payload, version });
    return { ...entry, version };
  }

  isFullResync(): boolean {
    return this.lastDrainWasFullResync;
  }

  /** Authoritative full enumeration (initial sync / post-410 resync). Extracted
   * from listChanges to keep that method's cognitive complexity within bounds
   * (S3776). */
  private async *drainFullResync(): AsyncIterable<ConnectorEvent> {
    this.needsFullResync = false;
    this.lastDrainWasFullResync = true;
    this.drainQueue = []; // superseded by the authoritative full listing
    if (this.emptyNextFull) {
      this.emptyNextFull = false; // one-shot
      this.needsFullResync = true; // no deltaLink persisted: re-walk next call
      return;
    }
    let entriesYielded = 0;
    for (const [ident, truth] of this.remoteTruth) {
      if (truth === null) continue; // tombstoned idents are NOT reasserted
      yield {
        kind: 'created',
        ident,
        remoteRef: `graph:${ident}`,
        remoteVersion: truth.version,
        payload: truth.payload,
      };
      entriesYielded += 1;
      if (
        this.throwAfterPages !== null &&
        entriesYielded >= this.throwAfterPages
      ) {
        this.throwAfterPages = null; // one-shot
        // A 410 mid full-enumeration still resumes as a full resync on the
        // NEXT call -- the connector was already draining authoritatively,
        // so the resync signal is unchanged by this failure.
        this.needsFullResync = true;
        throw new Graph410Error();
      }
    }
  }

  async *listChanges(): AsyncIterable<ConnectorEvent> {
    if (this.needsFullResync) {
      yield* this.drainFullResync();
      return;
    }

    this.lastDrainWasFullResync = false;
    let pagesDrained = 0;
    while (this.drainQueue.length > 0) {
      const page = this.drainQueue.shift()!;
      for (const entry of page.entries) {
        yield this.translate(entry);
      }
      pagesDrained += 1;
      if (
        this.throwAfterPages !== null &&
        pagesDrained >= this.throwAfterPages
      ) {
        this.throwAfterPages = null; // one-shot
        this.drainQueue = []; // remaining pages are subsumed by the resync
        this.needsFullResync = true; // next call resumes from empty deltaLink
        throw new Graph410Error();
      }
    }
  }

  private translate(entry: GraphChangeEntry): ConnectorEvent {
    if (entry.removed) {
      return { kind: 'deleted', ident: entry.id };
    }
    return {
      kind: 'updated',
      ident: entry.id,
      remoteRef: `graph:${entry.id}`,
      remoteVersion: entry.version,
      payload: toRawRecord(entry),
    };
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async upload(
    ident: string,
    payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }> {
    this.uploads.push({ ident, payload });
    const version = this.nextVersion('gv-up');
    this.remoteTruth.set(ident, { payload, version });
    return { remoteRef: `graph:${ident}`, remoteVersion: version };
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async deleteRemote(ident: string): Promise<void> {
    this.deletes.push(ident);
    this.remoteTruth.set(ident, null);
  }

  getNewToken(): string | undefined {
    return this.newToken;
  }
}
