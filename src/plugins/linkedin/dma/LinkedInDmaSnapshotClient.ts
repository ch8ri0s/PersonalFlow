// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotClient — Story 59.2.
 *
 * Paginates `GET /rest/memberSnapshotData?domain=CONNECTIONS` to completion
 * and lazily yields each connection, mirroring the async-iterator
 * "pull-lazily, persist-and-forget" shape of
 * `../../gmail/GmailHeaderEnvelopeStream.ts` (an injectable fetch dependency
 * for testability, page-looping, yielding one record at a time so the caller
 * never buffers the whole snapshot in memory).
 *
 * Pagination termination rule (CONFIRMED by the spike doc, non-obvious): NEVER
 * trust `paging.total` — LinkedIn's own docs warn it "may not reflect the true
 * page count" for domains collated by offline systems (which CONNECTIONS is).
 * Instead: increment `start` by `count` and keep fetching until the API
 * signals terminal — either an explicit "No data found for this memberId"
 * error (the ONLY terminal condition the spike doc documents), or a 2xx
 * response whose `elements[0].snapshotData` is empty/absent.
 *
 * The empty/absent-`snapshotData` branch is a DEFENSIVE ADDITION, not
 * something the spike doc confirms — it exists so a malformed/empty 2xx
 * doesn't spin the loop forever. Because CONNECTIONS is offline-collated,
 * it's conceivable (unconfirmed either way) that a genuinely non-terminal
 * page could come back empty before the documented "No data found" error
 * arrives, which would seal a truncated snapshot as `complete`. Treat this
 * branch as part of the same live-response reconciliation the two
 * TODO(59.1-spike-live-confirm) constants in `dmaSnapshotConstants.ts` need —
 * confirm against a real multi-page CONNECTIONS pull whether an intermediate
 * empty page can ever occur before the explicit error.
 */
import { logger } from '../../../utils/logger';
import {
  DMA_CONNECTIONS_FIELD_KEYS,
  DMA_SNAPSHOT_DOMAIN,
  DMA_SNAPSHOT_ENDPOINT,
  DMA_SNAPSHOT_LINKEDIN_VERSION,
  DMA_SNAPSHOT_PULL_CONFIG,
  DMA_SNAPSHOT_RESTLI_PROTOCOL_VERSION,
  type DmaSnapshotPullConfig,
} from './dmaSnapshotConstants';

/**
 * One element of `elements[0].snapshotData` — a CONNECTIONS record.
 * TODO(59.1-spike-live-confirm): field keys are inferred (see
 * `DMA_CONNECTIONS_FIELD_KEYS`); the shape below is deliberately a loose bag
 * rather than a strict interface so an unrecognized-but-present key from a
 * real response is never dropped (59.3 needs the full raw record).
 */
export type RawDmaConnection = Record<string, string | undefined>;

interface MemberSnapshotResponseBody {
  elements?: Array<{
    snapshotDomain?: string;
    snapshotData?: RawDmaConnection[];
  }>;
  paging?: {
    start?: number;
    count?: number;
    total?: number;
  };
}

export interface DmaBackoffEvent {
  attempt: number;
  waitMs: number;
  status: number;
  retryAfterHeader: string | null;
}

/**
 * Story 59.4 (AC6/Task 4.1): thrown when a page fetch returns a 401 that is
 * NOT the documented "no data found" terminal condition — the signal a
 * revoked DMA consent is detected via API auth failure. Distinct from the
 * generic `Error` thrown for other non-ok statuses (which stay in 59.2's
 * transient/other-failure classification) so the ingest orchestrator and,
 * ultimately, the scheduler can tell "your consent was revoked, stop" apart
 * from "something went wrong, retry next cadence".
 *
 * Hardening note: this used to cover 403 as well. It no longer does — see
 * {@link DmaForbiddenError} and {@link throwForFailedPage}.
 */
export class DmaAuthRevokedError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DmaAuthRevokedError';
    this.status = status;
  }
}

/**
 * Thrown when a page fetch returns a 403 that is NOT the documented "no data
 * found" terminal condition: LinkedIn authenticated the token but refused the
 * request. The commonest real-world cause is a member outside the EEA/UK/CH
 * (or otherwise not eligible for the DMA product) whose self-attested
 * eligibility was wrong — telling that user "your consent was revoked" is a
 * fabricated cause, which is exactly what folding 403 into
 * {@link DmaAuthRevokedError} used to do.
 */
export class DmaForbiddenError extends Error {
  readonly status = 403;

  constructor(message: string) {
    super(message);
    this.name = 'DmaForbiddenError';
  }
}

