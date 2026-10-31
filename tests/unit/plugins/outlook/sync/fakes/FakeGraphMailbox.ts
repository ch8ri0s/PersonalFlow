// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Scriptable in-memory Microsoft Graph mailbox for Outlook sync tests
 * (Story 54.2). It answers at the HTTP level (`mailbox.fetch`), so the REAL
 * `OutlookGraphClient` — headers, retries, body checks — and the REAL
 * `OutlookSyncConnector` run against Graph-faithful semantics:
 *
 *  - documented routes only: `contactFolders/delta` lists the folders INSIDE
 *    the default Contacts folder (never the default itself), every folder —
 *    the default one included — has its own
 *    `/me/contactFolders/{id}/contacts/delta`, and `/me/contacts?$top=1`
 *    lists the default folder. The undocumented `/me/contacts/delta` is
 *    REJECTED (400);
 *  - ids: a contact has an immutable id (the name tests use) and a regular
 *    REST id. A folder move mints a new REST id, as Graph does; only a
 *    request carrying `Prefer: IdType="ImmutableId"` sees the stable id;
 *  - a fresh delta enumerates the folder, a resumed one returns the latest
 *    state of every item changed since the link; responses are paged
 *    through `@odata.nextLink`, the last page carries the `@odata.deltaLink`;
 *  - nested folders (Story 54.3): `addFolder(id, parentId)` nests a folder;
 *    `contactFolders/delta` lists only the folders directly inside the
 *    default one, and `/me/contactFolders/{id}/childFolders` lists one
 *    folder's direct children (paged). Removing a folder removes its whole
 *    subtree;
 *  - photos (Story 54.3): `setPhoto(name, bytes)` serves
 *    `/me/contacts/{id}/photo/$value` as binary; no photo answers 404;
 *  - `expire()` turns a stored link into `410 syncStateNotFound`, a removed
 *    folder answers 404, `dropDeltaLinkNext()` ends one delta response
 *    without its deltaLink, and failures (HTTP statuses, network loss) can be
 *    injected per request.
 */
import {
  GRAPH_BASE_URL,
  OUTLOOK_DEFAULT_FOLDER_PROBE_PATH,
  OutlookGraphClient,
  type OutlookGraphClientOptions,
} from '../../../../../../src/plugins/outlook/services/graph/OutlookGraphClient';
import {
  OUTLOOK_CONTACT_SELECT,
  type GraphContact,
} from '../../../../../../src/plugins/outlook/sync/outlookContactMapper';

export type ContactFields = Partial<
  Omit<GraphContact, 'id' | 'changeKey' | 'parentFolderId'>
>;

/** The default Contacts folder's (real-looking) id. */
export const FAKE_DEFAULT_FOLDER_ID = 'AAMkDefaultContacts';

/** An injected HTTP failure (or a dropped connection). */
export type InjectedFailure =
  'network' | { status: number; code?: string; retryAfter?: string };

type RequestMatcher = string | RegExp | ((path: string) => boolean);

interface ContactState {
  /** Immutable id — what the tests call the contact. */
  name: string;
  /** Graph's default (REST) id: re-minted on every folder move. */
  restId: string;
  folderId: string;
  changeKey: string;
  fields: ContactFields;
}

interface LogEntry {
  name: string;
  /** The REST id the item had in this folder when the change happened. */
  restId: string;
  removed: boolean;
}

interface FolderState {
  /** Parent folder id (the default folder for a top-level folder). */
  parent: string | null;
  members: Set<string>;
  log: LogEntry[];
  epoch: number;
}

interface PageBody {
  value: unknown[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}

interface Routed {
  /** The folder id, or 'folders' for the folder delta. */
  target: string;
  entries: unknown[];
  deltaLink: string;
}

const EMPTY_FIELDS: ContactFields = {
  givenName: null,
  surname: null,
  displayName: null,
  emailAddresses: [],
  businessPhones: [],
  homePhones: [],
  mobilePhone: null,
  companyName: null,
  jobTitle: null,
};

const SELECT_SUFFIX = `?$select=${OUTLOOK_CONTACT_SELECT}`;
const IMMUTABLE_ID = 'IdType="ImmutableId"';

class FakeHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(`${status} ${code}`);
  }
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function errorResponse(
  status: number,
  code: string,
  retryAfter?: string
): Response {
  return jsonResponse(
    status,
    { error: { code, message: code } },
    retryAfter ? { 'Retry-After': retryAfter } : {}
  );
}

