// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateReviewService — Story 52.2 Phase B aggregation-rule tap.
 *
 * Verifies that a successful `dismissGroup` additively writes
 * `keep_separate` aggregation rules for every unordered pair of the
 * dismissed group's members, and that the legacy 4-arg constructor (no
 * aggregation-rule repo injected) still dismisses successfully without
 * writing any rules or throwing.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { DuplicateReviewService } from '../../../../../src/services/kg/workflows/DuplicateReviewService';
import { AggregationRuleRepository } from '../../../../../src/repositories/AggregationRuleRepository';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function makeMember(entity_id: string) {
  return {
    id: `member-${entity_id}`,
    duplicate_group_id: 'group-1',
    entity_id,
    field_scores: {},
    is_representative: false,
    created_at: new Date().toISOString(),
  };
}

describe('DuplicateReviewService — dismiss aggregation-rule tap (Story 52.2 Phase B)', () => {
  let rawDb: Database.Database;
  let dbAccess: IDatabaseAccess;
  let ruleRepo: AggregationRuleRepository;
  let duplicateGroupRepo: any;
  let entityService: any;
  let contactHydrationService: any;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec(`
      CREATE TABLE aggregation_rules (
        id         TEXT PRIMARY KEY,
        record_a   TEXT NOT NULL,
        record_b   TEXT NOT NULL,
        rule       TEXT NOT NULL CHECK (rule IN ('keep_together','keep_separate')),
        source     TEXT NOT NULL CHECK (source IN ('manual_merge','dismiss','auto','migration')),
        created_at INTEGER NOT NULL,
        created_by TEXT,
        UNIQUE (record_a, record_b)
      );
      CREATE INDEX idx_aggregation_rules_record_a ON aggregation_rules(record_a);
      CREATE INDEX idx_aggregation_rules_record_b ON aggregation_rules(record_b);
    `);
    dbAccess = makeDbAccess(rawDb);
    ruleRepo = new AggregationRuleRepository(dbAccess);

    duplicateGroupRepo = {
      update: vi.fn().mockResolvedValue({
        id: 'group-1',
        status: 'dismissed',
      }),
      getMembers: vi
        .fn()
        .mockResolvedValue([
          makeMember('e1'),
          makeMember('e2'),
          makeMember('e3'),
        ]),
    };
    entityService = {};
    contactHydrationService = {};
  });

  afterEach(() => {
    vi.clearAllMocks();
    rawDb.close();
  });

  it('writes keep_separate rules for all pairs of a 3-member group and still returns success', async () => {
    const service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any,
      entityService,
      contactHydrationService,
      ruleRepo
    );

    const result = await service.dismissGroup(
      'group-1',
      'reviewer-1',
      'not a duplicate'
    );

    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.update).toHaveBeenCalledTimes(1);

    const pairs: Array<[string, string]> = [
      ['e1', 'e2'],
      ['e1', 'e3'],
      ['e2', 'e3'],
    ];
    for (const [a, b] of pairs) {
      const rule = ruleRepo.getRule(a, b);
      expect(rule).not.toBeNull();
      expect(rule!.rule).toBe('keep_separate');
      expect(rule!.source).toBe('dismiss');
      expect(rule!.createdBy).toBe('reviewer-1');
    }
  });

  it("markAsReviewed('not_duplicate') writes keep_separate so the sweep won't re-queue the pair (52.7 review)", async () => {
    duplicateGroupRepo.getMembers = vi
      .fn()
      .mockResolvedValue([makeMember('e1'), makeMember('e2')]);
    const service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any,
      entityService,
      contactHydrationService,
      ruleRepo
    );

    const result = await service.markAsReviewed(
      'group-1',
      'not_duplicate',
      'reviewer-1'
    );

    expect(result.success).toBe(true);
    const rule = ruleRepo.getRule('e1', 'e2');
    expect(rule).not.toBeNull();
    expect(rule!.rule).toBe('keep_separate');
  });

  it("markAsReviewed('skip') is a deferral — writes no keep_separate rule (52.7 review)", async () => {
    duplicateGroupRepo.getMembers = vi
      .fn()
      .mockResolvedValue([makeMember('e1'), makeMember('e2')]);
    const service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any,
      entityService,
      contactHydrationService,
      ruleRepo
    );

    const result = await service.markAsReviewed(
      'group-1',
      'skip',
      'reviewer-1'
    );

    expect(result.success).toBe(true);
    expect(ruleRepo.getRule('e1', 'e2')).toBeNull();
  });

  it('dismisses successfully and writes no rules when constructed without an aggregation-rule repo (legacy 4-arg)', async () => {
    const service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any,
      entityService,
      contactHydrationService
    );

    const result = await service.dismissGroup('group-1', 'reviewer-1');

    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.update).toHaveBeenCalledTimes(1);
    // getMembers is never reached — the tap short-circuits with no repo.
    expect(duplicateGroupRepo.getMembers).not.toHaveBeenCalled();
    expect(ruleRepo.getRule('e1', 'e2')).toBeNull();
  });

  it('does not fail dismiss when the rule-write tap throws (non-fatal)', async () => {
    const throwingRepo = {
      upsert: vi.fn(() => {
        throw new Error('boom');
      }),
    } as unknown as AggregationRuleRepository;

    const service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any,
      entityService,
      contactHydrationService,
      throwingRepo
    );

    const result = await service.dismissGroup('group-1', 'reviewer-1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ id: 'group-1', status: 'dismissed' });
  });
});