/**
 * Thrown when the FIRST page of a CONNECTIONS pull comes back with records
 * whose keys bear no resemblance to `DMA_CONNECTIONS_FIELD_KEYS`.
 *
 * Why this guard exists (the failure it prevents is silent, not loud): every
 * recognized key in `dmaSnapshotConstants.ts` is INFERRED from a sibling
 * PROFILE-domain sample and has never been confirmed against a live
 * CONNECTIONS response (`TODO(59.1-spike-live-confirm)`). If those key strings
 * are wrong, `deriveRemoteId` reads `undefined` for every field, falls back to
 * `generateDedupeKey('||')` — a truthy, CONSTANT sha256 — and hands the SAME
 * `remote_id` back for every connection. `contact_source_records` upserts on
 * `(connector, remote_id)`, so N connections collapse into ONE row while the
 * run happily reports `status: 'complete', connectionsSeen: N`. The snapshot
 * seals as trustworthy and Story 59.3's diff reads it as ground truth.
 *
 * The message carried by this error IS the live-response reconciliation
 * artifact the spike doc asks a human to produce: it names the keys the code
 * expects and the keys LinkedIn actually sent, so fixing it is a one-file edit.
 */
export class DmaSchemaMismatchError extends Error {
  readonly observedKeys: string[];

  constructor(message: string, observedKeys: string[]) {
    super(message);
    this.name = 'DmaSchemaMismatchError';
    this.observedKeys = observedKeys;
  }
}

export interface PullConnectionsOptions {
  /** Fired on every 429 backoff — the caller (ingest orchestrator) uses this
   * to accumulate `quota_state` and log the event (AC2: "backoff state is
   * logged, not silent"). */
  onBackoff?: (event: DmaBackoffEvent) => void;
  /**
   * Fired AT MOST ONCE, when the run stopped because it hit `perRunCap`
   * rather than because LinkedIn signalled terminal. The caller records this
   * in `quota_state` so a truncated run is never mistaken for a full one —
   * see `pullConnections`'s "known limitation" comment.
   */
  onTruncated?: () => void;
}

