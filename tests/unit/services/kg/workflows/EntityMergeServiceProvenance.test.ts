/**
 * EntityMergeService — provenance integration tests (Story 39.1)
 *
 * Verifies that GoldenRecordBuilder.build() provenance rows are written
 * inside the same merge transaction and that failures roll back cleanly.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import { EntityMergeService } from '../../../../../src/services/kg/workflows/EntityMergeService';
import { FieldProvenanceRepository } from '../../../../../src/repositories/FieldProvenanceRepository';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { Entity } from '../../../../../src/types/kg';
import Database from 'better-sqlite3';

// ─── helpers ───────────────────────────────────────────────────────────────

function makeEntity(overrides: Partial<Entity> & { id: string }): Entity {
  return {
    type: 'Contact',
    name: null,
    properties: {},
    confidence: 0.9,
    is_current: 1,
    source: 'manual',
    updated_at: new Date().toISOString(),
    ...overrides,
  } as Entity;
}

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => {},
    commit: () => {},
    commitTransaction: () => {},
    rollback: () => {},
    rollbackTransaction: () => {},
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function makeService(overrides: {
  entityService?: any;
  fieldProvenanceRepo?: any;
  transactionManager?: any;
}) {
  const mockEntityService = overrides.entityService ?? {
    getEntity: vi.fn(),
    updateEntity: vi
      .fn()
      .mockResolvedValue({ success: true, data: makeEntity({ id: 'rep' }) }),
    deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    createEntity: vi.fn(),
    getEntitiesByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
    restoreSoftDeletedEntityById: vi
      .fn()
      .mockResolvedValue({ success: true, data: true }),
  };

  const mockTransactionManager = overrides.transactionManager ?? {
    withTransaction: vi.fn(async (fn: any) => fn({})),
  };

  const mockMergeHistoryRepo = {
    create: vi.fn().mockResolvedValue({ id: 'mh1' }),
    findById: vi.fn(),
  };

  const mockSnapshotRepo = {
    create: vi.fn().mockResolvedValue({}),
    createMany: vi.fn(),
    findByEntity: vi.fn(),
    findLatestForEntity: vi.fn(),
    findByMergeHistory: vi.fn().mockResolvedValue([]),
  };

  const mockRelationshipService = {
    getEntityRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
    createRelation: vi.fn(),
    deleteRelation: vi.fn(),
    relationExists: vi.fn().mockResolvedValue({ data: false }),
  };

  const mockDeduplicationService = {
    findDuplicatesFlat: vi.fn().mockResolvedValue({ success: true, data: [] }),
  };

  const fieldProvenanceRepo = overrides.fieldProvenanceRepo ?? {
    replaceForEntity: vi.fn(),
    getByEntity: vi.fn().mockReturnValue([]),
    deleteByEntity: vi.fn(),
  };

  const svc = new EntityMergeService({} as any, {
    entityService: mockEntityService,
    relationshipService: mockRelationshipService,
    transactionManager: mockTransactionManager,
    mergeHistoryRepo: mockMergeHistoryRepo,
    snapshotRepo: mockSnapshotRepo,
    fieldProvenanceRepo,
    deduplicationService: mockDeduplicationService,
  });

  return {
    svc,
    mockEntityService,
    fieldProvenanceRepo,
    mockTransactionManager,
  };
}

// ─── tests ─────────────────────────────────────────────────────────────────

describe('EntityMergeService — provenance (Story 39.1)', () => {
  describe('Test A — single-source merge writes one provenance row per field', () => {
    it('calls replaceForEntity with one row per field from the single candidate', async () => {
      const primary = makeEntity({
        id: 'p1',
        source: 'manual',
        properties: { first_name: 'Alice', last_name: 'Smith' },
      });
      // Duplicate has the same field values → GoldenRecordBuilder sees unanimous
      // agreement → confidence=1.0, winning source=primary (manual > import priority)
      const dup = makeEntity({
        id: 'd1',
        source: 'import',
        properties: { first_name: 'Alice', last_name: 'Smith' },
      });

      const entityService = {
        getEntity: vi.fn().mockImplementation(async (id: string) => {
          if (id === 'p1') return { success: true, data: primary };
          if (id === 'd1') return { success: true, data: dup };
          return { success: false };
        }),
        updateEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: primary }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const { svc, fieldProvenanceRepo } = makeService({ entityService });

      const result = await svc.mergeEntities({
        primary_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(fieldProvenanceRepo.replaceForEntity).toHaveBeenCalledOnce();

      const [entityId, rows] =
        fieldProvenanceRepo.replaceForEntity.mock.calls[0];
      expect(entityId).toBe('p1');
      const fieldNames = rows.map((r: any) => r.field).sort();
      expect(fieldNames).toEqual(['first_name', 'last_name']);
      const validSources = [
        'apple_contacts',
        'gmail',
        'linkedin',
        'csv',
        'manual',
        'import',
        'api',
        'sync',
      ];
      for (const row of rows) {
        expect(row.confidence).toBe(1.0);
        expect(validSources).toContain(row.source);
        expect(typeof row.set_at).toBe('number');
      }
    });
  });

  describe('Test B — two-source conflict: higher-priority source wins in provenance', () => {
    it('records the winning source entity MergeSource for each field', async () => {
      const primary = makeEntity({
        id: 'p1',
        source: 'manual',
        properties: { first_name: 'Alice', last_name: 'Smith' },
      });
      const dup = makeEntity({
        id: 'd1',
        source: 'gmail',
        properties: {
          first_name: 'Alicia',
          last_name: 'Smith',
          email: 'a@g.com',
        },
      });

      const entityService = {
        getEntity: vi.fn().mockImplementation(async (id: string) => {
          if (id === 'p1') return { success: true, data: primary };
          if (id === 'd1') return { success: true, data: dup };
          return { success: false };
        }),
        updateEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: primary }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const { svc, fieldProvenanceRepo } = makeService({ entityService });

      const result = await svc.mergeEntities({
        primary_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(fieldProvenanceRepo.replaceForEntity).toHaveBeenCalledOnce();

      const [, rows] = fieldProvenanceRepo.replaceForEntity.mock.calls[0];
      // email only exists in dup → source should be 'gmail'
      const emailRow = rows.find((r: any) => r.field === 'email');
      expect(emailRow).toBeDefined();
      expect(emailRow.source).toBe('gmail');

      // All provenance rows must have valid MergeSource values
      const validSources = [
        'apple_contacts',
        'gmail',
        'linkedin',
        'csv',
        'manual',
        'import',
        'api',
        'sync',
      ];
      for (const row of rows) {
        expect(validSources).toContain(row.source);
        expect(typeof row.confidence).toBe('number');
        expect(typeof row.set_at).toBe('number');
      }
    });
  });

  describe('Test C — transaction rollback when replaceForEntity throws', () => {
    it('propagates the error so the transaction manager rolls back', async () => {
      const primary = makeEntity({
        id: 'p1',
        source: 'manual',
        properties: { first_name: 'Alice' },
      });

      const entityService = {
        getEntity: vi.fn().mockResolvedValue({ success: true, data: primary }),
        updateEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: primary }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const badProvenanceRepo = {
        replaceForEntity: vi.fn().mockImplementation(() => {
          throw new Error('provenance write failed');
        }),
        getByEntity: vi.fn().mockReturnValue([]),
        deleteByEntity: vi.fn(),
      };

      // Use a real-enough transaction manager that propagates the throw
      const transactionManager = {
        withTransaction: vi.fn(async (fn: any) => {
          return fn({});
        }),
      };

      const { svc } = makeService({
        entityService,
        fieldProvenanceRepo: badProvenanceRepo,
        transactionManager,
      });

      const result = await svc.mergeEntities({
        primary_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        merge_strategy: 'properties',
      });

      // safeExecute catches and returns success: false
      expect(result.success).toBe(false);
      expect(result.error).toContain('provenance write failed');
    });
  });

  describe('Test D — cascade delete removes provenance rows (real SQLite FK)', () => {
    let rawDb: Database.Database;
    let provenanceRepo: FieldProvenanceRepository;

    beforeEach(() => {
      rawDb = new Database(':memory:');
      rawDb.pragma('foreign_keys = ON');
      rawDb.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          is_current INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE entity_field_provenance (
          entity_id  TEXT    NOT NULL,
          field      TEXT    NOT NULL,
          source     TEXT    NOT NULL,
          confidence REAL    NOT NULL,
          set_at     INTEGER NOT NULL,
          PRIMARY KEY (entity_id, field),
          FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
        );
      `);
      provenanceRepo = new FieldProvenanceRepository(makeDbAccess(rawDb));
    });

    afterEach(() => {
      rawDb.close();
    });

    it('removes all provenance rows when entity is hard-deleted via FK cascade', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      const setAt = Date.now();
      provenanceRepo.upsertBatch('e1', [
        {
          field: 'first_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
        {
          field: 'last_name',
          source: 'apple_contacts',
          confidence: 0.9,
          set_at: setAt,
        },
      ]);

      expect(provenanceRepo.getByEntity('e1')).toHaveLength(2);

      rawDb.prepare("DELETE FROM entities WHERE id = 'e1'").run();

      expect(provenanceRepo.getByEntity('e1')).toHaveLength(0);
    });
  });

  describe('Test E — Story 52.5 Phase B: merge delegates provenance to survivorship when source records exist', () => {
    let rawDb: Database.Database;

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
        -- Story 52.5 review (dev f49723d4): survivorship provenance now also
        -- reads contact_field_pins (FieldPinRepository.getByEntity). Without
        -- this table the pin lookup throws, the delegation catch swallows it,
        -- and provenance silently falls back to GoldenRecordBuilder. Mirror
        -- the post-migration schema (20260710000000-add-contact-field-pins).
        CREATE TABLE contact_field_pins (
          entity_id  TEXT    NOT NULL,
          field      TEXT    NOT NULL,
          value      TEXT,
          pinned_at  INTEGER NOT NULL,
          PRIMARY KEY (entity_id, field),
          FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
        );
        -- Merge re-homes the loser's interactions onto the survivor
        -- (DW-55/DW-59) on this same handle. Mirrors
        -- 20260713010000-add-contact-interactions.
        CREATE TABLE contact_interactions (
          id               TEXT PRIMARY KEY,
          contact_id       TEXT NOT NULL,
          source           TEXT NOT NULL,
          interaction_type TEXT NOT NULL,
          occurred_at      TEXT NOT NULL,
          source_ref       TEXT NOT NULL,
          created_at       TEXT DEFAULT (datetime('now')),
          FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
        );
        CREATE UNIQUE INDEX idx_contact_interactions_dedup
          ON contact_interactions(contact_id, source, source_ref);
      `);
      rawDb.prepare("INSERT INTO entities VALUES ('p1', 'Contact', 1)").run();
    });

    afterEach(() => {
      rawDb.close();
    });

    it('threads a real ContactSourceRecordRepository built from `db` through to survivorship, overriding GoldenRecordBuilder', async () => {
      // Seed a raw source record for p1 whose payload disagrees with the
      // entity properties used by the pre-Phase-B GoldenRecordBuilder path
      // — proves the delegation actually ran (not just a coincidental
      // match).
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('sr1', 'p1', 'manual', 'manual', 'p1', ?, '{}', 1000, 1000, 1000)`
        )
        .run(JSON.stringify({ company: 'Survivorship-Decided Co' }));

      const dbAccess = makeDbAccess(rawDb);

      const primary = makeEntity({
        id: 'p1',
        source: 'gmail',
        properties: { company: 'Golden-Record Co' },
      });
      const dup = makeEntity({
        id: 'd1',
        source: 'gmail',
        properties: { company: 'Golden-Record Co' },
      });

      const entityService = {
        getEntity: vi.fn().mockImplementation(async (id: string) => {
          if (id === 'p1') return { success: true, data: primary };
          if (id === 'd1') return { success: true, data: dup };
          return { success: false };
        }),
        updateEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: primary }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const fieldProvenanceRepo = {
        replaceForEntity: vi.fn(),
        getByEntity: vi.fn().mockReturnValue([]),
        deleteByEntity: vi.fn(),
      };

      const mockTransactionManager = {
        withTransaction: vi.fn(async (fn: any) => fn({})),
      };
      const mockMergeHistoryRepo = {
        create: vi.fn().mockResolvedValue({ id: 'mh1' }),
        findById: vi.fn(),
      };
      const mockSnapshotRepo = {
        create: vi.fn().mockResolvedValue({}),
        createMany: vi.fn(),
        findByEntity: vi.fn(),
        findLatestForEntity: vi.fn(),
        findByMergeHistory: vi.fn().mockResolvedValue([]),
      };
      const mockRelationshipService = {
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        createRelation: vi.fn(),
        deleteRelation: vi.fn(),
        relationExists: vi.fn().mockResolvedValue({ data: false }),
      };
      const mockDeduplicationService = {
        findDuplicatesFlat: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      };

      // Real `db` (not `{} as any`) so EntityMergeService's constructor
      // builds a ContactSourceRecordRepository that actually reads the
      // seeded row above.
      const svc = new EntityMergeService(dbAccess, {
        entityService: entityService as any,
        relationshipService: mockRelationshipService as any,
        transactionManager: mockTransactionManager as any,
        mergeHistoryRepo: mockMergeHistoryRepo as any,
        snapshotRepo: mockSnapshotRepo as any,
        fieldProvenanceRepo: fieldProvenanceRepo as any,
        deduplicationService: mockDeduplicationService as any,
      });

      const result = await svc.mergeEntities({
        primary_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(fieldProvenanceRepo.replaceForEntity).toHaveBeenCalledOnce();
      const [entityId, rows] =
        fieldProvenanceRepo.replaceForEntity.mock.calls[0];
      expect(entityId).toBe('p1');
      const companyRow = rows.find((r: any) => r.field === 'company');
      expect(companyRow).toBeDefined();
      expect(companyRow.source).toBe('manual');
    });

    it('pins the N-way first_name pick so Apple survivorship cannot hide it', async () => {
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('sr-apple', 'p1', 'apple', 'apple', 'apple-1', ?, '{}', 1000, 1000, 1000)`
        )
        .run(JSON.stringify({ first_name: 'Jon', last_name: 'Smith' }));

      const dbAccess = makeDbAccess(rawDb);
      const primary = makeEntity({
        id: 'p1',
        source: 'apple',
        properties: { first_name: 'Jon', last_name: 'Smith' },
      });
      const dup = makeEntity({
        id: 'd1',
        source: 'manual',
        properties: { first_name: 'John', last_name: 'Smith' },
      });
      const merged = makeEntity({
        id: 'p1',
        source: 'apple',
        properties: { first_name: 'John', last_name: 'Smith' },
      });

      const entityService = {
        getEntity: vi.fn().mockImplementation(async (id: string) => {
          if (id === 'p1') return { success: true, data: primary };
          if (id === 'd1') return { success: true, data: dup };
          return { success: false };
        }),
        updateEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: merged }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const svc = new EntityMergeService(dbAccess, {
        entityService: entityService as any,
        relationshipService: {
          getEntityRelations: vi
            .fn()
            .mockResolvedValue({ success: true, data: [] }),
          createRelation: vi.fn(),
          deleteRelation: vi.fn(),
          relationExists: vi.fn().mockResolvedValue({ data: false }),
        } as any,
        transactionManager: {
          withTransaction: vi.fn(async (fn: any) => fn({})),
        } as any,
        mergeHistoryRepo: {
          create: vi.fn().mockResolvedValue({ id: 'mh1' }),
          findById: vi.fn(),
        } as any,
        snapshotRepo: {
          create: vi.fn().mockResolvedValue({}),
          createMany: vi.fn(),
          findByEntity: vi.fn(),
          findLatestForEntity: vi.fn(),
          findByMergeHistory: vi.fn().mockResolvedValue([]),
        } as any,
        fieldProvenanceRepo: {
          replaceForEntity: vi.fn(),
          getByEntity: vi.fn().mockReturnValue([]),
          deleteByEntity: vi.fn(),
        } as any,
        deduplicationService: {
          findDuplicatesFlat: vi
            .fn()
            .mockResolvedValue({ success: true, data: [] }),
        } as any,
      });

      const result = await svc.mergeWithFieldSelections({
        duplicate_group_id: 'g1',
        representative_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        field_selections: {
          first_name: 'John',
          last_name: 'Smith',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });

      expect(result.success).toBe(true);
      const pin = rawDb
        .prepare(
          `SELECT field, value FROM contact_field_pins
           WHERE entity_id = 'p1' AND field = 'first_name'`
        )
        .get() as { field: string; value: string } | undefined;
      expect(pin).toBeDefined();
      expect(JSON.parse(pin!.value)).toBe('John');
    });

    it('undoMerge unpins the merge pick and restores the loser apple row', async () => {
      rawDb.prepare("INSERT INTO entities VALUES ('d1', 'Contact', 1)").run();
      rawDb
        .prepare(
          `INSERT INTO contact_source_records
             (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
           VALUES ('sr-apple-d1', 'd1', 'apple', 'apple', 'apple-dup', ?, '{}', 1000, 1000, 1000)`
        )
        .run(JSON.stringify({ first_name: 'John' }));

      const dbAccess = makeDbAccess(rawDb);
      const primary = makeEntity({
        id: 'p1',
        source: 'apple',
        properties: { first_name: 'Jon', last_name: 'Smith' },
      });
      const dup = makeEntity({
        id: 'd1',
        source: 'manual',
        properties: { first_name: 'John', last_name: 'Smith' },
      });
      // getEntity must reflect what updateEntity last wrote — undo reads the
      // survivor's post-merge properties to tell a merge pin from a user pin,
      // and a frozen pre-merge stub would hide that.
      let livePrimary = primary;
      const entityService = {
        getEntity: vi.fn().mockImplementation(async (id: string) => {
          if (id === 'p1') return { success: true, data: livePrimary };
          if (id === 'd1') return { success: true, data: dup };
          return { success: false };
        }),
        updateEntity: vi.fn().mockImplementation(async (args: any) => {
          // The merge path passes flat merged properties as `data`; the undo
          // revert passes `data: { properties }`. EntityService accepts both,
          // so the stub has to persist both into the live row.
          const next = args?.data?.properties ?? args?.data;
          if (next) livePrimary = { ...livePrimary, properties: next };
          return { success: true, data: livePrimary };
        }),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
        createEntity: vi.fn(),
        getEntitiesByType: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        restoreSoftDeletedEntityById: vi
          .fn()
          .mockResolvedValue({ success: true, data: true }),
      };

      const mergeHistoryRepo = {
        create: vi.fn().mockResolvedValue({ id: 'mh-undo' }),
        findById: vi.fn().mockResolvedValue({
          id: 'mh-undo',
          source_entity_ids: ['d1'],
          target_entity_id: 'p1',
          is_undone: false,
        }),
        markAsUndone: vi.fn().mockResolvedValue({ id: 'mh-undo' }),
        // DW-1315: no later merge blocks this undo.
        findLaterActiveMergesInvolving: vi.fn().mockResolvedValue([]),
      };
      const snapshotRepo = {
        create: vi.fn().mockResolvedValue({}),
        createMany: vi.fn(),
        findByEntity: vi.fn(),
        findLatestForEntity: vi.fn(),
        findByMergeHistory: vi.fn().mockResolvedValue([
          {
            entity_id: 'p1',
            snapshot_data: { first_name: 'Jon', last_name: 'Smith' },
          },
          {
            entity_id: 'd1',
            snapshot_data: { first_name: 'John', last_name: 'Smith' },
          },
        ]),
      };

      const svc = new EntityMergeService(dbAccess, {
        entityService: entityService as any,
        relationshipService: {
          getEntityRelations: vi
            .fn()
            .mockResolvedValue({ success: true, data: [] }),
          createRelation: vi.fn(),
          deleteRelation: vi.fn(),
          relationExists: vi.fn().mockResolvedValue({ data: false }),
        } as any,
        transactionManager: {
          withTransaction: vi.fn(async (fn: any) => fn({})),
        } as any,
        mergeHistoryRepo: mergeHistoryRepo as any,
        snapshotRepo: snapshotRepo as any,
        fieldProvenanceRepo: {
          replaceForEntity: vi.fn(),
          getByEntity: vi.fn().mockReturnValue([]),
          deleteByEntity: vi.fn(),
        } as any,
        deduplicationService: {
          findDuplicatesFlat: vi
            .fn()
            .mockResolvedValue({ success: true, data: [] }),
        } as any,
      });

      const mergeResult = await svc.mergeWithFieldSelections({
        duplicate_group_id: 'g1',
        representative_entity_id: 'p1',
        duplicate_entity_ids: ['d1'],
        field_selections: {
          first_name: 'John',
          last_name: 'Smith',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      });
      expect(mergeResult.success).toBe(true);

      expect(
        rawDb
          .prepare(
            `SELECT entity_id FROM contact_source_records WHERE remote_id = 'apple-dup'`
          )
          .get() as { entity_id: string }
      ).toEqual({ entity_id: 'p1' });
      expect(
        rawDb
          .prepare(
            `SELECT value FROM contact_field_pins WHERE entity_id = 'p1' AND field = 'first_name'`
          )
          .get()
      ).toBeDefined();

      const undoResult = await svc.undoMerge('mh-undo', 'test-user');
      expect(undoResult.success).toBe(true);

      expect(
        rawDb
          .prepare(
            `SELECT entity_id FROM contact_source_records WHERE remote_id = 'apple-dup'`
          )
          .get() as { entity_id: string }
      ).toEqual({ entity_id: 'd1' });
      expect(
        rawDb
          .prepare(
            `SELECT value FROM contact_field_pins WHERE entity_id = 'p1' AND field = 'first_name'`
          )
          .get()
      ).toBeUndefined();
    });
  });
});
