// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookSyncConnector — the `SyncConnector` for Outlook contacts
 * (Story 54.2). Translates Microsoft Graph delta pages into the shared
 * engine's `ConnectorEvent` stream; the engine itself is host-composed and
 * frozen (ADR-E2).
 *
 * One source per account (`outlook:<Graph user id>`), many folders, ONE flat
 * ident space (the Graph contact `id`, immutable — the client asks for
 * `IdType="ImmutableId"`). The folder id travels as the event's `remoteRef`
 * and the `changeKey` as its `remoteVersion`.
 *
 * Documented endpoints only. Walk: `contactFolders/delta` first (the folders
 * INSIDE the default Contacts folder, and which were removed), then every
 * folder — the default one included — through its own
 * `/me/contactFolders/{id}/contacts/delta`, following `@odata.nextLink` to
 * the `@odata.deltaLink`. The undocumented `/me/contacts/delta` is never
 * used. The default folder's id comes from its first contact
 * (`/me/contacts?$top=1`), else from the parent of a top-level folder; an
 * empty default folder with no child folders has nothing to sync and is
 * resolved again next run.
 *
 * Cursor: one versioned JSON object per source —
 * `{"v":1,"default_folder_id":"…","folders_delta":"…","folders":{"<id>":"…"}}`,
 * `folders` keyed by real folder ids. A cursor holding an empty link is
 * malformed (an empty link resumes nothing): the run walks from empty.
 *
 * Re-walk rule: a `410`/`syncStateNotFound` from any folder (or the folder
 * delta), or a folder removed since the last run, restarts the run from
 * empty across EVERY folder, and `isFullResync()` reports true — the engine
 * then treats an ident absent from the enumeration as gone. Live events the
 * abandoned pass already yielded but the re-walk no longer lists are
 * reported deleted. A full pass skips a non-default folder whose contacts
 * delta answers 404 only once `GET /me/contactFolders/{id}` confirms it is
 * gone; otherwise the run fails (no cursor) rather than sweep its contacts.
 *
 * Netted removals: creates/updates are yielded as the walk goes; `@removed`
 * entries are held until every folder is walked and dropped when the same
 * id was seen live this run — a folder move never tombstones.
 *
 * Partial updates: an entry missing a selected field or its `changeKey` is
 * refetched in full (`/me/contacts/{id}`); only a real 404 there counts as
 * removed. A contact still without a `changeKey` fails that one item.
 *
 * Nested folders (Story 54.3): `contactFolders/delta` lists only the folders
 * directly inside the default one, so every run also lists the child folders
 * of every folder it walks (`/me/contactFolders/{id}/childFolders`, paged,
 * recursive). A newly found nested folder is walked from empty; its link
 * lives in the same `folders` map. When the default folder is known, the
 * walked tree is the whole mailbox: a known folder missing from it was
 * removed, which re-walks the account like a removed top-level folder.
 *
 * Resync reason (Story 54.3): `resyncReason()` reports why an incremental
 * run became a full re-walk — `token-expired` (410 / `syncStateNotFound`)
 * or `folder-removed` — and null for an initial sync or a plain delta run.
 *
 * Empty-listing guard (Story 54.3, owner decision 2): a full pass that lists
 * zero contacts while the source still holds live records fails the run
 * before anything is written (`OutlookEmptyListingError`): nothing is
 * tombstoned and the old cursor is kept. A genuinely emptied mailbox is
 * cleared with "Delete synced data" instead.
 *
 * Read-only v1: `upload`/`deleteRemote` throw `NotSupportedInReadOnlyMode`.
 * TODO(Story 54.4): Outlook write-back.
 */
import { logger } from '../../../utils/logger';
import type {
  ConnectorEvent,
  RawRecord,
  SyncConnector,
} from '../../core/types';
import {
  GraphGoneError,
  GraphRequestError,
  type GraphChildFolder,
  type OutlookGraphReader,
} from '../services/graph/OutlookGraphClient';
import {
  OUTLOOK_CONTACT_SELECT,
  changeKeyOf,
  isPartialEntry,
  isRemovedEntry,
  toOutlookRawRecord,
  type GraphContact,
} from './outlookContactMapper';

export const OUTLOOK_FOLDERS_DELTA_PATH = '/me/contactFolders/delta';

/** The documented contacts delta of one folder (the default one included). */
export function contactsDeltaPath(folderId: string): string {
  return `/me/contactFolders/${encodeURIComponent(
    folderId
  )}/contacts/delta?$select=${OUTLOOK_CONTACT_SELECT}`;
}