export interface LinkedInDmaSnapshotClientDeps {
  /** Injected for testability — defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** Injected for testability — defaults to a real `setTimeout`-based sleep.
   * Tests substitute a no-op/fast sleep so backoff tests don't actually wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Injected for testability — defaults to `Math.random`. */
  random?: () => number;
  /**
   * Injected for testability — defaults to `DMA_SNAPSHOT_PULL_CONFIG`, the
   * single production config source. Production code never overrides this;
   * it exists purely so tests can shrink `perRunCap`/`pageSize` without a
   * 40-page fixture or a `vi.mock` of the constants module.
   */
  pullConfig?: DmaSnapshotPullConfig;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when the response body's error message signals LinkedIn's
 * documented pagination-terminal condition. Checked on ANY non-2xx status
 * (not just a specific code) because the spike doc doesn't pin down which
 * HTTP status LinkedIn uses for it. */
function isNoDataFoundError(bodyText: string): boolean {
  return /no data found/i.test(bodyText);
}

async function safeText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

/**
 * Classify + throw for a non-2xx, non-429, non-"no data found" page
 * response. Split out of `fetchPage` purely to keep that method's cognitive
 * complexity under the ESLint budget — behavior is otherwise unchanged.
 *
 * The 401/403 split is made purely on HTTP semantics, which is the only
 * evidence available today:
 *   - 401 Unauthorized -> the token is invalid/expired/revoked. The member's
 *     DMA consent is genuinely gone -> {@link DmaAuthRevokedError}.
 *   - 403 Forbidden -> the token authenticated fine, but LinkedIn refused
 *     this request (most plausibly product/geo eligibility, e.g. a non-EEA
 *     member who self-attested wrongly) -> {@link DmaForbiddenError}.
 * Every other status stays the generic transient/other failure 59.2 handles.
 *
 * TODO(59.1-spike-live-confirm): refine 403 further by BODY TEXT once a real
 * refusal response exists — LinkedIn's 403 body may distinguish "not in an
 * eligible region" from "product access not granted" from "scope missing",
 * which would let the UI name the actual remedy instead of offering both.
 * Until such a response is captured, inventing body-text patterns would just
 * be fabricating a cause, so the split stays at the status-code level.
 */
function throwForFailedPage(response: Response, bodyText: string): never {
  if (response.status === 401) {
    throw new DmaAuthRevokedError(
      401,
      'LinkedIn DMA snapshot pull: auth failure (HTTP 401) — access token invalid or DMA consent revoked'
    );
  }
  if (response.status === 403) {
    throw new DmaForbiddenError(
      `LinkedIn DMA snapshot pull: refused (HTTP 403) — authenticated, but LinkedIn did not permit this request ${bodyText.slice(0, 200)}`
    );
  }
  throw new Error(
    `LinkedIn DMA snapshot pull failed: HTTP ${response.status} ${bodyText.slice(0, 200)}`
  );
}

/** Every key string the ingest/diff layer knows how to read off a raw
 * CONNECTIONS record. Derived from the ONE constant so the schema guard can
 * never drift from the readers it protects. */
const RECOGNIZED_CONNECTION_KEYS: readonly string[] = Object.values(
  DMA_CONNECTIONS_FIELD_KEYS
);

/** Caps for the reconciliation artifact in {@link DmaSchemaMismatchError} —
 * enough to identify the real schema, bounded so a pathological record can't
 * produce a megabyte-long log line. */
const MAX_OBSERVED_KEYS = 20;
const MAX_OBSERVED_KEYS_CHARS = 500;

function describeKeys(keys: readonly string[]): string {
  const capped = keys.slice(0, MAX_OBSERVED_KEYS);
  const omitted = keys.length - capped.length;
  const rendered =
    capped.map((key) => `'${key}'`).join(', ') +
    (omitted > 0 ? `, …(+${omitted} more)` : '');
  return rendered.length > MAX_OBSERVED_KEYS_CHARS
    ? `${rendered.slice(0, MAX_OBSERVED_KEYS_CHARS)}…`
    : rendered;
}

/**
 * FIRST-PAGE ONLY schema guard (see {@link DmaSchemaMismatchError} for the
 * silent-corruption failure this prevents). A page passes if ANY record on it
 * carries AT LEAST ONE recognized key — one recognized key is enough to prove
 * the Title-Case key inference was right; requiring all of them would fail a
 * legitimately sparse record.
 *
 * Only the first page is checked: later pages come from the same endpoint,
 * same domain, same response contract, so re-deriving key sets per page would
 * be pure waste on every real pull.
 */
function assertRecognizedConnectionSchema(data: RawDmaConnection[]): void {
  const recognized = new Set(RECOGNIZED_CONNECTION_KEYS);
  const anyRecordMatches = data.some((record) =>
    Object.keys(record).some((key) => recognized.has(key))
  );
  if (anyRecordMatches) return;

  const observedKeys = Object.keys(data[0] ?? {});
  throw new DmaSchemaMismatchError(
    'LinkedIn DMA CONNECTIONS schema mismatch: not one record on the first page carries a recognized field key. ' +
      `Expected one of: ${describeKeys(RECOGNIZED_CONNECTION_KEYS)}; got: ${describeKeys(observedKeys)}. ` +
      'Reconcile DMA_CONNECTIONS_FIELD_KEYS in src/plugins/linkedin/dma/dmaSnapshotConstants.ts ' +
      '(TODO(59.1-spike-live-confirm)) against the observed keys above, then re-run the pull. ' +
      'The run was aborted before persisting anything, because every connection would otherwise ' +
      'have collapsed onto one constant remote_id.',
    observedKeys.slice(0, MAX_OBSERVED_KEYS)
  );
}

/** Exponential backoff + jitter, honoring `Retry-After` (seconds or an
 * RFC 7231 HTTP-date) when present. Always capped at `maxBackoffMs`. */
function computeBackoffMs(
  attempt: number,
  retryAfterHeader: string | null,
  random: () => number,
  config: DmaSnapshotPullConfig
): number {
  const { baseBackoffMs, maxBackoffMs } = config;

  if (retryAfterHeader) {
    const asSeconds = Number(retryAfterHeader);
    if (Number.isFinite(asSeconds) && asSeconds >= 0) {
      return Math.min(asSeconds * 1000, maxBackoffMs);
    }
    const asDate = Date.parse(retryAfterHeader);
    if (!Number.isNaN(asDate)) {
      return Math.min(Math.max(asDate - Date.now(), 0), maxBackoffMs);
    }
  }

  const exp = Math.min(baseBackoffMs * 2 ** (attempt - 1), maxBackoffMs);
  const jitter = exp * 0.2 * random();
  return Math.min(exp + jitter, maxBackoffMs);
}

export class LinkedInDmaSnapshotClient {
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly config: DmaSnapshotPullConfig;

  constructor(deps: LinkedInDmaSnapshotClientDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.sleep = deps.sleep ?? defaultSleep;
    this.random = deps.random ?? Math.random;
    this.config = deps.pullConfig ?? DMA_SNAPSHOT_PULL_CONFIG;
  }

