/**
 * TestScenarioBuilder Tests
 *
 * Tests the TestScenarioBuilder and ScenarioPresets for creating
 * complex test scenarios with entities and relationships.
 */

import { describe, it, expect } from 'vitest';
import {
  TestScenarioBuilder,
  ScenarioPresets,
  type BuiltScenario,
  type MockServiceProvider,
} from './TestScenarioBuilder';

describe('TestScenarioBuilder', () => {
  describe('Entity Creation', () => {
    it('should create a contact with default values', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('test', {})
        .build();

      expect(scenario.entities.size).toBe(1);
      const contact = scenario.getEntity('test');
      expect(contact.type).toBe('Contact');
      expect(contact.data.first_name).toBe('Test');
      expect(contact.data.last_name).toBe('Contact');
      expect(contact.id).toBeDefined();
    });

    it('should create a contact with custom values', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          job_title: 'Engineer',
        })
        .build();

      const contact = scenario.getEntity('john');
      expect(contact.data.first_name).toBe('John');
      expect(contact.data.last_name).toBe('Doe');
      expect(contact.data.email).toBe('john@example.com');
      expect(contact.data.job_title).toBe('Engineer');
    });

    it('should create a company entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withCompany('acme', {
          name: 'Acme Corp',
          industry: 'Technology',
          size: 'medium',
        })
        .build();

      const company = scenario.getEntity('acme');
      expect(company.type).toBe('Company');
      expect(company.data.name).toBe('Acme Corp');
      expect(company.data.industry).toBe('Technology');
    });

    it('should create an email entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withEmail('work_email', {
          address: 'work@example.com',
          type: 'work',
          is_primary: true,
        })
        .build();

      const email = scenario.getEntity('work_email');
      expect(email.type).toBe('Email');
      expect(email.data.address).toBe('work@example.com');
      expect(email.data.type).toBe('work');
    });

    it('should create a phone entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withPhone('mobile', {
          number: '+1234567890',
          type: 'mobile',
          is_primary: true,
        })
        .build();

      const phone = scenario.getEntity('mobile');
      expect(phone.type).toBe('Phone');
      expect(phone.data.number).toBe('+1234567890');
    });

    it('should create a tag entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withTag('vip', {
          name: 'VIP',
          color: 'gold',
        })
        .build();

      const tag = scenario.getEntity('vip');
      expect(tag.type).toBe('Tag');
      expect(tag.data.name).toBe('VIP');
    });

    it('should create a meeting entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withMeeting('standup', {
          title: 'Daily Standup',
          status: 'scheduled',
        })
        .build();

      const meeting = scenario.getEntity('standup');
      expect(meeting.type).toBe('Meeting');
      expect(meeting.data.title).toBe('Daily Standup');
    });

    it('should create a generic entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withEntity('custom', 'Note', { content: 'Test note' })
        .build();

      const note = scenario.getEntity('custom');
      expect(note.type).toBe('Note');
      expect(note.data.content).toBe('Test note');
    });

    it('should throw when getting non-existent entity', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('test', {})
        .build();

      expect(() => scenario.getEntity('nonexistent')).toThrow(
        "Entity with alias 'nonexistent' not found"
      );
    });
  });

  describe('Relationship Creation', () => {
    it('should link contact to email', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withEmail('email', { address: 'john@example.com' })
        .linkContactToEmail('john', 'email', { is_primary: true })
        .build();

      expect(scenario.relations.length).toBe(1);
      expect(scenario.relations[0].type).toBe('has_email');
      expect(scenario.relations[0].fromAlias).toBe('john');
      expect(scenario.relations[0].toAlias).toBe('email');
    });

    it('should link contact to phone', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withPhone('phone', { number: '+1234567890' })
        .linkContactToPhone('john', 'phone', { is_primary: true })
        .build();

      expect(scenario.relations[0].type).toBe('has_phone');
    });

    it('should link contact to company', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withCompany('acme', { name: 'Acme Corp' })
        .linkContactToCompany('john', 'acme', {
          position: 'Engineer',
          is_current: true,
        })
        .build();

      expect(scenario.relations[0].type).toBe('works_at');
      expect(scenario.relations[0].properties?.position).toBe('Engineer');
    });

    it('should link contact to tag', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withTag('vip', { name: 'VIP' })
        .linkContactToTag('john', 'vip')
        .build();

      expect(scenario.relations[0].type).toBe('tagged_with');
    });

    it('should link contact to meeting', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withMeeting('standup', { title: 'Standup' })
        .linkContactToMeeting('john', 'standup', {
          role: 'organizer',
          response: 'accepted',
        })
        .build();

      expect(scenario.relations[0].type).toBe('participated_in');
      expect(scenario.relations[0].properties?.role).toBe('organizer');
    });

    it('should create generic relation', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withContact('jane', { first_name: 'Jane' })
        .withRelation('john', 'jane', 'knows', { since: '2020-01-01' })
        .build();

      expect(scenario.relations[0].type).toBe('knows');
      expect(scenario.relations[0].properties?.since).toBe('2020-01-01');
    });
  });

  describe('Duplicate Handling', () => {
    it('should mark contacts as duplicates', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('original', {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        })
        .withContact('duplicate', {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        })
        .markAsDuplicates('original', 'duplicate')
        .build();

      const pairs = scenario.getDuplicatePairs();
      expect(pairs.length).toBe(1);
      expect(pairs[0][0].alias).toBe('original');
      expect(pairs[0][1].alias).toBe('duplicate');
    });
  });

  describe('Bulk Contact Creation', () => {
    it('should create bulk contacts', async () => {
      const scenario = await new TestScenarioBuilder()
        .withBulkContacts(5)
        .build();

      expect(scenario.stats.contactCount).toBe(5);
      expect(scenario.getEntity('bulk_0')).toBeDefined();
      expect(scenario.getEntity('bulk_4')).toBeDefined();
    });

    it('should create bulk contacts with custom prefix', async () => {
      const scenario = await new TestScenarioBuilder()
        .withBulkContacts(3, { prefix: 'import', emailDomain: 'test.com' })
        .build();

      const contact = scenario.getEntity('import_0');
      expect(contact.data.email).toBe('import0@test.com');
    });

    it('should create duplicates at specified indices', async () => {
      const scenario = await new TestScenarioBuilder()
        .withBulkContacts(10)
        .withDuplicatesAt([2, 5])
        .build();

      // Original 10 + 2 duplicates
      expect(scenario.stats.contactCount).toBe(12);
      expect(scenario.stats.duplicatePairCount).toBe(2);

      // Check duplicate entities exist
      expect(scenario.getEntity('bulk_2_dup')).toBeDefined();
      expect(scenario.getEntity('bulk_5_dup')).toBeDefined();
    });

    it('should throw when using withDuplicatesAt without withBulkContacts', async () => {
      expect(() =>
        new TestScenarioBuilder().withDuplicatesAt([1, 2])
      ).toThrow('Call withBulkContacts before withDuplicatesAt');
    });

    it('should throw for duplicate index exceeding bulk count', async () => {
      expect(() =>
        new TestScenarioBuilder()
          .withBulkContacts(5)
          .withDuplicatesAt([10])
      ).toThrow('Duplicate index 10 exceeds bulk count 5');
    });
  });

  describe('Complete Contact Scenario', () => {
    it('should create a complete contact with all relations', async () => {
      const scenario = await new TestScenarioBuilder()
        .withCompleteContact('john', {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1234567890',
          company_name: 'Acme Corp',
          job_title: 'Engineer',
        })
        .build();

      // Contact + Email + Phone + Company = 4 entities
      expect(scenario.entities.size).toBe(4);

      // has_email + has_phone + works_at = 3 relations
      expect(scenario.relations.length).toBe(3);

      // Verify entities exist with correct aliases
      expect(scenario.getEntity('john').type).toBe('Contact');
      expect(scenario.getEntity('john_email').type).toBe('Email');
      expect(scenario.getEntity('john_phone').type).toBe('Phone');
      expect(scenario.getEntity('john_company').type).toBe('Company');
    });
  });

  describe('Merge Conflict Scenario', () => {
    it('should create merge conflict scenario with email and phone conflicts', async () => {
      const scenario = await new TestScenarioBuilder()
        .withMergeConflictScenario('test', {
          conflictFields: ['email', 'phone'],
        })
        .build();

      const primary = scenario.getEntity('test_primary');
      const secondary = scenario.getEntity('test_secondary');

      // Same name
      expect(primary.data.first_name).toBe(secondary.data.first_name);
      expect(primary.data.last_name).toBe(secondary.data.last_name);

      // Different emails and phones
      expect(primary.data.email).not.toBe(secondary.data.email);
      expect(primary.data.phone).not.toBe(secondary.data.phone);

      // Should have email entities linked
      expect(scenario.getEntity('test_primary_email')).toBeDefined();
      expect(scenario.getEntity('test_secondary_email')).toBeDefined();

      // Should be marked as duplicates
      expect(scenario.stats.duplicatePairCount).toBe(1);
    });

    it('should create merge conflict with company conflicts', async () => {
      const scenario = await new TestScenarioBuilder()
        .withMergeConflictScenario('test', {
          conflictFields: ['company'],
        })
        .build();

      expect(scenario.getEntity('test_company_a')).toBeDefined();
      expect(scenario.getEntity('test_company_b')).toBeDefined();
    });
  });

  describe('Built Scenario Helpers', () => {
    it('should get entity by ID', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .build();

      const id = scenario.getEntityId('john');
      expect(id).toBeDefined();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    });

    it('should get all contacts', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withContact('jane', { first_name: 'Jane' })
        .withCompany('acme', { name: 'Acme' })
        .build();

      const contacts = scenario.getAllContacts();
      expect(contacts.length).toBe(2);
      expect(contacts.every(c => c.type === 'Contact')).toBe(true);
    });

    it('should get all companies', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withCompany('acme', { name: 'Acme' })
        .withCompany('startup', { name: 'Startup' })
        .build();

      const companies = scenario.getAllCompanies();
      expect(companies.length).toBe(2);
      expect(companies.every(c => c.type === 'Company')).toBe(true);
    });

    it('should compute correct stats', async () => {
      const scenario = await new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withContact('jane', { first_name: 'Jane' })
        .withCompany('acme', { name: 'Acme' })
        .withEmail('email1', { address: 'a@a.com' })
        .withPhone('phone1', { number: '+1234567890' })
        .linkContactToEmail('john', 'email1')
        .linkContactToCompany('john', 'acme')
        .markAsDuplicates('john', 'jane')
        .build();

      expect(scenario.stats.contactCount).toBe(2);
      expect(scenario.stats.companyCount).toBe(1);
      expect(scenario.stats.emailCount).toBe(1);
      expect(scenario.stats.phoneCount).toBe(1);
      expect(scenario.stats.relationCount).toBe(2);
      expect(scenario.stats.duplicatePairCount).toBe(1);
    });
  });

  describe('toBulkImportItems', () => {
    it('should convert scenario to bulk import items', async () => {
      const builder = new TestScenarioBuilder()
        .withContact('john', { first_name: 'John', last_name: 'Doe' })
        .withCompany('acme', { name: 'Acme Corp' });

      const items = builder.toBulkImportItems();

      expect(items.length).toBe(2);
      expect(items[0].entity_type).toBeDefined();
      expect(items[0].data).toBeDefined();
      expect(items[0].external_id).toBeDefined();
    });
  });

  describe('Reset', () => {
    it('should reset builder state', async () => {
      const builder = new TestScenarioBuilder()
        .withContact('john', { first_name: 'John' })
        .withCompany('acme', { name: 'Acme' });

      builder.reset();

      const scenario = await builder.build();
      expect(scenario.entities.size).toBe(0);
      expect(scenario.relations.length).toBe(0);
    });
  });

  // NOTE: Database persistence tests are skipped in unit tests because better-sqlite3
  // is mocked globally in the test setup. These tests are covered in integration tests
  // where the real database is used (see tests/integration/kg/ for examples).
  // The Mock Service Persistence tests below verify the persistence logic works correctly.
  describe.skip('Database Persistence', () => {
    let db: any;

    beforeEach(() => {
      // This would use real better-sqlite3 in integration tests
      db = null;
    });

    afterEach(() => {
      if (db) db.close();
    });

    it('should persist entities to database', async () => {
      // Covered in integration tests
      expect(true).toBe(true);
    });

    it('should persist relations to database', async () => {
      // Covered in integration tests
      expect(true).toBe(true);
    });

    it('should not persist without persist option', async () => {
      // Covered in integration tests
      expect(true).toBe(true);
    });
  });

  describe('Mock Service Persistence', () => {
    it('should persist entities to mock services', async () => {
      const createdEntities: any[] = [];
      const createdRelations: any[] = [];

      const mockServices: MockServiceProvider = {
        entityService: {
          createEntity: async (type, data) => {
            const entity = { id: `mock-${createdEntities.length}`, type, ...data };
            createdEntities.push(entity);
            return { success: true, data: entity };
          },
        },
        relationshipService: {
          createRelation: async (fromId, toId, type, properties) => {
            const relation = { id: `rel-${createdRelations.length}`, from_entity_id: fromId, to_entity_id: toId, relation_type: type, properties };
            createdRelations.push(relation);
            return { success: true, data: relation };
          },
        },
      };

      await new TestScenarioBuilder(mockServices)
        .withContact('john', { first_name: 'John' })
        .withEmail('email', { address: 'john@example.com' })
        .linkContactToEmail('john', 'email')
        .build({ persist: true });

      expect(createdEntities.length).toBe(2);
      expect(createdRelations.length).toBe(1);
    });
  });
});

