/**
 * Comprehensive Database Validation Test for Contact Creation
 *
 * This test validates that the entire contact creation workflow correctly:
 * 1. Creates Contact entity with correct properties
 * 2. Creates Email entities and links them with has_email relations
 * 3. Creates Phone entities and links them with has_phone relations
 * 4. Creates Company entity and links it with works_at relation
 * 5. Stores all properties correctly in the database
 * 6. Maintains data integrity and referential integrity
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../src/types/services';
import { KG_SCHEMA } from '../setup/testSchema';

describe('Contact Creation - Comprehensive Database Validation', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactWorkflowService: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // Ensure clean state
    db.exec('DELETE FROM entities');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM observations');

    dbService = createDatabaseWrapper(db);

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('EU');

    transactionManager = new TransactionManager(dbService);

    const contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );

    contactWorkflowService = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
    });
    await contactWorkflowService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  /**
   * Helper: Query and parse entities
   */
  function queryEntities(type: string) {
    const rows = db
      .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
      .all(type);
    return rows.map((row: any) => ({
      ...row,
      properties: JSON.parse(row.properties),
    }));
  }

  /**
   * Helper: Query relations
   */
  function queryRelations(fromId?: string, relationType?: string) {
    let sql = 'SELECT * FROM relations WHERE 1=1';
    const params: any[] = [];

    if (fromId) {
      sql += ' AND from_entity_id = ?';
      params.push(fromId);
    }

    if (relationType) {
      sql += ' AND relation_type = ?';
      params.push(relationType);
    }

    const rows = db.prepare(sql).all(...params);
    return rows.map((row: any) => ({
      ...row,
      properties: JSON.parse(row.properties),
    }));
  }

  /**
   * Helper: Print database state for debugging
   */
  function printDatabaseState() {
    console.log('\n=== DATABASE STATE ===');

    const entities = db
      .prepare('SELECT * FROM entities WHERE is_current = 1')
      .all();
    console.log(`\nEntities (${entities.length}):`);
    entities.forEach((e: any) => {
      const props = JSON.parse(e.properties);
      console.log(`  - ${e.type} [${e.id}]`, props);
    });

    const relations = db.prepare('SELECT * FROM relations').all();
    console.log(`\nRelations (${relations.length}):`);
    relations.forEach((r: any) => {
      const props = JSON.parse(r.properties);
      console.log(
        `  - ${r.relation_type}: ${r.from_entity_id} -> ${r.to_entity_id}`,
        props
      );
    });

    console.log('======================\n');
  }

  describe('Single Email and Phone', () => {
    it('should create contact with 1 email, 1 phone, 1 company and all relations', async () => {
      // Arrange
      const contactData = {
        first_name: 'Marie',
        last_name: 'Dubois',
        job_title: 'Product Manager',
        company: 'Innovation Labs',
        notes: 'Test contact for validation',
        emails: [
          {
            address: 'marie.dubois@innovation-labs.fr',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+33142505060',
            type: 'mobile',
            is_primary: true,
            country_code: 'FR',
          },
        ],
        meeting_ids: [],
      };

      // Act
      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
        skip_deduplication: false,
      });

      // Debug output
      console.log('\n=== TEST: Single Email and Phone ===');
      console.log('Service result:', {
        success: result.success,
        error: result.error,
        contactId: result.data?.contact.id,
        relationsCount: result.data?.created_relations.length,
      });

      if (!result.success) {
        console.error('FAILURE:', result.error);
        printDatabaseState();
      }

      // Assert service result
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.contact).toBeDefined();
      expect(result.data?.created_relations).toBeDefined();

      const contactId = result.data!.contact.id;

      // Print database state
      printDatabaseState();

      // Validate Contact entity
      const contacts = queryEntities('Contact');
      expect(contacts).toHaveLength(1);
      expect(contacts[0].id).toBe(contactId);
      expect(contacts[0].properties.first_name).toBe('Marie');
      expect(contacts[0].properties.last_name).toBe('Dubois');
      expect(contacts[0].properties.job_title).toBe('Product Manager');
      expect(contacts[0].properties.notes).toBe('Test contact for validation');

      // Validate Email entity
      const emails = queryEntities('Email');
      expect(emails).toHaveLength(1);
      expect(emails[0].properties.address).toBe(
        'marie.dubois@innovation-labs.fr'
      );
      expect(emails[0].properties.type).toBe('work');
      expect(emails[0].properties.is_verified).toBe(false);

      // Validate Phone entity
      const phones = queryEntities('Phone');
      expect(phones).toHaveLength(1);
      expect(phones[0].properties.number).toBe('+33142505060');
      expect(phones[0].properties.type).toBe('mobile');
      expect(phones[0].properties.country_code).toBe('FR');

      // Validate Company entity
      const companies = queryEntities('Company');
      expect(companies).toHaveLength(1);
      expect(companies[0].properties.name).toBe('Innovation Labs');

      // Validate has_email relation
      const emailRelations = queryRelations(contactId, 'has_email');
      expect(emailRelations).toHaveLength(1);
      expect(emailRelations[0].from_entity_id).toBe(contactId);
      expect(emailRelations[0].to_entity_id).toBe(emails[0].id);
      expect(emailRelations[0].properties.is_primary).toBe(true);

      // Validate has_phone relation
      const phoneRelations = queryRelations(contactId, 'has_phone');
      expect(phoneRelations).toHaveLength(1);
      expect(phoneRelations[0].from_entity_id).toBe(contactId);
      expect(phoneRelations[0].to_entity_id).toBe(phones[0].id);
      expect(phoneRelations[0].properties.is_primary).toBe(true);

      // Validate works_at relation
      const worksAtRelations = queryRelations(contactId, 'works_at');
      expect(worksAtRelations).toHaveLength(1);
      expect(worksAtRelations[0].from_entity_id).toBe(contactId);
      expect(worksAtRelations[0].to_entity_id).toBe(companies[0].id);
      expect(worksAtRelations[0].properties.title).toBe('Product Manager');

      // Validate total relations count
      const allRelations = queryRelations(contactId);
      expect(allRelations).toHaveLength(3);

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Multiple Emails and Phones', () => {
    it('should create contact with 3 emails, 2 phones, and link all correctly', async () => {
      const contactData = {
        first_name: 'François',
        last_name: 'Martin',
        job_title: 'Software Engineer',
        company: 'Tech Corp',
        emails: [
          {
            address: 'francois.martin@techcorp.fr',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
          {
            address: 'francois@personal.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
          {
            address: 'f.martin@freelance.fr',
            type: 'other',
            is_primary: false,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+33142505060',
            type: 'mobile',
            is_primary: true,
            country_code: 'FR',
          },
          {
            number: '+33143216789',
            type: 'work',
            is_primary: false,
            country_code: 'FR',
          },
        ],
        meeting_ids: [],
      };

      console.log('\n=== TEST: Multiple Emails and Phones ===');

      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      console.log('Service result:', {
        success: result.success,
        error: result.error,
        relationsCount: result.data?.created_relations.length,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      printDatabaseState();

      // Validate entities
      const emails = queryEntities('Email');
      expect(emails).toHaveLength(3);

      const emailAddresses = emails.map((e) => e.properties.address).sort();
      expect(emailAddresses).toEqual([
        'f.martin@freelance.fr',
        'francois.martin@techcorp.fr',
        'francois@personal.com',
      ]);

      const phones = queryEntities('Phone');
      expect(phones).toHaveLength(2);

      const phoneNumbers = phones.map((p) => p.properties.number).sort();
      expect(phoneNumbers).toEqual(['+33142505060', '+33143216789']);

      // Validate email relations
      const emailRelations = queryRelations(contactId, 'has_email');
      expect(emailRelations).toHaveLength(3);

      const primaryEmailRelation = emailRelations.find(
        (r) => r.properties.is_primary
      );
      expect(primaryEmailRelation).toBeDefined();

      const primaryEmail = emails.find(
        (e) => e.id === primaryEmailRelation!.to_entity_id
      );
      expect(primaryEmail?.properties.address).toBe(
        'francois.martin@techcorp.fr'
      );

      // Validate phone relations
      const phoneRelations = queryRelations(contactId, 'has_phone');
      expect(phoneRelations).toHaveLength(2);

      const primaryPhoneRelation = phoneRelations.find(
        (r) => r.properties.is_primary
      );
      expect(primaryPhoneRelation).toBeDefined();

      const primaryPhone = phones.find(
        (p) => p.id === primaryPhoneRelation!.to_entity_id
      );
      expect(primaryPhone?.properties.number).toBe('+33142505060');

      // Validate company relation
      const companies = queryEntities('Company');
      expect(companies).toHaveLength(1);

      const worksAtRelations = queryRelations(contactId, 'works_at');
      expect(worksAtRelations).toHaveLength(1);
      expect(worksAtRelations[0].to_entity_id).toBe(companies[0].id);

      // Validate total relations (3 emails + 2 phones + 1 company)
      const allRelations = queryRelations(contactId);
      expect(allRelations).toHaveLength(6);

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Contact Without Company', () => {
    it('should create contact with emails and phones but no company', async () => {
      const contactData = {
        first_name: 'Sophie',
        last_name: 'Bernard',
        job_title: '',
        company: '',
        emails: [
          {
            address: 'sophie.bernard@example.fr',
            type: 'personal',
            is_primary: true,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+33145678901',
            type: 'mobile',
            is_primary: true,
            country_code: 'FR',
          },
        ],
        meeting_ids: [],
      };

      console.log('\n=== TEST: Contact Without Company ===');

      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      printDatabaseState();

      // Validate no company entity created
      const companies = queryEntities('Company');
      expect(companies).toHaveLength(0);

      // Validate no works_at relation
      const worksAtRelations = queryRelations(contactId, 'works_at');
      expect(worksAtRelations).toHaveLength(0);

      // Validate email and phone relations exist
      const emailRelations = queryRelations(contactId, 'has_email');
      expect(emailRelations).toHaveLength(1);

      const phoneRelations = queryRelations(contactId, 'has_phone');
      expect(phoneRelations).toHaveLength(1);

      // Total relations should be 2 (1 email + 1 phone)
      const allRelations = queryRelations(contactId);
      expect(allRelations).toHaveLength(2);

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Contact With Only Emails (No Phones)', () => {
    it('should create contact with emails but no phones', async () => {
      const contactData = {
        first_name: 'Pierre',
        last_name: 'Lefebvre',
        job_title: 'Consultant',
        company: 'Consulting Ltd',
        emails: [
          {
            address: 'pierre@consulting.fr',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
          {
            address: 'pierre.lefebvre@personal.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
        ],
        phones: [],
        meeting_ids: [],
      };

      console.log('\n=== TEST: Contact With Only Emails ===');

      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      printDatabaseState();

      // Validate entities
      const emails = queryEntities('Email');
      expect(emails).toHaveLength(2);

      const phones = queryEntities('Phone');
      expect(phones).toHaveLength(0);

      const companies = queryEntities('Company');
      expect(companies).toHaveLength(1);

      // Validate relations
      const emailRelations = queryRelations(contactId, 'has_email');
      expect(emailRelations).toHaveLength(2);

      const phoneRelations = queryRelations(contactId, 'has_phone');
      expect(phoneRelations).toHaveLength(0);

      const worksAtRelations = queryRelations(contactId, 'works_at');
      expect(worksAtRelations).toHaveLength(1);

      // Total relations: 2 emails + 1 company
      const allRelations = queryRelations(contactId);
      expect(allRelations).toHaveLength(3);

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Minimal Contact', () => {
    it('should create contact with only first_name and last_name', async () => {
      const contactData = {
        first_name: 'Minimal',
        last_name: 'Contact',
        job_title: '',
        company: '',
        emails: [],
        phones: [],
        meeting_ids: [],
      };

      console.log('\n=== TEST: Minimal Contact ===');

      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      printDatabaseState();

      // Validate only Contact entity exists
      const contacts = queryEntities('Contact');
      expect(contacts).toHaveLength(1);

      const emails = queryEntities('Email');
      expect(emails).toHaveLength(0);

      const phones = queryEntities('Phone');
      expect(phones).toHaveLength(0);

      const companies = queryEntities('Company');
      expect(companies).toHaveLength(0);

      // Validate no relations created
      const allRelations = queryRelations(contactId);
      expect(allRelations).toHaveLength(0);

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Sequential Contact Creation (Database Accumulation Test)', () => {
    it('should create 5 contacts sequentially without entity duplication', async () => {
      console.log('\n=== TEST: Sequential Contact Creation ===');

      const contactsData = [
        {
          first_name: 'Contact1',
          last_name: 'Test',
          company: 'Company A',
          emails: [
            {
              address: 'contact1@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505060',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
          meeting_ids: [],
        },
        {
          first_name: 'Contact2',
          last_name: 'Test',
          company: 'Company B',
          emails: [
            {
              address: 'contact2@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505061',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
          meeting_ids: [],
        },
        {
          first_name: 'Contact3',
          last_name: 'Test',
          company: 'Company A', // Same company as Contact1 - should reuse
          emails: [
            {
              address: 'contact3@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505062',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
          meeting_ids: [],
        },
        {
          first_name: 'Contact4',
          last_name: 'Test',
          company: 'Company C',
          emails: [
            {
              address: 'contact4@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505063',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
          meeting_ids: [],
        },
        {
          first_name: 'Contact5',
          last_name: 'Test',
          company: 'Company B', // Same company as Contact2 - should reuse
          emails: [
            {
              address: 'contact5@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+33142505064',
              type: 'mobile',
              is_primary: true,
              country_code: 'FR',
            },
          ],
          meeting_ids: [],
        },
      ];

      for (let i = 0; i < contactsData.length; i++) {
        const result = await contactWorkflowService.createContact({
          contact_data: contactsData[i],
          create_relations: true,
        });

        console.log(`Contact ${i + 1} created:`, {
          success: result.success,
          error: result.error,
        });

        expect(result.success).toBe(true);
      }

      printDatabaseState();

      // Validate entity counts
      const contacts = queryEntities('Contact');
      expect(contacts).toHaveLength(5);

      const emails = queryEntities('Email');
      expect(emails).toHaveLength(5);

      const phones = queryEntities('Phone');
      expect(phones).toHaveLength(5);

      const companies = queryEntities('Company');
      expect(companies).toHaveLength(3); // Company A, B, C (A and B reused)

      // Validate company reuse
      const companyNames = companies.map((c) => c.properties.name).sort();
      expect(companyNames).toEqual(['Company A', 'Company B', 'Company C']);

      // Validate total relations (each contact has 3 relations: email, phone, company)
      const allRelations = queryRelations();
      expect(allRelations).toHaveLength(15); // 5 contacts * 3 relations

      console.log('✅ All validations passed!\n');
    });
  });

  describe('Relation Properties Validation', () => {
    it('should store relation properties correctly (is_primary, title)', async () => {
      const contactData = {
        first_name: 'Relations',
        last_name: 'Test',
        job_title: 'Senior Developer',
        company: 'Relations Corp',
        emails: [
          {
            address: 'primary@example.com',
            type: 'work',
            is_primary: true,
            is_verified: true,
          },
          {
            address: 'secondary@example.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+33142505060',
            type: 'mobile',
            is_primary: true,
            country_code: 'FR',
          },
          {
            number: '+33142505061',
            type: 'work',
            is_primary: false,
            country_code: 'FR',
          },
        ],
        meeting_ids: [],
      };

      console.log('\n=== TEST: Relation Properties ===');

      const result = await contactWorkflowService.createContact({
        contact_data: contactData,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      printDatabaseState();

      // Validate email relation properties
      const emailRelations = queryRelations(contactId, 'has_email');
      expect(emailRelations).toHaveLength(2);

      const primaryEmailRel = emailRelations.find(
        (r) => r.properties.is_primary === true
      );
      const secondaryEmailRel = emailRelations.find(
        (r) => r.properties.is_primary === false
      );

      expect(primaryEmailRel).toBeDefined();
      expect(secondaryEmailRel).toBeDefined();

      // Validate phone relation properties
      const phoneRelations = queryRelations(contactId, 'has_phone');
      expect(phoneRelations).toHaveLength(2);

      const primaryPhoneRel = phoneRelations.find(
        (r) => r.properties.is_primary === true
      );
      const secondaryPhoneRel = phoneRelations.find(
        (r) => r.properties.is_primary === false
      );

      expect(primaryPhoneRel).toBeDefined();
      expect(secondaryPhoneRel).toBeDefined();

      // Validate works_at relation has job title
      const worksAtRelations = queryRelations(contactId, 'works_at');
      expect(worksAtRelations).toHaveLength(1);
      expect(worksAtRelations[0].properties.title).toBe('Senior Developer');

      console.log('✅ All validations passed!\n');
    });
  });
});
