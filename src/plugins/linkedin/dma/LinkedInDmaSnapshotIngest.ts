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
import type {
  DmaBackoffEvent,
  LinkedInDmaSnapshotClient,
  RawDmaConnection,
} from './LinkedInDmaSnapshotClient';

/** Audit shape stored in `linkedin_dma_snapshots.quota_state` (AC2/AC7:
 * "backoff state is logged, not silent" / "quota state / backoff events"). */
export interface DmaQuotaState {
  backoffEvents: number;
  last429At?: string;
}

export interface PullConnectionsResult {
  snapshotId: string;
  status: 'complete' | 'failed';
  connectionsSeen: number;
  recordsInserted: number;
  recordsUpdated: number;
  quotaState: DmaQuotaState;
  error?: string;
}

export interface LinkedInDmaSnapshotIngestDeps {
  client: LinkedInDmaSnapshotClient;
  snapshotRepo: LinkedInDmaSnapshotRepository;
  sourceRecordRepo: ContactSourceRecordRepository;
  entityService: EntityService;
  searchService: SearchService;
}

/**
 * Derive a stable `remote_id` for a connection. CONNECTIONS's exact schema
 * does not confirm a bare per-connection id field (spike doc's "Not
 * confirmed" list covers neither a profile URL nor a stable ID field at
 * all) — this is a design decision made HERE, not one of the two spike
 * TODOs: prefer the normalized LinkedIn profile URL when present (a 1:1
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
  return `hash:${hash || `${first}-${last}-${connectedOn}`}`;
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
  async runPull(accessToken: string): Promise<PullConnectionsResult> {
    this.failStaleInProgressRuns();

    const snapshot = this.deps.snapshotRepo.createInProgress();
    const quotaState: DmaQuotaState = { backoffEvents: 0 };
    let connectionsSeen = 0;
    let recordsInserted = 0;
    let recordsUpdated = 0;

    const onBackoff = (event: DmaBackoffEvent): void => {
      quotaState.backoffEvents += 1;
      quotaState.last429At = new Date().toISOString();
      logger.warn('LinkedIn DMA pull backoff event', {
        snapshot_id: snapshot.id,
        attempt: event.attempt,
        waitMs: event.waitMs,
      });
    };

    try {
      for await (const connection of this.deps.client.pullConnections(
        accessToken,
        { onBackoff }
      )) {
        connectionsSeen++;
        const inserted = await this.ingestOne(connection, snapshot.id);
        if (inserted) recordsInserted++;
        else recordsUpdated++;
      }
    } catch (error) {
      // Never let an exception propagate uncaught out of the top-level pull
      // (AC9 / Task 3 lifecycle) — the IPC handler must get a typed result.
      this.deps.snapshotRepo.markFailed(snapshot.id, quotaState);
      const message =
        error instanceof Error ? error.message : 'LinkedIn DMA pull failed';
      logger.error('LinkedIn DMA connections pull failed mid-run', {
        snapshot_id: snapshot.id,
        connections_seen: connectionsSeen,
        error: message,
      });
      return {
        snapshotId: snapshot.id,
        status: 'failed',
        connectionsSeen,
        recordsInserted,
        recordsUpdated,
        quotaState,
        error: message,
      };
    }

    // Seal is the LAST write of a successful run (backfill-idempotency-seal
    // pattern) — every source record above has already been persisted.
    this.deps.snapshotRepo.sealComplete(snapshot.id, {
      connectionCount: connectionsSeen,
      connectionsSeen,
      recordsInserted,
      recordsUpdated,
      quotaState,
    });

    logger.info('LinkedIn DMA connections pull completed', {
      snapshot_id: snapshot.id,
      connections_seen: connectionsSeen,
      records_inserted: recordsInserted,
      records_updated: recordsUpdated,
    });

    return {
      snapshotId: snapshot.id,
      status: 'complete',
      connectionsSeen,
      recordsInserted,
      recordsUpdated,
      quotaState,
    };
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

  /** Upsert one connection as a `linkedin_api` source record. Returns `true`
   * when this was a brand-new row (insert), `false` when it updated an
   * existing one (AC5 idempotency). */
  private async ingestOne(
    connection: RawDmaConnection,
    snapshotId: string
  ): Promise<boolean> {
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

    return existing === null;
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
