import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { AggregationRuleRepository } from '../../../../../../src/repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import { AggregateRecomputeService } from '../../../../../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { AggregationRuleService } from '../../../../../../src/services/kg/workflows/deduplication/AggregationRuleService';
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

/**
 * Story 52.2 (Phase A), AC4 / NFR-AR4: "unmerge forever" proof at the
 * substrate level. Deleting the keep_together rule for a pair permanently
 * splits the cluster -- this is a pure rule-store operation with no time
 * window, TTL, or decay involved (unlike the soft-delete undo window used
 * elsewhere in the KG).
 */
describe('AggregationRuleService — unmerge forever (AC4/NFR-AR4)', () => {
  let rawDb: Database.Database;
  let service: AggregationRuleService;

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
    for (const id of ['a', 'b']) {
      rawDb.prepare("INSERT INTO entities VALUES (?, 'Contact', 1)").run(id);
    }

    const dbAccess = makeDbAccess(rawDb);
    const ruleRepo = new AggregationRuleRepository(dbAccess);
    const sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    const recomputeService = new AggregateRecomputeService({
      ruleRepo,
      sourceRecordRepo,
    });
    service = new AggregationRuleService({ ruleRepo, recomputeService });
  });

  afterEach(() => {
    rawDb.close();
  });

  it('write keep_together(a,b) groups them, then deleteRule splits them permanently', () => {
    service.writeRule('a', 'b', 'keep_together', { source: 'manual_merge' });

    const grouped = service.recomputeAggregate('a');
    expect(grouped.entityIds.sort()).toEqual(['a', 'b']);

    service.deleteRule('a', 'b');

    const splitA = service.recomputeAggregate('a');
    const splitB = service.recomputeAggregate('b');

    expect(splitA.entityIds).toEqual(['a']);
    expect(splitB.entityIds).toEqual(['b']);
  });

  it('deletion is immediate and permanent — no rule remains to resurrect the grouping', () => {
    service.writeRule('a', 'b', 'keep_together', { source: 'manual_merge' });
    service.deleteRule('a', 'b');

    expect(service.getRulesFor('a')).toEqual([]);
    expect(service.getRulesFor('b')).toEqual([]);
    expect(service.isKeepSeparate('a', 'b')).toBe(false);

    // Recomputing again (simulating any later point in time) still yields
    // the split -- there is no TTL/expiry state to "come back".
    const later = service.recomputeAggregate('a');
    expect(later.entityIds).toEqual(['a']);
  });
});
