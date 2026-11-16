// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Microsoft Graph client for Outlook contact sync — Story 54.2.
 *
 * Graph only (`https://graph.microsoft.com/v1.0`), read-only. Every request:
 *  - goes through a per-client limiter (at most 4 in flight — Graph's
 *    per-mailbox concurrency budget; one client per account per run);
 *  - carries a fresh bearer token from the injected getter (the OAuth
 *    service caches and single-flights refreshes);
 *  - sends `Prefer: IdType="ImmutableId"` — delta requests, link follow-ups
 *    and refetches alike — so a contact keeps its id when it moves folders
 *    (without it Graph re-ids the item, and a move reads as delete + create);
 *  - aborts after `timeoutMs`;
 *  - retries 429/503 once `Retry-After` has fully elapsed (never earlier, never
 *    capped; longer than 5 minutes fails the run as throttled instead), and
 *    other transient failures (5xx, network, timeout, a 2xx body that cannot
 *    be read) after capped exponential backoff with jitter. The limiter slot
 *    is released while waiting.
 *
 * A `410 Gone` or a `syncStateNotFound`-family error code means the delta
 * link expired: it surfaces as `GraphGoneError` so the connector can
 * re-walk from empty. Retries never hide it.
 *
 * A paged walk that repeats a link it already followed, or runs past
 * `maxPages`, can never reach its deltaLink: it fails as malformed instead
 * of looping forever.
 *
 * Story 54.3 adds two reads through the same limiter, retry, timeout and
 * ImmutableId header: `getPhoto` (binary `/me/contacts/{id}/photo/$value`;
 * 404 → null, a body over `MAX_PHOTO_BYTES` is rejected) and
 * `listChildFolders` (paged `/me/contactFolders/{id}/childFolders`).
 *
 * Every URL — including `@odata.nextLink`/`@odata.deltaLink` values and a
 * persisted cursor — must stay on the Graph v1.0 root, so a tampered link
 * can never send the bearer token anywhere else.
 */
import { logger } from '../../../../utils/logger';
import {
  OUTLOOK_CONTACT_SELECT,
  type GraphContact,
} from '../../sync/outlookContactMapper';

export const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';

/** `Prefer` value sent on every request: ids survive a folder move. */
export const GRAPH_IMMUTABLE_ID_PREFER = 'IdType="ImmutableId"';

/**
 * Lists the default Contacts folder (`GET /me/contacts` reads only that
 * folder); the first contact's `parentFolderId` is the folder's id.
 */
export const OUTLOOK_DEFAULT_FOLDER_PROBE_PATH =
  '/me/contacts?$top=1&$select=parentFolderId';

/** One contact folder (id only): a 404 here means the folder is gone. */
export function contactFolderPath(folderId: string): string {
  return `/me/contactFolders/${encodeURIComponent(folderId)}?$select=id`;
}

/** The direct child folders of one contact folder (paged). */
export function childFoldersPath(folderId: string): string {
  return `/me/contactFolders/${encodeURIComponent(
    folderId
  )}/childFolders?$select=id,parentFolderId`;
}

/** One contact's photo bytes. */
export function contactPhotoPath(contactId: string): string {
  return `/me/contacts/${encodeURIComponent(contactId)}/photo/$value`;
}

/** A contact photo larger than this is rejected (never stored). */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

/** `GraphRequestError.code` for a photo over `MAX_PHOTO_BYTES`. */
export const GRAPH_PHOTO_TOO_LARGE_CODE = 'PhotoTooLarge';

/** A `Retry-After` beyond this fails the run as throttled instead of waiting. */
export const MAX_RETRY_AFTER_MS = 5 * 60_000;

/** `GraphRequestError.code` for a 2xx body that is not the expected shape. */
export const GRAPH_INVALID_RESPONSE_CODE = 'InvalidResponse';

/**
 * Pages one `getPaged` walk may follow before it fails as malformed. Far
 * beyond any real mailbox, so a long offline backlog is never cut short.
 */
export const DEFAULT_MAX_PAGES_PER_WALK = 100_000;

const DEFAULT_MAX_IN_FLIGHT = 4;
const DEFAULT_MAX_RETRIES = 4;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_BASE_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 60_000;

/** Graph error codes that mean "this delta link can no longer be resumed". */
const GONE_ERROR_CODES = new Set([
  'syncstatenotfound',
  'syncstateinvalid',
  'resyncrequired',
]);

