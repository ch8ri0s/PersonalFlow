// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-282 — dedup sees contacts that are edited or created after the first
 * sync. Real SQLite, real contact workflow facade, real blocking keys,
 * real unified matcher, real review queue (`duplicate_groups`):
 *
 *  - an edit that adds an email through an Email entity (`add_emails`)
 *    re-keys the contact, so a later targeted check pairs it;
 *  - a contact created by hand that shares an older contact's email lands
 *    as ONE pending review group — whether the older contact's id sorts
 *    lower or higher — and is never auto-merged by that automatic check;
 *  - a contact whose email lives only in a source record (Apple engine
 *    shape) is keyed and paired on that email.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../src/services/kg/workflows/ContactRelationService';
import { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../../src/services/kg/crud';
import { EntityBatchService } from '../../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../../src/services/kg/validation/EntityValidationService';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { UnifiedDedupMatcher } from '../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../../../src/services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { BlockingKeyService } from '../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import {
  HistoricalDedupSweep,
  type HistoricalDedupSweepResult,
} from '../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';
import { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { DEFAULT_DEDUP_CONFIG } from '../../../src/services/kg/workflows/deduplication/config';
import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import { AppleLocalStore } from '../../../src/plugins/apple-contacts/sync/AppleLocalStore';
import { buildContactDedupPort } from '../../../src/electron/initialization/contactDedupWiring';
import { CONTACT_CREATE_DEDUP_CHECK_ID } from '../../../src/services/kg/workflows/contactWorkflow/creation/announceQueuedDuplicates';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../src/services/kg/graphChange';
import { BlockingKeyRepository } from '../../../src/repositories/BlockingKeyRepository';
import { ContactRelationRepository } from '../../../src/repositories/ContactRelationRepository';
import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import { AggregationRuleRepository } from '../../../src/repositories/AggregationRuleRepository';
import { createTransactionEnabledDatabaseWrapper } from '../../helpers/facade-factory';
import type { DatabaseService } from '../../../src/types/services';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import type { ServiceResult } from '../../../src/utils/ServiceResultBuilder';
import { KG_SCHEMA } from '../../setup/testSchema';
import { up as upDedupMergeTables } from '../../../src/database/migrations/20251117000000-add-dedup-merge-tables';
import { up as upAggregationRules } from '../../../src/database/migrations/20260708000000-add-aggregation-rules';
import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upContactBlockingKeys } from '../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { up as upFieldProvenance } from '../../../src/database/migrations/20260514000000-create-entity-field-provenance';

const LOW_ID = '00000000-0000-4000-8000-000000000001';
const HIGH_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

describe('DW-282: dedup sees edited and newly created contacts', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;
  let blockingKeyRepo: BlockingKeyRepository;
  let blockingKeyService: BlockingKeyService;
  let sweep: HistoricalDedupSweep;
  let mergeEntities: ReturnType<typeof vi.fn>;
  let pendingChecks: Array<Promise<unknown>>;
  let graphChanges: RecordingGraphChangePort;
  let entityMergeService: EntityMergeService;
  let sourceRecordRepo: ContactSourceRecordRepository;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upDedupMergeTables(db as any);
    await upAggregationRules(db as any);
    await upContactSourceRecords(db as any);
    await upSourceOnContactSourceRecords(db as any);
    await upContactBlockingKeys(db as any);
    upContactBlockingKeyValues(db as any);
    await upFieldProvenance(db as any);

    dbService = createTransactionEnabledDatabaseWrapper(db) as DatabaseService;
    const dbAccess = dbService as unknown as IDatabaseAccess;

    const entityValidation = new EntityValidationService(dbService);
    const entityCache = new EntityCacheService(dbService);
    const transactionManager = new TransactionManager(dbService);
    const entityCreate = new EntityCreateService(
      dbService,
      entityValidation,
      entityCache
    );
    const entityRead = new EntityReadService(dbService, entityCache);
    const entityUpdate = new EntityUpdateService(
      dbService,
      entityValidation,
      transactionManager,
      entityCache
    );
    const entityLifecycle = new EntityLifecycleService(
      dbService,
      transactionManager,
      entityCache
    );
    const entityCRUD = new EntityCRUDFacade(
      dbService,
      entityCreate,
      entityRead,
      entityUpdate,
      entityLifecycle
    );
    const entityBatch = new EntityBatchService(dbService);
    const entityQuery = new EntityQueryBuilder(dbService);
    const contactList = new ContactListService(dbService);
    for (const service of [
      entityValidation,
      entityCache,
      entityCreate,
      entityRead,
      entityUpdate,
      entityLifecycle,
      entityCRUD,
      entityBatch,
      entityQuery,
      contactList,
    ]) {
      await service.initialize();
    }

    const entityService = new EntityServiceFacade(
      dbService,
      entityCRUD,
      entityBatch,
      entityQuery,
      entityCache,
      contactList,
      entityValidation,
      { entityRepository: new EntityRepository(dbService) }
    );
    const relationshipService = new RelationshipService(dbService);
    const searchService = new SearchService(dbService);
    const validationService = new ValidationService();
    validationService.setRegion('CH');
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();

    const contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    graphChanges = createRecordingGraphChangePort();
    workflow = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
      graphChangePort: graphChanges,
    });
    await workflow.initialize();

    // The same dedup stack production composes (workflow-services.ts).
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    const aggregationRuleRepo = new AggregationRuleRepository(dbAccess);
    const matcher = new UnifiedDedupMatcher({
      sourceRecordRepo,
      aggregationRuleService: new AggregationRuleService({
        ruleRepo: aggregationRuleRepo,
        recomputeService: new AggregateRecomputeService({
          ruleRepo: aggregationRuleRepo,
          sourceRecordRepo,
        }),
      }),
    });
    blockingKeyRepo = new BlockingKeyRepository(dbAccess);
    blockingKeyService = new BlockingKeyService({
      repo: blockingKeyRepo,
      contactRelationRepo: new ContactRelationRepository(dbAccess),
      sourceRecordRepo,
    });
    // DW-301: the real merge service, wired with the stored-state key
    // service as workflow-services.ts wires it.
    const deduplicationService = new DeduplicationService(
      dbService,
      {},
      matcher
    );
    await deduplicationService.initialize();
    entityMergeService = new EntityMergeService(dbAccess, {
      entityService,
      relationshipService,
      transactionManager,
      mergeHistoryRepo: new MergeHistoryRepository(dbService),
      snapshotRepo: new ContactSnapshotRepository(dbService),
      fieldProvenanceRepo: new FieldProvenanceRepository(dbAccess),
      deduplicationService,
      blockingKeyService,
    });
    await entityMergeService.initialize();

    // Review-only check: a merge call would be a bug.
    mergeEntities = vi.fn();
    sweep = new HistoricalDedupSweep({
      db: dbAccess,
      matcher,
      blockingKeyService,
      duplicateGroupRepo: new DuplicateGroupRepository(dbAccess),
      entityMergeService: { mergeEntities } as unknown as EntityMergeService,
      sourceRecordRepo,
    });

    // Stands in for DuplicateDetectionService.checkContacts (a thin
    // safeExecute wrapper over the same sweep call) and records each
    // fire-and-forget check so the test can await it.
    pendingChecks = [];
    workflow.setDuplicateDetectionService({
      checkContacts: (
        ids: readonly string[],
        options?: { autoMerge?: boolean }
      ): Promise<ServiceResult<HistoricalDedupSweepResult>> => {
        const run = sweep
          .run({ entityIds: ids, autoMerge: options?.autoMerge ?? false })
          .then((data) => ({ success: true, data }));
        pendingChecks.push(run);
        return run;
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  /** An older contact, inserted with a chosen id and keyed from storage. */
  function seedOlderContact(id: string, properties: Record<string, unknown>) {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', ?, ?, 1)`
    ).run(
      id,
      `${String(properties.first_name)} ${String(properties.last_name)}`,
      JSON.stringify(properties)
    );
    expect(blockingKeyService.recomputeForEntity(id)).toBe(true);
  }

  function pendingGroups(): Array<{ id: string; members: string[] }> {
    const groups = db
      .prepare(
        `SELECT id FROM duplicate_groups WHERE status = 'pending' ORDER BY id`
      )
      .all() as Array<{ id: string }>;
    return groups.map(({ id }) => ({
      id,
      members: (
        db
          .prepare(
            `SELECT entity_id FROM duplicate_group_members WHERE duplicate_group_id = ?`
          )
          .all(id) as Array<{ entity_id: string }>
      )
        .map((row) => row.entity_id)
        .sort(),
    }));
  }

  async function createByHand(contactData: Record<string, unknown>) {
    const result = await workflow.createContact({
      contact_data: contactData as never,
      skip_deduplication: true,
      create_relations: true,
    });
    expect(result.success).toBe(true);
    // The background check is launched after the commit via setImmediate.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(pendingChecks).toHaveLength(1);
    await Promise.all(pendingChecks);
    return result.data!.contact!.id;
  }

  test('an edit that adds an email (add_emails) re-keys the contact, and a later check pairs it', async () => {
    seedOlderContact(LOW_ID, {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@analytical.ch',
    });
    const created = await workflow.createContact({
      contact_data: { first_name: 'Ada', last_name: 'Lovelace' } as never,
      skip_deduplication: true,
      background_duplicate_check: false,
    });
    const contactId = created.data!.contact!.id;
    expect(blockingKeyRepo.getByEntity(contactId)!.emailNorm).toBeNull();

    const updated = await workflow.updateContact(contactId, {
      add_emails: [{ address: 'ada@analytical.ch', is_primary: true }],
    } as never);

    expect(updated.success).toBe(true);
    expect(blockingKeyRepo.getByEntity(contactId)!.emailNorm).toBe(
      'ada@analytical.ch'
    );

    const result = await sweep.run({
      entityIds: [contactId],
      autoMerge: false,
    });
    expect(result.queued).toBe(1);
    expect(pendingGroups()).toEqual([
      { id: expect.any(String), members: [LOW_ID, contactId].sort() },
    ]);
  });

  test.each([
    ['lower', LOW_ID],
    ['higher', HIGH_ID],
  ])(
    'a hand-created duplicate of an older contact with a %s id lands as one pending group, never merged',
    async (_order, olderId) => {
      seedOlderContact(olderId, {
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'grace@navy.ch',
      });

      const newId = await createByHand({
        first_name: 'Grace',
        last_name: 'Hopper',
        emails: [{ address: 'grace@navy.ch', is_primary: true }],
      });

      expect(pendingGroups()).toEqual([
        { id: expect.any(String), members: [olderId, newId].sort() },
      ]);
      expect(mergeEntities).not.toHaveBeenCalled();
      // DW-303: the queued group is announced once, in the Apple shape.
      expect(graphChanges.changes).toContainEqual({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [CONTACT_CREATE_DEDUP_CHECK_ID],
      });

      // A second check of the same pair queues no second group.
      await sweep.run({ entityIds: [newId], autoMerge: false });
      expect(pendingGroups()).toHaveLength(1);
    }
  );

  test('a new contact with no match queues nothing', async () => {
    seedOlderContact(LOW_ID, {
      first_name: 'Alan',
      last_name: 'Turing',
      email: 'alan@bletchley.ch',
    });

    await createByHand({
      first_name: 'Hedy',
      last_name: 'Lamarr',
      emails: [{ address: 'hedy@spread.ch' }],
    });

    expect(pendingGroups()).toEqual([]);
    expect(
      graphChanges.changes.filter((change) =>
        change.entity_ids.includes(CONTACT_CREATE_DEDUP_CHECK_ID)
      )
    ).toEqual([]);
  });

  test('a contact whose email lives only in a source record is keyed and paired on it', async () => {
    seedOlderContact(LOW_ID, {
      first_name: 'Katherine',
      last_name: 'Johnson',
      email: 'katherine@nasa.ch',
    });
    // Apple engine shape: first/last only on the entity, emails in the
    // raw source record's `methods`.
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', 'Katherine Johnson', ?, 1)`
    ).run(
      'apple-contact-1',
      JSON.stringify({ first_name: 'Katherine', last_name: 'Johnson' })
    );
    new ContactSourceRecordRepository(
      dbService as unknown as IDatabaseAccess
    ).upsert(
      {
        entityId: 'apple-contact-1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'ABC:ABPerson',
        payload: {
          first_name: 'Katherine',
          last_name: 'Johnson',
          methods: [{ method_type: 'email', value: 'katherine@nasa.ch' }],
        },
        provenance: {},
        observedAt: Date.now(),
      },
      'apple'
    );

    const result = await sweep.run({
      entityIds: ['apple-contact-1'],
      autoMerge: false,
    });

    expect(blockingKeyRepo.getByEntity('apple-contact-1')!.emailNorm).toBe(
      'katherine@nasa.ch'
    );
    expect(result.queued).toBe(1);
    expect(pendingGroups()[0].members).toEqual(
      ['apple-contact-1', LOW_ID].sort()
    );
    expect(mergeEntities).not.toHaveBeenCalled();
  });
  describe('DW-301: merges and undo keep blocking keys fresh', () => {
    const SURVIVOR = '11111111-1111-4111-8111-111111111111';
    const LOSER = '22222222-2222-4222-8222-222222222222';

    function seedPair() {
      seedOlderContact(SURVIVOR, { first_name: 'Ada', last_name: 'Lovelace' });
      seedOlderContact(LOSER, {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'ada@analytical.ch',
      });
      expect(blockingKeyRepo.getByEntity(SURVIVOR)!.emailNorm).toBeNull();
    }

    function candidatesForEmail(email: string): string[] {
      return blockingKeyService.getCandidates('new-contact', { email });
    }

    test("a merge keys the survivor on the loser's email and drops the loser", async () => {
      seedPair();

      const merged = await entityMergeService.mergeEntities({
        primary_entity_id: SURVIVOR,
        duplicate_entity_ids: [LOSER],
        merge_strategy: 'properties',
      });

      expect(merged.success).toBe(true);
      expect(blockingKeyRepo.getByEntity(SURVIVOR)!.emailNorm).toBe(
        'ada@analytical.ch'
      );
      expect(blockingKeyRepo.getByEntity(LOSER)).toBeNull();
      expect(candidatesForEmail('ada@analytical.ch')).toEqual([SURVIVOR]);
    });

    test('a field-selection merge re-keys the survivor the same way', async () => {
      seedPair();

      const merged = await entityMergeService.mergeWithFieldSelections({
        representative_entity_id: SURVIVOR,
        duplicate_entity_ids: [LOSER],
        field_selections: {
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      } as never);

      expect(merged.success).toBe(true);
      expect(candidatesForEmail('ada@analytical.ch')).toEqual([SURVIVOR]);
      expect(blockingKeyRepo.getByEntity(LOSER)).toBeNull();
    });

    test('undo re-keys both contacts from their restored state', async () => {
      seedPair();
      const merged = await entityMergeService.mergeEntities({
        primary_entity_id: SURVIVOR,
        duplicate_entity_ids: [LOSER],
        merge_strategy: 'properties',
      });
      const historyId = merged.data!.merge_history_id!;

      const undone = await entityMergeService.undoMerge(historyId, 'user-1');

      expect(undone.success).toBe(true);
      expect(blockingKeyRepo.getByEntity(SURVIVOR)!.emailNorm).toBeNull();
      expect(blockingKeyRepo.getByEntity(LOSER)!.emailNorm).toBe(
        'ada@analytical.ch'
      );
      expect(candidatesForEmail('ada@analytical.ch')).toEqual([LOSER]);
    });
  });

  describe('Lot P: the keying rule (DW-298, DW-339, DW-340)', () => {
    async function createQuietly(contactData: Record<string, unknown>) {
      const result = await workflow.createContact({
        contact_data: contactData as never,
        skip_deduplication: true,
        create_relations: true,
        background_duplicate_check: false,
      });
      expect(result.success).toBe(true);
      return result.data!.contact!.id;
    }

    function linkEmail(contactId: string, address: string, isPrimary: boolean) {
      const emailId = `email-${address}`;
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Email', ?, ?, 1)`
      ).run(emailId, address, JSON.stringify({ address }));
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
         VALUES (?, ?, ?, 'has_email', ?)`
      ).run(
        `rel-${address}`,
        contactId,
        emailId,
        JSON.stringify({ is_primary: isPrimary })
      );
    }

    test('the primary Email entity wins over a stale properties email; both are child keys (DW-298, DW-340)', () => {
      seedOlderContact(LOW_ID, {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'a@analytical.ch',
      });
      linkEmail(LOW_ID, 'b@analytical.ch', true);

      expect(blockingKeyService.loadStoredFields(LOW_ID)!.email).toBe(
        'b@analytical.ch'
      );
      expect(blockingKeyService.recomputeForEntity(LOW_ID)).toBe(true);
      expect(blockingKeyRepo.getByEntity(LOW_ID)!.emailNorm).toBe(
        'b@analytical.ch'
      );
      expect(blockingKeyRepo.getKeyValues(LOW_ID).emails).toEqual([
        'a@analytical.ch',
        'b@analytical.ch',
      ]);
    });

    test('a tombstoned Apple record is neither the precedence email nor a child key (DW-339)', () => {
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('apple-contact-3', 'Contact', 'Dorothy Vaughan', ?, 1)`
      ).run(JSON.stringify({ first_name: 'Dorothy', last_name: 'Vaughan' }));
      const records = new ContactSourceRecordRepository(
        dbService as unknown as IDatabaseAccess
      );
      const methods = (value: string) => [{ method_type: 'email', value }];
      records.upsert(
        {
          entityId: 'apple-contact-3',
          connector: 'apple',
          source: 'apple',
          remoteId: 'DV-OLD:ABPerson',
          payload: { methods: methods('c@nasa.ch') },
          provenance: { deleted: true },
          observedAt: Date.now(),
        },
        'apple'
      );
      records.upsert(
        {
          entityId: 'apple-contact-3',
          connector: 'apple',
          source: 'apple',
          remoteId: 'DV:ABPerson',
          payload: { methods: methods('live@nasa.ch') },
          provenance: {},
          observedAt: Date.now(),
        },
        'apple'
      );

      expect(blockingKeyService.recomputeForEntity('apple-contact-3')).toBe(
        true
      );

      expect(blockingKeyRepo.getByEntity('apple-contact-3')!.emailNorm).toBe(
        'live@nasa.ch'
      );
      expect(blockingKeyRepo.getKeyValues('apple-contact-3').emails).toEqual([
        'live@nasa.ch',
      ]);
      expect(
        blockingKeyService.getCandidates('new-contact', { email: 'c@nasa.ch' })
      ).toEqual([]);
    });

    test('the full sweep pairs a contact whose email lives only in an Email entity (DW-300)', async () => {
      // The entity-only contact sorts first, so it is the A side the full
      // sweep blocks from. Different first names give the two contacts no
      // shared name key: only the stored email can pair them, and only a
      // sweep that blocks and scores on stored state sees it.
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Contact', 'Kate Johnson', ?, 1)`
      ).run(
        LOW_ID,
        JSON.stringify({ first_name: 'Kate', last_name: 'Johnson' })
      );
      linkEmail(LOW_ID, 'katherine@nasa.ch', false);
      seedOlderContact(HIGH_ID, {
        first_name: 'Katherine',
        last_name: 'Johnson',
        email: 'katherine@nasa.ch',
      });
      expect(blockingKeyRepo.getByEntity(HIGH_ID)!.nameDm).not.toBe(
        blockingKeyService.computeKeys({
          first_name: 'Kate',
          last_name: 'Johnson',
        }).nameDm
      );

      const result = await sweep.run({ autoMerge: false });

      expect(result.queued).toBe(1);
      expect(pendingGroups()).toEqual([
        { id: expect.any(String), members: [LOW_ID, HIGH_ID].sort() },
      ]);
      expect(mergeEntities).not.toHaveBeenCalled();
    });

    test("a new contact holding only the loser's email finds the merge survivor (DW-340)", async () => {
      const survivor = await createQuietly({
        first_name: 'Grace',
        last_name: 'Hopper',
        emails: [{ address: 'a@navy.ch', is_primary: true }],
      });
      const loser = await createQuietly({
        first_name: 'Grace',
        last_name: 'Hopper',
        emails: [{ address: 'b@navy.ch', is_primary: true }],
      });

      const merged = await entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: [loser],
        merge_strategy: 'properties',
      });
      expect(merged.success).toBe(true);

      expect(blockingKeyRepo.getKeyValues(survivor).emails).toEqual([
        'a@navy.ch',
        'b@navy.ch',
      ]);
      expect(blockingKeyRepo.getKeyValues(loser).emails).toEqual([]);
      const newcomer = await createQuietly({
        first_name: 'G.',
        last_name: 'Hopper',
        emails: [{ address: 'b@navy.ch' }],
      });
      expect(
        blockingKeyService.getCandidates(
          newcomer,
          blockingKeyService.loadStoredFields(newcomer)!
        )
      ).toContain(survivor);
    });
  });

  test('DW-302: an Apple run that adds an email to an existing contact re-keys it, without a duplicate check', async () => {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', 'Mary Jackson', ?, 1)`
    ).run(
      'apple-contact-2',
      JSON.stringify({ first_name: 'Mary', last_name: 'Jackson' })
    );
    const touched = new Set<string>();
    const store = new AppleLocalStore(
      sourceRecordRepo,
      { resolveEntityId: async () => 'apple-contact-2' },
      'apple',
      touched
    );
    await store.write({
      ident: 'MJ:ABPerson',
      payload: { first_name: 'Mary', last_name: 'Jackson', methods: [] },
    });
    expect(blockingKeyService.recomputeForEntity('apple-contact-2')).toBe(true);
    expect(
      blockingKeyRepo.getByEntity('apple-contact-2')!.emailNorm
    ).toBeNull();
    touched.clear();

    // A later run: Apple adds an email to the existing contact's card.
    await store.write({
      ident: 'MJ:ABPerson',
      payload: {
        first_name: 'Mary',
        last_name: 'Jackson',
        methods: [{ method_type: 'email', value: 'mary@nasa.ch' }],
      },
    });
    const checkContacts = vi.fn();
    const port = buildContactDedupPort('apple-contacts', {
      getChecker: () => ({ checkContacts }),
      blockingKeyService,
    })!;
    await port.rekeyContacts([...touched]);

    expect(blockingKeyRepo.getByEntity('apple-contact-2')!.emailNorm).toBe(
      'mary@nasa.ch'
    );
    expect(checkContacts).not.toHaveBeenCalled();
  });
  test('DW-302: an Apple tombstone collects the contact and the port re-keys it', async () => {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', 'Dorothy Vaughan', ?, 1)`
    ).run(
      'apple-contact-3',
      JSON.stringify({ first_name: 'Dorothy', last_name: 'Vaughan' })
    );
    const touched = new Set<string>();
    const store = new AppleLocalStore(
      sourceRecordRepo,
      { resolveEntityId: async () => 'apple-contact-3' },
      'apple',
      touched
    );
    await store.write({
      ident: 'DV:ABPerson',
      payload: { first_name: 'Dorothy', last_name: 'Vaughan', methods: [] },
    });
    touched.clear();

    await store.tombstone('DV:ABPerson');
    expect([...touched]).toEqual(['apple-contact-3']);

    const port = buildContactDedupPort('apple-contacts', {
      blockingKeyService,
    })!;
    expect(blockingKeyRepo.getByEntity('apple-contact-3')).toBeNull();
    await port.rekeyContacts([...touched]);

    expect(blockingKeyRepo.getByEntity('apple-contact-3')).not.toBeNull();
  });

  describe('DW-348: same-source and source-safety read live source records', () => {
    const A_ID = '33333333-3333-4333-8333-333333333333';
    const B_ID = '44444444-4444-4444-8444-444444444444';
    const SHARED = {
      first_name: 'Hedy',
      last_name: 'Lamarr',
      email: 'hedy@lamarr.ch',
      phone: '+41 79 444 55 66',
    };

    function sourceRecord(options: {
      entityId: string;
      connector: 'apple' | 'gmail' | 'manual';
      remoteId: string;
      deleted?: boolean;
    }): void {
      sourceRecordRepo.upsert(
        {
          entityId: options.entityId,
          connector: options.connector,
          source: options.connector,
          remoteId: options.remoteId,
          payload: { first_name: 'Hedy', last_name: 'Lamarr' },
          provenance: options.deleted ? { deleted: true } : {},
          observedAt: Date.now(),
        },
        options.connector
      );
    }

    test('a tombstoned shared connector no longer marks the pair same-source', async () => {
      seedOlderContact(A_ID, SHARED);
      seedOlderContact(B_ID, SHARED);
      sourceRecord({ entityId: A_ID, connector: 'manual', remoteId: 'm-a' });
      // A's deleted Apple card is the only connector the two share.
      sourceRecord({
        entityId: A_ID,
        connector: 'apple',
        remoteId: 'HL-A:ABPerson',
        deleted: true,
      });
      sourceRecord({ entityId: B_ID, connector: 'gmail', remoteId: 'g-b' });
      sourceRecord({
        entityId: B_ID,
        connector: 'apple',
        remoteId: 'HL-B:ABPerson',
      });

      const matcher = new UnifiedDedupMatcher({ sourceRecordRepo });
      const scored = matcher.scorePair(
        { entityId: A_ID, email: SHARED.email },
        { entityId: B_ID, email: SHARED.email },
        { aId: A_ID, bId: B_ID }
      );
      expect(scored.sameSource).toBe(false);

      // The sweep's own guards agree: the auto-band pair goes to the merge.
      await sweep.run({ entityIds: [A_ID], autoMerge: true });
      expect(mergeEntities).toHaveBeenCalledWith({
        primary_entity_id: A_ID,
        duplicate_entity_ids: [B_ID],
        merge_strategy: 'properties',
      });
    });

    test('a live shared connector still marks the pair same-source', () => {
      seedOlderContact(A_ID, SHARED);
      seedOlderContact(B_ID, SHARED);
      sourceRecord({
        entityId: A_ID,
        connector: 'apple',
        remoteId: 'HL-A:ABPerson',
      });
      sourceRecord({
        entityId: B_ID,
        connector: 'apple',
        remoteId: 'HL-B:ABPerson',
      });

      const scored = new UnifiedDedupMatcher({ sourceRecordRepo }).scorePair(
        { entityId: A_ID },
        { entityId: B_ID },
        { aId: A_ID, bId: B_ID }
      );

      expect(scored.sameSource).toBe(true);
    });

    test('a contact whose only source record is tombstoned fails the source-safety check: queued, not auto-merged', async () => {
      seedOlderContact(A_ID, SHARED);
      seedOlderContact(B_ID, SHARED);
      sourceRecord({ entityId: A_ID, connector: 'manual', remoteId: 'm-a' });
      sourceRecord({
        entityId: B_ID,
        connector: 'apple',
        remoteId: 'HL-B:ABPerson',
        deleted: true,
      });

      const result = await sweep.run({ entityIds: [A_ID], autoMerge: true });

      expect(mergeEntities).not.toHaveBeenCalled();
      expect(result.queued).toBe(1);
      expect(pendingGroups()[0].members).toEqual([A_ID, B_ID].sort());
    });
  });

  describe('DW-347: the sweep scores the address a pair shares', () => {
    const A_ID = '55555555-5555-4555-8555-555555555555';
    const B_ID = '66666666-6666-4666-8666-666666666666';

    /** A field score stored on the pending group's members. */
    function fieldScoreOfPendingGroup(field: 'email' | 'phone'): unknown {
      const [group] = pendingGroups();
      expect(group?.members).toEqual([A_ID, B_ID].sort());
      const row = db
        .prepare(
          `SELECT field_scores FROM duplicate_group_members
            WHERE duplicate_group_id = ? AND entity_id = ?`
        )
        .get(group.id, A_ID) as { field_scores: string };
      return (JSON.parse(row.field_scores) as Record<string, unknown>)[field];
    }

    const emailScoreOfPendingGroup = () => fieldScoreOfPendingGroup('email');

    test("a pair that shares only A's non-precedence email scores the email field as a match", async () => {
      // A's precedence email is its singular one; the shared address is
      // only in its list. B holds the shared address alone.
      seedOlderContact(A_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'rosalind@kings.ac.uk',
        emails: ['R.Franklin@Birkbeck.ac.uk'],
      });
      seedOlderContact(B_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'r.franklin@birkbeck.ac.uk',
      });

      const result = await sweep.run({ entityIds: [A_ID], autoMerge: false });

      expect(result.queued).toBe(1);
      expect(emailScoreOfPendingGroup()).toBe(1);
    });

    test('a pair with no shared address scores the email field as before (a mismatch)', async () => {
      // Found through the shared phone; their emails differ.
      seedOlderContact(A_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'rosalind@kings.ac.uk',
        emails: ['rf@kings.ac.uk'],
        phone: '+41 79 777 88 99',
      });
      seedOlderContact(B_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'r.franklin@birkbeck.ac.uk',
        phone: '+41797778899',
      });

      const result = await sweep.run({ entityIds: [A_ID], autoMerge: false });

      expect(result.queued).toBe(1);
      expect(emailScoreOfPendingGroup()).toBe(0);
    });

    test("a pair that shares only A's non-precedence phone scores the phone field as a match", async () => {
      seedOlderContact(A_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'rosalind@kings.ac.uk',
        phone: '+41 79 111 22 33',
        phones: ['+41 79 444 55 66'],
      });
      seedOlderContact(B_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'r.franklin@birkbeck.ac.uk',
        phone: '+41794445566',
      });

      const result = await sweep.run({ entityIds: [A_ID], autoMerge: false });

      expect(result.queued).toBe(1);
      expect(fieldScoreOfPendingGroup('phone')).toBe(1);
    });

    test('a shared-address auto-band pair that shares a connector is queued, not merged', async () => {
      seedOlderContact(A_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'rosalind@kings.ac.uk',
        emails: ['r.franklin@birkbeck.ac.uk'],
      });
      seedOlderContact(B_ID, {
        first_name: 'Rosalind',
        last_name: 'Franklin',
        email: 'r.franklin@birkbeck.ac.uk',
      });
      for (const [entityId, remoteId] of [
        [A_ID, 'RF-A:ABPerson'],
        [B_ID, 'RF-B:ABPerson'],
      ]) {
        sourceRecordRepo.upsert(
          {
            entityId,
            connector: 'apple',
            source: 'apple',
            remoteId,
            payload: { first_name: 'Rosalind', last_name: 'Franklin' },
            provenance: {},
            observedAt: Date.now(),
          },
          'apple'
        );
      }

      const result = await sweep.run({ entityIds: [A_ID], autoMerge: true });

      expect(mergeEntities).not.toHaveBeenCalled();
      expect(result.queued).toBe(1);
      expect(emailScoreOfPendingGroup()).toBe(1);
      // The pair really scored in the auto band: only the guards held it.
      const [group] = pendingGroups();
      const { confidence_score: confidence } = db
        .prepare(`SELECT confidence_score FROM duplicate_groups WHERE id = ?`)
        .get(group.id) as { confidence_score: number };
      expect(confidence).toBeGreaterThanOrEqual(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
    });
  });
});
