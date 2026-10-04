// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotIngest — Story 59.2.
 *
 * Orchestrates one full pull run: seals a `linkedin_dma_snapshots` row
 * through its lifecycle (`in_progress` -> `complete`/`failed`) while
 * consuming `LinkedInDmaSnapshotClient.pullConnections()` and persisting
 * each connection as a `linkedin_api` `contact_source_records` row via the
 * Story 52.1 raw layer (`ContactSourceRecordRepository.upsert`).
 *
 * Entity resolution mirrors the Apple DMA precedent in
 * `../../apple-contacts/sync/composeAppleSyncEngine.ts`'s
 * `makeDefaultEntityResolver` / `findExistingEntityByNaturalKey` — NOT the
 * full Fellegi-Sunter/`UnifiedDedupMatcher` pipeline (that doc comment's own
 * words: "that requires blocking-key candidate generation and heavier
 * scoring infrastructure this narrow, per-event resolver seam isn't set up
 * to carry"). AC4 forbids same-source auto-join, so this resolver NEVER
 * scans `linkedin_api`'s own records for a match — only:
 *   1. an existing `linkedin_api` record for the SAME remote_id (a re-pull),
 *   2. a natural-key match against OTHER connectors/entities via the
 *      LinkedIn-URL dedupe key (`searchService.findByProperty`), the
 *      strongest identity key this repo already indexes,
 *   3. an UNAMBIGUOUS exact name match (never trusted when more than one
 *      candidate matches — same "ambiguous name match is never trusted"
 *      rule as Apple's resolver),
 *   4. else a brand-new minimal `Contact` entity.
 *
 * Story 59.3 addendum: `contact_source_records.upsert` OVERWRITES the
 * previous payload per (connector, remote_id) — by the time a snapshot
 * seals, a post-hoc reader over "the latest two complete snapshots" can no
 * longer see the PRIOR values at all. `ingestOne` already reads `existing`
 * before upserting, so 59.3 captures each connection's prior value in
 * memory right there, and `runPull` diffs it against this run's values
 * immediately after `sealComplete` (in-process, same call) — see
 * `runJobChangeDiff` below and `LinkedInDmaSnapshotDiff.ts`'s module doc.
 */
import { logger } from '../../../utils/logger';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import {
  LinkedInDmaSnapshotRepository,
  type LinkedInDmaSnapshot,
} from '../../../repositories/LinkedInDmaSnapshotRepository';
import { normalizeLinkedInUrlOrNull } from '../../../shared/linkedin/normalizeUrl';
import { generateDedupeKey } from '../../../utils/hashUtils';
import { DMA_SOURCE_CONNECTOR } from './dmaConstants';
import { DMA_CONNECTIONS_FIELD_KEYS } from './dmaSnapshotConstants';
import {
  diffSnapshots,
  type DmaConnectionView,
  type JobChange,
} from './LinkedInDmaSnapshotDiff';
import {
  DmaAuthRevokedError,
  DmaForbiddenError,
  DmaSchemaMismatchError,
  type DmaBackoffEvent,
  type LinkedInDmaSnapshotClient,
  type RawDmaConnection,
} from './LinkedInDmaSnapshotClient';

/** Audit shape stored in `linkedin_dma_snapshots.quota_state` (AC2/AC7:
 * "backoff state is logged, not silent" / "quota state / backoff events"). */
export interface DmaQuotaState {
  backoffEvents: number;
  last429At?: string;
  /**
   * `true` when the run stopped at `perRunCap` instead of at a terminal
   * signal from LinkedIn — i.e. this snapshot is a PREFIX of the member's
   * connections, not all of them.
   *
   * Deliberately recorded here rather than as a new
   * `linkedin_dma_snapshots.status` value: that column carries a SQL CHECK
   * constraint (`'in_progress' | 'complete' | 'failed'`), so a fourth status
   * would need a migration; `quota_state` is free-form JSON and needs none.
   */
  truncatedAtCap?: boolean;
}

/**
 * Classification of a `failed` result. WS-2 (scheduler/status/UI) branches on
 * these exact string values — treat the union as a published contract.
 *
 * - `'auth_revoked'` — a {@link DmaAuthRevokedError} (HTTP 401): the token is
 *   invalid/revoked. "Stop immediately, mark revoked, do not retry."
 * - `'forbidden'` — a {@link DmaForbiddenError} (HTTP 403): authenticated but
 *   not permitted (most plausibly product/geo eligibility). NOT a revocation
 *   — reporting it as one fabricates a cause for the user.
 * - `'schema_mismatch'` — a {@link DmaSchemaMismatchError}: LinkedIn's live
 *   CONNECTIONS keys don't match the inferred `DMA_CONNECTIONS_FIELD_KEYS`.
 *   Nothing was persisted; needs a code fix, not a retry.
 * - `'other'` — every other mid-run failure (network errors, exhausted 429
 *   backoff, …): 59.2's transient-failure domain, retried next cadence.
 */
export type DmaPullErrorKind =
  | 'auth_revoked'
  | 'forbidden'
  | 'schema_mismatch'
  | 'other';

export interface PullConnectionsResult {
  snapshotId: string;
  status: 'complete' | 'failed';
  /** Connections received from the API, INCLUDING any counted in
   * `recordsSkipped` — so `recordsInserted + recordsUpdated + recordsSkipped`
   * always reconciles to this number. */
  connectionsSeen: number;
  recordsInserted: number;
  recordsUpdated: number;
  /** Connections that carried no usable identity at all and were therefore
   * never persisted — see {@link isIdentifiableConnection}. */
  recordsSkipped: number;
  /** `true` when the run stopped at `perRunCap` rather than at a terminal
   * signal from LinkedIn: this snapshot is a PREFIX of the member's
   * connections. A `complete` status still means "the run finished cleanly",
   * NOT "everything was pulled" — those are different claims and this flag is
   * the only one that answers the second. */
  truncated: boolean;
  quotaState: DmaQuotaState;
  error?: string;
  /** See {@link DmaPullErrorKind}. `undefined` on a `complete` result. */
  errorKind?: DmaPullErrorKind;
}

function classifyPullError(error: unknown): DmaPullErrorKind {
  if (error instanceof DmaAuthRevokedError) return 'auth_revoked';
  if (error instanceof DmaForbiddenError) return 'forbidden';
  if (error instanceof DmaSchemaMismatchError) return 'schema_mismatch';
  return 'other';
}

export interface LinkedInDmaSnapshotIngestDeps {
  client: LinkedInDmaSnapshotClient;
  snapshotRepo: LinkedInDmaSnapshotRepository;
  sourceRecordRepo: ContactSourceRecordRepository;
  entityService: EntityService;
  searchService: SearchService;
  /**
   * Story 59.3 — optional port that turns detected job changes into Review
   * Inbox events. `undefined` in 59.2-only callers/tests — the diff is
   * purely additive; a pull with no emitter wired behaves exactly as before.
   */
  jobChangeEmitter?: {
    emit(changes: JobChange[]): Promise<unknown>;
  };
}

/** A connection's PRIOR observation, captured in memory before this run's
 * upsert overwrites it. `null` when the connection is brand-new (first time
 * seen — nothing to diff against). */
interface PrevConnectionEntry {
  remoteId: string;
  entityId: string;
  payload: unknown;
  /** `provenance.snapshot_id` of the pre-overwrite record — the snapshot
   * that last observed this connection BEFORE this run's upsert replaced
   * it. `null` when the existing record's provenance doesn't carry one. */
  prevSnapshotId: string | null;
}

/** A connection's value as observed by THIS run, before it's known whether
 * the overall pull will reach `complete`. */
interface NextConnectionEntry {
  remoteId: string;
  entityId: string;
  payload: RawDmaConnection;
}

function extractSnapshotId(provenance: unknown): string | null {
  if (typeof provenance !== 'object' || provenance === null) return null;
  const value = (provenance as Record<string, unknown>).snapshot_id;
  return typeof value === 'string' ? value : null;
}

/** Read a string field off a raw connection payload (prev — persisted JSON,
 * parsed to `unknown`; or next — a `RawDmaConnection`) via the one
 * recognized-field-keys object (`DMA_CONNECTIONS_FIELD_KEYS`). Empty string
 * counts as absent, matching `computeProfileDiff`'s "missing read" stance. */
function readConnectionField(payload: unknown, key: string): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** A raw field is "present" only when it is a non-blank string — a key that
 * exists with `''`/`'   '` carries no identity and must not be treated as if
 * it did. */
function hasValue(connection: RawDmaConnection, key: string): boolean {
  const value = connection[key];
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Defense in depth behind the client's first-page schema guard: a connection
 * with NO profile URL and no first name, last name or connected-on date
 * carries nothing to identify it by. `deriveRemoteId` would hash `'||'` for
 * it — a truthy, CONSTANT sha256 — and every such record would upsert onto
 * the same `(connector, remote_id)` row, silently overwriting each other.
 *
 * The client's guard catches a WHOLESALE key mismatch on page one; this
 * catches the single genuinely-empty record that slips through an otherwise
 * correct page. Such a record is worth nothing downstream anyway (no entity
 * can be resolved or created from it), so skipping is strictly better than
 * minting a collision key for it.
 */
export function isIdentifiableConnection(
  connection: RawDmaConnection
): boolean {
  if (hasValue(connection, DMA_CONNECTIONS_FIELD_KEYS.profileUrl)) return true;
  return (
    hasValue(connection, DMA_CONNECTIONS_FIELD_KEYS.firstName) ||
    hasValue(connection, DMA_CONNECTIONS_FIELD_KEYS.lastName) ||
    hasValue(connection, DMA_CONNECTIONS_FIELD_KEYS.connectedOn)
  );
}

/**
 * Derive a stable `remote_id` for a connection. CONNECTIONS's exact schema
 * does not confirm a bare per-connection id field (spike doc's "Not
 * confirmed" list covers neither a profile URL nor a stable ID field at
 * all) — this is a design decision made HERE, not one of the two
 * BLOCKED[SPIKE-LIVE-CONFIRM] items: prefer the normalized LinkedIn profile
 * URL when present (a 1:1
 * identity key), else fall back to a deterministic hash of
 * (first name + last name + connected-on). The hash fallback is inherently
 * weaker (two different people who share a name AND connected the same day
 * would collide) — documented honestly rather than silently assumed safe.
 */
export function deriveRemoteId(connection: RawDmaConnection): string {
  const profileUrl = connection[DMA_CONNECTIONS_FIELD_KEYS.profileUrl];
  if (profileUrl) {
    const canonical = normalizeLinkedInUrlOrNull(profileUrl);
    if (canonical) return `url:${canonical}`;
  }

  const first = connection[DMA_CONNECTIONS_FIELD_KEYS.firstName] ?? '';
  const last = connection[DMA_CONNECTIONS_FIELD_KEYS.lastName] ?? '';
  const connectedOn = connection[DMA_CONNECTIONS_FIELD_KEYS.connectedOn] ?? '';
  const hash = generateDedupeKey(`${first}|${last}|${connectedOn}`);
  const fallbackKey = `${first}-${last}-${connectedOn}`;
  return `hash:${hash || fallbackKey}`;
}

export interface RunPullOptions {
  /** Story 59.4 (AC8): audit-continuity trigger reason, threaded through to
   * `snapshotRepo.createInProgress`. Defaults to `'manual'` — every 59.2
   * on-demand caller and every existing test keeps its prior behavior; only
   * `LinkedInDmaSnapshotScheduler` ever passes `'scheduled'`. */
  trigger?: 'manual' | 'scheduled';
}

export class LinkedInDmaSnapshotIngest {
  constructor(private readonly deps: LinkedInDmaSnapshotIngestDeps) {}

  /**
   * Run one full pull. Task 4.3 (resume-vs-restart): the story's own Dev
   * Notes explicitly permit picking restart over cursor-resume ("Restart is
   * simpler and safe (idempotent upserts); resume saves quota. Pick per the
   * spike's quota findings" — the spike doesn't give enough to build real
   * cursor persistence). Any prior `in_progress` row (a crashed/interrupted
   * run) is marked `failed` before a brand-new `in_progress` row starts —
   * safe because `contact_source_records` upserts are idempotent by
   * `(connector, remote_id)`, so nothing is lost, only re-observed.
   */
  async runPull(
    accessToken: string,
    options: RunPullOptions = {}
  ): Promise<PullConnectionsResult> {
    this.failStaleInProgressRuns();

    const trigger = options.trigger ?? 'manual';
    const snapshot = this.deps.snapshotRepo.createInProgress(trigger);
    const quotaState: DmaQuotaState = { backoffEvents: 0 };
    let connectionsSeen = 0;
    let recordsInserted = 0;
    let recordsUpdated = 0;
    let recordsSkipped = 0;
    let truncated = false;
    const prevEntries: PrevConnectionEntry[] = [];
    const nextEntries: NextConnectionEntry[] = [];

    const onBackoff = (event: DmaBackoffEvent): void => {
      quotaState.backoffEvents += 1;
      quotaState.last429At = new Date().toISOString();
      logger.warn('LinkedIn DMA pull backoff event', {
        snapshot_id: snapshot.id,
        attempt: event.attempt,
        waitMs: event.waitMs,
      });
    };

    // Fired at most once per run by the client, when it stopped at
    // `perRunCap`. Recorded in the free-form `quota_state` JSON — NOT as a
    // snapshot status, which is CHECK-constrained (see `DmaQuotaState`).
    const onTruncated = (): void => {
      truncated = true;
      quotaState.truncatedAtCap = true;
      logger.warn(
        "LinkedIn DMA pull stopped at the per-run cap — this snapshot is a PREFIX of the member's connections, not all of them (no resume cursor exists; the remainder is unreachable until one is built)",
        { snapshot_id: snapshot.id }
      );
    };

    try {
      for await (const connection of this.deps.client.pullConnections(
        accessToken,
        { onBackoff, onTruncated }
      )) {
        connectionsSeen++;
        if (!isIdentifiableConnection(connection)) {
          recordsSkipped++;
          continue;
        }
        const { inserted, prevEntry, nextEntry } = await this.ingestOne(
          connection,
          snapshot.id
        );
        if (inserted) recordsInserted++;
        else recordsUpdated++;
        if (prevEntry) prevEntries.push(prevEntry);
        nextEntries.push(nextEntry);
      }
    } catch (error) {
      // Never let an exception propagate uncaught out of the top-level pull
      // (AC9 / Task 3 lifecycle) — the IPC handler must get a typed result.
      this.deps.snapshotRepo.markFailed(snapshot.id, quotaState);
      const message =
        error instanceof Error ? error.message : 'LinkedIn DMA pull failed';
      const errorKind = classifyPullError(error);
      this.warnSkippedOnce(snapshot.id, recordsSkipped);
      logger.error('LinkedIn DMA connections pull failed mid-run', {
        snapshot_id: snapshot.id,
        connections_seen: connectionsSeen,
        records_skipped: recordsSkipped,
        error: message,
        error_kind: errorKind,
      });
      return {
        snapshotId: snapshot.id,
        status: 'failed',
        connectionsSeen,
        recordsInserted,
        recordsUpdated,
        recordsSkipped,
        truncated,
        quotaState,
        error: message,
        errorKind,
      };
    }

    this.warnSkippedOnce(snapshot.id, recordsSkipped);

    // Seal is the LAST write of a successful run (backfill-idempotency-seal
    // pattern) — every source record above has already been persisted.
    // `connectionCount`/`connectionsSeen` stay "what the API returned", so on
    // a run with skipped records they exceed the number of rows actually
    // persisted by exactly `recordsSkipped` (which the row has no column for;
    // it is in the result and the run log). Left as-is deliberately rather
    // than quietly redefined — the counts are unchanged for every run that
    // skips nothing, which is every run where the schema is right.
    const sealed = this.deps.snapshotRepo.sealComplete(snapshot.id, {
      connectionCount: connectionsSeen,
      connectionsSeen,
      recordsInserted,
      recordsUpdated,
      quotaState,
    });
    if (!sealed) {
      // The row left `in_progress` under us: a concurrent run's
      // `failStaleInProgressRuns` marked it failed at its own start (the
      // manual path is single-flighted in `LinkedInDmaService`, but a direct
      // caller or a cross-process race can still hijack the row). Report the
      // status the row actually has — never `complete` over a `failed` row —
      // and skip the job-change diff (a superseded run must not emit).
      const message =
        'LinkedIn DMA pull was superseded by a concurrent run before it could seal';
      logger.warn('LinkedIn DMA connections pull could not seal its snapshot', {
        snapshot_id: snapshot.id,
        connections_seen: connectionsSeen,
      });
      return {
        snapshotId: snapshot.id,
        status: 'failed',
        connectionsSeen,
        recordsInserted,
        recordsUpdated,
        recordsSkipped: 0,
        truncated: false,
        quotaState,
        error: message,
        errorKind: 'other',
      };
    }

    logger.info('LinkedIn DMA connections pull completed', {
      snapshot_id: snapshot.id,
      connections_seen: connectionsSeen,
      records_inserted: recordsInserted,
      records_updated: recordsUpdated,
      records_skipped: recordsSkipped,
      truncated_at_cap: truncated,
    });

    // Story 59.3: diff this snapshot against each connection's PRIOR
    // complete-snapshot observation and emit job-change review events. Runs
    // only on this (complete) path, AFTER the seal above. Judgment call: a
    // diff/emit failure NEVER fails the pull — the raw-layer pull already
    // succeeded and sealed by this point, and a downstream review-event bug
    // must not turn that success into a reported failure. Logged, swallowed.
    try {
      await this.runJobChangeDiff(snapshot, prevEntries, nextEntries);
    } catch (error) {
      logger.error('LinkedIn DMA job-change diff failed after snapshot seal', {
        snapshot_id: snapshot.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return {
      snapshotId: snapshot.id,
      status: 'complete',
      connectionsSeen,
      recordsInserted,
      recordsUpdated,
      recordsSkipped,
      truncated,
      quotaState,
    };
  }

  /** One line per RUN (not per record) summarising unidentifiable records
   * that were dropped — a per-record log would drown the run's real signal
   * on a wholesale schema problem. Called on exactly one of the two exits. */
  private warnSkippedOnce(snapshotId: string, recordsSkipped: number): void {
    if (recordsSkipped === 0) return;
    logger.warn(
      'LinkedIn DMA pull skipped connections with no usable identity (no profile URL, no name, no connected-on date) — they were NOT persisted',
      { snapshot_id: snapshotId, records_skipped: recordsSkipped }
    );
  }

  private failStaleInProgressRuns(): void {
    for (const stale of this.deps.snapshotRepo.getInProgress()) {
      this.deps.snapshotRepo.markFailed(stale.id);
      logger.warn(
        'LinkedIn DMA: found a stale in_progress snapshot at pull start — marking failed and restarting fresh',
        { snapshot_id: stale.id }
      );
    }
  }

  /** Upsert one connection as a `linkedin_api` source record. Returns
   * whether this was a brand-new row (AC5 idempotency), plus the Story 59.3
   * prev/next observation entries (`prevEntry` is `null` for a brand-new
   * connection — nothing to diff against). */
  private async ingestOne(
    connection: RawDmaConnection,
    snapshotId: string
  ): Promise<{
    inserted: boolean;
    prevEntry: PrevConnectionEntry | null;
    nextEntry: NextConnectionEntry;
  }> {
    const remoteId = deriveRemoteId(connection);
    const existing = this.deps.sourceRecordRepo.getByConnectorRemoteId(
      DMA_SOURCE_CONNECTOR,
      remoteId
    );
    const entityId = existing
      ? existing.entityId
      : await this.resolveEntityId(connection);

    const observedAt = Date.now();
    this.deps.sourceRecordRepo.upsert(
      {
        entityId,
        connector: DMA_SOURCE_CONNECTOR,
        source: DMA_SOURCE_CONNECTOR,
        remoteId,
        // Store the FULL raw record (not just the recognized keys) — 59.3
        // needs whatever LinkedIn actually returned, including fields this
        // story doesn't recognize yet.
        payload: connection,
        provenance: {
          source: 'linkedin_dma',
          snapshot_id: snapshotId,
          // The snapshot IS the run in this design (Task 2.3) — a separate
          // pull_run_id would only add indirection with no second run per
          // snapshot to disambiguate.
          pull_run_id: snapshotId,
          observed_at: observedAt,
        },
        observedAt,
      },
      DMA_SOURCE_CONNECTOR
    );

    return {
      inserted: existing === null,
      // Story 59.3: `existing` was read BEFORE the upsert above overwrote
      // the row — this is the ONLY place the connection's prior payload can
      // ever be read (see this file's module doc, "Story 59.3 addendum").
      prevEntry: existing
        ? {
            remoteId,
            entityId: existing.entityId,
            payload: existing.payload,
            prevSnapshotId: extractSnapshotId(existing.provenance),
          }
        : null,
      nextEntry: { remoteId, entityId, payload: connection },
    };
  }

  /**
   * Story 59.3: build prev/next `DmaConnectionView` maps and diff them.
   *
   * "prev" for a connection is its payload as last observed by a PRIOR
   * snapshot that is ITSELF `complete` (AC1) — resolved via each prev
   * entry's `prevSnapshotId`. A prev entry whose snapshot is missing or not
   * `complete` (e.g. it was last touched by a since-failed run) is EXCLUDED
   * from the diff entirely — never treated as absent-and-therefore-new. An
   * empty resulting prev set means no trustworthy prior observation exists
   * at all -> baseline only, no diff (AC6).
   *
   * No wall-clock comparisons: ordering/identity comes only from snapshot
   * ids + `pulled_at` (NFR-AR3) — never a comparison against "now".
   */
  private async runJobChangeDiff(
    snapshot: LinkedInDmaSnapshot,
    prevEntries: PrevConnectionEntry[],
    nextEntries: NextConnectionEntry[]
  ): Promise<void> {
    if (!this.deps.jobChangeEmitter) return;

    const snapshotCache = new Map<string, LinkedInDmaSnapshot | null>();
    const resolveSnapshot = (id: string): LinkedInDmaSnapshot | null => {
      if (!snapshotCache.has(id)) {
        snapshotCache.set(id, this.deps.snapshotRepo.getById(id));
      }
      return snapshotCache.get(id) ?? null;
    };

    const prevMap = new Map<string, DmaConnectionView>();
    for (const entry of prevEntries) {
      if (!entry.prevSnapshotId) continue;
      const prevSnapshot = resolveSnapshot(entry.prevSnapshotId);
      if (prevSnapshot?.status !== 'complete') continue;
      prevMap.set(entry.remoteId, {
        remoteId: entry.remoteId,
        entityId: entry.entityId,
        company: readConnectionField(
          entry.payload,
          DMA_CONNECTIONS_FIELD_KEYS.company
        ),
        position: readConnectionField(
          entry.payload,
          DMA_CONNECTIONS_FIELD_KEYS.position
        ),
        snapshotDate: new Date(prevSnapshot.pulledAt).toISOString(),
      });
    }

    if (prevMap.size === 0) return; // AC6: no trustworthy prior observation.

    const nextSnapshotDate = new Date(snapshot.pulledAt).toISOString();
    const nextMap = new Map<string, DmaConnectionView>();
    for (const entry of nextEntries) {
      nextMap.set(entry.remoteId, {
        remoteId: entry.remoteId,
        entityId: entry.entityId,
        company: readConnectionField(
          entry.payload,
          DMA_CONNECTIONS_FIELD_KEYS.company
        ),
        position: readConnectionField(
          entry.payload,
          DMA_CONNECTIONS_FIELD_KEYS.position
        ),
        snapshotDate: nextSnapshotDate,
      });
    }

    const changes = diffSnapshots(prevMap, nextMap);
    if (changes.length === 0) return;

    await this.deps.jobChangeEmitter.emit(changes);
  }

  /**
   * Resolve the entity a connection belongs to. Deliberately NOT the full
   * Fellegi-Sunter/`UnifiedDedupMatcher` pipeline — see module doc. Never
   * scans `linkedin_api`'s own records (AC4: same-source auto-join is
   * forbidden) — only matches against other connectors/entities via
   * `searchService`.
   */
  private async resolveEntityId(connection: RawDmaConnection): Promise<string> {
    const byUrl = await this.resolveEntityIdByLinkedInUrl(connection);
    if (byUrl) return byUrl;

    const first = connection[DMA_CONNECTIONS_FIELD_KEYS.firstName]?.trim();
    const last = connection[DMA_CONNECTIONS_FIELD_KEYS.lastName]?.trim();

    const byName = await this.resolveEntityIdByExactName(first, last);
    if (byName) return byName;

    return this.createContactEntity(first, last);
  }

  /** Natural-key match #1 (strongest): the LinkedIn profile URL's dedupe
   * key against OTHER connectors' entities. `null` on any miss. */
  private async resolveEntityIdByLinkedInUrl(
    connection: RawDmaConnection
  ): Promise<string | null> {
    const profileUrl = connection[DMA_CONNECTIONS_FIELD_KEYS.profileUrl];
    if (!profileUrl) return null;

    const canonical = normalizeLinkedInUrlOrNull(profileUrl);
    const key = canonical ? generateDedupeKey(canonical) : '';
    if (!key) return null;

    const result = await this.deps.searchService.findByProperty(
      'Contact',
      'dedupe_keys.linkedin_url_key',
      key
    );
    if (result.success && result.data && result.data.length > 0) {
      return result.data[0].id;
    }
    return null;
  }

  /** Natural-key match #2: an UNAMBIGUOUS exact-name match. Ambiguous name
   * match (more than one candidate) is never trusted — same rule as Apple's
   * `findExistingEntityByNaturalKey`. `null` on any miss/ambiguity. */
  private async resolveEntityIdByExactName(
    first: string | undefined,
    last: string | undefined
  ): Promise<string | null> {
    if (!first || !last) return null;

    const nameResult = await this.deps.searchService.searchByExactName(
      first,
      last,
      'Contact'
    );
    if (nameResult.success && nameResult.data?.length === 1) {
      return nameResult.data[0].id;
    }
    return null;
  }

  private async createContactEntity(
    first: string | undefined,
    last: string | undefined
  ): Promise<string> {
    const created = await this.deps.entityService.createEntity('Contact', {
      first_name: first,
      last_name: last,
      source: 'linkedin_dma',
    });
    if (!created.success || !created.data) {
      throw new Error(
        `LinkedIn DMA ingest: failed to provision an entity for connection '${first ?? ''} ${last ?? ''}': ${created.error ?? 'unknown error'}`
      );
    }
    return created.data.id;
  }
}

export type { LinkedInDmaSnapshot };