/** The delta link expired (`410 Gone` / `syncStateNotFound`): re-walk. */
export class GraphGoneError extends Error {
  constructor(readonly code: string) {
    super(`Graph delta link expired (${code}); a full re-walk is required`);
    this.name = 'GraphGoneError';
  }
}

/** A non-retryable (or retry-exhausted) Graph failure. */
export class GraphRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null
  ) {
    super(
      `Graph request failed (${status === 0 ? 'network' : status}${
        code ? ` ${code}` : ''
      })`
    );
    this.name = 'GraphRequestError';
  }
}

/**
 * Graph asked for a `Retry-After` longer than `MAX_RETRY_AFTER_MS`: the run
 * fails (no cursor is saved) rather than holding the account for that long.
 */
export class GraphThrottledError extends GraphRequestError {
  constructor(
    status: number,
    code: string | null,
    readonly retryAfterMs: number
  ) {
    super(status, code);
    this.name = 'GraphThrottledError';
    this.message = `Microsoft Graph is throttling this account; try again in ${Math.ceil(
      retryAfterMs / 1000
    )} s`;
  }
}

/** One delta/collection page. */
export interface GraphPage<T> {
  value: T[];
  nextLink?: string;
  deltaLink?: string;
}

/** One contact folder as `childFolders` lists it. */
export interface GraphChildFolder {
  id: string;
  parentFolderId?: string | null;
}

/** The read surface the sync connector depends on. */
export interface OutlookGraphReader {
  /**
   * Every direct child folder of `folderId` (all pages). A 404 surfaces as
   * a `GraphRequestError` (the folder is gone).
   */
  listChildFolders(folderId: string): Promise<GraphChildFolder[]>;
  getPaged<T>(url: string): AsyncIterable<GraphPage<T>>;
  /**
   * The contact with every selected field, or null ONLY when Graph answers
   * 404. A body without an `id` is an error, never "removed".
   */
  getContact(id: string): Promise<GraphContact | null>;
  /**
   * The default Contacts folder's id, from its first contact; null when that
   * folder is empty.
   */
  getDefaultFolderId(): Promise<string | null>;
  /**
   * False ONLY when Graph answers 404 for the folder itself — a 404 from
   * its contacts delta alone is no proof it was deleted.
   */
  folderExists(folderId: string): Promise<boolean>;
}

/** The photo read surface the photo pass depends on (Story 54.3). */
export interface OutlookPhotoReader {
  /**
   * The contact's photo bytes, or null ONLY when Graph answers 404 (no
   * photo). A body over `MAX_PHOTO_BYTES` is a `GraphRequestError`.
   */
  getPhoto(contactId: string): Promise<Uint8Array | null>;
}

export interface OutlookGraphClientOptions {
  /** Bearer token for each request; throws when none can be had. */
  getAccessToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
  maxInFlight?: number;
  maxRetries?: number;
  timeoutMs?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  /** Pages one `getPaged` walk may follow (default `DEFAULT_MAX_PAGES_PER_WALK`). */
  maxPages?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

interface GraphResponseBody {
  id?: unknown;
  value?: unknown;
  '@odata.nextLink'?: unknown;
  '@odata.deltaLink'?: unknown;
  error?: { code?: unknown };
}

/** Thrown inside an attempt to ask the retry loop for another try. */
class RetryableFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly retryAfterMs: number | null
  ) {
    super(`retryable Graph failure (${status})`);
  }
}

/** Counting semaphore: at most `max` callers hold a slot. */
class RequestLimiter {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly max: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiting.push(() => {
        this.active += 1;
        resolve();
      });
    });
  }

  private release(): void {
    this.active -= 1;
    this.waiting.shift()?.();
  }
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** `Retry-After` in ms (seconds or an HTTP-date), or null when absent/bad. */
export function parseRetryAfterMs(
  header: string | null,
  now: number = Date.now()
): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(date - now, 0);
}

function errorCodeOf(body: GraphResponseBody | null): string | null {
  const code = body?.error?.code;
  return typeof code === 'string' ? code : null;
}

/** The JSON object body, or null when it cannot be read as one. */
async function readBody(response: Response): Promise<GraphResponseBody | null> {
  try {
    const parsed: unknown = await response.json();
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? (parsed as GraphResponseBody)
      : null;
  } catch {
    return null;
  }
}

