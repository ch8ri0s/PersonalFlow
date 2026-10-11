import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { AggregationRuleRepository } from '../../../../../../src/repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { AggregateRecomputeService } from '../../../../../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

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

describe('AggregateRecomputeService', () => {
  let rawDb: Database.Database;
  let ruleRepo: AggregationRuleRepository;
  let sourceRecordRepo: ContactSourceRecordRepository;
  let service: AggregateRecomputeService;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE contact_source_records (
        id           TEXT PRIMARY KEY,
        entity_id    TEXT NOT NULL,
        connector    TEXT NOT NULL,
        source       TEXT NOT NULL,
        remote_id    TEXT,
        payload      TEXT NOT NULL,
        provenance   TEXT NOT NULL,
        observed_at  INTEGER NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE (source, remote_id)
      );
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
    `);

    for (const id of ['a', 'b', 'c', 'd', 'lone']) {
      rawDb.prepare("INSERT INTO entities VALUES (?, 'Contact', 1)").run(id);
    }

    const dbAccess = makeDbAccess(rawDb);
    ruleRepo = new AggregationRuleRepository(dbAccess);
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    service = new AggregateRecomputeService({ ruleRepo, sourceRecordRepo });
  });

  afterEach(() => {
    rawDb.close();
  });

  it('joins two ids that have a keep_together rule', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });

    const result = service.recomputeAggregate('a');

    expect(result.entityIds.sort()).toEqual(['a', 'b']);
  });

  it('computes transitive closure across 3+ ids (a-b, b-c => {a,b,c})', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });
    ruleRepo.upsert({
      recordA: 'b',
      recordB: 'c',
      rule: 'keep_together',
      source: 'manual_merge',
    });

    const result = service.recomputeAggregate('a');

    expect(result.entityIds.sort()).toEqual(['a', 'b', 'c']);
  });

  it('is deterministic across repeated calls', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });
    ruleRepo.upsert({
      recordA: 'b',
      recordB: 'c',
      rule: 'keep_together',
      source: 'manual_merge',
    });

    const first = service.recomputeAggregate('a');
    const second = service.recomputeAggregate('a');

    expect(second).toEqual(first);
  });

  it('a keep_separate rule does not remove a member from a keep_together cluster it belongs to', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'c',
      rule: 'keep_together',
      source: 'manual_merge',
    });
    // b and c are explicitly marked keep_separate from each other, but both
    // are still keep_together with 'a' -- recompute grouping ignores
    // keep_separate entirely.
    ruleRepo.upsert({
      recordA: 'b',
      recordB: 'c',
      rule: 'keep_separate',
      source: 'dismiss',
    });

    const result = service.recomputeAggregate('a');

    expect(result.entityIds.sort()).toEqual(['a', 'b', 'c']);
  });

  it('a keep_separate rule does not affect a keep_together grouping between the same two ids', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });

    const beforeSeparate = service.recomputeAggregate('a');

    // Attempting to also record keep_separate for a different unrelated pair
    // must not influence the a/b grouping.
    ruleRepo.upsert({
      recordA: 'c',
      recordB: 'd',
      rule: 'keep_separate',
      source: 'dismiss',
    });

    const afterSeparate = service.recomputeAggregate('a');

    expect(afterSeparate).toEqual(beforeSeparate);
    expect(afterSeparate.entityIds.sort()).toEqual(['a', 'b']);
  });

  it('gathers source records for all cluster members', () => {
    ruleRepo.upsert({
      recordA: 'a',
      recordB: 'b',
      rule: 'keep_together',
      source: 'manual_merge',
    });
    sourceRecordRepo.upsert(
      {
        entityId: 'a',
        connector: 'linkedin',
        source: 'linkedin',
        remoteId: 'li-1',
        payload: { firstName: 'A' },
        provenance: {},
        observedAt: Date.now(),
      },
      'linkedin'
    );
    sourceRecordRepo.upsert(
      {
        entityId: 'b',
        connector: 'gmail',
        source: 'gmail',
        remoteId: 'gm-1',
        payload: { firstName: 'B' },
        provenance: {},
        observedAt: Date.now(),
      },
      'gmail'
    );

    const result = service.recomputeAggregate('a');

    expect(result.sourceRecords).toHaveLength(2);
    const connectors = result.sourceRecords.map((r) => r.connector).sort();
    expect(connectors).toEqual(['gmail', 'linkedin']);
  });

  it('a lone id with no rules resolves to a cluster of just itself', () => {
    const result = service.recomputeAggregate('lone');

    expect(result.entityIds).toEqual(['lone']);
    expect(result.sourceRecords).toEqual([]);
  });
});
