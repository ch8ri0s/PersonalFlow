// SPDX-License-Identifier: EUPL-1.2
/**
 * Historical Dedup Sweep (Story 52.7, Phase B)
 *
 * Batched, resumable one-shot sweep that runs the 52.4 `UnifiedDedupMatcher`
 * over the whole `Contact` corpus, queues likely duplicates into
 * `duplicate_groups` (Story 52.2), and auto-merges ONLY the safe band
 * (`band === 'auto' AND !sameSource` AND connector sets are disjoint).
 * Deliberately does NOT reuse
 * `DuplicateScanService.runFullScan` — that path loads all contacts
 * unbounded, writes legacy `duplicate_suggestions` (not `duplicate_groups`),
 * and never auto-merges.
 *
 * Two phases, both id-ordered/keyset-paginated (never OFFSET, which would
 * re-scan on every page as rows are backfilled/soft-deleted mid-run):
 *
 *  1. **Blocking-key backfill** — `contact_blocking_keys` (Story 52.3) is
 *     empty for every contact that predates that story; without a row,
 *     `BlockingKeyService.getCandidates` returns nothing for a pre-52.3
 *     contact used as the *candidate* side of a pair. Backfilling first
 *     guarantees every contact is discoverable as a candidate.
 *  2. **Sweep** — for each contact A (ascending id), fetch blocking
 *     candidates, keep only candidates B with `B.id > A.id` (each unordered
 *     pair is scored exactly once regardless of batch boundaries), score
 *     the pair, and either skip (keep-separate), auto-merge (safe band),
 *     or queue for review.
 *
 * Resumability/idempotency: `findPendingGroupByEntityIds` guards the queue
 * write (a pair already queued is left alone) and `EntityMergeService`
 * soft-deletes the loser of an auto-merge (`is_current = 0`), which drops it
 * out of both the outer contact scan and the candidate side on any future
 * run. A re-run therefore neither double-queues nor double-merges — no
 * separate "sweep completed" flag is required for correctness. A `settings`
 * one-shot completion flag was considered (mirrors the gmail-deep-scan
 * pattern) but skipped: the only generic settings store
 * (`AppSettingsService`) is a full `BaseService` with its own repository
 * dependencies, out of proportion to this class's lean, test-friendly
 * dependency list — idempotent queueing/merging already makes a flag
 * unnecessary for safety. Follow-up if a UI "sweep already ran" affordance
 * is ever needed.
 *
 * @module deduplication/HistoricalDedupSweep
 * @see docs/05-implementation/2026-07-10-corpus-migration-sweep-design.md
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';
import type { DuplicateGroupRepository } from '../../../../repositories/DuplicateGroupRepository';
import type { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import type { EntityMergeService } from '../EntityMergeService';
import type {
  UnifiedDedupMatcher,
  UnifiedMatchResult,
} from './scoring/UnifiedDedupMatcher';
import type { FsComparisonRecord } from './scoring/FellegiSunterMatcher';
import type {
  BlockingKeyService,
  BlockingKeyComputeInput,
} from './blocking/BlockingKeyService';

const DEFAULT_BATCH_SIZE = 500;
/** Matches DeduplicationConfig.thresholds' maxClusterSize (10) — the per-person
 * fan-out cap for the review queue. (Story 52.7 review, Task 3.2) */
const DEFAULT_MAX_CANDIDATES_PER_CONTACT = 10;

export interface HistoricalDedupSweepDeps {
  db: IDatabaseAccess;
  matcher: UnifiedDedupMatcher;
  blockingKeyService: BlockingKeyService;
  duplicateGroupRepo: DuplicateGroupRepository;
  entityMergeService: EntityMergeService;
  /**
   * Optional: when provided, the sweep is source-aware. Auto-merge then
   * requires both sides to have at least one source record AND that those
   * connector sets are disjoint. A single most-recent connector is NOT
   * passed as `aSource`/`bSource` — that short-circuited the matcher's
   * set-intersection and auto-merged two Apple (or Gmail) people after one
   * side got a newer LinkedIn row. When omitted, only `aId`/`bId` are
   * passed and `sameSource` falls back to whatever repo `matcher` itself
   * was constructed with.
   */
  sourceRecordRepo?: ContactSourceRecordRepository;
}

export interface HistoricalDedupSweepOptions {
  batchSize?: number;
  autoMerge?: boolean;
  /**
   * Max candidate pairs processed per contact — bounds fan-out when a common
   * blocking key (e.g. a shared surname metaphone) would otherwise enqueue an
   * unbounded number of low-quality review groups. Defaults to the config's
   * maxClusterSize. (Story 52.7 review, Task 3.2)
   */
  maxCandidatesPerContact?: number;
  /**
   * PERF-02: cooperative cancellation. Checked at every batch boundary (both
   * the blocking-key backfill and the sweep proper), so the in-flight batch
   * always completes and persisted state stays consistent. The sweep is
   * idempotent, so a cancelled run simply resumes on the next invocation.
   */
  signal?: AbortSignal;
}

