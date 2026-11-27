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
 *     guarantees every contact is discoverable as a candidate. The same
 *     pass re-keys rows whose email/phone key is null although the
 *     properties carry one (create-tap rows written before the plural
 *     `emails[]`/`phones[]` shape was read).
 *  2. **Sweep** — for each contact A (ascending id), fetch blocking
 *     candidates, keep only candidates B with `B.id > A.id` (each unordered
 *     pair is scored exactly once regardless of batch boundaries), score
 *     the pair, and either skip (keep-separate), auto-merge (safe band),
 *     or queue for review. DW-300: A and B are blocked and scored on their
 *     STORED state (Email/Phone entities, properties, live source records —
 *     `BlockingKeyService.loadStoredFields`), like the targeted check, read
 *     with batched lookups: once per page for the page's contacts and once
 *     per contact for its candidates, never once per pair.
 *
 * **Targeted mode** (DW-282, `entityIds`): the automatic per-contact check
 * after a create (and after an Apple engine run) sweeps only the given
 * contacts. Their keys are first recomputed from stored state
 * (`BlockingKeyService.recomputeForEntity`), and every candidate except the
 * contact itself is considered whatever the id order (the full sweep's
 * `B.id > A.id` rule would drop the pair with an older, higher-id contact).
 * Stored-state scoring, same-source / keep-separate rules, the fan-out cap
 * and the queue idempotency are the full sweep's. The backfill phase is
 * skipped.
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
import type { ContactDuplicateCheckResult } from '../../../../types/services/duplicates.types';
import { logger } from '../../../../utils/logger';
import type { DuplicateGroupRepository } from '../../../../repositories/DuplicateGroupRepository';
import type { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import type { EntityMergeService } from '../EntityMergeService';
import type {
  UnifiedDedupMatcher,
  UnifiedMatchResult,
} from './scoring/UnifiedDedupMatcher';
import type { FsComparisonRecord } from './scoring/FellegiSunterMatcher';
import type { BlockingKeyService } from './blocking/BlockingKeyService';
import { rekeyContacts } from './blocking/rekeyContacts';
import {
  extractContactFields,
  extractSharedEmail,
  extractSharedPhone,
  parseContactProperties,
  HAS_BLOCKABLE_EMAIL_SQL,
  HAS_BLOCKABLE_PHONE_SQL,
  type BlockingKeyComputeInput,
} from './blocking/contactKeyFields';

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
   * was constructed with. DW-348: only live records count (a record a sync
   * engine tombstoned — a deleted Apple card — is ignored).
   */
  sourceRecordRepo?: Pick<ContactSourceRecordRepository, 'getLiveByEntity'>;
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
  /**
   * DW-282 targeted mode: sweep only these contacts (keys recomputed first,
   * candidates considered whatever the id order, backfill skipped). Omit
   * for the full corpus sweep.
   */
  entityIds?: readonly string[];
}

/** One shape for the sweep and the targeted check it backs (DW-282). */
export type HistoricalDedupSweepResult = ContactDuplicateCheckResult;

interface ContactRow {
  id: string;
  properties: string | null;
  embedding?: Buffer | null;
}