/** Persisted per-source cursor (`sync_cursors.token`, JSON). */
export interface OutlookSyncCursor {
  v: 1;
  /** The default Contacts folder's id; null while it cannot be resolved. */
  default_folder_id: string | null;
  folders_delta: string;
  /** Folder id → that folder's contacts deltaLink. */
  folders: Record<string, string>;
}

/** Thrown by `upload`/`deleteRemote`: Outlook v1 never writes to Graph. */
export class NotSupportedInReadOnlyMode extends Error {
  constructor(operation: string) {
    // TODO(Story 54.4): Outlook write-back, behind its own consent.
    super(`Outlook sync is read-only: ${operation} is not supported`);
    this.name = 'NotSupportedInReadOnlyMode';
  }
}

/** Why an incremental run had to re-walk every folder from empty. */
export type OutlookResyncReason = 'token-expired' | 'folder-removed';

/** `Error.code` of `OutlookEmptyListingError` (crosses IPC as `code`). */
export const OUTLOOK_EMPTY_LISTING_CODE = 'OUTLOOK_EMPTY_LISTING';

/**
 * A full listing came back with zero contacts while the source still holds
 * live records: the run fails before writing (owner decision 2).
 */
export class OutlookEmptyListingError extends Error {
  readonly code = OUTLOOK_EMPTY_LISTING_CODE;

  constructor(readonly liveRecords: number) {
    super(
      'Outlook returned no contacts although contacts were synced before; nothing was changed'
    );
    this.name = 'OutlookEmptyListingError';
  }
}

/** Raised inside a walk to restart the run from empty. */
class RewalkRequired extends Error {
  constructor(readonly reason: OutlookResyncReason) {
    super(`Outlook delta re-walk required: ${reason}`);
    this.name = 'RewalkRequired';
  }
}

interface GraphFolder {
  id: string;
  parentFolderId?: string | null;
  '@removed'?: unknown;
}

/** One read of the folder delta. */
interface FolderDelta {
  live: GraphFolder[];
  removed: string[];
  foldersDelta: string;
}

/** Folder enumeration result for one run. */
interface FolderPlan {
  /** Folder id → the link to resume from (null = walk from empty). */
  walk: Map<string, string | null>;
  defaultFolderId: string | null;
  foldersDelta: string;
}

/** Mutable bookkeeping for one pass over every folder. */
interface PassState {
  live: Set<string>;
  removed: Set<string>;
  links: Map<string, string>;
}

/** What one delta entry turned out to be. */
type ResolvedEntry =
  | { kind: 'live'; contact: GraphContact; changeKey: string }
  | { kind: 'removed'; id: string }
  | { kind: 'unversioned'; id: string };

/** A folder id, or a stored link a walk can resume from. */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Parse a persisted cursor; anything unrecognized means "walk from empty". */
export function parseOutlookCursor(
  raw: string | null | undefined
): OutlookSyncCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OutlookSyncCursor> | null;
    if (
      parsed?.v !== 1 ||
      !(
        parsed.default_folder_id === null ||
        isNonEmptyString(parsed.default_folder_id)
      ) ||
      !isNonEmptyString(parsed.folders_delta) ||
      !parsed.folders ||
      typeof parsed.folders !== 'object'
    ) {
      return null;
    }
    const folders = Object.entries(parsed.folders);
    if (!folders.every(([, link]) => isNonEmptyString(link))) return null;
    return {
      v: 1,
      default_folder_id: parsed.default_folder_id,
      folders_delta: parsed.folders_delta,
      folders: Object.fromEntries(folders) as Record<string, string>,
    };
  } catch {
    return null;
  }
}

export function serializeOutlookCursor(cursor: OutlookSyncCursor): string {
  return JSON.stringify(cursor);
}

function isGoneOrMissingFolder(error: unknown): boolean {
  return (
    error instanceof GraphGoneError ||
    (error instanceof GraphRequestError && error.status === 404)
  );
}

/**
 * Fallback for the default folder's id: `contactFolders/delta` lists the
 * folders inside the default Contacts folder, so the parent of a listed
 * folder that is neither listed nor already known is that folder.
 */
function parentOfTopLevelFolder(
  folders: GraphFolder[],
  known: ReadonlyMap<string, string>
): string | null {
  const listed = new Set(folders.map((folder) => folder.id));
  for (const folder of folders) {
    const parent = folder.parentFolderId;
    if (isNonEmptyString(parent) && !listed.has(parent) && !known.has(parent)) {
      return parent;
    }
  }
  return null;
}

