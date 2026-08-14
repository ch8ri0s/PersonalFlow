// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaLifecycleEventRepository — Story 59.4.
 *
 * Append-only audit trail for DMA connector lifecycle transitions (paused,
 * resumed, expiry-warned, expired, revoked) — sibling of
 * `LinkedInDmaSnapshotRepository.ts` (same `IDatabaseAccess` + sync
 * `prepare(...)` shape) but scoped to `linkedin_dma_lifecycle_events`
 * instead of `linkedin_dma_snapshots`. A lifecycle event is not a pull run:
 * no status lifecycle, no seal — just an append + list.
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/** The lifecycle transitions Story 59.4 records (Task 5.2). Kept as a
 * union rather than a free-form string so a typo can't silently create a
 * new, never-queried event name.
 *
 * `region_blocked` (LinkedIn refused a pull with HTTP 403) needs NO
 * migration: `linkedin_dma_lifecycle_events.event` is a plain `TEXT NOT
 * NULL` column with no CHECK constraint (see
 * `src/database/migrations/20260718000000-add-linkedin-dma-snapshot-trigger.ts`),
 * unlike `linkedin_dma_snapshots.status`, which IS constrained. */
export type LinkedInDmaLifecycleEvent =
  | 'paused'
  | 'resumed'
  | 'expiry_warned'
  | 'consent_expired'
  | 'consent_revoked'
  | 'region_blocked';

interface LinkedInDmaLifecycleEventRow {
  id: string;
  event: string;
  detail: string | null;
  created_at: number;
}

export interface LinkedInDmaLifecycleEventRecord {
  id: string;
  event: LinkedInDmaLifecycleEvent;
  detail: string | null;
  createdAt: number;
}

export class LinkedInDmaLifecycleEventRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /** Append one lifecycle transition. Returns the created record. */
  record(
    event: LinkedInDmaLifecycleEvent,
    detail?: string | null
  ): LinkedInDmaLifecycleEventRecord {
    const id = randomUUID();
    const createdAt = Date.now();

    this.db
      .prepare(
        `INSERT INTO linkedin_dma_lifecycle_events (id, event, detail, created_at) VALUES (?, ?, ?, ?)`
      )
      .run(id, event, detail ?? null, createdAt);

    return { id, event, detail: detail ?? null, createdAt };
  }

  /** Most recent events first, optionally capped. */
  list(limit = 100): LinkedInDmaLifecycleEventRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM linkedin_dma_lifecycle_events ORDER BY created_at DESC LIMIT ?`
      )
      .all(limit) as LinkedInDmaLifecycleEventRow[];
    return rows.map((row) => this.toRecord(row));
  }

  private toRecord(
    row: LinkedInDmaLifecycleEventRow
  ): LinkedInDmaLifecycleEventRecord {
    return {
      id: row.id,
      event: row.event as LinkedInDmaLifecycleEvent,
      detail: row.detail,
      createdAt: row.created_at,
    };
  }
}
