// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory SyncStatusStore for driving the SyncEngine in unit tests (Story
 * 53.1, AC11) — the mockable base-snapshot layer, so engine tests never touch
 * a native SQLite module. Mirrors SyncStatusRepository semantics: upsert keyed
 * on (source, ident), tombstone sets a non-null marker, deleteRow removes.
 */

import type {
  SyncStatusRow,
  SyncStatusStore,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

function key(source: string, ident: string): string {
  return `${source}::${ident}`;
}

export class FakeStatusStore implements SyncStatusStore {
  private readonly rows = new Map<string, SyncStatusRow>();

  /**
   * Quarantine bookkeeping (Story 53.7 AC5) kept in a SEPARATE map from
   * `rows`: a poison item that fails from scratch has a failure counter but no
   * real base row, and existing tests assert `getOne(failedIdent)` stays
   * undefined ("base not advanced"). Mirroring the real repo — which stores
   * these on the sync_status row — is not required here because the engine
   * treats a base-absent AND an all-null-but-for-counter row identically (both
   * "new item, retry"); the observable engine behaviour is the same.
   */
  private readonly quarantine = new Map<
    string,
    { failureCount: number; quarantinedAt: string | null }
  >();

  /** Count of upsert calls — lets tests assert "zero extra writes" (AC10). */
  upsertCalls = 0;

  /** Preload base-snapshot rows. */
  seed(rows: SyncStatusRow[]): void {
    for (const row of rows) this.rows.set(key(row.source, row.ident), row);
  }

  getBySource(source: string): SyncStatusRow[] {
    return Array.from(this.rows.values())
      .filter((row) => row.source === source)
      .map((row) => ({ ...row }));
  }

  getOne(source: string, ident: string): SyncStatusRow | undefined {
    const row = this.rows.get(key(source, ident));
    return row ? { ...row } : undefined;
  }

  countBySource(source: string): number {
    let count = 0;
    for (const row of this.rows.values()) {
      if (row.source === source) count += 1;
    }
    return count;
  }

  upsert(row: SyncStatusRow): void {
    this.upsertCalls += 1;
    this.rows.set(key(row.source, row.ident), { ...row });
  }

  tombstone(source: string, ident: string): void {
    const existing = this.rows.get(key(source, ident));
    if (existing) {
      existing.tombstoned_at = 'tombstoned';
    }
  }

  deleteRow(source: string, ident: string): void {
    this.rows.delete(key(source, ident));
  }

  // --- Poison-item quarantine (Story 53.7 AC5) ------------------------------

  getQuarantined(source: string): Set<string> {
    const out = new Set<string>();
    for (const [k, q] of this.quarantine) {
      if (q.quarantinedAt !== null && k.startsWith(`${source}::`)) {
        out.add(k.slice(source.length + 2));
      }
    }
    return out;
  }

  incrementFailure(source: string, ident: string): number {
    const k = key(source, ident);
    const entry = this.quarantine.get(k) ?? {
      failureCount: 0,
      quarantinedAt: null,
    };
    entry.failureCount += 1;
    this.quarantine.set(k, entry);
    return entry.failureCount;
  }

  markQuarantined(source: string, ident: string): void {
    const k = key(source, ident);
    const entry = this.quarantine.get(k);
    if (entry && entry.quarantinedAt === null) {
      entry.quarantinedAt = 'quarantined';
    }
  }

  resetFailure(source: string, ident: string): void {
    this.quarantine.delete(key(source, ident));
  }

  /** Test accessor: current failure counter for an ident (0 when none). */
  failureCount(source: string, ident: string): number {
    return this.quarantine.get(key(source, ident))?.failureCount ?? 0;
  }
}