export interface HistoricalDedupSweepResult {
  scanned: number;
  queued: number;
  autoMerged: number;
  skippedKeepSeparate: number;
  /** Candidates dropped because a contact exceeded maxCandidatesPerContact. */
  truncatedCandidates: number;
  /** PERF-02: true when the run stopped early because `signal` was aborted. */
  cancelled: boolean;
}

interface ContactRow {
  id: string;
  properties: string | null;
  embedding?: Buffer | null;
}

/**
 * Reinterprets a SQLite BLOB-as-Buffer as a Float32Array view over the same
 * underlying bytes. Duplicated from `UnifiedDedupMatcher`'s identical
 * private helper (no shared exported version exists — see that module's
 * doc comment for the same note).
 */
function bufferToFloat32(buf: Buffer | null | undefined): Float32Array | null {
  if (!buf || buf.byteLength % 4 !== 0) return null;
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function parseProperties(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Extracts the flat contact fields blocking/matching need from an entity's
 * `properties` JSON. Mirrors the extraction precedent in
 * `ContactDeduplicationStrategy` (email/phone: prefer a direct string
 * property, else the primary/first entry of an `emails`/`phones` array) and
 * `UnifiedDedupMatcher.toFsRecord` (linkedin: `linkedin_url` then
 * `linkedinUrl`).
 */
function extractContactFields(
  props: Record<string, any>
): BlockingKeyComputeInput {
  return {
    email: extractEmail(props),
    phone: extractPhone(props),
    first_name:
      typeof props.first_name === 'string' ? props.first_name : undefined,
    last_name:
      typeof props.last_name === 'string' ? props.last_name : undefined,
    company: typeof props.company === 'string' ? props.company : undefined,
    linkedin_url: extractLinkedInUrl(props),
  };
}

function extractEmail(props: Record<string, any>): string | undefined {
  if (typeof props.email === 'string') return props.email;
  const emails = Array.isArray(props.emails) ? props.emails : [];
  const primary =
    emails.find((e: any) => e?.is_primary || e?.isPrimary) ?? emails[0];
  return primary?.address ?? primary?.value;
}

function extractPhone(props: Record<string, any>): string | undefined {
  if (typeof props.phone === 'string') return props.phone;
  const phones = Array.isArray(props.phones) ? props.phones : [];
  const primary =
    phones.find((p: any) => p?.is_primary || p?.isPrimary) ?? phones[0];
  return primary?.number ?? primary?.value;
}

function extractLinkedInUrl(props: Record<string, any>): string | undefined {
  const value = props.linkedin_url ?? props.linkedinUrl;
  return typeof value === 'string' ? value : undefined;
}

export class HistoricalDedupSweep {
  constructor(private readonly deps: HistoricalDedupSweepDeps) {}

  async run(
    options: HistoricalDedupSweepOptions = {}
  ): Promise<HistoricalDedupSweepResult> {
    const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    const autoMerge = options.autoMerge !== false;
    const maxCandidates =
      options.maxCandidatesPerContact ?? DEFAULT_MAX_CANDIDATES_PER_CONTACT;
    const signal = options.signal;

    const result: HistoricalDedupSweepResult = {
      scanned: 0,
      queued: 0,
      autoMerged: 0,
      skippedKeepSeparate: 0,
      truncatedCandidates: 0,
      cancelled: false,
    };

    await this.backfillBlockingKeys(batchSize, signal);
    if (signal?.aborted) {
      result.cancelled = true;
      return result;
    }
    // Entities soft-deleted by an auto-merge earlier in THIS run — the
    // outer `is_current = 1` fetch already excludes them from later pages,
    // but a candidate id can still surface via a stale blocking-key row, so
    // both the outer loop and the candidate loop consult this set too.
    const removed = new Set<string>();

    let afterId = '';
    for (;;) {
      if (signal?.aborted) {
        result.cancelled = true;
        break;
      }
      const batch = await this.fetchContactBatch(afterId, batchSize);
      if (batch.length === 0) break;
      afterId = batch.at(-1)!.id;

      for (const row of batch) {
        result.scanned++;
        if (removed.has(row.id)) continue;
        await this.sweepContact(row, autoMerge, maxCandidates, removed, result);
      }
    }

    return result;
  }

  /**
   * Story 52.3's `contact_blocking_keys` is empty for every contact that
   * predates it — without a row there, `getCandidates` can never surface
   * that contact as a candidate. Idempotent (skips entities that already
   * have a row) and keyset-paginated so it's safe to interrupt/resume.
   */
  private async backfillBlockingKeys(
    batchSize: number,
    signal?: AbortSignal
  ): Promise<void> {
    let afterId = '';
    for (;;) {
      if (signal?.aborted) return;
      const rows = await this.deps.db.all<{
        id: string;
        properties: string | null;
      }>(
        `SELECT id, properties FROM entities
         WHERE type = 'Contact' AND is_current = 1 AND id > ?
           AND NOT EXISTS (
             SELECT 1 FROM contact_blocking_keys cbk WHERE cbk.entity_id = entities.id
           )
         ORDER BY id ASC LIMIT ?`,
        [afterId, batchSize]
      );
      if (rows.length === 0) return;

      for (const row of rows) {
        // Per-row isolation: one malformed/racing row (e.g. a concurrent
        // blocking-key write for the same entity) must never abort the whole
        // sweep. The NOT EXISTS guard means a skipped row is retried next run.
        // (Story 52.7 review)
        try {
          const fields = extractContactFields(parseProperties(row.properties));
          this.deps.blockingKeyService.upsertForEntity(row.id, fields);
        } catch (error) {
          logger.error(
            'HistoricalDedupSweep: blocking-key backfill failed for entity',
            {
              entityId: row.id,
              error: error instanceof Error ? error.message : String(error),
            }
          );
        }
      }
      afterId = rows.at(-1)!.id;
    }
  }

  private async fetchContactBatch(
    afterId: string,
    batchSize: number
  ): Promise<ContactRow[]> {
    return this.deps.db.all<ContactRow>(
      `SELECT id, properties, embedding FROM entities
       WHERE type = 'Contact' AND is_current = 1 AND id > ?
       ORDER BY id ASC LIMIT ?`,
      [afterId, batchSize]
    );
  }

  private async getContactRow(id: string): Promise<ContactRow | null> {
    const row = await this.deps.db.get(
      `SELECT id, properties, embedding FROM entities
       WHERE id = ? AND type = 'Contact' AND is_current = 1`,
      [id]
    );
    return (row as ContactRow | undefined) ?? null;
  }

  private async sweepContact(
    a: ContactRow,
    autoMerge: boolean,
    maxCandidates: number,
    removed: Set<string>,
    result: HistoricalDedupSweepResult
  ): Promise<void> {
    const fields = extractContactFields(parseProperties(a.properties));
    const candidateIds = this.deps.blockingKeyService.getCandidates(
      a.id,
      fields
    );

    // Each unordered pair is scored exactly once: only when the candidate's id
    // sorts after A's (A is always visited first in ascending-id order, so the
    // reverse pairing was already handled — or will be — from the candidate's
    // own perspective as "A").
    const eligible = candidateIds.filter(
      (candidateId) => candidateId > a.id && !removed.has(candidateId)
    );

    // Cap fan-out per contact (Task 3.2). A common blocking key must not
    // enqueue an unbounded number of low-quality groups. Record the drop
    // rather than truncating silently.
    let toProcess = eligible;
    if (eligible.length > maxCandidates) {
      result.truncatedCandidates += eligible.length - maxCandidates;
      logger.warn('HistoricalDedupSweep: candidate fan-out capped', {
        entityId: a.id,
        candidates: eligible.length,
        cap: maxCandidates,
      });
      toProcess = eligible.slice(0, maxCandidates);
    }

    for (const candidateId of toProcess) {
      if (removed.has(candidateId)) continue;
      await this.processPair(a, candidateId, autoMerge, removed, result);
    }
  }

  /** One bad pair must never abort the sweep — errors are caught here. */
  private async processPair(
    a: ContactRow,
    bId: string,
    autoMerge: boolean,
    removed: Set<string>,
    result: HistoricalDedupSweepResult
  ): Promise<void> {
    try {
      const b = await this.getContactRow(bId);
      if (!b) return; // soft-deleted or missing since blocking key was written

      const scored = this.scorePair(a, b);

      if (scored.keepSeparate) {
        result.skippedKeepSeparate++;
        return;
      }

      // Fail safe on same-source: when this sweep is source-aware (a
      // sourceRecordRepo is injected), `!scored.sameSource` is also true when
      // the source simply can't be determined — e.g. the sweep ran before the
      // source-record backfill. Auto-merging then would defeat AC3's
      // "same-source never auto-joins" rule, so require BOTH sides to have a
      // resolvable source before auto-merging; otherwise queue for review.
      // Sharing ANY connector (not just the most-recent one) also blocks
      // auto-merge: two Apple cards stay distinct even if one side later
      // got a newer LinkedIn/Gmail row. When no sourceRecordRepo is
      // injected, defer entirely to the matcher's own same-source
      // resolution. (Story 52.7 review)
      const sourceAware = this.deps.sourceRecordRepo !== undefined;
      const sourceSafetyOk =
        !sourceAware ||
        (this.hasSourceRecord(a.id) && this.hasSourceRecord(b.id));
      const sharesConnector =
        sourceAware && this.entitiesShareAConnector(a.id, b.id);

      if (
        autoMerge &&
        scored.band === 'auto' &&
        !scored.sameSource &&
        sourceSafetyOk &&
        !sharesConnector
      ) {
        const merged = await this.attemptAutoMerge(a.id, b.id);
        if (merged) {
          removed.add(b.id);
          result.autoMerged++;
          return;
        }
        // Merge failed (validation error, etc.) — fall through and queue
        // the pair for review instead of silently losing the signal.
      }

      if (scored.band !== 'no_match') {
        await this.enqueueForReview(a.id, b.id, scored, result);
      }
    } catch (error) {
      logger.error('HistoricalDedupSweep: pair processing failed', {
        aId: a.id,
        bId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private scorePair(a: ContactRow, b: ContactRow): UnifiedMatchResult {
    // Pass ids only. A single most-recent connector as `aSource`/`bSource`
    // would short-circuit UnifiedDedupMatcher.resolveSameSource into a
    // string compare and skip the connector-set intersection.
    return this.deps.matcher.scorePair(this.toFsRecord(a), this.toFsRecord(b), {
      aId: a.id,
      bId: b.id,
    });
  }

  private toFsRecord(row: ContactRow): FsComparisonRecord {
    const fields = extractContactFields(parseProperties(row.properties));
    return {
      entityId: row.id,
      email: fields.email ?? null,
      phone: fields.phone ?? null,
      firstName: fields.first_name ?? null,
      lastName: fields.last_name ?? null,
      company: fields.company ?? null,
      linkedinUrl: fields.linkedin_url ?? null,
      embedding: bufferToFloat32(row.embedding),
    };
  }

  private hasSourceRecord(entityId: string): boolean {
    return (this.deps.sourceRecordRepo?.getByEntity(entityId).length ?? 0) > 0;
  }

  /**
   * AC3: two contacts that share any connector are same-source, even when
   * their most-recent rows differ. Used as a sweep-level auto-merge guard
   * so this does not depend on the matcher also being wired with the repo.
   */
  private entitiesShareAConnector(aId: string, bId: string): boolean {
    const repo = this.deps.sourceRecordRepo;
    if (!repo) return false;
    const connectorsA = new Set(
      repo.getByEntity(aId).map((record) => record.connector)
    );
    if (connectorsA.size === 0) return false;
    return repo
      .getByEntity(bId)
      .some((record) => connectorsA.has(record.connector));
  }

  private async attemptAutoMerge(
    primaryId: string,
    duplicateId: string
  ): Promise<boolean> {
    try {
      // Fills-only (`properties`), not `confidence`. Entities default to
      // confidence=1.0, so a strict `>` comparison never copies
      // duplicate-only scalars (linkedin_url, title, company, …) before
      // the duplicate is soft-deleted. `properties` keeps the survivor's
      // populated fields and fills holes from the duplicate.
      const mergeResult = await this.deps.entityMergeService.mergeEntities({
        primary_entity_id: primaryId,
        duplicate_entity_ids: [duplicateId],
        merge_strategy: 'properties',
      });
      return mergeResult.success;
    } catch (error) {
      logger.error(
        'HistoricalDedupSweep: auto-merge failed, falling back to review queue',
        {
          primaryId,
          duplicateId,
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return false;
    }
  }

  private async enqueueForReview(
    aId: string,
    bId: string,
    scored: UnifiedMatchResult,
    result: HistoricalDedupSweepResult
  ): Promise<void> {
    const existing =
      await this.deps.duplicateGroupRepo.findPendingGroupByEntityIds(
        [aId, bId],
        'Contact'
      );
    if (existing) return; // already queued — idempotent re-run

    const group = await this.deps.duplicateGroupRepo.create({
      id: randomUUID(),
      entity_type: 'Contact',
      confidence_score: scored.overall,
      detection_method: 'fuzzy',
      status: 'pending',
    });
    await this.deps.duplicateGroupRepo.addMember(
      group.id,
      aId,
      scored.fieldScores,
      true
    );
    await this.deps.duplicateGroupRepo.addMember(
      group.id,
      bId,
      scored.fieldScores,
      false
    );
    result.queued++;
  }
}