describe('ScenarioPresets', () => {
  describe('simpleContactWithRelations', () => {
    it('should create a complete contact scenario', async () => {
      const scenario = await ScenarioPresets.simpleContactWithRelations().build();

      expect(scenario.stats.contactCount).toBe(1);
      expect(scenario.stats.companyCount).toBe(1);
      expect(scenario.stats.emailCount).toBe(1);
      expect(scenario.stats.phoneCount).toBe(1);
      expect(scenario.stats.relationCount).toBe(3);

      const contact = scenario.getEntity('john');
      expect(contact.data.first_name).toBe('John');
      expect(contact.data.last_name).toBe('Doe');
    });
  });

  describe('duplicateContacts', () => {
    it('should create two duplicate contacts', async () => {
      const scenario = await ScenarioPresets.duplicateContacts().build();

      expect(scenario.stats.contactCount).toBe(2);
      expect(scenario.stats.duplicatePairCount).toBe(1);

      const original = scenario.getEntity('original');
      const duplicate = scenario.getEntity('duplicate');
      expect(original.data.email).toBe(duplicate.data.email);
    });
  });

  describe('mergeConflict', () => {
    it('should create contacts with merge conflicts', async () => {
      const scenario = await ScenarioPresets.mergeConflict().build();

      const primary = scenario.getEntity('conflict_primary');
      const secondary = scenario.getEntity('conflict_secondary');

      expect(primary.data.first_name).toBe(secondary.data.first_name);
      expect(primary.data.email).not.toBe(secondary.data.email);
    });
  });

  describe('companyTeam', () => {
    it('should create a team at a company', async () => {
      const scenario = await ScenarioPresets.companyTeam('Acme Corp', 5).build();

      expect(scenario.stats.contactCount).toBe(5);
      expect(scenario.stats.companyCount).toBe(1);
      expect(scenario.stats.relationCount).toBe(5); // 5 works_at relations

      const company = scenario.getEntity('company');
      expect(company.data.name).toBe('Acme Corp');
    });
  });

  describe('bulkImport', () => {
    it('should create bulk import scenario', async () => {
      const scenario = await ScenarioPresets.bulkImport(100, 10).build();

      // 100 original + 10 duplicates
      expect(scenario.stats.contactCount).toBe(110);
      expect(scenario.stats.duplicatePairCount).toBe(10);
    });

    it('should handle zero duplicates', async () => {
      const scenario = await ScenarioPresets.bulkImport(50, 0).build();

      expect(scenario.stats.contactCount).toBe(50);
      expect(scenario.stats.duplicatePairCount).toBe(0);
    });
  });

  describe('meetingWithAttendees', () => {
    it('should create meeting with attendees', async () => {
      const scenario = await ScenarioPresets.meetingWithAttendees(4).build();

      expect(scenario.entities.size).toBe(5); // 1 meeting + 4 contacts
      expect(scenario.stats.relationCount).toBe(4); // 4 participated_in relations

      // First attendee should be organizer
      const firstRelation = scenario.relations.find(
        r => r.fromAlias === 'attendee_0'
      );
      expect(firstRelation?.properties?.role).toBe('organizer');
    });
  });

  describe('contactNetwork', () => {
    it('should create contact network with connections', async () => {
      const scenario = await ScenarioPresets.contactNetwork(5).build();

      expect(scenario.stats.contactCount).toBe(5);
      // Each contact connects to 2 others: 5 * 2 = 10 relations
      expect(scenario.stats.relationCount).toBe(10);

      // Verify "knows" relations exist
      const knowsRelations = scenario.relations.filter(r => r.type === 'knows');
      expect(knowsRelations.length).toBe(10);
    });
  });
});
