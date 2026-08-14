// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  AggregationRuleKind,
  AggregationRuleRow,
  AggregationRuleSource,
} from '../types/aggregation-rule';

/**
 * Story 52.2 (Phase A): aggregation-exceptions rule store.
 *
 * Backs the "keep together" / "keep separate" decisions that Phase B will
 * wire into the merge and dismiss flows. Pair order (record_a, record_b) is
 * normalized at every boundary here so callers never have to worry about
 * which id came first — (a, b) and (b, a) always resolve to the same row.
 */

export interface AggregationRuleUpsertInput {
  recordA: string;
  recordB: string;
  rule: AggregationRuleKind;
  source: AggregationRuleSource;
  createdBy?: string | null;
}

export interface AggregationRule {
  id: string;
  recordA: string;
  recordB: string;
  rule: AggregationRuleKind;
  source: AggregationRuleSource;
  createdAt: number;
  createdBy: string | null;
}

export class AggregationRuleRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Normalize a record pair to a stable (a, b) order so the UNIQUE
   * constraint and every lookup treat (x, y) and (y, x) as the same pair.
   */
  private static orderPair(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  /**
   * Insert or update the rule for (recordA, recordB). Toggle-safe: calling
   * this again for the same pair with a different rule updates the existing
   * row in place rather than creating a duplicate. `created_at` is preserved
   * from the original insert; `created_by`/`source` are updated to attribute
   * the actor/origin of the current rule value.
   *
   * Precedence (D4): an explicit `keep_together` always wins for its pair, so
   * a `keep_separate` write is a no-op when a `keep_together` row already
   * exists — e.g. dismissing a stale duplicate group must never silently undo
   * a merge the user performed. (Story 52.2 review)
   */
  upsert(input: AggregationRuleUpsertInput): void {
    const [recordA, recordB] = AggregationRuleRepository.orderPair(
      input.recordA,
      input.recordB
    );

    if (input.rule === 'keep_separate') {
      const existing = this.db
        .prepare(
          `SELECT rule FROM aggregation_rules WHERE record_a = ? AND record_b = ?`
        )
        .get(recordA, recordB) as { rule: string } | undefined;
      if (existing?.rule === 'keep_together') {
        return;
      }
    }

    const id = randomUUID();
    const now = Date.now();

    const stmt = this.db.prepare(`
      INSERT INTO aggregation_rules
        (id, record_a, record_b, rule, source, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(record_a, record_b) DO UPDATE SET
        rule = excluded.rule,
        source = excluded.source,
        created_by = excluded.created_by
    `);

    stmt.run(
      id,
      recordA,
      recordB,
      input.rule,
      input.source,
      now,
      input.createdBy ?? null
    );
  }

  /**
   * Delete the rule for (a, b), if any. This is the substrate operation
   * behind "unmerge forever" — removing the row un-clusters the pair with
   * no time/TTL involved.
   */
  delete(a: string, b: string): void {
    const [recordA, recordB] = AggregationRuleRepository.orderPair(a, b);
    const stmt = this.db.prepare(
      `DELETE FROM aggregation_rules WHERE record_a = ? AND record_b = ?`
    );
    stmt.run(recordA, recordB);
  }

  getRule(a: string, b: string): AggregationRule | null {
    const [recordA, recordB] = AggregationRuleRepository.orderPair(a, b);
    const stmt = this.db.prepare(`
      SELECT id, record_a, record_b, rule, source, created_at, created_by
      FROM aggregation_rules
      WHERE record_a = ? AND record_b = ?
    `);
    const row = stmt.get(recordA, recordB) as AggregationRuleRow | undefined;
    return row ? this.toRule(row) : null;
  }

  getByRecord(id: string): AggregationRule[] {
    const stmt = this.db.prepare(`
      SELECT id, record_a, record_b, rule, source, created_at, created_by
      FROM aggregation_rules
      WHERE record_a = ? OR record_b = ?
    `);
    const rows = stmt.all(id, id) as AggregationRuleRow[];
    return rows.map((row) => this.toRule(row));
  }

  isKeepSeparate(a: string, b: string): boolean {
    const [recordA, recordB] = AggregationRuleRepository.orderPair(a, b);
    const stmt = this.db.prepare(`
      SELECT 1
      FROM aggregation_rules
      WHERE record_a = ? AND record_b = ? AND rule = 'keep_separate'
    `);
    return stmt.get(recordA, recordB) !== undefined;
  }

  /**
   * All keep_together pairs, used by AggregateRecomputeService to rebuild
   * the union-find closure from scratch.
   */
  getAllKeepTogether(): Array<{ recordA: string; recordB: string }> {
    const stmt = this.db.prepare(`
      SELECT record_a, record_b
      FROM aggregation_rules
      WHERE rule = 'keep_together'
    `);
    const rows = stmt.all() as Array<
      Pick<AggregationRuleRow, 'record_a' | 'record_b'>
    >;
    return rows.map((row) => ({
      recordA: row.record_a,
      recordB: row.record_b,
    }));
  }

  private toRule(row: AggregationRuleRow): AggregationRule {
    return {
      id: row.id,
      recordA: row.record_a,
      recordB: row.record_b,
      rule: row.rule,
      source: row.source,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }
}
