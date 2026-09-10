// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncConflictRepository -- persistence for the `sync_conflicts` table
 * (Story 53.2, FR-AR20). Durable storage for a both-changed-with-divergent-
 * content outcome the shared sync engine (Story 53.1) surfaces but does not
 * itself persist.
 *
 * Conventions mirror `SyncStatusRepository.ts` and
 * `apple-contacts/repositories/AppleSyncStateRepository.ts`: Zod-validated
 * inputs, synchronous `this.db.prepare(sql).get/all/run`, `logger.error` on
 * catch, snake_case columns, camelCase methods.
 *
 * @module repositories/SyncConflictRepository
 */

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import type {
  ConflictOutcome,
  RawRecord,
} from '../services/kg/sync/SyncConnector.types';

export type SyncConflictStatus = 'open' | 'resolved' | 'superseded';
export type SyncConflictResolution =
  | 'prefer_local'
  | 'prefer_remote'
  | 'review'
  | 'manual';

/** Raw DB row (snake_case, JSON columns still serialized). */
export interface SyncConflictRow {
  id: string;
  source: string;
  ident: string;
  base_payload: string | null;
  local_payload: string;
  remote_payload: string;
  local_version: string | null;
  remote_version: string | null;
  status: SyncConflictStatus;
  resolution: SyncConflictResolution | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Parsed conflict (JSON payload columns deserialized to objects). */
export interface SyncConflict {
  id: string;
  source: string;
  ident: string;
  basePayload: RawRecord | null;
  localPayload: RawRecord;
  remotePayload: RawRecord;
  localVersion: string | null;
  remoteVersion: string | null;
  status: SyncConflictStatus;
  resolution: SyncConflictResolution | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListOpenConflictsFilter {
  source?: string;
}

/**
 * Validates a `ConflictOutcome` before it is persisted. `local`/`remote` are
 * DB NOT NULL -- the engine only reaches the CONFLICT branch when both sides
 * carried a payload (Story 53.1 decision table), so a null here signals a
 * caller bug, not a legitimate state; the schema rejects it rather than
 * silently coercing to `{}`.
 */
const UpsertOpenConflictSchema = z.object({
  source: z.string().min(1),
  ident: z.string().min(1),
  base: z.record(z.string(), z.unknown()).nullable(),
  local: z.record(z.string(), z.unknown()),
  remote: z.record(z.string(), z.unknown()),
  localVersion: z.string().nullable(),
  remoteVersion: z.string().nullable(),
});

const SYNC_CONFLICT_COLUMNS = `
  id, source, ident, base_payload, local_payload, remote_payload,
  local_version, remote_version, status, resolution, resolved_at,
  created_at, updated_at
`;

/**
 * Repository for the `sync_conflicts` table. Implements the storage half of
 * the `ConflictSink` contract (via `RepositoryConflictSink`) plus the query
 * surface the Review Inbox and `ConflictResolutionService` need.
 */
export class SyncConflictRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert or refresh the OPEN conflict for `(source, ident)` (AC2). Uses the
   * partial-unique-index `ON CONFLICT` target so a resolved/superseded row
   * for the same pair never blocks this insert -- only another OPEN row does.
   */
  upsertOpen(outcome: ConflictOutcome): void {
    try {
      const v = UpsertOpenConflictSchema.parse(outcome);
      const sql = `
        INSERT INTO sync_conflicts
          (id, source, ident, base_payload, local_payload, remote_payload,
           local_version, remote_version, status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', CURRENT_TIMESTAMP)
        ON CONFLICT(source, ident) WHERE status = 'open' DO UPDATE SET
          base_payload = excluded.base_payload,
          local_payload = excluded.local_payload,
          remote_payload = excluded.remote_payload,
          local_version = excluded.local_version,
          remote_version = excluded.remote_version,
          updated_at = CURRENT_TIMESTAMP
      `;
      this.db
        .prepare(sql)
        .run(
          randomUUID(),
          v.source,
          v.ident,
          v.base === null ? null : JSON.stringify(v.base),
          JSON.stringify(v.local),
          JSON.stringify(v.remote),
          v.localVersion,
          v.remoteVersion
        );
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error('Invalid sync_conflicts upsert rejected:', {
          errors: error.issues,
          source: outcome.source,
          ident: outcome.ident,
        });
        throw new Error(
          `sync_conflicts validation failed: ${error.issues[0].message}`
        );
      }
      logger.error('Failed to upsert open sync_conflicts row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source: outcome.source,
        ident: outcome.ident,
      });
      throw error;
    }
  }

  /** The open conflict for `(source, ident)`, or undefined when none. */
  getOpen(source: string, ident: string): SyncConflict | undefined {
    try {
      const sql = `
        SELECT ${SYNC_CONFLICT_COLUMNS}
        FROM sync_conflicts
        WHERE source = ? AND ident = ? AND status = 'open'
        LIMIT 1
      `;
      const row = this.db.prepare(sql).get(source, ident) as
        | SyncConflictRow
        | undefined;
      return row ? rowToConflict(row) : undefined;
    } catch (error) {
      logger.error('Failed to load open sync_conflicts row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /** A single conflict by id, regardless of status. */
  getById(id: string): SyncConflict | undefined {
    try {
      const sql = `
        SELECT ${SYNC_CONFLICT_COLUMNS}
        FROM sync_conflicts
        WHERE id = ?
        LIMIT 1
      `;
      const row = this.db.prepare(sql).get(id) as SyncConflictRow | undefined;
      return row ? rowToConflict(row) : undefined;
    } catch (error) {
      logger.error('Failed to load sync_conflicts row by id:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /** Every OPEN conflict (Review Inbox listing), optionally scoped to a source. */
  listOpen(filter?: ListOpenConflictsFilter): SyncConflict[] {
    try {
      const sql = filter?.source
        ? `SELECT ${SYNC_CONFLICT_COLUMNS} FROM sync_conflicts
           WHERE status = 'open' AND source = ?
           ORDER BY created_at ASC`
        : `SELECT ${SYNC_CONFLICT_COLUMNS} FROM sync_conflicts
           WHERE status = 'open'
           ORDER BY created_at ASC`;
      const rows = (
        filter?.source
          ? this.db.prepare(sql).all(filter.source)
          : this.db.prepare(sql).all()
      ) as SyncConflictRow[];
      return rows.map(rowToConflict);
    } catch (error) {
      logger.error('Failed to list open sync_conflicts rows:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Mark a conflict resolved (AC5/AC7). Scoped to `status = 'open'` so a
   * second call against an already-resolved id is a no-op (0 rows affected)
   * rather than re-stamping `resolved_at` -- idempotent resolution (AC7).
   */
  markResolved(id: string, resolution: SyncConflictResolution): void {
    try {
      const sql = `
        UPDATE sync_conflicts
        SET status = 'resolved', resolution = ?, resolved_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'open'
      `;
      this.db.prepare(sql).run(resolution, id);
    } catch (error) {
      logger.error('Failed to mark sync_conflicts row resolved:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /** Mark a conflict superseded by id (sides converged; user never acted). */
  markSuperseded(id: string): void {
    try {
      const sql = `
        UPDATE sync_conflicts
        SET status = 'superseded', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'open'
      `;
      this.db.prepare(sql).run(id);
    } catch (error) {
      logger.error('Failed to mark sync_conflicts row superseded:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Mark the OPEN conflict for `(source, ident)` superseded, if any (AC6).
   * A no-op when no open conflict exists for the pair -- the engine calls
   * this on every converged-after-both-changed REFRESH, whether or not the
   * ident was ever actually conflicted.
   */
  supersedeOpen(source: string, ident: string): void {
    try {
      const sql = `
        UPDATE sync_conflicts
        SET status = 'superseded', updated_at = CURRENT_TIMESTAMP
        WHERE source = ? AND ident = ? AND status = 'open'
      `;
      this.db.prepare(sql).run(source, ident);
    } catch (error) {
      logger.error('Failed to supersede open sync_conflicts row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }
}

/** Parse a stored JSON payload column defensively (see ContactSourceRecordRepository). */
function safeJsonParse(raw: string | null): RawRecord | null {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as RawRecord;
  } catch {
    return null;
  }
}

function rowToConflict(row: SyncConflictRow): SyncConflict {
  return {
    id: row.id,
    source: row.source,
    ident: row.ident,
    basePayload: safeJsonParse(row.base_payload),
    // local/remote are DB NOT NULL; a parse failure still degrades to an
    // empty object rather than throwing out of a read path.
    localPayload: safeJsonParse(row.local_payload) ?? { ident: row.ident },
    remotePayload: safeJsonParse(row.remote_payload) ?? { ident: row.ident },
    localVersion: row.local_version,
    remoteVersion: row.remote_version,
    status: row.status,
    resolution: row.resolution,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
