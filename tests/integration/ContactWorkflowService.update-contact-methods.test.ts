// @vitest-environment node
/**
 * Regression tests for ContactWorkflowService.updateContact - the
 * edit-contact-methods flow that caused the "delete silently drops and
 * a similar entry appears" bug.
 *
 * Bug had three parts:
 *   1. ContactHydrationService dropped the has_email/has_phone related
 *      entity id, so the renderer got synthetic ids like "email-0".
 *      Deleting an email produced remove_emails: ["email-0"] which matched
 *      no real relation and silently no-op'd.
 *   2. transformContactToFrontend papered over the missing id with a
 *      synthetic fallback, hiding the problem.
 *   3. update_emails / update_phones only updated relation properties
 *      (is_primary, type). Changing an address or number was dropped.
 *
 * These tests exercise updateContact through the real hydration path so
 * the synthetic-id trap cannot return.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import { ContactHydrationService } from '../../src/services/kg/contacts/ContactHydrationService';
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

vi.unmock('better-sqlite3');

describe('ContactWorkflowService.updateContact - contact method edits', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;
  let entityService: EntityServiceFacade;
  let hydration: ContactHydrationService;

  const getRelations = (fromId: string, relationType: string): any[] =>
    db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1'
      )
      .all(fromId, relationType) as any[];

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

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

    entityService = new EntityServiceFacade(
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

    hydration = new ContactHydrationService(dbService as any);
    await hydration.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    db.close();
  });

  async function createContactWithTwoEmails() {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Edit',
        last_name: 'Target',
        emails: [
          { address: 'keep@example.com', type: 'work', is_primary: true },
          {
            address: 'remove@example.com',
            type: 'personal',
            is_primary: false,
          },
        ],
      },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(result.success).toBe(true);
    return result.data!.contact.id;
  }

  async function getHydratedMethods(contactId: string) {
    const contactResult = await entityService.getEntity(contactId);
    expect(contactResult.success).toBe(true);
    const hydrated = await hydration.hydrateContact(contactResult.data!, {
      includeEmails: true,
      includePhones: true,
      includeCompany: false,
      includeMeetingIds: false,
    });
    expect(hydrated.success).toBe(true);
    return {
      emails: (hydrated.data!.properties as any).emails || [],
      phones: (hydrated.data!.properties as any).phones || [],
    };
  }

  test('hydration includes the Email entity id (regression for synthetic email-<idx> fallback)', async () => {
    const contactId = await createContactWithTwoEmails();
    const { emails } = await getHydratedMethods(contactId);

    expect(emails.length).toBe(2);
    for (const e of emails) {
      // Real uuid-shaped id, not a synthetic "email-<idx>" fallback. A
      // synthetic id would round-trip into remove_emails/update_emails and
      // silently no-op on the backend.
      expect(typeof e.id).toBe('string');
      expect(e.id).not.toMatch(/^email-\d+$/);
      expect(e.id.length).toBeGreaterThan(8);
    }
  });

  test('hydration includes the Phone entity id', async () => {
    const result = await workflow.createContact({
      contact_data: {
        first_name: 'Phone',
        last_name: 'Owner',
        phones: [
          { number: '+12025550001', type: 'mobile', is_primary: true },
          { number: '+12025550002', type: 'work', is_primary: false },
        ],
      },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(result.success).toBe(true);

    const { phones } = await getHydratedMethods(result.data!.contact.id);
    expect(phones.length).toBe(2);
    for (const p of phones) {
      expect(typeof p.id).toBe('string');
      expect(p.id).not.toMatch(/^phone-\d+$/);
      expect(p.id.length).toBeGreaterThan(8);
    }
  });

  test('remove_emails removes the has_email relation when given the real id', async () => {
    const contactId = await createContactWithTwoEmails();
    const { emails: before } = await getHydratedMethods(contactId);
    const toRemove = before.find(
      (e: any) => e.address === 'remove@example.com'
    );
    expect(toRemove).toBeDefined();

    const updateResult = await workflow.updateContact(contactId, {
      remove_emails: [toRemove.id],
    });
    expect(updateResult.success).toBe(true);

    const { emails: after } = await getHydratedMethods(contactId);
    expect(after.length).toBe(1);
    expect(after[0].address).toBe('keep@example.com');

    const remaining = getRelations(contactId, 'has_email');
    expect(remaining.length).toBe(1);
    expect(remaining[0].to_entity_id).toBe(
      before.find((e: any) => e.address === 'keep@example.com').id
    );
  });

  test('update_emails with a changed address rewrites the Email entity (regression: address edits were dropped)', async () => {
    const contactId = await createContactWithTwoEmails();
    const { emails: before } = await getHydratedMethods(contactId);
    const target = before.find((e: any) => e.address === 'keep@example.com');
    expect(target).toBeDefined();

    const updateResult = await workflow.updateContact(contactId, {
      update_emails: [
        {
          id: target.id,
          address: 'keep-renamed@example.com',
          type: 'work',
          is_primary: true,
        },
      ],
    });
    expect(updateResult.success).toBe(true);

    // Two relations still, no add/remove happened
    expect(getRelations(contactId, 'has_email').length).toBe(2);

    const { emails: after } = await getHydratedMethods(contactId);
    const renamed = after.find((e: any) => e.id === target.id);
    expect(renamed).toBeDefined();
    expect(renamed.address).toBe('keep-renamed@example.com');
  });

  test('update_phones with a changed number rewrites the Phone entity', async () => {
    const create = await workflow.createContact({
      contact_data: {
        first_name: 'Phone',
        last_name: 'Editor',
        phones: [{ number: '+12025550001', type: 'mobile', is_primary: true }],
      },
      skip_deduplication: true,
      create_relations: true,
    });
    const contactId = create.data!.contact.id;

    const { phones: before } = await getHydratedMethods(contactId);
    expect(before.length).toBe(1);

    const updateResult = await workflow.updateContact(contactId, {
      update_phones: [
        {
          id: before[0].id,
          number: '+12025559999',
          type: 'mobile',
          is_primary: true,
        },
      ],
    });
    expect(updateResult.success).toBe(true);

    const { phones: after } = await getHydratedMethods(contactId);
    expect(after.length).toBe(1);
    expect(after[0].id).toBe(before[0].id);
    expect(after[0].number).toBe('+12025559999');
  });

  test('createContact normalizes phone numbers to E.164 and stores country', async () => {
    // Swiss national-format number, with the country_code hint that the
    // renderer passes through when the user has selected a region.
    const create = await workflow.createContact({
      contact_data: {
        first_name: 'Swiss',
        last_name: 'Resident',
        phones: [
          {
            number: '077 435 39 34',
            type: 'mobile',
            is_primary: true,
            country_code: 'CH',
          },
        ],
      },
      skip_deduplication: true,
      create_relations: true,
    });
    expect(create.success).toBe(true);

    const { phones } = await getHydratedMethods(create.data!.contact.id);
    expect(phones).toHaveLength(1);
    expect(phones[0].number).toBe('+41774353934');
    expect(phones[0].country).toBe('CH');
  });

  test('update_phones normalizes a changed number to E.164', async () => {
    const create = await workflow.createContact({
      contact_data: {
        first_name: 'Renumbered',
        last_name: 'Contact',
        phones: [
          {
            number: '+41774353934',
            type: 'mobile',
            is_primary: true,
          },
        ],
      },
      skip_deduplication: true,
      create_relations: true,
    });
    const contactId = create.data!.contact.id;
    const { phones: before } = await getHydratedMethods(contactId);
    expect(before[0].number).toBe('+41774353934');

    // User types a new French number in national format. Without the
    // country hint the parser needs to see the + to detect France,
    // so we pass an international-format string — this matches the
    // renderer's on-blur normalized value.
    const updateResult = await workflow.updateContact(contactId, {
      update_phones: [
        {
          id: before[0].id,
          number: '+33 6 12 34 56 78',
          type: 'mobile',
          is_primary: true,
        },
      ],
    });
    expect(updateResult.success).toBe(true);

    const { phones: after } = await getHydratedMethods(contactId);
    expect(after[0].number).toBe('+33612345678');
    expect(after[0].country).toBe('FR');
  });

  test('full edit round-trip: delete one, edit one, add one - no ghosts, no duplicates', async () => {
    const contactId = await createContactWithTwoEmails();
    const { emails: before } = await getHydratedMethods(contactId);

    const keep = before.find((e: any) => e.address === 'keep@example.com');
    const remove = before.find((e: any) => e.address === 'remove@example.com');
    expect(keep && remove).toBeTruthy();

    // Mirrors the renderer's computeEmailDiff when the user deletes
    // `remove`, renames `keep`, and adds a brand-new email.
    const updateResult = await workflow.updateContact(contactId, {
      remove_emails: [remove.id],
      update_emails: [
        {
          id: keep.id,
          address: 'keep-v2@example.com',
          type: 'work',
          is_primary: true,
        },
      ],
      add_emails: [
        { address: 'new@example.com', type: 'personal', is_primary: false },
      ],
    });
    expect(updateResult.success).toBe(true);

    const { emails: after } = await getHydratedMethods(contactId);
    const addresses = after.map((e: any) => e.address).sort();
    // Exactly two. The pre-fix symptom (delete no-op + add) produced three:
    // ['keep-v2@example.com', 'new@example.com', 'remove@example.com'].
    expect(addresses).toEqual(['keep-v2@example.com', 'new@example.com']);
    expect(after.length).toBe(2);
  });
});
