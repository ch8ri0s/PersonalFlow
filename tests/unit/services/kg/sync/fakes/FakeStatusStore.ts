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
}
