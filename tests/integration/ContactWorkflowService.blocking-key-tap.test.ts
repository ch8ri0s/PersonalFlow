// @vitest-environment node
/**
 * ContactWorkflowService - Blocking Key Tap Integration Tests (Story 52.3
 * Phase B).
 *
 * Proves that `createContact` fires the indexed blocking-key population
 * tap as a side-effect AFTER the existing create-path write, without
 * changing `createContact`'s success/failure semantics or return shape.
 * Mirrors the harness in ContactWorkflowService.source-record-tap.test.ts,
 * with the `contact_blocking_keys` table (Phase B migration
 * 20260709000000-add-contact-blocking-keys) added on top of KG_SCHEMA
 * since the shared testSchema.ts fixture predates Phase B.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import { EntityRepository } from '../../src/repositories/EntityRepository';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../src/services/kg/crud';
import { EntityBatchService } from '../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../src/services/kg/validation/EntityValidationService';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { createTransactionEnabledDatabaseWrapper } from '../helpers/facade-factory';
import type { DatabaseService } from '../../src/types/services';
import { KG_SCHEMA } from '../setup/testSchema';
import { BlockingKeyRepository } from '../../src/repositories/BlockingKeyRepository';
import { ContactCreationWorkflow } from '../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow';

vi.unmock('better-sqlite3');

// Phase B migration DDL (20260709000000-add-contact-blocking-keys), inlined
// because the shared KG_SCHEMA fixture predates that migration.
const CONTACT_BLOCKING_KEYS_DDL = `
  CREATE TABLE IF NOT EXISTS contact_blocking_keys (
    entity_id         TEXT PRIMARY KEY,
    email_norm        TEXT,
    phone_e164        TEXT,
    name_dm           TEXT,
    company_domain    TEXT,
    linkedin_url_norm TEXT,
    updated_at        INTEGER NOT NULL,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_cbk_email_norm ON contact_blocking_keys(email_norm);
  CREATE INDEX IF NOT EXISTS idx_cbk_phone_e164 ON contact_blocking_keys(phone_e164);
  CREATE INDEX IF NOT EXISTS idx_cbk_name_dm ON contact_blocking_keys(name_dm);
  CREATE INDEX IF NOT EXISTS idx_cbk_company_domain ON contact_blocking_keys(company_domain);
  CREATE INDEX IF NOT EXISTS idx_cbk_linkedin_url_norm ON contact_blocking_keys(linkedin_url_norm);
  -- DW-340 child keys (20261125120000-add-contact-blocking-key-values).
  CREATE TABLE IF NOT EXISTS contact_blocking_key_values (
    entity_id TEXT NOT NULL,
    kind      TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
    value     TEXT NOT NULL,
    PRIMARY KEY (entity_id, kind, value),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_cbkv_kind_value
    ON contact_blocking_key_values(kind, value);
`;

describe('ContactWorkflowService - Blocking Key Tap (Story 52.3 Phase B)', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_BLOCKING_KEYS_DDL);

    dbService = createTransactionEnabledDatabaseWrapper(db) as DatabaseService;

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

    await entityValidation.initialize();
    await entityCache.initialize();
    await entityCreate.initialize();
    await entityRead.initialize();
    await entityUpdate.initialize();
    await entityLifecycle.initialize();
    await entityCRUD.initialize();
    await entityBatch.initialize();
    await entityQuery.initialize();
    await contactList.initialize();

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
    validationService.setRegion('US');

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
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    db.close();
  });

  test('records blocking keys after a successful create, without altering the creation result', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Tap',
        email: 'jane.tap@example.com',
        phone: '+41791234567',
        company: 'Acme Corp.',
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    expect(result.data!.contact).not.toBeNull();
    expect(result.data!.contact!.id).toBeTruthy();

    const contactId = result.data!.contact!.id;

    const blockingKeyRepo = new BlockingKeyRepository(dbService);
    const keys = blockingKeyRepo.getByEntity(contactId);

    expect(keys).not.toBeNull();
    expect(keys!.emailNorm).toBe('jane.tap@example.com');
    expect(keys!.phoneE164).toBe('+41791234567');
    expect(keys!.companyDomain).toBeTruthy();
  });

  test('records email/phone keys for the plural emails[]/phones[] shape sync and the manual form send', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Paula',
        last_name: 'Plural',
        emails: [
          {
            address: 'paula.other@example.com',
            type: 'other',
            is_primary: false,
          },
          {
            address: 'Paula.Plural@Example.com',
            type: 'work',
            is_primary: true,
          },
        ],
        phones: [{ number: '+41791234567', type: 'mobile', is_primary: true }],
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const keys = new BlockingKeyRepository(dbService).getByEntity(
      result.data!.contact!.id
    );
    expect(keys).not.toBeNull();
    expect(keys!.emailNorm).toBe('paula.plural@example.com');
    expect(keys!.phoneE164).toBe('+41791234567');
  });

  test('keys the first element when no plural entry is flagged primary (LinkedIn capture shape)', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Linus',
        last_name: 'Capture',
        emails: [
          { address: 'linus@example.com', is_primary: false },
          { address: 'linus.alt@example.com', is_primary: false },
        ],
        phones: [],
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const keys = new BlockingKeyRepository(dbService).getByEntity(
      result.data!.contact!.id
    );
    expect(keys!.emailNorm).toBe('linus@example.com');
    expect(keys!.phoneE164).toBeNull();
  });

  test('writes null email/phone keys (but still a row) for empty plural lists', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Empty',
        last_name: 'Lists',
        emails: [],
        phones: [],
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const keys = new BlockingKeyRepository(dbService).getByEntity(
      result.data!.contact!.id
    );
    expect(keys).not.toBeNull();
    expect(keys!.emailNorm).toBeNull();
    expect(keys!.phoneE164).toBeNull();
    expect(keys!.nameDm).not.toBeNull();
  });

  test('does not record blocking keys for check_only requests', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Check',
        last_name: 'Only',
        email: 'check.only@example.com',
      },
      check_only: true,
    });

    expect(result.success).toBe(true);

    // No entity was created, so there is nothing to look up a blocking-key
    // row for — but the tap must not have thrown or otherwise interfered.
    const blockingKeyRepo = new BlockingKeyRepository(dbService);
    const rows = db
      .prepare('SELECT * FROM contact_blocking_keys')
      .all() as any[];
    expect(rows).toHaveLength(0);
    // Sanity: repo itself is usable (no crash from the tap wiring).
    expect(blockingKeyRepo.getByEntity('nonexistent')).toBeNull();
  });

  test('is non-fatal: a repository failure does not break createContact', async () => {
    const upsertSpy = vi
      .spyOn(BlockingKeyRepository.prototype, 'upsert')
      .mockImplementation(() => {
        throw new Error('simulated blocking-key write failure');
      });

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Resilient',
        last_name: 'Contact',
        email: 'resilient@example.com',
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    expect(result.data!.contact!.id).toBeTruthy();

    upsertSpy.mockRestore();
  });

  // ── DW-282: keys recomputed from the STORED contact ─────────────────────

  test('DW-282: an auto-merge at create keys the survivor from its stored state, not the payload', async () => {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES ('survivor-1', 'Contact', 'Sam Survivor', ?, 1)`
    ).run(
      JSON.stringify({
        first_name: 'Sam',
        last_name: 'Survivor',
        email: 'sam.stored@example.com',
        phone: '+41791112233',
      })
    );
    vi.spyOn(
      ContactCreationWorkflow.prototype,
      'createContact'
    ).mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'survivor-1', type: 'Contact' },
        auto_merged: true,
      } as never,
    });

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Sam',
        last_name: 'Survivor',
        email: 'sam.incoming@example.com',
      },
    });

    expect(result.success).toBe(true);
    const keys = new BlockingKeyRepository(dbService).getByEntity('survivor-1');
    expect(keys!.emailNorm).toBe('sam.stored@example.com');
    expect(keys!.phoneE164).toBe('+41791112233');
  });

  test('DW-282: an update that replaces the phone re-keys it; a title-only update keeps the same keys', async () => {
    const created = await workflow.createContact({
      contact_data: {
        first_name: 'Una',
        last_name: 'Update',
        phone: '+41791110000',
      },
      skip_deduplication: true,
      create_relations: false,
    });
    const contactId = created.data!.contact!.id;
    const repo = new BlockingKeyRepository(dbService);
    expect(repo.getByEntity(contactId)!.phoneE164).toBe('+41791110000');

    const phoneUpdate = await workflow.updateContact(contactId, {
      contact_data: { phone: '+41792220000' },
    } as never);
    expect(phoneUpdate.success).toBe(true);
    const afterPhone = repo.getByEntity(contactId)!;
    expect(afterPhone.phoneE164).toBe('+41792220000');

    const titleUpdate = await workflow.updateContact(contactId, {
      contact_data: { title: 'CTO' },
    } as never);
    expect(titleUpdate.success).toBe(true);
    const afterTitle = repo.getByEntity(contactId)!;
    expect({ ...afterTitle }).toEqual({ ...afterPhone });
  });

  test('DW-282: a key write failure never breaks updateContact', async () => {
    const created = await workflow.createContact({
      contact_data: { first_name: 'Rita', last_name: 'Resilient' },
      skip_deduplication: true,
    });
    const upsertSpy = vi
      .spyOn(BlockingKeyRepository.prototype, 'upsert')
      .mockImplementation(() => {
        throw new Error('simulated blocking-key write failure');
      });

    const result = await workflow.updateContact(created.data!.contact!.id, {
      contact_data: { title: 'Engineer' },
    } as never);

    expect(result.success).toBe(true);
    expect(upsertSpy).toHaveBeenCalled();
  });
});
