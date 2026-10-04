// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory LocalStore for driving the SyncEngine in unit tests (Story 53.1,
 * AC11). No native modules, no real DB. Captures writes/tombstones so tests
 * can assert propagation, and can be told to throw on specific idents to
 * exercise per-item failure isolation (AC8).
 */

import type {
  LocalRecord,
  LocalStore,
  RawRecord,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

export class FakeLocalStore implements LocalStore {
  /** Sync source this fake is scoped to (Story 54.0 AC6). */
  readonly source: string;

  constructor(source: string = 'apple') {
    this.source = source;
  }

  private readonly records = new Map<string, LocalRecord>();
  private versionCounter = 0;

  /** Idents whose write should throw (per-item failure test, AC8). */
  readonly failWriteOn = new Set<string>();

  /** Capture of every write/tombstone the engine performed. */
  readonly writes: LocalRecord[] = [];
  readonly tombstones: string[] = [];

  /** Preload local records (as if synced previously). */
  seed(records: LocalRecord[]): void {
    for (const record of records) this.records.set(record.ident, record);
  }

  list(): LocalRecord[] {
    return Array.from(this.records.values());
  }

  read(ident: string): LocalRecord | undefined {
    return this.records.get(ident);
  }

  write(input: { ident: string; payload: RawRecord }): LocalRecord {
    if (this.failWriteOn.has(input.ident)) {
      throw new Error(
        `FakeLocalStore: forced write failure for ${input.ident}`
      );
    }
    this.versionCounter += 1;
    const record: LocalRecord = {
      ident: input.ident,
      version: `lv${this.versionCounter}`,
      payload: input.payload,
    };
    this.records.set(input.ident, record);
    this.writes.push(record);
    return record;
  }

  tombstone(ident: string): void {
    this.records.delete(ident);
    this.tombstones.push(ident);
  }
}