/** Per-run state threaded through the sweep of each contact. */
interface SweepRun {
  autoMerge: boolean;
  maxCandidates: number;
  /** Entities soft-deleted by an auto-merge earlier in this run. */
  removed: Set<string>;
  result: HistoricalDedupSweepResult;
  /** DW-282: targeted mode — any id order. */
  targeted: boolean;
  /**
   * DW-300: stored-state fields already read in this page, by contact id.
   * Filled in batches; an auto-merge drops both sides so the survivor is
   * re-read with what it gained.
   */
  fields: Map<string, BlockingKeyComputeInput>;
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

/**
 * DW-347: the email/phone this side scores — its own raw spelling of the
 * value the pair shares, when there is one.
 */
interface SharedIdentity {
  email: string | undefined;
  phone: string | undefined;
}

function toFsRecord(
  row: ContactRow,
  fields: BlockingKeyComputeInput,
  shared: SharedIdentity
): FsComparisonRecord {
  return {
    entityId: row.id,
    email: shared.email ?? fields.email ?? null,
    phone: shared.phone ?? fields.phone ?? null,
    firstName: fields.first_name ?? null,
    lastName: fields.last_name ?? null,
    company: fields.company ?? null,
    linkedinUrl: fields.linkedin_url ?? null,
    embedding: bufferToFloat32(row.embedding),
  };
}

/**
 * Contacts the blocking-key backfill (re)keys, in id order:
 *  - no `contact_blocking_keys` row at all (contacts that predate Story 52.3);
 *  - a row with a null `email_norm` / `phone_e164` although the entity's
 *    properties carry a usable email / phone. The create tap used to read
 *    only the singular `email` / `phone`, so contacts created with the plural
 *    `emails[]` / `phones[]` shape (sync, manual form, LinkedIn) got null
 *    keys there.
 *  - DW-340: a row holding an email/phone key but no child rows in
 *    `contact_blocking_key_values` (keyed before the child table existed),
 *    so a sweep that runs before the startup re-key seals still keys every
 *    address. A recompute always writes the precedence value as a child
 *    row, so a repaired row is not re-selected.
 * The second branch only matches rows that WILL get a non-null key (the SQL
 * mirrors `extractContactFields`), so a repaired row — or a contact that has
 * no email/phone — is never re-selected on a later run.
 */
const BACKFILL_BATCH_SQL = `
  SELECT e.id, e.properties FROM entities e
  LEFT JOIN contact_blocking_keys cbk ON cbk.entity_id = e.id
  WHERE e.type = 'Contact' AND e.is_current = 1 AND e.id > ?
    AND (
      cbk.entity_id IS NULL
      OR (cbk.email_norm IS NULL AND ${HAS_BLOCKABLE_EMAIL_SQL})
      OR (cbk.phone_e164 IS NULL AND ${HAS_BLOCKABLE_PHONE_SQL})
      OR ((cbk.email_norm IS NOT NULL OR cbk.phone_e164 IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM contact_blocking_key_values v
                           WHERE v.entity_id = e.id))
    )
  ORDER BY e.id ASC LIMIT ?`;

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
    // Entities soft-deleted by an auto-merge earlier in THIS run — the
    // outer `is_current = 1` fetch already excludes them from later pages,
    // but a candidate id can still surface via a stale blocking-key row, so
    // both the outer loop and the candidate loop consult this set too.
    const removed = new Set<string>();
    const run: SweepRun = {
      autoMerge,
      maxCandidates,
      removed,
      result,
      targeted: options.entityIds !== undefined,
      fields: new Map(),
    };

    if (options.entityIds) {
      await this.sweepTargeted(options.entityIds, run, signal);
      return result;
    }

    await this.backfillBlockingKeys(batchSize, signal);
    if (signal?.aborted) {
      result.cancelled = true;
      return result;
    }

    let afterId = '';
    for (;;) {
      if (signal?.aborted) {
        result.cancelled = true;
        break;
      }
      const batch = await this.fetchContactBatch(afterId, batchSize);
      if (batch.length === 0) break;
      afterId = batch.at(-1)!.id;
      run.fields.clear();
      this.preloadFields(
        batch.map((row) => row.id),
        run
      );

      for (const row of batch) {
        result.scanned++;
        if (removed.has(row.id)) continue;
        await this.sweepContact(row, run);
      }
    }

