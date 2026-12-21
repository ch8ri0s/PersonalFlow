// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityMergeService — Story 52.2 Phase B aggregation-rule tap.
 *
 * Verifies that a successful `mergeEntities` additively writes
 * `keep_together` aggregation rules for (survivor, each loser), without
 * changing the merge's own result/behavior. Mirrors the mock harness from
 * EntityMergeService.test.ts, swapping the empty `mockDb` stub for a real
 * in-memory SQLite handle (via IDatabaseAccess) so the tap's
 * `AggregationRuleRepository` write actually lands.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EntityMergeService } from '../../../../../src/services/kg/workflows/EntityMergeService';
import { AggregationRuleRepository } from '../../../../../src/repositories/AggregationRuleRepository';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { Entity } from '../../../../../src/types/kg';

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

function createTestEntity(
  type: 'Contact' | 'Company',
  overrides: Partial<Entity> = {}
): Entity {
  return {
    id:
      overrides.id ||
      `${type.toLowerCase()}-${Math.random().toString(36).substr(2, 9)}`,
    type,
    properties: overrides.properties || {},
    confidence: overrides.confidence || 0.9,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
    ...overrides,
  } as Entity;
}

describe('EntityMergeService — aggregation-rule tap (Story 52.2 Phase B)', () => {
  let rawDb: Database.Database;
  let dbAccess: IDatabaseAccess;
  let mergeService: EntityMergeService;
  let ruleRepo: AggregationRuleRepository;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockDeduplicationService: any;
  let mockTransactionManager: any;
  let mockMergeHistoryRepo: any;
  let mockSnapshotRepo: any;
  let mockFieldProvenanceRepo: any;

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

      -- Merge re-homes the loser's source records onto the representative
      -- before soft-delete (else Apple write-back tombstones the loser's
      -- surviving 'apple' row and DELETE_REMOTEs the live macOS card). That
      -- UPDATE runs against this same handle, so the table must exist here
      -- or every merge in this suite throws "no such table". Mirrors
      -- migrations/20260707000000-add-contact-source-records.ts as re-keyed by
      -- 20260920000000-add-source-to-contact-source-records.ts, minus the
      -- entity_id FK, which this fixture has no 'entities' table to satisfy.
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
        UNIQUE (source, remote_id)
      );
      CREATE INDEX idx_contact_source_records_entity
        ON contact_source_records(entity_id);

      -- A successful merge also pins every field survivorship changed, so
      -- the picks cannot be silently re-derived away. That write shares this
      -- handle too. Mirrors migrations/20260710000000-add-contact-field-pins.ts
      -- minus the entity_id FK (no 'entities' table in this fixture).
      CREATE TABLE contact_field_pins (
        entity_id  TEXT    NOT NULL,
        field      TEXT    NOT NULL,
        value      TEXT,
        pinned_at  INTEGER NOT NULL,
        PRIMARY KEY (entity_id, field)
      );

      -- Merge re-homes the loser's interactions onto the representative
      -- (DW-55/DW-59) on this handle too. Mirrors
      -- migrations/20260713010000-add-contact-interactions.ts minus the
      -- contact_id FK (no 'entities' table in this fixture).
      CREATE TABLE contact_interactions (
        id               TEXT PRIMARY KEY,
        contact_id       TEXT NOT NULL,
        source           TEXT NOT NULL,
        interaction_type TEXT NOT NULL,
        occurred_at      TEXT NOT NULL,
        source_ref       TEXT NOT NULL,
        created_at       TEXT DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX idx_contact_interactions_dedup
        ON contact_interactions(contact_id, source, source_ref);
    `);
    dbAccess = makeDbAccess(rawDb);
    ruleRepo = new AggregationRuleRepository(dbAccess);

    mockEntityService = {
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      deleteEntity: vi.fn(),
      createEntity: vi.fn(),
      getEntitiesByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      restoreSoftDeletedEntityById: vi
        .fn()
        .mockResolvedValue({ success: true, data: true }),
    };

    mockRelationshipService = {
      getRelationsFromEntity: vi.fn(),
      getRelationsToEntity: vi.fn(),
      getEntityRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      relationExists: vi.fn().mockResolvedValue({ success: true, data: false }),
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
    };

    mockDeduplicationService = {
      findDuplicatesFlat: vi.fn(),
    };

    mockTransactionManager = {
      withTransaction: vi.fn(async (fn) => await fn(dbAccess)),
      withTransactionSync: vi.fn((fn) => fn()),
      executeWithRetry: vi.fn((fn) => fn()),
      batchExecute: vi.fn(async (ops) => {
        const results = [];
        for (const op of ops) {
          results.push(await op());
        }
        return results;
      }),
    };

    mockMergeHistoryRepo = {
      create: vi.fn().mockResolvedValue({
        id: 'merge-history-1',
        primary_entity_id: 'contact-1',
        merged_entity_ids: ['contact-2'],
        merge_strategy: 'properties',
        created_at: new Date().toISOString(),
      }),
      findById: vi.fn(),
      findByEntity: vi.fn(),
      update: vi.fn(),
    };

    mockSnapshotRepo = {
      create: vi.fn().mockImplementation(async (data) => ({
        ...data,
        created_at: new Date().toISOString(),
      })),
      createMany: vi.fn(),
      findByEntity: vi.fn(),
      findLatestForEntity: vi.fn(),
      findByMergeHistory: vi.fn().mockResolvedValue([]),
    };

    mockFieldProvenanceRepo = {
      replaceForEntity: vi.fn(),
      getByEntity: vi.fn().mockReturnValue([]),
      deleteByEntity: vi.fn(),
    };

    mergeService = new EntityMergeService(dbAccess, {
      entityService: mockEntityService,
      relationshipService: mockRelationshipService,
      transactionManager: mockTransactionManager,
      mergeHistoryRepo: mockMergeHistoryRepo,
      snapshotRepo: mockSnapshotRepo,
      fieldProvenanceRepo: mockFieldProvenanceRepo,
      deduplicationService: mockDeduplicationService,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    rawDb.close();
  });

  it('writes a keep_together rule for (primary, duplicate) after a successful merge, without changing the merge result', async () => {
    const primary = createTestEntity('Contact', {
      id: 'contact-1',
      properties: { first_name: 'John', last_name: 'Doe' },
    });
    const duplicate = createTestEntity('Contact', {
      id: 'contact-2',
      properties: { first_name: 'John', last_name: 'Doe', phone: '+1' },
    });

    mockEntityService.getEntity
      .mockResolvedValueOnce({ success: true, data: primary })
      .mockResolvedValueOnce({ success: true, data: duplicate });

    mockEntityService.updateEntity.mockResolvedValue({
      success: true,
      data: {
        ...primary,
        properties: { ...primary.properties, phone: '+1' },
      },
    });

    mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
      success: true,
      data: [],
    });
    mockRelationshipService.getRelationsToEntity.mockResolvedValue({
      success: true,
      data: [],
    });
    mockEntityService.deleteEntity.mockResolvedValue({ success: true });

    const result = await mergeService.mergeEntities({
      primary_entity_id: 'contact-1',
      duplicate_entity_ids: ['contact-2'],
      merge_strategy: 'properties',
      user_id: 'user-42',
    });

    // Merge behavior is unchanged.
    expect(result.success).toBe(true);
    expect(result.data!.merged_count).toBe(1);
    expect(result.data!.deleted_entities).toContain('contact-2');

    // Additive tap: a keep_together rule now exists for the pair.
    const rule = ruleRepo.getRule('contact-1', 'contact-2');
    expect(rule).not.toBeNull();
    expect(rule!.rule).toBe('keep_together');
    expect(rule!.source).toBe('manual_merge');
    expect(rule!.createdBy).toBe('user-42');
  });

  it('writes a keep_together rule for each duplicate in a multi-way merge', async () => {
    const primary = createTestEntity('Contact', { id: 'contact-1' });
    const dup1 = createTestEntity('Contact', { id: 'contact-2' });
    const dup2 = createTestEntity('Contact', { id: 'contact-3' });

    mockEntityService.getEntity
      .mockResolvedValueOnce({ success: true, data: primary })
      .mockResolvedValueOnce({ success: true, data: dup1 })
      .mockResolvedValueOnce({ success: true, data: dup2 });

    mockEntityService.updateEntity.mockResolvedValue({
      success: true,
      data: { ...primary },
    });

    mockRelationshipService.getRelationsFromEntity.mockResolvedValue({
      success: true,
      data: [],
    });
    mockRelationshipService.getRelationsToEntity.mockResolvedValue({
      success: true,
      data: [],
    });
    mockEntityService.deleteEntity.mockResolvedValue({ success: true });

    const result = await mergeService.mergeEntities({
      primary_entity_id: 'contact-1',
      duplicate_entity_ids: ['contact-2', 'contact-3'],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(true);
    expect(ruleRepo.getRule('contact-1', 'contact-2')!.rule).toBe(
      'keep_together'
    );
    expect(ruleRepo.getRule('contact-1', 'contact-3')!.rule).toBe(
      'keep_together'
    );
  });

  it('does not write a rule and does not fail the merge when the merge itself fails', async () => {
    mockEntityService.getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await mergeService.mergeEntities({
      primary_entity_id: 'nonexistent',
      duplicate_entity_ids: ['contact-2'],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(false);
    expect(ruleRepo.getRule('nonexistent', 'contact-2')).toBeNull();
  });
});
