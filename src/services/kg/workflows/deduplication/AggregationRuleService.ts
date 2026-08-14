// SPDX-License-Identifier: EUPL-1.2
import type {
  AggregationRule,
  AggregationRuleRepository,
} from '../../../../repositories/AggregationRuleRepository';
import type {
  AggregationRuleKind,
  AggregationRuleSource,
} from '../../../../types/aggregation-rule';
import type {
  AggregateRecomputeService,
  RecomputedAggregate,
} from './AggregateRecomputeService';

/**
 * Story 52.2 (Phase A): thin API over AggregationRuleRepository +
 * AggregateRecomputeService (AC8). Phase B wires merge/dismiss code paths
 * to these methods; this service itself does not touch any merge/dismiss
 * flow.
 */

export interface AggregationRuleServiceOptions {
  ruleRepo: AggregationRuleRepository;
  recomputeService: AggregateRecomputeService;
}

export interface WriteRuleMeta {
  source: AggregationRuleSource;
  createdBy?: string;
}

export class AggregationRuleService {
  private readonly ruleRepo: AggregationRuleRepository;
  private readonly recomputeService: AggregateRecomputeService;

  constructor(options: AggregationRuleServiceOptions) {
    this.ruleRepo = options.ruleRepo;
    this.recomputeService = options.recomputeService;
  }

  writeRule(
    a: string,
    b: string,
    rule: AggregationRuleKind,
    meta: WriteRuleMeta
  ): void {
    this.ruleRepo.upsert({
      recordA: a,
      recordB: b,
      rule,
      source: meta.source,
      createdBy: meta.createdBy ?? null,
    });
  }

  deleteRule(a: string, b: string): void {
    this.ruleRepo.delete(a, b);
  }

  getRulesFor(id: string): AggregationRule[] {
    return this.ruleRepo.getByRecord(id);
  }

  isKeepSeparate(a: string, b: string): boolean {
    return this.ruleRepo.isKeepSeparate(a, b);
  }

  recomputeAggregate(id: string): RecomputedAggregate {
    return this.recomputeService.recomputeAggregate(id);
  }
}
