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
import type { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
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

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upDedupMergeTables(db as any);
    await upAggregationRules(db as any);
    await upContactSourceRecords(db as any);
    await upSourceOnContactSourceRecords(db as any);
    await upContactBlockingKeys(db as any);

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

    workflow = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
    });
    await workflow.initialize();

    // The same dedup stack production composes (workflow-services.ts).
    const sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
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
});