function invalidResponse(): GraphRequestError {
  return new GraphRequestError(200, GRAPH_INVALID_RESPONSE_CODE);
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Resolve a path or absolute link against the Graph root; refuse other hosts. */
export function toGraphUrl(pathOrUrl: string): string {
  const url = pathOrUrl.startsWith('/')
    ? `${GRAPH_BASE_URL}${pathOrUrl}`
    : pathOrUrl;
  if (!url.startsWith(`${GRAPH_BASE_URL}/`)) {
    throw new Error('Refusing a request outside the Microsoft Graph v1.0 root');
  }
  return url;
}

/** What one attempt reads: a JSON object, or the raw bytes of a binary body. */
type ResponseKind = 'json' | 'binary';

/** Read a binary 2xx body, refusing one over `MAX_PHOTO_BYTES`. */
async function readBinary(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_PHOTO_BYTES) {
    throw new GraphRequestError(response.status, GRAPH_PHOTO_TOO_LARGE_CODE);
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await response.arrayBuffer();
  } catch {
    // A truncated body is transient, like an unreadable JSON one.
    throw new RetryableFailure(response.status, null, null);
  }
  if (buffer.byteLength > MAX_PHOTO_BYTES) {
    throw new GraphRequestError(response.status, GRAPH_PHOTO_TOO_LARGE_CODE);
  }
  return new Uint8Array(buffer);
}

