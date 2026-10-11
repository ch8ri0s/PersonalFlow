// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncStatusRepository — persistence for the `sync_status` base snapshot
 * (Story 53.1, FR-AR19). Shared, provider-agnostic operational metadata that
 * both the Apple (Epic 53) and Outlook (Epic 54) connectors run on.
 *
 * Conventions mirror `apple-contacts/repositories/AppleSyncStateRepository.ts`:
 * Zod-validated inputs, synchronous `this.db.prepare(sql).get/all/run`,
 * `logger.error` on catch, snake_case columns, camelCase methods.
 *
 * @module repositories/SyncStatusRepository
 */

import { z } from 'zod';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import type {
  SyncStatusRow,
  SyncStatusStore,
} from '../services/kg/sync/SyncConnector.types';

/**
 * Validates an upsert row. snake_case field names — this is a DB-bound shape
 * (project-context: Zod schemas validate DB/IPC structures in snake_case).
 */
const SyncStatusRowSchema = z.object({
  source: z.string().min(1),
  ident: z.string().min(1),
  remote_ref: z.string().nullable(),
  remote_version: z.string().nullable(),
  local_version: z.string().nullable(),
  content_hash_remote: z.string().nullable(),
  content_hash_local: z.string().nullable(),
  tombstoned_at: z.string().nullable(),
});

/**
 * Repository for the `sync_status` table. Implements the minimal
 * `SyncStatusStore` surface the engine consumes; additional read helpers exist
 * for later connector stories.
 */
export class SyncStatusRepository implements SyncStatusStore {
  constructor(private readonly db: IDatabaseAccess) {}