  /**
   * Lazily yields every connection in the CONNECTIONS snapshot, paginating
   * to completion. Enforces `perRunCap` (Task 1.2) by stopping mid-page once
   * reached — never yields past the cap even if the current page has more.
   *
   * KNOWN LIMITATION (reported, not solved): every run restarts at
   * `start = 0`. There is no resume cursor, so a member with more than
   * `perRunCap` connections receives the SAME first `perRunCap` records on
   * every run, forever — the remainder is unreachable by design, not by
   * accident. All this method does about it is REPORT it via
   * `options.onTruncated`, so the run is recorded as truncated instead of
   * passing for a full snapshot. Actually reaching the remainder needs a
   * persisted pagination cursor (plus a decision about what a partially
   * observed snapshot means to Story 59.3's diff, which assumes an absent
   * connection was dropped) — a deferred story, not something this guard
   * fixes.
   *
   * The signal is deliberately conservative: a member holding EXACTLY
   * `perRunCap` connections also reports truncated, because the only way to
   * tell the two apart is to spend a quota'd request on the next page.
   */
  async *pullConnections(
    accessToken: string,
    options: PullConnectionsOptions = {}
  ): AsyncIterable<RawDmaConnection> {
    const { pageSize, perRunCap } = this.config;
    let start = 0;
    let yielded = 0;

    while (yielded < perRunCap) {
      const page = await this.fetchPage(accessToken, start, options);
      if (page === null) return; // terminal: no more data

      for (const connection of page) {
        if (yielded >= perRunCap) break; // cap hit mid-page
        yield connection;
        yielded++;
      }

      if (page.length === 0) return; // defensive: terminal
      start += pageSize;
    }

    // Reachable ONLY by falling out of `while (yielded < perRunCap)` — i.e.
    // the run stopped at the cap. Every terminal condition above `return`s.
    options.onTruncated?.();
  }

  /**
   * Fetch a single page, retrying on 429 with backoff up to
   * `maxBackoffAttempts`. Returns `null` on the documented terminal
   * condition (no more data); throws when backoff attempts are exhausted or
   * a non-429/non-"no data" error is returned (the caller — the ingest
   * orchestrator — catches this and marks the run `failed`; it must never
   * propagate uncaught out of the top-level pull, AC9/Task 3 lifecycle).
   */
  private async fetchPage(
    accessToken: string,
    start: number,
    options: PullConnectionsOptions
  ): Promise<RawDmaConnection[] | null> {
    const { pageSize, maxBackoffAttempts } = this.config;
    const url = `${DMA_SNAPSHOT_ENDPOINT}?q=criteria&domain=${DMA_SNAPSHOT_DOMAIN}&start=${start}&count=${pageSize}`;

    let attempt = 0;
    for (;;) {
      const response = await this.fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Linkedin-Version': DMA_SNAPSHOT_LINKEDIN_VERSION,
          'X-RestLi-Protocol-Version': DMA_SNAPSHOT_RESTLI_PROTOCOL_VERSION,
        },
      });

      if (response.status === 429) {
        attempt++;
        if (attempt > maxBackoffAttempts) {
          throw new Error(
            `LinkedIn DMA snapshot pull: exhausted ${maxBackoffAttempts} backoff attempts after repeated 429s (start=${start})`
          );
        }
        const retryAfterHeader = response.headers.get('Retry-After');
        const waitMs = computeBackoffMs(
          attempt,
          retryAfterHeader,
          this.random,
          this.config
        );
        const event: DmaBackoffEvent = {
          attempt,
          waitMs,
          status: 429,
          retryAfterHeader,
        };
        logger.warn('LinkedIn DMA snapshot pull rate-limited, backing off', {
          attempt,
          waitMs,
          start,
        });
        options.onBackoff?.(event);
        await this.sleep(waitMs);
        continue; // retry the SAME page
      }

      if (!response.ok) {
        const bodyText = await safeText(response);
        if (isNoDataFoundError(bodyText)) {
          return null; // documented terminal condition
        }
        throwForFailedPage(response, bodyText);
      }

      const body = (await response.json()) as MemberSnapshotResponseBody;
      const data = body.elements?.[0]?.snapshotData;
      if (!Array.isArray(data) || data.length === 0) {
        return null; // terminal: empty/absent snapshotData
      }
      if (start === 0) {
        // First page only — the one chance to catch an inferred-key mismatch
        // BEFORE any record is persisted under a collapsed remote_id.
        assertRecognizedConnectionSchema(data);
      }
      return data;
    }
  }
}
