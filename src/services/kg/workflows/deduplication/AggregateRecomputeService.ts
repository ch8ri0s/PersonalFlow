// SPDX-License-Identifier: EUPL-1.2
import { UnionFind } from './clustering/UnionFind';
import type { AggregationRuleRepository } from '../../../../repositories/AggregationRuleRepository';
import type {
  ContactSourceRecord,
  ContactSourceRecordRepository,
} from '../../../../repositories/ContactSourceRecordRepository';

/**
 * Story 52.2 (Phase A): recomputes an entity's aggregate cluster from the
 * `aggregation_rules` keep_together closure.
 *
 * Pure/deterministic: given the same rule set, `recomputeAggregate` always
 * returns the same cluster for a given entity, regardless of call order.
 * `keep_separate` rules are NOT applied here — they only gate future
 * auto-merge/matching decisions (Phase B); they never remove a member from
 * an existing keep_together cluster.
 */

export interface AggregateRecomputeServiceOptions {
  ruleRepo: AggregationRuleRepository;
  sourceRecordRepo: ContactSourceRecordRepository;
}

export interface RecomputedAggregate {
  entityIds: string[];
  sourceRecords: ContactSourceRecord[];
}

export class AggregateRecomputeService {
  private readonly ruleRepo: AggregationRuleRepository;
  private readonly sourceRecordRepo: ContactSourceRecordRepository;

  constructor(options: AggregateRecomputeServiceOptions) {
    this.ruleRepo = options.ruleRepo;
    this.sourceRecordRepo = options.sourceRecordRepo;
  }

  recomputeAggregate(entityId: string): RecomputedAggregate {
    const uf = new UnionFind();

    for (const pair of this.ruleRepo.getAllKeepTogether()) {
      uf.union(pair.recordA, pair.recordB);
    }

    // Ensure entityId is present even if it has no rules at all — it forms
    // a cluster of just itself.
    const root = uf.find(entityId);
    const entityIds = Array.from(uf.getSet(root)).sort((a, b) =>
      a.localeCompare(b)
    );

    const sourceRecords = entityIds.flatMap((id) =>
      this.sourceRecordRepo.getLiveByEntity(id)
    );

    return { entityIds, sourceRecords };
  }
}