/**
 * A live contact Graph serves without a `changeKey`, even on refetch. The
 * payload-less event makes the engine fail just this item before writing
 * anything (its cursor holds, it retries next run and is quarantined after
 * repeated failures). Applied without a `remoteVersion`, the record would
 * later read as never present remotely and the engine would try to upload
 * it.
 */
function unversionedEvent(ident: string, folderId: string): ConnectorEvent {
  return { kind: 'updated', ident, remoteRef: folderId };
}

export interface OutlookSyncConnectorDeps {
  /** `outlook:<Graph user id>`. */
  source: string;
  graph: OutlookGraphReader;
  /** The persisted cursor (`null` on the first sync). */
  cursor: string | null;
  /**
   * Live raw records the source holds (host count, read when the run
   * starts). A full pass listing zero contacts while this is above zero
   * fails the run. Default 0 (no guard).
   */
  liveRecordCount?: number;
}

export class OutlookSyncConnector implements SyncConnector {
  readonly source: string;
  private readonly graph: OutlookGraphReader;
  private readonly start: OutlookSyncCursor | null;
  private readonly liveRecordCount: number;
  private fullResync = false;
  private resync: OutlookResyncReason | null = null;
  private newToken: string | undefined;

  constructor(deps: OutlookSyncConnectorDeps) {
    this.source = deps.source;
    this.graph = deps.graph;
    this.start = parseOutlookCursor(deps.cursor);
    this.liveRecordCount = deps.liveRecordCount ?? 0;
  }

  async *listChanges(): AsyncIterable<ConnectorEvent> {
    this.newToken = undefined;
    this.resync = null;
    // Ids the incremental pass yields live — kept if it has to be abandoned.
    const yieldedLive = new Set<string>();
    if (!this.start) {
      yield* this.pass(null, yieldedLive);
      return;
    }
    try {
      yield* this.pass(this.start, yieldedLive);
    } catch (error) {
      if (
        !(error instanceof RewalkRequired) &&
        !(error instanceof GraphGoneError)
      ) {
        throw error;
      }
      this.resync =
        error instanceof RewalkRequired ? error.reason : 'token-expired';
      yield* this.pass(null, yieldedLive);
    }
  }

  isFullResync(): boolean {
    return this.fullResync;
  }

  /** Why this run re-walked every folder, or null (Story 54.3). */
  resyncReason(): OutlookResyncReason | null {
    return this.resync;
  }

  getNewToken(): string | undefined {
    return this.newToken;
  }

  upload(
    _ident: string,
    _payload: RawRecord
  ): Promise<{ remoteRef: string; remoteVersion: string }> {
    return Promise.reject(new NotSupportedInReadOnlyMode('upload'));
  }

  deleteRemote(_ident: string): Promise<void> {
    return Promise.reject(new NotSupportedInReadOnlyMode('deleteRemote'));
  }

  /**
   * One pass over every folder. `from === null` walks everything from empty
   * (first sync or re-walk). An incremental pass records every id it yields
   * live in `yieldedLive`; a full pass that follows an abandoned one reports
   * those it no longer lists as deleted.
   */
  private async *pass(
    from: OutlookSyncCursor | null,
    yieldedLive: Set<string>
  ): AsyncIterable<ConnectorEvent> {
    this.fullResync = from === null;
    const plan = await this.planFolders(from);
    const state: PassState = {
      live: from === null ? new Set() : yieldedLive,
      removed: new Set(),
      links: new Map(),
    };

    for (const [folderId, link] of plan.walk) {
      yield* this.walkFolder(folderId, link, state, plan.defaultFolderId);
    }

    // Owner decision 2: an empty full listing never sweeps a populated
    // source. The engine drains every event before writing, so failing here
    // writes nothing and keeps the old cursor.
    if (from === null && state.live.size === 0 && this.liveRecordCount > 0) {
      throw new OutlookEmptyListingError(this.liveRecordCount);
    }

    // Netted removals: an id seen live anywhere this pass is a move.
    for (const id of state.removed) {
      if (!state.live.has(id)) yield { kind: 'deleted', ident: id };
    }
    if (from === null && state.live !== yieldedLive) {
      for (const id of yieldedLive) {
        if (!state.live.has(id) && !state.removed.has(id)) {
          yield { kind: 'deleted', ident: id };
        }
      }
    }

    this.newToken = serializeOutlookCursor({
      v: 1,
      default_folder_id: plan.defaultFolderId,
      folders_delta: plan.foldersDelta,
      folders: Object.fromEntries(state.links),
    });
  }

