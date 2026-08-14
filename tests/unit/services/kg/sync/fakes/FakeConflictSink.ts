// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory ConflictSink for driving the SyncEngine in unit tests
 * (Story 53.2, Task 3.3). Mirrors FakeStatusStore/FakeLocalStore
 * conventions: captures every call so tests can assert record/supersede
 * behavior without a database.
 */

import type {
  ConflictOutcome,
  ConflictSink,
} from '../../../../../../src/services/kg/sync/SyncConnector.types';

function key(source: string, ident: string): string {
  return `${source}::${ident}`;
}

export class FakeConflictSink implements ConflictSink {
  /** Every `record()` call, in order (includes refreshes of the same pair). */
  readonly recordCalls: ConflictOutcome[] = [];
  /** Every `supersede()` call, in order. */
  readonly supersedeCalls: Array<{ source: string; ident: string }> = [];

  /** Open outcomes keyed by (source, ident) -- last `record()` wins, like the real repo. */
  private readonly open = new Map<string, ConflictOutcome>();
  /** (source, ident) pairs that have been superseded since their last record(). */
  private readonly superseded = new Set<string>();

  // eslint-disable-next-line @typescript-eslint/require-await -- matches the real (async) ConflictSink signature.
  async record(outcome: ConflictOutcome): Promise<void> {
    this.recordCalls.push(outcome);
    this.open.set(key(outcome.source, outcome.ident), outcome);
    this.superseded.delete(key(outcome.source, outcome.ident));
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- matches the real (async) ConflictSink signature.
  async supersede(source: string, ident: string): Promise<void> {
    this.supersedeCalls.push({ source, ident });
    if (this.open.has(key(source, ident))) {
      this.superseded.add(key(source, ident));
    }
  }

  /** Whether (source, ident) currently has an open (never-superseded) outcome. */
  isOpen(source: string, ident: string): boolean {
    return (
      this.open.has(key(source, ident)) &&
      !this.superseded.has(key(source, ident))
    );
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- matches the real (async) ConflictSink signature.
  async openIdents(source: string): Promise<Set<string>> {
    const idents = new Set<string>();
    for (const [k, outcome] of this.open) {
      if (outcome.source === source && !this.superseded.has(k)) {
        idents.add(outcome.ident);
      }
    }
    return idents;
  }

  /**
   * Count of currently-open (never-superseded) conflicts for a source
   * (AC6: exactly ONE open conflict under provider replay, not N). This is
   * the real invariant a review must check -- `recordCalls.length` is the
   * WRONG signal: a real sink that INSERTs a new row per `record()` call
   * would pass a `recordCalls`-length assertion while producing the N
   * duplicate open rows AC6 forbids. `countOpen` reflects the actual
   * open-row count the way a real repository's `WHERE status = 'open'`
   * query would.
   */
  countOpen(source: string): number {
    let count = 0;
    for (const [k, outcome] of this.open) {
      if (outcome.source === source && !this.superseded.has(k)) count += 1;
    }
    return count;
  }
}
