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
  DMA_SNAPSHOT_DOMAIN,
  DMA_SNAPSHOT_ENDPOINT,
  DMA_SNAPSHOT_LINKEDIN_VERSION,
  DMA_SNAPSHOT_PULL_CONFIG,
  DMA_SNAPSHOT_RESTLI_PROTOCOL_VERSION,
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
 * Story 59.4 (AC6/Task 4.1): thrown when a page fetch returns a 401/403 that
 * is NOT the documented "no data found" terminal condition — the signal a
 * revoked DMA consent is detected via API auth failure. Distinct from the
 * generic `Error` thrown for other non-ok statuses (which stay in 59.2's
 * transient/other-failure classification) so the ingest orchestrator and,
 * ultimately, the scheduler can tell "your consent was revoked, stop" apart
 * from "something went wrong, retry next cadence".
 */
export class DmaAuthRevokedError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DmaAuthRevokedError';
    this.status = status;
  }
}

export interface PullConnectionsOptions {
  /** Fired on every 429 backoff — the caller (ingest orchestrator) uses this
   * to accumulate `quota_state` and log the event (AC2: "backoff state is
   * logged, not silent"). */
  onBackoff?: (event: DmaBackoffEvent) => void;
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
  pullConfig?: typeof DMA_SNAPSHOT_PULL_CONFIG;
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
 * complexity under the ESLint budget (Story 59.4 added the 401/403
 * revocation branch) — behavior is unchanged. Story 59.4 (AC6): a 401/403
 * is the auth-failure signal a revoked consent is detected via; every other
 * status stays the generic transient/other failure 59.2 already handles.
 */
function throwForFailedPage(response: Response, bodyText: string): never {
  if (response.status === 401 || response.status === 403) {
    throw new DmaAuthRevokedError(
      response.status,
      `LinkedIn DMA snapshot pull: auth failure (HTTP ${response.status}) — consent likely revoked`
    );
  }
  throw new Error(
    `LinkedIn DMA snapshot pull failed: HTTP ${response.status} ${bodyText.slice(0, 200)}`
  );
}

/** Exponential backoff + jitter, honoring `Retry-After` (seconds or an
 * RFC 7231 HTTP-date) when present. Always capped at `maxBackoffMs`. */
function computeBackoffMs(
  attempt: number,
  retryAfterHeader: string | null,
  random: () => number,
  config: typeof DMA_SNAPSHOT_PULL_CONFIG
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
  private readonly config: typeof DMA_SNAPSHOT_PULL_CONFIG;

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
        if (yielded >= perRunCap) return;
        yield connection;
        yielded++;
      }

      if (page.length === 0) return; // defensive: terminal
      start += pageSize;
    }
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
      return data;
    }
  }
}