  /** Which folders to walk this pass (the default one first), and from where. */
  private async planFolders(
    from: OutlookSyncCursor | null
  ): Promise<FolderPlan> {
    const delta = await this.readFolderDelta(from?.folders_delta ?? null);
    const known = new Map(Object.entries(from?.folders ?? {}));
    if (delta.removed.some((id) => known.has(id))) {
      throw new RewalkRequired('folder-removed');
    }
    const defaultFolderId = await this.resolveDefaultFolderId(delta, known);
    const walk = new Map<string, string | null>();
    if (defaultFolderId) {
      walk.set(defaultFolderId, known.get(defaultFolderId) ?? null);
    }
    for (const [id, link] of known) walk.set(id, link);
    for (const folder of delta.live) {
      if (!walk.has(folder.id)) walk.set(folder.id, null);
    }
    await this.discoverNestedFolders(walk, known, {
      defaultFolderId,
      liveInDelta: delta.live.map((folder) => folder.id),
    });
    return { walk, defaultFolderId, foldersDelta: delta.foldersDelta };
  }

  /**
   * Add every nested folder under the planned ones (breadth-first, walked
   * from empty when new). When the default folder is known the listing
   * reaches every folder of the mailbox, so on an incremental pass a known
   * folder it no longer reaches — and the folder delta does not list live
   * either — was removed: re-walk the account.
   */
  private async discoverNestedFolders(
    walk: Map<string, string | null>,
    known: ReadonlyMap<string, string>,
    tree: { defaultFolderId: string | null; liveInDelta: string[] }
  ): Promise<void> {
    const { defaultFolderId } = tree;
    const reached = new Set<string>(tree.liveInDelta);
    if (defaultFolderId) reached.add(defaultFolderId);
    const queue = [...walk.keys()];
    const listed = new Set<string>();
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      if (listed.has(next)) continue;
      listed.add(next);
      // Breadth-first: each listing feeds the queue the next one reads, and
      // the walk stays one Graph request at a time.
      const children = await this.listChildren(next, defaultFolderId); // NOSONAR S9382
      if (children === null) {
        walk.delete(next); // confirmed deleted during a full pass
        continue;
      }
      for (const child of children) {
        reached.add(child.id);
        if (!walk.has(child.id)) walk.set(child.id, null);
        queue.push(child.id);
      }
    }
    this.assertKnownFoldersReached(known, reached, defaultFolderId);
  }

  /** Incremental pass, default folder known: an unreached known folder is gone. */
  private assertKnownFoldersReached(
    known: ReadonlyMap<string, string>,
    reached: ReadonlySet<string>,
    defaultFolderId: string | null
  ): void {
    if (this.fullResync || !defaultFolderId) return;
    for (const id of known.keys()) {
      if (!reached.has(id)) throw new RewalkRequired('folder-removed');
    }
  }

  /**
   * The child folders of one folder, or null when a FULL pass finds the
   * (non-default) folder itself gone. On an incremental pass a vanished or
   * expired folder re-walks the account; anything else fails the run.
   */
  private async listChildren(
    folderId: string,
    defaultFolderId: string | null
  ): Promise<GraphChildFolder[] | null> {
    try {
      return await this.graph.listChildFolders(folderId);
    } catch (error) {
      if (!isGoneOrMissingFolder(error)) throw error;
      if (!this.fullResync) {
        throw new RewalkRequired(
          error instanceof GraphGoneError ? 'token-expired' : 'folder-removed'
        );
      }
      if (folderId === defaultFolderId || error instanceof GraphGoneError) {
        throw error;
      }
      if (await this.graph.folderExists(folderId)) throw error;
      return null;
    }
  }

  /**
   * The default Contacts folder's id: kept from the cursor once resolved
   * (it never changes for a mailbox, so a re-walk keeps it too); otherwise
   * read from its first contact, else from a top-level folder's parent.
   */
  private async resolveDefaultFolderId(
    delta: FolderDelta,
    known: ReadonlyMap<string, string>
  ): Promise<string | null> {
    const stored = this.start?.default_folder_id;
    if (stored) return stored;
    return (
      (await this.graph.getDefaultFolderId()) ??
      parentOfTopLevelFolder(delta.live, known)
    );
  }

  /** Walk `contactFolders/delta` (from empty when `link` is null). */
  private async readFolderDelta(link: string | null): Promise<FolderDelta> {
    const delta: FolderDelta = { live: [], removed: [], foldersDelta: '' };
    for await (const page of this.graph.getPaged<GraphFolder>(
      link ?? OUTLOOK_FOLDERS_DELTA_PATH
    )) {
      for (const folder of page.value) {
        if (!isNonEmptyString(folder?.id)) continue;
        if (Object.hasOwn(folder, '@removed')) delta.removed.push(folder.id);
        else delta.live.push(folder);
      }
      delta.foldersDelta = page.deltaLink ?? delta.foldersDelta;
    }
    if (!delta.foldersDelta) {
      throw new Error('Graph folder delta ended without a deltaLink');
    }
    return delta;
  }

  /** Walk one folder's contacts delta to its deltaLink. */
  private async *walkFolder(
    folderId: string,
    link: string | null,
    state: PassState,
    defaultFolderId: string | null
  ): AsyncIterable<ConnectorEvent> {
    let deltaLink: string | undefined;
    try {
      for await (const page of this.graph.getPaged<GraphContact>(
        link ?? contactsDeltaPath(folderId)
      )) {
        yield* this.pageEvents(folderId, page.value, state);
        deltaLink = page.deltaLink ?? deltaLink;
      }
    } catch (error) {
      await this.onFolderFailure(error, folderId, defaultFolderId);
      return; // a folder confirmed deleted during a full pass is simply gone
    }
    if (!deltaLink) {
      throw new Error('Graph contacts delta ended without a deltaLink');
    }
    state.links.set(folderId, deltaLink);
  }

  /**
   * Error policy for one folder walk. Rethrows, except for a non-default
   * folder deleted (404) while a FULL pass was walking it. On an incremental
   * pass, an expired link or a vanished folder means the stored links can no
   * longer be trusted: re-walk everything. A 410 during a full pass fails
   * the run (no cursor is saved; the next run starts from empty again), and
   * so does a 404 from a folder Graph still finds by id — skipping it would
   * sweep its contacts and drop it from the cursor for good.
   */
  private async onFolderFailure(
    error: unknown,
    folderId: string,
    defaultFolderId: string | null
  ): Promise<void> {
    if (!isGoneOrMissingFolder(error)) throw error;
    if (!this.fullResync) {
      throw new RewalkRequired(
        error instanceof GraphGoneError ? 'token-expired' : 'folder-removed'
      );
    }
    if (folderId === defaultFolderId || error instanceof GraphGoneError) {
      throw error;
    }
    if (await this.graph.folderExists(folderId)) throw error;
  }

  /** Events for one page: live contacts now, removals held for netting. */
  private async *pageEvents(
    folderId: string,
    entries: GraphContact[],
    state: PassState
  ): AsyncIterable<ConnectorEvent> {
    // Partial entries refetch concurrently (the client caps in-flight at 4).
    const resolved = await Promise.all(
      entries.map((entry) => this.resolveEntry(entry))
    );
    for (const entry of resolved) {
      if (entry === null) continue;
      if (entry.kind === 'removed') {
        state.removed.add(entry.id);
        continue;
      }
      if (entry.kind === 'unversioned') {
        state.live.add(entry.id);
        logger.warn(
          'Outlook contact still has no changeKey after a refetch; failing the item'
        );
        yield unversionedEvent(entry.id, folderId);
        continue;
      }
      state.live.add(entry.contact.id);
      yield {
        kind: 'updated',
        ident: entry.contact.id,
        remoteRef: folderId,
        remoteVersion: entry.changeKey,
        payload: toOutlookRawRecord(entry.contact),
      };
    }
  }

  /**
   * A live contact (refetched when partial), a removed one, a live one
   * Graph serves without a `changeKey`, or null for an entry without a
   * usable id. The delta entry's id stays the ident.
   */
  private async resolveEntry(
    entry: GraphContact
  ): Promise<ResolvedEntry | null> {
    if (typeof entry?.id !== 'string' || entry.id.length === 0) return null;
    const id = entry.id;
    if (isRemovedEntry(entry)) return { kind: 'removed', id };
    const contact = isPartialEntry(entry)
      ? await this.graph.getContact(id)
      : entry;
    if (contact === null) return { kind: 'removed', id }; // a real 404
    const changeKey = changeKeyOf(contact);
    if (changeKey === null) return { kind: 'unversioned', id };
    return { kind: 'live', contact: { ...contact, id }, changeKey };
  }
}