function coalesce(entries: LogEntry[]): LogEntry[] {
  const latest = new Map<string, LogEntry>();
  for (const entry of entries) {
    latest.delete(entry.name); // keep the order of the LAST change
    latest.set(entry.name, entry);
  }
  return [...latest.values()];
}

function matches(matcher: RequestMatcher, path: string): boolean {
  if (typeof matcher === 'string') return path.includes(matcher);
  if (matcher instanceof RegExp) return matcher.test(path);
  return matcher(path);
}

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export class FakeGraphMailbox {
  /** Every Graph path (relative to the v1.0 root) requested, in order. */
  readonly requests: string[] = [];
  /** The `Prefer` header of each request in `requests` (null = absent). */
  readonly preferHeaders: Array<string | null> = [];
  /** Entries per page. */
  pageSize = 50;
  /** Called with each request's path before it is answered. */
  onRequest: ((path: string) => void) | null = null;

  readonly defaultFolderId = FAKE_DEFAULT_FOLDER_ID;

  private readonly folders = new Map<string, FolderState>([
    [
      FAKE_DEFAULT_FOLDER_ID,
      { parent: null, members: new Set(), log: [], epoch: 0 },
    ],
  ]);
  private readonly contacts = new Map<string, ContactState>();
  private readonly removedFolders = new Set<string>();
  private readonly folderLog: Array<{ id: string; removed: boolean }> = [];
  private foldersEpoch = 0;
  private versionCounter = 0;
  private moveCounter = 0;
  private readonly replayFolders = new Set<string>();
  private readonly partialIds = new Set<string>();
  private readonly noChangeKeyIds = new Set<string>();
  private readonly refetchNoChangeKey = new Set<string>();
  private readonly garbledRefetch = new Set<string>();
  private readonly dropDeltaLinkTargets = new Set<string>();
  private readonly failures: Array<{
    matcher: RequestMatcher;
    failure: InjectedFailure;
    remaining: number;
  }> = [];
  private offline = false;
  private readonly photos = new Map<string, Uint8Array>();
  private readonly storedPages = new Map<string, PageBody>();
  private pageSeq = 0;

  // --- scripting -----------------------------------------------------------

  /**
   * A folder inside the default Contacts folder, or nested inside `parentId`
   * (only top-level folders appear in `contactFolders/delta`).
   */
  addFolder(id: string, parentId: string = FAKE_DEFAULT_FOLDER_ID): this {
    this.folder(parentId);
    this.folders.set(id, {
      parent: parentId,
      members: new Set(),
      log: [],
      epoch: 0,
    });
    this.removedFolders.delete(id);
    if (parentId === FAKE_DEFAULT_FOLDER_ID) {
      this.folderLog.push({ id, removed: false });
    }
    return this;
  }

  /**
   * A top-level folder changed (e.g. renamed): the next resumed folder delta
   * lists it live again. Its contacts and links are untouched.
   */
  touchFolder(id: string): this {
    this.folder(id);
    this.folderLog.push({ id, removed: false });
    return this;
  }

  /** Delete a folder and its subtree; their contacts go with them. */
  removeFolder(id: string): this {
    const state = this.folder(id);
    for (const [childId, child] of [...this.folders]) {
      if (child.parent === id) this.removeFolder(childId);
    }
    for (const name of state.members) {
      this.contacts.delete(name);
      this.photos.delete(name);
    }
    this.folders.delete(id);
    this.removedFolders.add(id);
    if (state.parent === FAKE_DEFAULT_FOLDER_ID) {
      this.folderLog.push({ id, removed: true });
    }
    return this;
  }

  /** Give a contact a photo (null removes it). Does not bump its changeKey. */
  setPhoto(name: string, bytes: Uint8Array | null): this {
    if (bytes) this.photos.set(name, bytes);
    else this.photos.delete(name);
    return this;
  }

  /** Photo requests made so far. */
  photoRequests(): string[] {
    return this.requests.filter((path) => path.endsWith('/photo/$value'));
  }

  /** Create or update a contact; every call bumps its changeKey. */
  upsert(folderId: string, name: string, fields: ContactFields): this {
    const folder = this.folder(folderId);
    const previous = this.contacts.get(name);
    if (previous && previous.folderId !== folderId) {
      throw new Error(`${name} lives in ${previous.folderId}; use move()`);
    }
    this.versionCounter += 1;
    const contact: ContactState = {
      name,
      restId: previous?.restId ?? name,
      folderId,
      changeKey: `ck-${this.versionCounter}`,
      fields: { ...EMPTY_FIELDS, ...previous?.fields, ...fields },
    };
    this.contacts.set(name, contact);
    folder.members.add(name);
    folder.log.push({ name, restId: contact.restId, removed: false });
    return this;
  }

  remove(folderId: string, name: string): this {
    const folder = this.folder(folderId);
    const contact = this.contacts.get(name);
    if (!contact || contact.folderId !== folderId) {
      throw new Error(`no contact ${name} in ${folderId}`);
    }
    this.contacts.delete(name);
    folder.members.delete(name);
    folder.log.push({ name, restId: contact.restId, removed: true });
    return this;
  }

  /**
   * Graph models a move as `@removed` in one folder + created in another,
   * and mints the item a new REST id; the immutable id stays.
   */
  move(name: string, from: string, to: string): this {
    const contact = this.contacts.get(name);
    if (!contact || contact.folderId !== from) {
      throw new Error(`no contact ${name} in ${from}`);
    }
    this.remove(from, name);
    this.moveCounter += 1;
    this.versionCounter += 1;
    const moved: ContactState = {
      ...contact,
      restId: `${name}~moved${this.moveCounter}`,
      folderId: to,
      changeKey: `ck-${this.versionCounter}`,
    };
    this.contacts.set(name, moved);
    const target = this.folder(to);
    target.members.add(name);
    target.log.push({ name, restId: moved.restId, removed: false });
    return this;
  }

  /** Every stored link of `folderId` ('folders' = the folder delta) → 410. */
  expire(folderId: string): this {
    if (folderId === 'folders') this.foldersEpoch += 1;
    else this.folder(folderId).epoch += 1;
    return this;
  }

  /**
   * The next resumed delta of `folderId` re-sends every item the folder has
   * ever delivered (latest state) on top of the new changes, each twice —
   * Graph's "entities can repeat, be prepared for replays".
   */
  replayNext(folderId: string): this {
    this.replayFolders.add(folderId);
    return this;
  }

  /** The next delta entry for `name` carries only id + changeKey + surname. */
  partialNext(name: string): this {
    this.partialIds.add(name);
    return this;
  }

  /** The next delta entry for `name` has every field but no changeKey. */
  noChangeKeyNext(name: string): this {
    this.noChangeKeyIds.add(name);
    return this;
  }

  /** Refetches of `name` answer without a changeKey (until switched off). */
  refetchWithoutChangeKey(name: string, on = true): this {
    if (on) this.refetchNoChangeKey.add(name);
    else this.refetchNoChangeKey.delete(name);
    return this;
  }

  /** Refetches of `name` answer 200 with an unreadable body. */
  garbleRefetch(name: string): this {
    this.garbledRefetch.add(name);
    return this;
  }

  /**
   * The next delta response for `target` (a folder id, or 'folders' = the
   * folder delta) ends without an `@odata.deltaLink` on its last page.
   */
  dropDeltaLinkNext(target: string): this {
    this.dropDeltaLinkTargets.add(target);
    return this;
  }

  /** The next `times` requests whose path matches fail with `failure`. */
  failOn(matcher: RequestMatcher, failure: InjectedFailure, times = 1): this {
    this.failures.push({ matcher, failure, remaining: times });
    return this;
  }

  /** Every request fails as a dropped connection until `goOnline()`. */
  goOffline(): this {
    this.offline = true;
    return this;
  }

  goOnline(): this {
    this.offline = false;
    return this;
  }

  /** A contact as an ImmutableId request sees it (for assertions). */
  contact(name: string): GraphContact | undefined {
    const contact = this.contacts.get(name);
    return contact ? this.render(contact, true) : undefined;
  }

  /** The contact's current REST (non-immutable) id. */
  restIdOf(name: string): string | undefined {
    return this.contacts.get(name)?.restId;
  }

  /** A real `OutlookGraphClient` wired to this mailbox (no real waits). */
  client(
    overrides: Partial<OutlookGraphClientOptions> = {}
  ): OutlookGraphClient {
    return new OutlookGraphClient({
      getAccessToken: async () => 'fake-token',
      fetchImpl: this.fetch,
      sleep: async () => {},
      random: () => 0.5,
      ...overrides,
    });
  }

  // --- HTTP ----------------------------------------------------------------

  readonly fetch: typeof fetch = async (input, init) => {
    const url = urlOf(input);
    if (!url.startsWith(`${GRAPH_BASE_URL}/`)) {
      throw new Error(`FakeGraphMailbox: request off the Graph root: ${url}`);
    }
    const path = url.slice(GRAPH_BASE_URL.length);
    const prefer = new Headers(init?.headers).get('Prefer');
    this.requests.push(path);
    this.preferHeaders.push(prefer);
    this.onRequest?.(path);

    const failure = this.takeFailure(path);
    if (this.offline || failure === 'network') {
      throw new TypeError('fetch failed');
    }
    if (failure) {
      return errorResponse(
        failure.status,
        failure.code ?? 'InjectedFailure',
        failure.retryAfter
      );
    }
    try {
      return this.route(path, prefer?.includes(IMMUTABLE_ID) ?? false);
    } catch (error) {
      if (error instanceof FakeHttpError) {
        return errorResponse(error.status, error.code);
      }
      throw error;
    }
  };

  // --- internals -----------------------------------------------------------

  private folder(id: string): FolderState {
    const folder = this.folders.get(id);
    if (!folder) throw new Error(`FakeGraphMailbox: unknown folder ${id}`);
    return folder;
  }

  private takeFailure(path: string): InjectedFailure | null {
    const index = this.failures.findIndex(({ matcher }) =>
      matches(matcher, path)
    );
    if (index === -1) return null;
    const entry = this.failures[index];
    entry.remaining -= 1;
    if (entry.remaining <= 0) this.failures.splice(index, 1);
    return entry.failure;
  }

  private route(path: string, immutable: boolean): Response {
    const stored = this.storedPages.get(path);
    if (stored) return jsonResponse(200, stored);
    if (path.startsWith('/me/contacts/delta')) {
      // Works on real Graph but is undocumented: never rely on it.
      throw new FakeHttpError(400, 'UndocumentedRoute');
    }
    if (path === OUTLOOK_DEFAULT_FOLDER_PROBE_PATH) {
      return jsonResponse(200, { value: this.defaultFolderProbe() });
    }
    const photoMatch = /^\/me\/contacts\/([^/?]+)\/photo\/\$value$/.exec(path);
    if (photoMatch) {
      return this.getPhoto(decodeURIComponent(photoMatch[1]), immutable);
    }
    const childMatch =
      /^\/me\/contactFolders\/([^/?]+)\/childFolders(\?.*)?$/.exec(path);
    if (childMatch) {
      if (childMatch[2] !== '?$select=id,parentFolderId') {
        throw new FakeHttpError(400, 'UnexpectedSelect');
      }
      return jsonResponse(
        200,
        this.paginate(this.childFolders(decodeURIComponent(childMatch[1])))
      );
    }
    const folderMatch = /^\/me\/contactFolders\/([^/?]+)(\?.*)?$/.exec(path);
    if (folderMatch && folderMatch[1] !== 'delta') {
      return this.getFolder(
        decodeURIComponent(folderMatch[1]),
        folderMatch[2] ?? ''
      );
    }
    const contactMatch = /^\/me\/contacts\/([^/?]+)(\?.*)?$/.exec(path);
    if (contactMatch) {
      return this.getContact(
        decodeURIComponent(contactMatch[1]),
        contactMatch[2] ?? '',
        immutable
      );
    }
    return jsonResponse(200, this.paginate(this.routeDelta(path, immutable)));
  }

  private routeDelta(path: string, immutable: boolean): Routed {
    if (path === '/me/contactFolders/delta') return this.foldersFull();
    if (path.startsWith('/fake/folders')) {
      return this.foldersSince(new URL(`${GRAPH_BASE_URL}${path}`));
    }
    const folderMatch =
      /^\/me\/contactFolders\/([^/]+)\/contacts\/delta(.*)$/.exec(path);
    if (folderMatch) {
      if (folderMatch[2] !== SELECT_SUFFIX) {
        throw new FakeHttpError(400, 'UnexpectedSelect');
      }
      return this.contactsFull(decodeURIComponent(folderMatch[1]), immutable);
    }
    if (path.startsWith('/fake/contacts/')) {
      return this.contactsSince(new URL(`${GRAPH_BASE_URL}${path}`), immutable);
    }
    throw new FakeHttpError(400, 'Unrouted');
  }

  private defaultFolderProbe(): unknown[] {
    const [first] = this.folder(FAKE_DEFAULT_FOLDER_ID).members;
    return first === undefined
      ? []
      : [{ id: first, parentFolderId: FAKE_DEFAULT_FOLDER_ID }];
  }

  /** `GET /me/contactFolders/{id}?$select=id`: 404 once the folder is gone. */
  private getFolder(id: string, query: string): Response {
    if (query !== '?$select=id') {
      throw new FakeHttpError(400, 'UnexpectedSelect');
    }
    this.liveFolder(id);
    return jsonResponse(200, { id });
  }

  private childFolders(parentId: string): Routed {
    this.liveFolder(parentId);
    const entries = [...this.folders]
      .filter(([, folder]) => folder.parent === parentId)
      .map(([id]) => ({ id, parentFolderId: parentId }));
    return { target: `children:${parentId}`, entries, deltaLink: '' };
  }

  private getPhoto(id: string, immutable: boolean): Response {
    const contact = [...this.contacts.values()].find((candidate) =>
      immutable ? candidate.name === id : candidate.restId === id
    );
    const bytes = contact ? this.photos.get(contact.name) : undefined;
    if (!contact || !bytes) throw new FakeHttpError(404, 'ErrorItemNotFound');
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': 'image/jpeg',
        'content-length': String(bytes.byteLength),
      },
    });
  }

  private getContact(id: string, query: string, immutable: boolean): Response {
    if (query !== SELECT_SUFFIX) {
      throw new FakeHttpError(400, 'UnexpectedSelect');
    }
    const contact = [...this.contacts.values()].find((candidate) =>
      immutable ? candidate.name === id : candidate.restId === id
    );
    if (!contact) throw new FakeHttpError(404, 'ErrorItemNotFound');
    if (this.garbledRefetch.has(contact.name)) {
      return new Response('{"id": "trunc', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const body: Record<string, unknown> = {
      ...this.render(contact, immutable),
    };
    if (this.refetchNoChangeKey.has(contact.name)) delete body.changeKey;
    return jsonResponse(200, body);
  }

  private paginate({ target, entries, deltaLink }: Routed): PageBody {
    const chunks: unknown[][] = [];
    for (let i = 0; i < entries.length; i += this.pageSize) {
      chunks.push(entries.slice(i, i + this.pageSize));
    }
    if (chunks.length === 0) chunks.push([]);
    this.pageSeq += 1;
    const pages: PageBody[] = chunks.map((value) => ({ value }));
    if (deltaLink && !this.dropDeltaLinkTargets.delete(target)) {
      pages[pages.length - 1]['@odata.deltaLink'] = deltaLink;
    }
    pages.forEach((page, index) => {
      if (index < pages.length - 1) {
        const path = `/fake/page/${this.pageSeq}/${index + 1}`;
        page['@odata.nextLink'] = `${GRAPH_BASE_URL}${path}`;
        this.storedPages.set(path, pages[index + 1]);
      }
    });
    return pages[0];
  }

  private foldersFull(): Routed {
    const entries = [...this.folders]
      .filter(([, folder]) => folder.parent === FAKE_DEFAULT_FOLDER_ID)
      .map(([id]) => ({
        id,
        displayName: id,
        parentFolderId: FAKE_DEFAULT_FOLDER_ID,
      }));
    return { target: 'folders', entries, deltaLink: this.foldersLink() };
  }

  private foldersSince(url: URL): Routed {
    if (Number(url.searchParams.get('epoch')) !== this.foldersEpoch) {
      throw new FakeHttpError(410, 'SyncStateNotFound');
    }
    const since = Number(url.searchParams.get('since'));
    const latest = new Map<string, boolean>();
    for (const change of this.folderLog.slice(since)) {
      latest.set(change.id, change.removed);
    }
    const entries = [...latest].map(([id, removed]) =>
      removed
        ? { id, '@removed': { reason: 'deleted' } }
        : { id, displayName: id, parentFolderId: FAKE_DEFAULT_FOLDER_ID }
    );
    return { target: 'folders', entries, deltaLink: this.foldersLink() };
  }

  private foldersLink(): string {
    return `${GRAPH_BASE_URL}/fake/folders?since=${this.folderLog.length}&epoch=${this.foldersEpoch}`;
  }

  private contactsFull(folderId: string, immutable: boolean): Routed {
    const folder = this.liveFolder(folderId);
    const entries = [...folder.members].map((name) =>
      this.toWire(
        { name, restId: this.contacts.get(name)!.restId, removed: false },
        immutable
      )
    );
    return {
      target: folderId,
      entries,
      deltaLink: this.contactsLink(folderId, folder),
    };
  }

  private contactsSince(url: URL, immutable: boolean): Routed {
    const folderId = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const folder = this.liveFolder(folderId);
    if (Number(url.searchParams.get('epoch')) !== folder.epoch) {
      throw new FakeHttpError(410, 'SyncStateNotFound');
    }
    const since = this.replayFolders.delete(folderId)
      ? 0
      : Number(url.searchParams.get('since'));
    const once = coalesce(folder.log.slice(since)).map((entry) =>
      this.toWire(entry, immutable)
    );
    const entries = since === 0 ? [...once, ...once] : once;
    return {
      target: folderId,
      entries,
      deltaLink: this.contactsLink(folderId, folder),
    };
  }

  private liveFolder(id: string): FolderState {
    if (this.removedFolders.has(id) || !this.folders.has(id)) {
      throw new FakeHttpError(404, 'ErrorItemNotFound');
    }
    return this.folder(id);
  }

  private contactsLink(folderId: string, folder: FolderState): string {
    return `${GRAPH_BASE_URL}/fake/contacts/${encodeURIComponent(folderId)}?since=${folder.log.length}&epoch=${folder.epoch}`;
  }

  private render(contact: ContactState, immutable: boolean): GraphContact {
    return {
      ...EMPTY_FIELDS,
      ...contact.fields,
      id: immutable ? contact.name : contact.restId,
      parentFolderId: contact.folderId,
      changeKey: contact.changeKey,
    };
  }

  /** A delta entry: the latest state of a live item, or an `@removed`. */
  private toWire(entry: LogEntry, immutable: boolean): unknown {
    const current = this.contacts.get(entry.name);
    // Removed here, or since moved away / deleted: Graph sends `@removed`
    // with the id the item had in THIS folder.
    if (entry.removed || !current || current.restId !== entry.restId) {
      return {
        id: immutable ? entry.name : entry.restId,
        '@removed': { reason: 'deleted' },
      };
    }
    const wire = this.render(current, immutable);
    if (this.partialIds.delete(entry.name)) {
      return { id: wire.id, changeKey: wire.changeKey, surname: wire.surname };
    }
    if (this.noChangeKeyIds.delete(entry.name)) {
      const { changeKey: _changeKey, ...rest } = wire;
      return rest;
    }
    return wire;
  }
}