export class OutlookGraphClient
  implements OutlookGraphReader, OutlookPhotoReader
{
  private readonly limiter: RequestLimiter;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly maxPages: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly options: OutlookGraphClientOptions) {
    this.limiter = new RequestLimiter(
      options.maxInFlight ?? DEFAULT_MAX_IN_FLIGHT
    );
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.maxPages = options.maxPages ?? DEFAULT_MAX_PAGES_PER_WALK;
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
  }

  /** Follow `@odata.nextLink` from `url`; the last page carries the deltaLink. */
  async *getPaged<T>(url: string): AsyncIterable<GraphPage<T>> {
    // A repeated link (a paging cycle) or an endless chain never reaches a
    // deltaLink: fail the walk rather than hold the run forever.
    const followed = new Set<string>();
    let next: string | undefined = url;
    while (next) {
      const key = toGraphUrl(next);
      if (followed.has(key) || followed.size >= this.maxPages) {
        throw invalidResponse();
      }
      followed.add(key);
      const body = await this.request(next);
      // A page without `value` is malformed, never an empty page.
      if (!Array.isArray(body.value)) throw invalidResponse();
      const page: GraphPage<T> = {
        value: body.value as T[],
        nextLink:
          typeof body['@odata.nextLink'] === 'string'
            ? body['@odata.nextLink']
            : undefined,
        deltaLink:
          typeof body['@odata.deltaLink'] === 'string'
            ? body['@odata.deltaLink']
            : undefined,
      };
      yield page;
      next = page.nextLink;
    }
  }

  async listChildFolders(folderId: string): Promise<GraphChildFolder[]> {
    const folders: GraphChildFolder[] = [];
    for await (const page of this.getPaged<GraphChildFolder>(
      childFoldersPath(folderId)
    )) {
      for (const folder of page.value) {
        if (
          folder !== null &&
          typeof folder === 'object' &&
          typeof folder.id === 'string' &&
          folder.id.length > 0
        ) {
          folders.push(folder);
        }
      }
    }
    return folders;
  }

  async getPhoto(contactId: string): Promise<Uint8Array | null> {
    try {
      return await this.requestBinary(contactPhotoPath(contactId));
    } catch (error) {
      // Only a real 404 means "this contact has no photo".
      if (error instanceof GraphRequestError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async getContact(id: string): Promise<GraphContact | null> {
    let body: GraphResponseBody;
    try {
      body = await this.request(
        `/me/contacts/${encodeURIComponent(id)}?$select=${OUTLOOK_CONTACT_SELECT}`
      );
    } catch (error) {
      // Only a real 404 means "gone"; anything else must not tombstone.
      if (error instanceof GraphRequestError && error.status === 404) {
        return null;
      }
      throw error;
    }
    if (typeof body.id !== 'string' || body.id.length === 0) {
      throw invalidResponse();
    }
    return body as GraphContact;
  }

  async getDefaultFolderId(): Promise<string | null> {
    const body = await this.request(OUTLOOK_DEFAULT_FOLDER_PROBE_PATH);
    if (!Array.isArray(body.value)) throw invalidResponse();
    const first: unknown = body.value[0];
    const parentFolderId =
      first !== null && typeof first === 'object'
        ? (first as { parentFolderId?: unknown }).parentFolderId
        : undefined;
    return typeof parentFolderId === 'string' && parentFolderId.length > 0
      ? parentFolderId
      : null;
  }

  async folderExists(folderId: string): Promise<boolean> {
    try {
      await this.request(contactFolderPath(folderId));
      return true;
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 404) {
        return false;
      }
      throw error;
    }
  }

  /** GET one Graph URL as a JSON object, with limiter, timeout and retries. */
  private request(pathOrUrl: string): Promise<GraphResponseBody> {
    return this.withRetries(pathOrUrl, (url) =>
      this.attempt(url, 'json')
    ) as Promise<GraphResponseBody>;
  }

  /** GET one Graph URL's raw bytes, with limiter, timeout and retries. */
  private requestBinary(pathOrUrl: string): Promise<Uint8Array> {
    return this.withRetries(pathOrUrl, (url) =>
      this.attempt(url, 'binary')
    ) as Promise<Uint8Array>;
  }

  private async withRetries(
    pathOrUrl: string,
    run: (url: string) => Promise<GraphResponseBody | Uint8Array>
  ): Promise<GraphResponseBody | Uint8Array> {
    const url = toGraphUrl(pathOrUrl);
    for (let attempt = 0; ; attempt += 1) {
      try {
        // Each retry waits on the previous attempt's outcome and backoff, so
        // the attempts are sequential by design.
        return await this.limiter.run(() => run(url)); // NOSONAR S9382
      } catch (error) {
        if (!(error instanceof RetryableFailure)) throw error;
        if (
          error.retryAfterMs !== null &&
          error.retryAfterMs > MAX_RETRY_AFTER_MS
        ) {
          throw new GraphThrottledError(
            error.status,
            error.code,
            error.retryAfterMs
          );
        }
        if (attempt >= this.maxRetries) {
          throw new GraphRequestError(error.status, error.code);
        }
        const waitMs = this.backoffMs(attempt, error.retryAfterMs);
        logger.warn('Graph request throttled or failed; retrying', {
          status: error.status,
          attempt: attempt + 1,
          wait_ms: waitMs,
        });
        await this.sleep(waitMs);
      }
    }
  }

  private async attempt(
    url: string,
    kind: ResponseKind
  ): Promise<GraphResponseBody | Uint8Array> {
    const token = await this.options.getAccessToken();
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: kind === 'json' ? 'application/json' : 'image/*',
          Prefer: GRAPH_IMMUTABLE_ID_PREFER,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      // Network failure or timeout: transient, no Retry-After.
      throw new RetryableFailure(0, null, null);
    }

    if (response.ok) {
      if (kind === 'binary') return readBinary(response);
      const body = await readBody(response);
      // A 2xx we cannot read (truncated, proxy-mangled) is transient: retry,
      // and never mistake it for an empty page or a removed contact.
      if (body === null)
        throw new RetryableFailure(response.status, null, null);
      return body;
    }

    const body = await readBody(response);
    const code = errorCodeOf(body);
    if (
      response.status === 410 ||
      (code !== null && GONE_ERROR_CODES.has(code.toLowerCase()))
    ) {
      throw new GraphGoneError(code ?? 'gone');
    }
    if (isRetryableStatus(response.status)) {
      const honoursRetryAfter =
        response.status === 429 || response.status === 503;
      throw new RetryableFailure(
        response.status,
        code,
        honoursRetryAfter
          ? parseRetryAfterMs(response.headers.get('Retry-After'))
          : null
      );
    }
    throw new GraphRequestError(response.status, code);
  }

  /**
   * The full `Retry-After` when given (never shortened: retrying inside
   * Graph's throttle window only extends it), else capped exponential
   * backoff with jitter.
   */
  private backoffMs(attempt: number, retryAfterMs: number | null): number {
    if (retryAfterMs !== null) return retryAfterMs;
    const exponential = Math.min(
      this.baseBackoffMs * 2 ** attempt,
      this.maxBackoffMs
    );
    // Full-range jitter on the upper half: spreads retries, never zero.
    return Math.round(exponential * (0.5 + this.random() * 0.5));
  }
}
