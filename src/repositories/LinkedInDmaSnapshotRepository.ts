// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotRepository — Story 59.2.
 *
 * The atomic-seal lifecycle store for a `linkedin_dma_snapshots` row: a pull
 * run is inserted `in_progress`, then sealed to `complete` (the LAST write of
 * a successful run — backfill-idempotency-seal pattern, MEMORY.md) or marked
 * `failed`. 59.3 reads only `getLatestComplete()` rows, never an
 * `in_progress`/`failed` one, so an interrupted pull can never smear into
 * what 59.3 diffs against.
 *
 * Mirrors `ContactSourceRecordRepository.ts`'s shape: constructor takes
 * `IDatabaseAccess`, methods use `this.db.prepare(...)` synchronously
 * (better-sqlite3 prepared statements are sync even though the interface's
 * `all`/`get`/`run` convenience methods are async).
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export type LinkedInDmaSnapshotStatus = 'in_progress' | 'complete' | 'failed';

/** Story 59.4 (AC8): audit-continuity trigger reason — `'scheduled'` for a
 * `LinkedInDmaSnapshotScheduler` tick, `'manual'` for every on-demand pull
 * (the default, preserving 59.2's original behavior for existing callers). */
export type LinkedInDmaSnapshotTrigger = 'manual' | 'scheduled';

interface LinkedInDmaSnapshotRow {
  id: string;
  pulled_at: number;
  status: LinkedInDmaSnapshotStatus;
  connection_count: number | null;
  quota_state: string | null;
  created_at: number;
  started_at: number;
  finished_at: number | null;
  connections_seen: number | null;
  records_inserted: number | null;
  records_updated: number | null;
  trigger: LinkedInDmaSnapshotTrigger;
}

export interface LinkedInDmaSnapshot {
  id: string;
  pulledAt: number;
  status: LinkedInDmaSnapshotStatus;
  connectionCount: number | null;
  quotaState: unknown;
  createdAt: number;
  startedAt: number;
  finishedAt: number | null;
  connectionsSeen: number | null;
  recordsInserted: number | null;
  recordsUpdated: number | null;
  trigger: LinkedInDmaSnapshotTrigger;
}

export interface SealCompleteInput {
  connectionCount: number;
  connectionsSeen: number;
  recordsInserted: number;
  recordsUpdated: number;
  quotaState: unknown;
}

/** Parse a stored JSON column defensively — mirrors
 * `ContactSourceRecordRepository`'s `safeJsonParse` (never throws out of a
 * read method on a malformed value). */
function safeJsonParse(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export class LinkedInDmaSnapshotRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert a new `in_progress` run and return it. The FIRST write of a run.
   * Story 59.4 (AC8): `trigger` records whether this run was triggered by an
   * on-demand pull (`'manual'`, the default — every 59.2 caller keeps its
   * prior behavior) or `LinkedInDmaSnapshotScheduler` (`'scheduled'`).
   */
  createInProgress(
    trigger: LinkedInDmaSnapshotTrigger = 'manual'
  ): LinkedInDmaSnapshot {
    const now = Date.now();
    const id = randomUUID();

    this.db
      .prepare(
        `
      INSERT INTO linkedin_dma_snapshots
        (id, pulled_at, status, connection_count, quota_state, created_at, started_at, finished_at, connections_seen, records_inserted, records_updated, "trigger")
      VALUES (?, ?, 'in_progress', NULL, NULL, ?, ?, NULL, NULL, NULL, NULL, ?)
    `
      )
      .run(id, now, now, now, trigger);

    const created = this.getById(id);
    if (!created) {
      // Defensive: the INSERT above should always make this row readable
      // immediately after (same connection, no transaction boundary here).
      throw new Error(
        `LinkedInDmaSnapshotRepository: failed to read back newly created snapshot '${id}'`
      );
    }
    return created;
  }

  /**
   * Seal a run to `complete` — the LAST write of a successful run. The
   * `AND status = 'in_progress'` guard prevents double-sealing an
   * already-terminal row (e.g. a stray concurrent call). Returns `true` when
   * the seal actually applied.
   */
  sealComplete(id: string, input: SealCompleteInput): boolean {
    const finishedAt = Date.now();
    const result = this.db
      .prepare(
        `
      UPDATE linkedin_dma_snapshots
      SET status = 'complete',
          finished_at = ?,
          connection_count = ?,
          connections_seen = ?,
          records_inserted = ?,
          records_updated = ?,
          quota_state = ?
      WHERE id = ? AND status = 'in_progress'
    `
      )
      .run(
        finishedAt,
        input.connectionCount,
        input.connectionsSeen,
        input.recordsInserted,
        input.recordsUpdated,
        JSON.stringify(input.quotaState ?? null),
        id
      );
    return result.changes > 0;
  }

  /**
   * Mark a run `failed`. Same `AND status = 'in_progress'` guard as
   * `sealComplete` — never overwrites an already-terminal row (a prior
   * `complete` snapshot stays untouched; calling this twice on the same run
   * is a safe no-op). Returns `true` when the mark actually applied.
   */
  markFailed(id: string, quotaState?: unknown): boolean {
    const finishedAt = Date.now();
    const result = this.db
      .prepare(
        `
      UPDATE linkedin_dma_snapshots
      SET status = 'failed',
          finished_at = ?,
          quota_state = COALESCE(?, quota_state)
      WHERE id = ? AND status = 'in_progress'
    `
      )
      .run(
        finishedAt,
        quotaState !== undefined ? JSON.stringify(quotaState) : null,
        id
      );
    return result.changes > 0;
  }

  /** The most recent `complete` snapshot, or `null` when none exists. 59.3's
   * only read path — never returns an `in_progress`/`failed` row. */
  getLatestComplete(): LinkedInDmaSnapshot | null {
    const row = this.db
      .prepare(
        `SELECT * FROM linkedin_dma_snapshots WHERE status = 'complete' ORDER BY pulled_at DESC, id DESC LIMIT 1`
      )
      .get() as LinkedInDmaSnapshotRow | undefined;
    return row ? this.toSnapshot(row) : null;
  }

  getById(id: string): LinkedInDmaSnapshot | null {
    const row = this.db
      .prepare(`SELECT * FROM linkedin_dma_snapshots WHERE id = ?`)
      .get(id) as LinkedInDmaSnapshotRow | undefined;
    return row ? this.toSnapshot(row) : null;
  }

  /** Every run still `in_progress` (Task 4.3 restart precedent: a prior run
   * that crashed/was interrupted never reached a terminal status). */
  getInProgress(): LinkedInDmaSnapshot[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM linkedin_dma_snapshots WHERE status = 'in_progress' ORDER BY pulled_at DESC`
      )
      .all() as LinkedInDmaSnapshotRow[];
    return rows.map((row) => this.toSnapshot(row));
  }

  private toSnapshot(row: LinkedInDmaSnapshotRow): LinkedInDmaSnapshot {
    return {
      id: row.id,
      pulledAt: row.pulled_at,
      status: row.status,
      connectionCount: row.connection_count,
      quotaState: safeJsonParse(row.quota_state),
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      connectionsSeen: row.connections_seen,
      recordsInserted: row.records_inserted,
      recordsUpdated: row.records_updated,
      // Defensive default: a pre-59.4 row (or a test fixture without the
      // migration applied) has no `trigger` column value at all.
      trigger: row.trigger ?? 'manual',
    };
  }
}
