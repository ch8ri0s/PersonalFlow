// @vitest-environment node
/**
 * ContactWorkflowService - Source Record Tap Integration Tests (Story 52.1
 * Phase B).
 *
 * Proves that `createContact` fires the raw source-record tap as a
 * side-effect AFTER the existing create-path write, without changing
 * `createContact`'s success/failure semantics or return shape (AC6: zero
 * read regression). Mirrors the harness in
 * ContactWorkflowService.contact-methods.test.ts, with the
 * `contact_source_records` table (Phase A migration
 * 20260707000000-add-contact-source-records) added on top of KG_SCHEMA
 * since the shared testSchema.ts fixture predates Phase A.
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
import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import { FieldProvenanceRepository } from '../../src/repositories/FieldProvenanceRepository';

vi.unmock('better-sqlite3');

// Phase A migration DDL (20260707000000-add-contact-source-records),
// inlined because the shared KG_SCHEMA fixture predates that migration.
const CONTACT_SOURCE_RECORDS_DDL = `
  CREATE TABLE IF NOT EXISTS contact_source_records (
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
  CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
    ON contact_source_records(entity_id);
  CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
    ON contact_source_records(connector, remote_id);
`;

// Migration 20260514000000-create-entity-field-provenance DDL, inlined for
// the same reason as CONTACT_SOURCE_RECORDS_DDL above.
const ENTITY_FIELD_PROVENANCE_DDL = `
  CREATE TABLE IF NOT EXISTS entity_field_provenance (
    entity_id  TEXT    NOT NULL,
    field      TEXT    NOT NULL,
    source     TEXT    NOT NULL,
    confidence REAL    NOT NULL,
    set_at     INTEGER NOT NULL,
    PRIMARY KEY (entity_id, field),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_efp_entity_id ON entity_field_provenance(entity_id);
`;

// Migration 20260710000000-add-contact-field-pins DDL, inlined for the same
// reason as above. The provenance-on-write tap reads pins (52.5 review), so
// the table must exist even though these tests don't pin anything.
const CONTACT_FIELD_PINS_DDL = `
  CREATE TABLE IF NOT EXISTS contact_field_pins (
    entity_id  TEXT    NOT NULL,
    field      TEXT    NOT NULL,
    value      TEXT,
    pinned_at  INTEGER NOT NULL,
    PRIMARY KEY (entity_id, field),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
`;

describe('ContactWorkflowService - Source Record Tap (Story 52.1 Phase B)', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_SOURCE_RECORDS_DDL);
    db.exec(ENTITY_FIELD_PROVENANCE_DDL);
    db.exec(CONTACT_FIELD_PINS_DDL);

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

  test('records a linkedin source record after a successful create, without altering the creation result', async () => {
    const linkedinUrl = 'https://linkedin.com/in/jane-tap-test';

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Tap',
        source: 'linkedin',
        linkedin_url: linkedinUrl,
      },
      skip_deduplication: true,
      create_relations: true,
    });

    // Creation itself is unaffected by the tap.
    expect(result.success).toBe(true);
    expect(result.data!.contact).not.toBeNull();
    expect(result.data!.contact!.id).toBeTruthy();
    expect(result.data!.was_merged).toBe(false);

    const contactId = result.data!.contact!.id;

    // The raw source-record layer recorded the create under 'linkedin'.
    const sourceRecordRepo = new ContactSourceRecordRepository(dbService);
    const record = sourceRecordRepo.getByConnectorRemoteId(
      'linkedin',
      linkedinUrl
    );
    expect(record).not.toBeNull();
    expect(record!.entityId).toBe(contactId);
    expect(record!.connector).toBe('linkedin');
    expect((record!.payload as any).first_name).toBe('Jane');
    expect((record!.provenance as any).method).toBe('create');
  });

  test('does not record a source record when contact_data.source is unrecognized', async () => {
    // 'import' is a valid contact_data.source enum value at the entity
    // schema level, but is not one of the four source-record connectors
    // (linkedin | gmail | apple | manual) — mapSourceToConnector returns
    // null for it, so the tap must no-op.
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'No',
        last_name: 'Source',
        source: 'import',
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const contactId = result.data!.contact!.id;

    const sourceRecordRepo = new ContactSourceRecordRepository(dbService);
    expect(sourceRecordRepo.getByEntity(contactId)).toHaveLength(0);
  });

  test('does not record a source record for check_only requests', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Check',
        last_name: 'Only',
        source: 'linkedin',
        linkedin_url: 'https://linkedin.com/in/check-only',
      },
      check_only: true,
    });

    // No entity is created for check_only when there are no duplicates.
    const sourceRecordRepo = new ContactSourceRecordRepository(dbService);
    const record = sourceRecordRepo.getByConnectorRemoteId(
      'linkedin',
      'https://linkedin.com/in/check-only'
    );
    expect(record).toBeNull();
    // Sanity: the check_only path itself still behaves as before.
    expect(result.success).toBe(true);
  });
});

describe('ContactWorkflowService - Provenance-on-write tap (Story 52.5 Phase B)', () => {
  // Reuses the same harness as the source-record-tap describe block above
  // but is declared separately so it gets its own db/workflow instances.
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(CONTACT_SOURCE_RECORDS_DDL);
    db.exec(ENTITY_FIELD_PROVENANCE_DDL);
    db.exec(CONTACT_FIELD_PINS_DDL);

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

  test('a create writes entity_field_provenance rows whose source matches the source record just written (AC4/AC5)', async () => {
    const linkedinUrl = 'https://linkedin.com/in/jane-provenance-test';

    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Jane',
        last_name: 'Provenance',
        source: 'linkedin',
        linkedin_url: linkedinUrl,
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const contactId = result.data!.contact!.id;

    const provenanceRepo = new FieldProvenanceRepository(dbService);
    const rows = provenanceRepo.getByEntity(contactId);
    expect(rows.length).toBeGreaterThan(0);

    const firstNameRow = rows.find((r) => r.field === 'first_name');
    expect(firstNameRow).toBeDefined();
    // The same create op decided both the raw source record (connector
    // 'linkedin') and this provenance row — they can't disagree (AC4).
    expect(firstNameRow!.source).toBe('linkedin');
  });

  test('does not write provenance when contact_data.source is unrecognized (no source record to derive it from)', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'No',
        last_name: 'Source',
        source: 'import',
      },
      skip_deduplication: true,
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const contactId = result.data!.contact!.id;

    const provenanceRepo = new FieldProvenanceRepository(dbService);
    expect(provenanceRepo.getByEntity(contactId)).toHaveLength(0);
  });

  test('does not record provenance for check_only requests', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Check',
        last_name: 'Only',
        source: 'linkedin',
        linkedin_url: 'https://linkedin.com/in/check-only-provenance',
      },
      check_only: true,
    });

    expect(result.success).toBe(true);
    // No entity id at all for a plain check_only create — nothing to look
    // up, which is itself the assertion: the tap never ran ahead of a
    // real entity existing.
    expect(result.data!.contact).toBeNull();
  });
});