    return result;
  }

  /**
   * DW-282 targeted mode: refresh each contact's keys from its stored state,
   * then sweep it against the whole base. Per-contact isolation: one failing
   * contact never stops the others.
   */
  private async sweepTargeted(
    entityIds: readonly string[],
    run: SweepRun,
    signal?: AbortSignal
  ): Promise<void> {
    for (const id of new Set(entityIds)) {
      if (signal?.aborted) {
        run.result.cancelled = true;
        return;
      }
      run.result.scanned++;
      if (run.removed.has(id)) continue;
      try {
        this.deps.blockingKeyService.recomputeForEntity(id);
        const row = await this.getContactRow(id);
        if (!row) continue; // missing or soft-deleted since it was created
        await this.sweepContact(row, run);
      } catch (error) {
        logger.error('HistoricalDedupSweep: targeted check failed for entity', {
          entityId: id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * Story 52.3's `contact_blocking_keys` is empty for every contact that
   * predates it — without a row there, `getCandidates` can never surface
   * that contact as a candidate. Also repairs rows whose email/phone key is
   * null although the properties carry one (see `BACKFILL_BATCH_SQL`).
   * Idempotent (skips entities whose row is already complete) and
   * keyset-paginated so it's safe to interrupt/resume.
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
      }>(BACKFILL_BATCH_SQL, [afterId, batchSize]);
      if (rows.length === 0) return;

      this.backfillPage(rows.map((row) => row.id));
      afterId = rows.at(-1)!.id;
    }
  }

  /**
   * DW-345: re-key one backfill page through `rekeyContacts` — one batched
   * stored-state read and one transaction, retried contact by contact if the
   * batch throws (a no-longer-current id then has its key rows removed, as in
   * the batch). DW-282: keys come from stored state (Email/Phone entities,
   * properties, live source records — DW-298 precedence), never a
   * properties-only rewrite. Skip-and-continue: never throws; a failed id
   * still matches BACKFILL_BATCH_SQL, so it is retried next run.
   */
  private backfillPage(ids: readonly string[]): void {
    const failedIds: string[] = [];
    rekeyContacts(
      this.deps.blockingKeyService,
      ids,
      'HistoricalDedupSweep backfill',
      failedIds
    );
    if (failedIds.length > 0) {
      logger.error('HistoricalDedupSweep: blocking-key backfill failed', {
        failedIds,
      });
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

  private async sweepContact(a: ContactRow, run: SweepRun): Promise<void> {
    const { maxCandidates, removed, result } = run;
    const fields = this.fieldsOf(a, run);
    const candidateIds = this.deps.blockingKeyService.getCandidates(
      a.id,
      fields
    );

    // Full sweep: each unordered pair is scored exactly once — only when the
    // candidate's id sorts after A's (A is always visited first in
    // ascending-id order, so the reverse pairing was already handled — or
    // will be — from the candidate's own perspective as "A").
    // Targeted mode (DW-282): only A is visited, so every candidate counts
    // whatever its id; the queue write stays idempotent either way.
    const eligible = candidateIds.filter(
      (candidateId) =>
        candidateId !== a.id &&
        (run.targeted || candidateId > a.id) &&
        !removed.has(candidateId)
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

    this.preloadFields(toProcess, run);
    for (const candidateId of toProcess) {
      if (removed.has(candidateId)) continue;
      await this.processPair(a, candidateId, run);
    }
  }

  /** DW-300: one batched stored-state read for the ids not cached yet. */
  private preloadFields(ids: readonly string[], run: SweepRun): void {
    const missing = ids.filter((id) => !run.fields.has(id));
    if (missing.length === 0) return;
    for (const [
      id,
      fields,
    ] of this.deps.blockingKeyService.loadStoredFieldsBatch(missing)) {
      run.fields.set(id, fields);
    }
  }

  /**
   * The fields a contact is blocked and scored on: its stored state —
   * Email/Phone entities, properties and live source records (DW-282,
   * DW-300) — from the page cache, else read on its own; the bare
   * properties only when the contact is no longer a current Contact.
   */
  private fieldsOf(row: ContactRow, run: SweepRun): BlockingKeyComputeInput {
    const cached = run.fields.get(row.id);
    if (cached) return cached;
    const stored = this.deps.blockingKeyService.loadStoredFields(row.id);
    if (stored) {
      run.fields.set(row.id, stored);
      return stored;
    }
    return extractContactFields(parseContactProperties(row.properties));
  }

  /** One bad pair must never abort the sweep — errors are caught here. */
  private async processPair(
    a: ContactRow,
    bId: string,
    run: SweepRun
  ): Promise<void> {
    const { autoMerge, removed, result } = run;
    try {
      const b = await this.getContactRow(bId);
      if (!b) return; // soft-deleted or missing since blocking key was written

      const scored = this.scorePair(a, b, run);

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
          // The survivor's stored state changed: re-read it if A goes on.
          run.fields.delete(a.id);
          run.fields.delete(b.id);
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

  private scorePair(
    a: ContactRow,
    b: ContactRow,
    run: SweepRun
  ): UnifiedMatchResult {
    // Pass ids only. A single most-recent connector as `aSource`/`bSource`
    // would short-circuit UnifiedDedupMatcher.resolveSameSource into a
    // string compare and skip the connector-set intersection.
    const fieldsA = this.fieldsOf(a, run);
    const fieldsB = this.fieldsOf(b, run);
    // DW-347: every email/phone is a candidate key, so a pair can be found
    // through a non-precedence address (A's work address is B's only one).
    // Score the address the two share — each side with its own spelling of
    // it, so the matcher still compares the real strings — not each side's
    // precedence value; with none shared, each keeps its precedence value.
    // The cached fields are not touched (they also drive blocking).
    const email = extractSharedEmail(fieldsA, fieldsB);
    const phone = extractSharedPhone(fieldsA, fieldsB);
    return this.deps.matcher.scorePair(
      toFsRecord(a, fieldsA, { email: email?.a, phone: phone?.a }),
      toFsRecord(b, fieldsB, { email: email?.b, phone: phone?.b }),
      { aId: a.id, bId: b.id }
    );
  }

  /** DW-348: a tombstoned record does not count as a source. */
  private hasSourceRecord(entityId: string): boolean {
    return (
      (this.deps.sourceRecordRepo?.getLiveByEntity(entityId).length ?? 0) > 0
    );
  }

  /**
   * AC3: two contacts that share any connector are same-source, even when
   * their most-recent rows differ. Used as a sweep-level auto-merge guard
   * so this does not depend on the matcher also being wired with the repo.
   * DW-348: live records only.
   */
  private entitiesShareAConnector(aId: string, bId: string): boolean {
    const repo = this.deps.sourceRecordRepo;
    if (!repo) return false;
    const connectorsA = new Set(
      repo.getLiveByEntity(aId).map((record) => record.connector)
    );
    if (connectorsA.size === 0) return false;
    return repo
      .getLiveByEntity(bId)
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