  /** All status rows for a source (base snapshot for a run). */
  getBySource(source: string): SyncStatusRow[] {
    try {
      const sql = `
        SELECT source, ident, remote_ref, remote_version, local_version,
               content_hash_remote, content_hash_local, tombstoned_at
        FROM sync_status
        WHERE source = ?
      `;
      return this.db.prepare(sql).all(source) as SyncStatusRow[];
    } catch (error) {
      logger.error('Failed to load sync_status by source:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
      });
      throw error;
    }
  }

  /** A single status row, or undefined when absent. */
  getOne(source: string, ident: string): SyncStatusRow | undefined {
    try {
      const sql = `
        SELECT source, ident, remote_ref, remote_version, local_version,
               content_hash_remote, content_hash_local, tombstoned_at
        FROM sync_status
        WHERE source = ? AND ident = ?
        LIMIT 1
      `;
      const row = this.db.prepare(sql).get(source, ident) as
        | SyncStatusRow
        | undefined;
      return row ?? undefined;
    } catch (error) {
      logger.error('Failed to load sync_status row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /** Number of status rows for a source (drives the StorageEmpty rail). */
  countBySource(source: string): number {
    try {
      const sql = `SELECT COUNT(*) AS n FROM sync_status WHERE source = ?`;
      const row = this.db.prepare(sql).get(source) as { n: number };
      return row?.n ?? 0;
    } catch (error) {
      logger.error('Failed to count sync_status by source:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
      });
      throw error;
    }
  }

  /**
   * Insert or update a status row keyed on the `(source, ident)` PRIMARY KEY.
   * The PK provides the UNIQUE constraint ON CONFLICT requires.
   */
  upsert(row: SyncStatusRow): void {
    try {
      const v = SyncStatusRowSchema.parse(row);
      const sql = `
        INSERT INTO sync_status
          (source, ident, remote_ref, remote_version, local_version,
           content_hash_remote, content_hash_local, tombstoned_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(source, ident) DO UPDATE SET
          remote_ref = excluded.remote_ref,
          remote_version = excluded.remote_version,
          local_version = excluded.local_version,
          content_hash_remote = excluded.content_hash_remote,
          content_hash_local = excluded.content_hash_local,
          tombstoned_at = excluded.tombstoned_at,
          updated_at = CURRENT_TIMESTAMP
      `;
      this.db
        .prepare(sql)
        .run(
          v.source,
          v.ident,
          v.remote_ref,
          v.remote_version,
          v.local_version,
          v.content_hash_remote,
          v.content_hash_local,
          v.tombstoned_at
        );
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error('Invalid sync_status row rejected:', {
          errors: error.issues,
          source: row.source,
          ident: row.ident,
        });
        throw new Error(
          `sync_status validation failed: ${error.issues[0].message}`
        );
      }
      logger.error('Failed to upsert sync_status row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source: row.source,
        ident: row.ident,
      });
      throw error;
    }
  }

  /**
   * Mark a row tombstoned (deletion recorded and propagated; GC later once
   * both sides are confirmed absent). `tombstoned_at` is a marker only — it is
   * never compared as a wall clock (NFR-AR3).
   */
  tombstone(source: string, ident: string): void {
    try {
      const sql = `
        UPDATE sync_status
        SET tombstoned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE source = ? AND ident = ?
      `;
      this.db.prepare(sql).run(source, ident);
    } catch (error) {
      logger.error('Failed to tombstone sync_status row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /** Hard-delete a status row (GC once both sides are absent). */
  deleteRow(source: string, ident: string): void {
    try {
      const sql = `DELETE FROM sync_status WHERE source = ? AND ident = ?`;
      this.db.prepare(sql).run(source, ident);
    } catch (error) {
      logger.error('Failed to delete sync_status row:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  // --- Poison-item quarantine (Story 53.7 AC5) ------------------------------

  /**
   * Whether the quarantine columns exist on `sync_status`. The migration is
   * additive (`20260719000000-add-sync-status-quarantine`); code and schema
   * do not deploy atomically, and some tests hand-assemble the base
   * `sync_status` DDL. When the columns are absent the quarantine subsystem
   * degrades to a dormant no-op so the shared engine still runs (pre-53.7
   * "hold the cursor and retry" behaviour). Probed once and cached — a
   * `PRAGMA table_info` never throws for a missing column, so this needs no
   * error-wording matching.
   */
  private quarantineReady: boolean | null = null;
  private hasQuarantineColumns(): boolean {
    if (this.quarantineReady === null) {
      const cols = this.db
        .prepare(`PRAGMA table_info(sync_status)`)
        .all() as Array<{ name: string }>;
      const names = new Set(cols.map((c) => c.name));
      this.quarantineReady =
        names.has('failure_count') && names.has('quarantined_at');
      if (!this.quarantineReady) {
        logger.warn(
          'sync_status quarantine columns absent; quarantine disabled until migration runs'
        );
      }
    }
    return this.quarantineReady;
  }

  /** Idents currently quarantined for a source (`quarantined_at IS NOT NULL`). */
  getQuarantined(source: string): Set<string> {
    if (!this.hasQuarantineColumns()) return new Set();
    try {
      const sql = `
        SELECT ident FROM sync_status
        WHERE source = ? AND quarantined_at IS NOT NULL
      `;
      const rows = this.db.prepare(sql).all(source) as Array<{
        ident: string;
      }>;
      return new Set(rows.map((r) => r.ident));
    } catch (error) {
      logger.error('Failed to load quarantined idents:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
      });
      throw error;
    }
  }

  /**
   * Increment the consecutive-failure counter for `(source, ident)`, creating
   * an inert row (all sync columns null) when none exists, and return the new
   * count. Returns 0 when the quarantine columns are unavailable.
   */
  incrementFailure(source: string, ident: string): number {
    if (!this.hasQuarantineColumns()) return 0;
    try {
      // RETURNING gives the post-increment value in one round trip. The insert
      // path seeds failure_count = 1 (first failure); the conflict path bumps
      // an existing counter. Other columns keep their defaults (NULL / now).
      const sql = `
        INSERT INTO sync_status (source, ident, failure_count)
        VALUES (?, ?, 1)
        ON CONFLICT(source, ident) DO UPDATE SET
          failure_count = failure_count + 1,
          updated_at = CURRENT_TIMESTAMP
        RETURNING failure_count
      `;
      const row = this.db.prepare(sql).get(source, ident) as {
        failure_count: number;
      };
      return row.failure_count;
    } catch (error) {
      logger.error('Failed to increment sync_status failure_count:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /**
   * Stamp `quarantined_at` (display-only marker; the decision is IS NOT NULL).
   * Guarded so it stamps exactly once — a still-null row only. Uses
   * CURRENT_TIMESTAMP so NO wall clock enters the engine (NFR-AR3).
   */
  markQuarantined(source: string, ident: string): void {
    if (!this.hasQuarantineColumns()) return;
    try {
      const sql = `
        UPDATE sync_status
        SET quarantined_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE source = ? AND ident = ? AND quarantined_at IS NULL
      `;
      this.db.prepare(sql).run(source, ident);
    } catch (error) {
      logger.error('Failed to mark sync_status row quarantined:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /**
   * Reset `failure_count` and clear `quarantined_at` — the engine's success
   * reset. Guarded to touch only dirty rows so a healthy item's success is a
   * true no-op. Un-quarantine (`clearQuarantine`) shares this exact effect.
   */
  resetFailure(source: string, ident: string): void {
    this.clearQuarantine(source, ident);
  }

  /**
   * Un-quarantine (and reset the failure counter for) `(source, ident)`.
   * Handlers wire this to a user "retry this contact" action (Story 53.7);
   * the engine calls it via `resetFailure` on every successful item. Returns
   * the actual number of rows the UPDATE touched (0 or 1, PK-scoped) --
   * review P3(b): callers (e.g. `AppleContactsSyncService.retryQuarantined`)
   * need the REAL change count, not an assumed "requested == cleared", since
   * a caller can pass an ident that was never quarantined.
   */
  clearQuarantine(source: string, ident: string): number {
    if (!this.hasQuarantineColumns()) return 0;
    try {
      const sql = `
        UPDATE sync_status
        SET failure_count = 0, quarantined_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE source = ? AND ident = ?
          AND (failure_count != 0 OR quarantined_at IS NOT NULL)
      `;
      const result = this.db.prepare(sql).run(source, ident);
      return result.changes ?? 0;
    } catch (error) {
      logger.error('Failed to clear sync_status quarantine:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
        ident,
      });
      throw error;
    }
  }

  /** Count quarantined rows for a source (handlers surface this as a badge). */
  countQuarantined(source: string): number {
    if (!this.hasQuarantineColumns()) return 0;
    try {
      const sql = `
        SELECT COUNT(*) AS n FROM sync_status
        WHERE source = ? AND quarantined_at IS NOT NULL
      `;
      const row = this.db.prepare(sql).get(source) as { n: number };
      return row?.n ?? 0;
    } catch (error) {
      logger.error('Failed to count quarantined sync_status rows:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        source,
      });
      throw error;
    }
  }
}
