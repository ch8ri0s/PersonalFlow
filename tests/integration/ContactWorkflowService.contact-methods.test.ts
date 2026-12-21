// @vitest-environment node
/**
 * ContactWorkflowService - Contact Method Entity Creation Integration Tests
 *
 * Validates that contact creation properly propagates contact method entities
 * (Email, Phone, VideoConferenceAccount) and links with existing companies.
 *
 * Focus areas:
 * A. Email entity creation & property persistence
 * B. Phone entity creation & property persistence
 * C. Video account entity creation & property persistence
 * D. Email deduplication (reuse existing Email entity)
 * E. Primary flag propagation on relations
 * F. Contact methods + company in same creation
 * G. create_relations: false opt-out
 * H. Legacy single-field backward compatibility (entity verification)
 * I. Tag entity creation & reuse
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

vi.unmock('better-sqlite3');

describe('ContactWorkflowService - Contact Method Entity Creation', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let workflow: ContactWorkflowService;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipService;
  let searchService: SearchService;

  // DB query helpers
  const getEntitiesByType = (type: string): any[] => {
    const all = db
      .prepare('SELECT * FROM entities WHERE is_current = 1')
      .all() as any[];
    return all.filter((e) => e.type === type);
  };

  const getEntityById = (id: string): any => {
    return db.prepare('SELECT * FROM entities WHERE id = ?').get(id) as any;
  };

  const parseProps = (entity: any): any => {
    if (!entity?.properties) return {};
    return typeof entity.properties === 'string'
      ? JSON.parse(entity.properties)
      : entity.properties;
  };

  const getRelations = (fromId: string, relationType: string): any[] => {
    return db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1'
      )
      .all(fromId, relationType) as any[];
  };

  const getRelationProps = (relation: any): any => {
    if (!relation?.properties) return {};
    return typeof relation.properties === 'string'
      ? JSON.parse(relation.properties)
      : relation.properties;
  };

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
    relationshipService = new RelationshipService(dbService);
    searchService = new SearchService(dbService);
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

  /**
   * A. Email Entity Creation & Property Persistence
   */
  describe('Email Entity Creation', () => {
    test('should create Email entity with correct properties for each email', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Smith',
          emails: [
            {
              address: 'alice.work@corp.com',
              type: 'work',
              is_primary: true,
              is_verified: true,
            },
            {
              address: 'alice.personal@gmail.com',
              type: 'personal',
              is_primary: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Email entities exist in DB with correct properties
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities.length).toBe(2);

      const addresses = emailEntities.map((e) => parseProps(e).address).sort();
      expect(addresses).toEqual([
        'alice.personal@gmail.com',
        'alice.work@corp.com',
      ]);

      // Verify work email properties
      const workEmail = emailEntities.find(
        (e) => parseProps(e).address === 'alice.work@corp.com'
      );
      const workProps = parseProps(workEmail);
      expect(workProps.type).toBe('work');

      // Verify personal email properties
      const personalEmail = emailEntities.find(
        (e) => parseProps(e).address === 'alice.personal@gmail.com'
      );
      const personalProps = parseProps(personalEmail);
      expect(personalProps.type).toBe('personal');
    });

    test('should create has_email relations linking contact to each Email entity', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Jones',
          emails: [
            { address: 'bob@work.com', type: 'work', is_primary: true },
            { address: 'bob@home.com', type: 'personal', is_primary: false },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Verify relations in DB
      const emailRelations = getRelations(contactId, 'has_email');
      expect(emailRelations.length).toBe(2);

      // Verify each relation points to a valid Email entity
      for (const rel of emailRelations) {
        const emailEntity = getEntityById(rel.to_entity_id);
        expect(emailEntity).toBeDefined();
        expect(emailEntity.type).toBe('Email');
      }
    });

    test('should handle contact with no emails (no Email entities created)', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'No',
          last_name: 'Email',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Email').length).toBe(0);

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(0);
    });

    test('should handle single email in array', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Single',
          last_name: 'Email',
          emails: [{ address: 'only@one.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Email').length).toBe(1);

      const emailProps = parseProps(getEntitiesByType('Email')[0]);
      expect(emailProps.address).toBe('only@one.com');
    });
  });

  /**
   * B. Phone Entity Creation & Property Persistence
   */
  describe('Phone Entity Creation', () => {
    test('should create Phone entity with correct properties for each phone', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          phones: [
            {
              number: '+12025551234',
              type: 'mobile',
              is_primary: true,
              country_code: 'US',
            },
            { number: '+12025555678', type: 'work', is_primary: false },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const phoneEntities = getEntitiesByType('Phone');
      expect(phoneEntities.length).toBe(2);

      const numbers = phoneEntities.map((e) => parseProps(e).number).sort();
      expect(numbers).toEqual(['+12025551234', '+12025555678']);

      // Verify mobile phone properties
      const mobilePhone = phoneEntities.find(
        (e) => parseProps(e).number === '+12025551234'
      );
      const mobileProps = parseProps(mobilePhone);
      expect(mobileProps.type).toBe('mobile');
      expect(mobileProps.country_code).toBe('US');
    });

    test('should create has_phone relations linking contact to each Phone entity', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Diana',
          last_name: 'Prince',
          phones: [
            { number: '+12025550001', type: 'work', is_primary: true },
            { number: '+12025550002', type: 'mobile', is_primary: false },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const phoneRelations = getRelations(contactId, 'has_phone');
      expect(phoneRelations.length).toBe(2);

      for (const rel of phoneRelations) {
        const phoneEntity = getEntityById(rel.to_entity_id);
        expect(phoneEntity).toBeDefined();
        expect(phoneEntity.type).toBe('Phone');
      }
    });

    test('should handle contact with no phones', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'No',
          last_name: 'Phone',
          emails: [{ address: 'nophone@test.com', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Phone').length).toBe(0);
    });
  });

  /**
   * C. Video Account Entity Creation & Property Persistence
   */
  describe('Video Account Entity Creation', () => {
    test('should create VideoConferenceAccount entity with all properties', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Eva',
          last_name: 'Green',
          video_accounts: [
            {
              platform: 'zoom' as const,
              account_id: 'eva-zoom-123',
              personal_link: 'https://zoom.us/j/eva123',
              display_name: 'Eva G',
              is_primary: true,
              type: 'work',
            },
            {
              platform: 'teams' as const,
              account_id: 'eva-teams-456',
              is_primary: false,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoEntities = getEntitiesByType('VideoConferenceAccount');
      expect(videoEntities.length).toBe(2);

      // Verify Zoom account properties
      const zoomAccount = videoEntities.find(
        (e) => parseProps(e).platform === 'zoom'
      );
      expect(zoomAccount).toBeDefined();
      const zoomProps = parseProps(zoomAccount);
      expect(zoomProps.account_id).toBe('eva-zoom-123');
      expect(zoomProps.personal_link).toBe('https://zoom.us/j/eva123');
      expect(zoomProps.display_name).toBe('Eva G');

      // Verify Teams account
      const teamsAccount = videoEntities.find(
        (e) => parseProps(e).platform === 'teams'
      );
      expect(teamsAccount).toBeDefined();
      const teamsProps = parseProps(teamsAccount);
      expect(teamsProps.account_id).toBe('eva-teams-456');
    });

    test('should create has_video_account relations', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Frank',
          last_name: 'Castle',
          video_accounts: [
            {
              platform: 'zoom' as const,
              account_id: 'frank-zoom',
              is_primary: true,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const videoRelations = getRelations(contactId, 'has_video_account');
      expect(videoRelations.length).toBe(1);

      const videoEntity = getEntityById(videoRelations[0].to_entity_id);
      expect(videoEntity.type).toBe('VideoConferenceAccount');
    });
  });

  /**
   * D. Email Deduplication (reuse existing Email entity)
   */
  describe('Email Entity Deduplication', () => {
    test('should reuse existing Email entity when same address already exists', async () => {
      // Create first contact with an email
      const result1 = await workflow.createContact({
        contact_data: {
          first_name: 'First',
          last_name: 'User',
          emails: [
            { address: 'shared@company.com', type: 'work', is_primary: true },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(result1.success).toBe(true);

      const emailCountAfterFirst = getEntitiesByType('Email').length;
      expect(emailCountAfterFirst).toBe(1);

      // Create second contact with same email address
      const result2 = await workflow.createContact({
        contact_data: {
          first_name: 'Second',
          last_name: 'User',
          emails: [
            {
              address: 'shared@company.com',
              type: 'personal',
              is_primary: true,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(result2.success).toBe(true);

      // Email entity should be reused (not duplicated)
      const emailCountAfterSecond = getEntitiesByType('Email').length;
      expect(emailCountAfterSecond).toBe(1);

      // Both contacts should have has_email relations to the SAME Email entity
      const contact1Id = result1.data!.contact.id;
      const contact2Id = result2.data!.contact.id;

      const rels1 = getRelations(contact1Id, 'has_email');
      const rels2 = getRelations(contact2Id, 'has_email');

      expect(rels1.length).toBe(1);
      expect(rels2.length).toBe(1);
      expect(rels1[0].to_entity_id).toBe(rels2[0].to_entity_id);
    });

    test('should create separate Email entities for different addresses', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Multi',
          last_name: 'Email',
          emails: [
            { address: 'work@corp.com', type: 'work', is_primary: true },
            {
              address: 'home@personal.com',
              type: 'personal',
              is_primary: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailEntities = getEntitiesByType('Email');
      const addresses = emailEntities.map((e) => parseProps(e).address).sort();
      expect(addresses).toEqual(['home@personal.com', 'work@corp.com']);
    });
  });

  /**
   * E. Primary Flag Propagation on Relations
   */
  describe('Primary Flag Propagation', () => {
    test('should propagate is_primary flag on email relations', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Primary',
          last_name: 'Test',
          emails: [
            { address: 'primary@test.com', type: 'work', is_primary: true },
            {
              address: 'secondary@test.com',
              type: 'personal',
              is_primary: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const emailRelations = getRelations(contactId, 'has_email');
      expect(emailRelations.length).toBe(2);

      // Find the relation to the primary email
      const primaryEmailEntity = getEntitiesByType('Email').find(
        (e) => parseProps(e).address === 'primary@test.com'
      );
      const secondaryEmailEntity = getEntitiesByType('Email').find(
        (e) => parseProps(e).address === 'secondary@test.com'
      );

      const primaryRel = emailRelations.find(
        (r) => r.to_entity_id === primaryEmailEntity!.id
      );
      const secondaryRel = emailRelations.find(
        (r) => r.to_entity_id === secondaryEmailEntity!.id
      );

      expect(getRelationProps(primaryRel).is_primary).toBe(true);
      expect(getRelationProps(secondaryRel).is_primary).toBe(false);
    });

    test('should propagate is_primary flag on phone relations', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Phone',
          last_name: 'Primary',
          phones: [
            { number: '+12025551111', type: 'mobile', is_primary: true },
            { number: '+12025552222', type: 'work', is_primary: false },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const phoneRelations = getRelations(contactId, 'has_phone');
      expect(phoneRelations.length).toBe(2);

      // Verify primary flag on each relation
      const primaryPhoneEntity = getEntitiesByType('Phone').find(
        (e) => parseProps(e).number === '+12025551111'
      );
      const primaryRel = phoneRelations.find(
        (r) => r.to_entity_id === primaryPhoneEntity!.id
      );
      expect(getRelationProps(primaryRel).is_primary).toBe(true);
    });

    test('should propagate is_primary flag on video account relations', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Video',
          last_name: 'Primary',
          video_accounts: [
            {
              platform: 'zoom' as const,
              account_id: 'zoom1',
              is_primary: true,
            },
            {
              platform: 'teams' as const,
              account_id: 'teams1',
              is_primary: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const videoRelations = getRelations(contactId, 'has_video_account');
      expect(videoRelations.length).toBe(2);

      const zoomEntity = getEntitiesByType('VideoConferenceAccount').find(
        (e) => parseProps(e).platform === 'zoom'
      );
      const zoomRel = videoRelations.find(
        (r) => r.to_entity_id === zoomEntity!.id
      );
      expect(getRelationProps(zoomRel).is_primary).toBe(true);
    });
  });

  /**
   * F. Contact Methods + Company in Same Creation
   */
  describe('Full Contact Creation with All Methods + Company', () => {
    test('should create all entity types and relations in one workflow call', async () => {
      // Pre-create company to test linking
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Mega Corp', industry: 'Technology' },
      });
      expect(companyResult.success).toBe(true);
      const companyId = companyResult.data!.id;

      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Complete',
          last_name: 'Contact',
          emails: [
            {
              address: 'complete@megacorp.com',
              type: 'work',
              is_primary: true,
            },
            {
              address: 'complete@home.com',
              type: 'personal',
              is_primary: false,
            },
          ],
          phones: [
            { number: '+12025559999', type: 'mobile', is_primary: true },
          ],
          video_accounts: [
            {
              platform: 'zoom' as const,
              account_id: 'complete-zoom',
              is_primary: true,
            },
          ],
          tags: ['VIP', 'Partner'],
          company_id: companyId,
          job_title: 'VP Engineering',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Verify all entity types created
      expect(getEntitiesByType('Contact').length).toBe(1);
      expect(getEntitiesByType('Email').length).toBeGreaterThanOrEqual(1);
      expect(getEntitiesByType('Email').length).toBeLessThanOrEqual(2);
      expect(getEntitiesByType('Phone').length).toBe(1);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(1);
      expect(getEntitiesByType('Company').length).toBe(1); // Reused, not duplicated

      // Verify all relation types created
      const emailRels = getRelations(contactId, 'has_email');
      const phoneRels = getRelations(contactId, 'has_phone');
      const videoRels = getRelations(contactId, 'has_video_account');
      const worksAtRels = getRelations(contactId, 'works_at');
      const tagRels = getRelations(contactId, 'tagged_with');

      expect(emailRels.length).toBe(2);
      expect(phoneRels.length).toBe(1);
      expect(videoRels.length).toBe(1);
      expect(worksAtRels.length).toBe(1);
      expect(tagRels.length).toBeGreaterThanOrEqual(1);

      // Verify works_at points to existing company (not a new one)
      expect(worksAtRels[0].to_entity_id).toBe(companyId);

      // Verify works_at relation has job title
      const worksAtProps = getRelationProps(worksAtRels[0]);
      expect(worksAtProps.title).toBe('VP Engineering');
    });

    test('should create new company when company name given with contact methods', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'New',
          last_name: 'Hire',
          emails: [
            { address: 'newhire@startup.io', type: 'work', is_primary: true },
          ],
          phones: [{ number: '+12025550101', type: 'work', is_primary: true }],
          company: 'Brand New Startup',
          job_title: 'Founder',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Company should be created
      const companies = getEntitiesByType('Company');
      expect(companies.length).toBe(1);
      expect(companies[0].name).toBe('Brand New Startup');

      // All relations should exist
      expect(getRelations(contactId, 'has_email').length).toBe(1);
      expect(getRelations(contactId, 'has_phone').length).toBe(1);
      expect(getRelations(contactId, 'works_at').length).toBe(1);

      // works_at should point to the new company
      const worksAtRels = getRelations(contactId, 'works_at');
      expect(worksAtRels[0].to_entity_id).toBe(companies[0].id);
    });
  });

  /**
   * G. create_relations: false Opt-Out
   */
  describe('create_relations: false', () => {
    test('should not create any contact method entities when opted out', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'NoRels',
          last_name: 'Contact',
          emails: [
            { address: 'norels@test.com', type: 'work', is_primary: true },
          ],
          phones: [{ number: '+12025550303', type: 'work', is_primary: true }],
          company: 'Some Company',
          tags: ['SomeTag'],
        },
        skip_deduplication: true,
        create_relations: false,
      });

      expect(result.success).toBe(true);

      // Contact entity should exist
      expect(getEntitiesByType('Contact').length).toBe(1);

      // No contact method entities should be created
      expect(getEntitiesByType('Email').length).toBe(0);
      expect(getEntitiesByType('Phone').length).toBe(0);
      expect(getEntitiesByType('Company').length).toBe(0);
      expect(getEntitiesByType('Tag').length).toBe(0);

      // No relations should exist
      expect(result.data!.created_relations.length).toBe(0);
    });
  });

  /**
   * H. Legacy Single-Field Backward Compatibility (entity-level verification)
   */
  describe('Legacy Single-Field Format - Entity Verification', () => {
    test('should create Email entity from legacy single email string', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Legacy',
          last_name: 'Email',
          email: 'legacy@old-format.com',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities.length).toBe(1);

      const emailProps = parseProps(emailEntities[0]);
      expect(emailProps.address).toBe('legacy@old-format.com');
      expect(emailProps.type).toBe('work'); // Default type

      // Verify relation exists
      const contactId = result.data!.contact.id;
      const emailRels = getRelations(contactId, 'has_email');
      expect(emailRels.length).toBe(1);
      expect(getRelationProps(emailRels[0]).is_primary).toBe(true);
    });

    test('should create Phone entity from legacy single phone string', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Legacy',
          last_name: 'Phone',
          phone: '+12025550404',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const phoneEntities = getEntitiesByType('Phone');
      expect(phoneEntities.length).toBe(1);

      const phoneProps = parseProps(phoneEntities[0]);
      expect(phoneProps.number).toBe('+12025550404');
      expect(phoneProps.type).toBe('work'); // Default type

      // Verify relation
      const contactId = result.data!.contact.id;
      const phoneRels = getRelations(contactId, 'has_phone');
      expect(phoneRels.length).toBe(1);
      expect(getRelationProps(phoneRels[0]).is_primary).toBe(true);
    });

    test('should handle both legacy single fields and array fields together', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Mixed',
          last_name: 'Format',
          email: 'single@legacy.com', // Legacy single field
          emails: [
            { address: 'array@modern.com', type: 'work', is_primary: true },
          ], // Array field
          phone: '+12025550505', // Legacy single field
          phones: [
            { number: '+12025550606', type: 'mobile', is_primary: true },
          ], // Array field
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Both array emails + legacy email should create entities
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities.length).toBeGreaterThanOrEqual(2);

      // Both array phones + legacy phone should create entities
      const phoneEntities = getEntitiesByType('Phone');
      expect(phoneEntities.length).toBe(2);
    });
  });

  /**
   * I. Tag Entity Creation & Reuse
   */
  describe('Tag Entity Creation', () => {
    test('should create Tag entities for each tag', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Tagged',
          last_name: 'Person',
          tags: ['Client', 'Priority'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const tagRelations = getRelations(contactId, 'tagged_with');
      expect(tagRelations.length).toBeGreaterThanOrEqual(1);

      // Verify Tag entities exist
      const tagEntities = getEntitiesByType('Tag');
      expect(tagEntities.length).toBeGreaterThanOrEqual(1);
    });

    test('should reuse existing Tag entity with same name', async () => {
      // Create first contact with tag
      const result1 = await workflow.createContact({
        contact_data: {
          first_name: 'First',
          last_name: 'Tagged',
          tags: ['SharedTag'],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(result1.success).toBe(true);

      const tagCountAfterFirst = getEntitiesByType('Tag').length;

      // Create second contact with same tag
      const result2 = await workflow.createContact({
        contact_data: {
          first_name: 'Second',
          last_name: 'Tagged',
          tags: ['SharedTag'],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(result2.success).toBe(true);

      // Tag entity should be reused
      const tagCountAfterSecond = getEntitiesByType('Tag').length;
      expect(tagCountAfterSecond).toBe(tagCountAfterFirst);

      // Both contacts should have tagged_with relations
      const contact1Id = result1.data!.contact.id;
      const contact2Id = result2.data!.contact.id;

      const rels1 = getRelations(contact1Id, 'tagged_with');
      const rels2 = getRelations(contact2Id, 'tagged_with');

      expect(rels1.length).toBeGreaterThanOrEqual(1);
      expect(rels2.length).toBeGreaterThanOrEqual(1);
    });

    test('should handle empty tags array (no Tag entities created)', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'No',
          last_name: 'Tags',
          tags: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Tag').length).toBe(0);
    });
  });

  /**
   * J. Edge Cases
   */
  describe('Edge Cases', () => {
    test('should handle contact with all empty arrays', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Empty',
          last_name: 'Arrays',
          emails: [],
          phones: [],
          video_accounts: [],
          tags: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Email').length).toBe(0);
      expect(getEntitiesByType('Phone').length).toBe(0);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(0);
      expect(getEntitiesByType('Tag').length).toBe(0);
      expect(result.data!.created_relations.length).toBe(0);
    });

    test('should handle contact with many emails (5+)', async () => {
      const emails = Array.from({ length: 5 }, (_, i) => ({
        address: `user${i}@domain${i}.com`,
        type: 'work' as const,
        is_primary: i === 0,
      }));

      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Many',
          last_name: 'Emails',
          emails,
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(5);
      expect(getEntitiesByType('Email').length).toBe(5);
    });

    test('should default is_primary to false when not specified', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Default',
          last_name: 'Primary',
          emails: [{ address: 'noprimary@test.com', type: 'work' }], // No is_primary specified
          phones: [{ number: '+12025550707', type: 'work' }], // No is_primary specified
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const emailRels = getRelations(contactId, 'has_email');
      expect(emailRels.length).toBe(1);
      expect(getRelationProps(emailRels[0]).is_primary).toBe(false);

      const phoneRels = getRelations(contactId, 'has_phone');
      expect(phoneRels.length).toBe(1);
      expect(getRelationProps(phoneRels[0]).is_primary).toBe(false);
    });

    test('should default type to work when not specified on email', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Default',
          last_name: 'Type',
          emails: [{ address: 'notype@test.com', is_primary: true }], // No type specified
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const emailRels = getRelations(contactId, 'has_email');
      expect(getRelationProps(emailRels[0]).type).toBe('work');

      const emailEntity = getEntitiesByType('Email')[0];
      expect(parseProps(emailEntity).type).toBe('work');
    });

    test('should create company by name and link even with only company field (no emails/phones)', async () => {
      const result = await workflow.createContact({
        contact_data: {
          first_name: 'Company',
          last_name: 'Only',
          company: 'Lonely Corp',
          job_title: 'Sole Employee',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Company should be created
      expect(getEntitiesByType('Company').length).toBe(1);

      // works_at should exist
      const worksAtRels = getRelations(contactId, 'works_at');
      expect(worksAtRels.length).toBe(1);

      // No email or phone entities
      expect(getEntitiesByType('Email').length).toBe(0);
      expect(getEntitiesByType('Phone').length).toBe(0);
    });
  });
});
