// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-24: merge undo removes the keep_together rule its merge wrote, so a
 * later "Not duplicates" on the restored pair is recorded.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { up as upAggregationRules } from '../../../../../../src/database/migrations/20260708000000-add-aggregation-rules';
import { AggregationRuleRepository } from '../../../../../../src/repositories/AggregationRuleRepository';
import { dropMergeKeepTogetherRules } from '../../../../../../src/services/kg/workflows/merge/mergeAggregationRuleTap';
import { rawDatabaseAccess } from '../../../../../helpers/rawDatabaseAccess';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

describe('dropMergeKeepTogetherRules (DW-24)', () => {
  let db: IDatabaseAccess;
  let rules: AggregationRuleRepository;

  beforeEach(async () => {
    const raw = new Database(':memory:');
    await upAggregationRules(raw as never);
    db = rawDatabaseAccess(raw);
    rules = new AggregationRuleRepository(db);
  });

  const keep = (
    a: string,
    b: string,
    rule: 'keep_together' | 'keep_separate',
    source: 'manual_merge' | 'dismiss' | 'migration'
  ) => rules.upsert({ recordA: a, recordB: b, rule, source });

  it('deletes the merge-written keep_together rule of each restored loser', () => {
    keep('s', 'l1', 'keep_together', 'manual_merge');
    keep('l2', 's', 'keep_together', 'manual_merge');

    dropMergeKeepTogetherRules(db, 's', ['l1', 'l2']);

    expect(rules.getRule('s', 'l1')).toBeNull();
    expect(rules.getRule('s', 'l2')).toBeNull();
  });

  it('leaves rules the merge did not write, other pairs and the survivor itself alone', () => {
    keep('s', 'l1', 'keep_separate', 'dismiss');
    keep('s', 'l2', 'keep_together', 'migration');
    keep('s', 'other', 'keep_together', 'manual_merge');

    dropMergeKeepTogetherRules(db, 's', ['l1', 'l2', 's', 'missing']);

    expect(rules.getRule('s', 'l1')?.rule).toBe('keep_separate');
    expect(rules.getRule('s', 'l2')?.source).toBe('migration');
    expect(rules.getRule('s', 'other')?.rule).toBe('keep_together');
  });

  it('never throws: no db, a mock without prepare, or a missing table', () => {
    expect(() =>
      dropMergeKeepTogetherRules(undefined, 's', ['l'])
    ).not.toThrow();
    expect(() =>
      dropMergeKeepTogetherRules({} as IDatabaseAccess, 's', ['l'])
    ).not.toThrow();
    const bare = rawDatabaseAccess(new Database(':memory:'));
    expect(() => dropMergeKeepTogetherRules(bare, 's', ['l'])).not.toThrow();
  });
});
