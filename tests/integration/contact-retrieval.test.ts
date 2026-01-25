/**
 * @vitest-environment node
 *
 * Integration Test: Contact Retrieval
 *
 * Tests the complete flow: Database → EntityService → RelationshipService → SearchService
 * Verifies that contacts are properly created and retrieved with their relations.
 *
 * Uses in-memory test database with fixtures - no dependency on DEV database.
 * Must run in node environment due to better-sqlite3 native module dependency.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real in-memory SQLite for integration tests
// The global mock in service-mocks.ts interferes with real database operations
vi.unmock('better-sqlite3');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';

/**
 * Safely parse properties that may already be an object or a JSON string
 */
function parseProps(props: unknown): Record<string, unknown> {
  if (typeof props === 'object' && props !== null) {
    return props as Record<string, unknown>;
  }
  if (typeof props === 'string') {
    try {
      return JSON.parse(props);
    } catch {
      return {};
    }
  }
  return {};
}

describe('Contact Retrieval Integration Tests', () => {
  let env: KGTestEnvironment;

  // Test fixture data
  const testContacts = [
    {
      type: 'Contact' as const,
      name: 'John Doe',
      data: {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
        bio: 'Experienced developer',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Jane Smith',
      data: {
        first_name: 'Jane',
        last_name: 'Smith',
        job_title: 'Product Manager',
        bio: 'Product strategy expert',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Bob Wilson',
      data: {
        first_name: 'Bob',
        last_name: 'Wilson',
        job_title: 'Designer',
        bio: 'UI/UX specialist',
      },
    },
  ];

  const testEmails = [
    {
      type: 'Email' as const,
      name: 'john.doe@techcorp.com',
      data: { address: 'john.doe@techcorp.com', subtype: 'work' },
    },
    {
      type: 'Email' as const,
      name: 'jane.smith@startupxyz.com',
      data: { address: 'jane.smith@startupxyz.com', subtype: 'work' },
    },
    {
      type: 'Email' as const,
      name: 'jane.personal@gmail.com',
      data: { address: 'jane.personal@gmail.com', subtype: 'personal' },
    },
  ];

  const testPhones = [
    {
      type: 'Phone' as const,
      name: '+1-555-0100',
      data: { number: '+1-555-0100', subtype: 'mobile' },
    },
  ];

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  describe('Contact Entity Retrieval', () => {
    it('should retrieve a contact entity by search', async () => {
      // Create test contact
      const createResult = await env.entityService.createEntity(testContacts[0]);
      expect(createResult.success).toBe(true);

      // Search for contact
      const result = await env.searchService.searchEntities({
        type: 'Contact',
        query: 'John Doe',
        limit: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeGreaterThan(0);

      const john = result.data![0];
      expect(john.type).toBe('Contact');
      expect(john.name).toBe('John Doe');

      const props = parseProps(john.properties);
      expect(props.first_name).toBe('John');
      expect(props.last_name).toBe('Doe');
    });

    it('should retrieve all contacts', async () => {
      // Create all test contacts
      for (const contact of testContacts) {
        const result = await env.entityService.createEntity(contact);
        expect(result.success).toBe(true);
      }

      // Retrieve all contacts
      const result = await env.searchService.searchEntities({
        type: 'Contact',
        limit: 50,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(3);
    });
  });

  describe('Contact-Email Relationships', () => {
    it('should retrieve contact with email relationship', async () => {
      // Create contact
      const contactResult = await env.entityService.createEntity(testContacts[0]);
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Create email
      const emailResult = await env.entityService.createEntity(testEmails[0]);
      expect(emailResult.success).toBe(true);
      const emailId = emailResult.data!.id;

      // Create relationship
      const relationResult = await env.relationshipService.createRelation({
        from: contactId,
        to: emailId,
        type: 'has_email',
        properties: { is_primary: true },
      });
      expect(relationResult.success).toBe(true);

      // Retrieve email relations
      const relationsResult = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toBeDefined();
      expect(relationsResult.data!.length).toBe(1);

      const emailRelation = relationsResult.data![0];
      expect(emailRelation.relation_type).toBe('has_email');

      // Verify email entity
      const fetchedEmail = await env.entityService.getEntity(
        emailRelation.to_entity_id
      );

      expect(fetchedEmail.success).toBe(true);
      const emailProps = parseProps(fetchedEmail.data!.properties);
      expect(emailProps.address).toBe('john.doe@techcorp.com');
    });

    it('should handle contacts with multiple emails', async () => {
      // Create contact (Jane Smith)
      const contactResult = await env.entityService.createEntity(testContacts[1]);
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Create two emails
      const email1Result = await env.entityService.createEntity(testEmails[1]);
      expect(email1Result.success).toBe(true);
      const email1Id = email1Result.data!.id;

      const email2Result = await env.entityService.createEntity(testEmails[2]);
      expect(email2Result.success).toBe(true);
      const email2Id = email2Result.data!.id;

      // Create relationships - first email is primary
      await env.relationshipService.createRelation({
        from: contactId,
        to: email1Id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      await env.relationshipService.createRelation({
        from: contactId,
        to: email2Id,
        type: 'has_email',
        properties: { is_primary: false },
      });

      // Retrieve email relations
      const relationsResult = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(2);

      // Check primary email flag
      const hasPrimary = relationsResult.data!.some((rel) => {
        const props = parseProps(rel.properties);
        return props.is_primary === true || props.is_primary === 1;
      });
      expect(hasPrimary).toBe(true);
    });

    it('should handle contacts with no email', async () => {
      // Create contact without email
      const contactResult = await env.entityService.createEntity(testContacts[2]);
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Retrieve email relations (should be empty)
      const relationsResult = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(0);
    });
  });

  describe('Contact-Phone Relationships', () => {
    it('should retrieve contact with phone relationship', async () => {
      // Create contact
      const contactResult = await env.entityService.createEntity(testContacts[0]);
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Create phone
      const phoneResult = await env.entityService.createEntity(testPhones[0]);
      expect(phoneResult.success).toBe(true);
      const phoneId = phoneResult.data!.id;

      // Create relationship
      await env.relationshipService.createRelation({
        from: contactId,
        to: phoneId,
        type: 'has_phone',
        properties: { is_primary: true },
      });

      // Retrieve phone relations
      const relationsResult = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'has_phone',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(1);

      const phoneRelation = relationsResult.data![0];
      const phoneEntity = await env.entityService.getEntity(
        phoneRelation.to_entity_id
      );

      expect(phoneEntity.success).toBe(true);
      expect(phoneEntity.data!.type).toBe('Phone');

      const phoneProps = parseProps(phoneEntity.data!.properties);
      expect(phoneProps.number).toBe('+1-555-0100');
    });
  });

  describe('Full Contact Data Assembly', () => {
    it('should assemble complete contact with all relations', async () => {
      // Create contact
      const contactResult = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Sarah Connor',
        data: {
          first_name: 'Sarah',
          last_name: 'Connor',
          job_title: 'CEO',
          bio: 'Tech industry leader',
        },
      });
      expect(contactResult.success).toBe(true);
      const contact = contactResult.data!;

      // Create emails
      const email1Result = await env.entityService.createEntity({
        type: 'Email',
        name: 'sarah@skynet.com',
        data: { address: 'sarah@skynet.com', subtype: 'work' },
      });
      const email2Result = await env.entityService.createEntity({
        type: 'Email',
        name: 'sarah.personal@gmail.com',
        data: { address: 'sarah.personal@gmail.com', subtype: 'personal' },
      });

      // Create phone
      const phoneResult = await env.entityService.createEntity({
        type: 'Phone',
        name: '+1-555-9999',
        data: { number: '+1-555-9999', subtype: 'mobile' },
      });

      // Create relationships
      await env.relationshipService.createRelation({
        from: contact.id,
        to: email1Result.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      await env.relationshipService.createRelation({
        from: contact.id,
        to: email2Result.data!.id,
        type: 'has_email',
        properties: { is_primary: false },
      });

      await env.relationshipService.createRelation({
        from: contact.id,
        to: phoneResult.data!.id,
        type: 'has_phone',
        properties: { is_primary: true },
      });

      // Get all relations
      const emailsResult = await env.relationshipService.queryRelations({
        from_entity_id: contact.id,
        relation_type: 'has_email',
      });

      const phonesResult = await env.relationshipService.queryRelations({
        from_entity_id: contact.id,
        relation_type: 'has_phone',
      });

      expect(emailsResult.success).toBe(true);
      expect(phonesResult.success).toBe(true);

      // Assemble full contact object (similar to frontend pattern)
      const contactProps = parseProps(contact.properties);
      const fullContact = {
        id: contact.id,
        first_name: contactProps.first_name,
        last_name: contactProps.last_name,
        job_title: contactProps.job_title,
        bio: contactProps.bio,
        emails: await Promise.all(
          emailsResult.data!.map(async (rel) => {
            const emailEntity = await env.entityService.getEntity(
              rel.to_entity_id
            );
            const emailProps = parseProps(emailEntity.data!.properties);
            const relProps = parseProps(rel.properties);
            return {
              address: emailProps.address,
              subtype: emailProps.subtype,
              is_primary: relProps.is_primary,
            };
          })
        ),
        phones: await Promise.all(
          phonesResult.data!.map(async (rel) => {
            const phoneEntity = await env.entityService.getEntity(
              rel.to_entity_id
            );
            const phoneProps = parseProps(phoneEntity.data!.properties);
            const relProps = parseProps(rel.properties);
            return {
              number: phoneProps.number,
              subtype: phoneProps.subtype,
              is_primary: relProps.is_primary,
            };
          })
        ),
      };

      expect(fullContact.first_name).toBe('Sarah');
      expect(fullContact.last_name).toBe('Connor');
      expect(fullContact.emails.length).toBe(2);
      expect(fullContact.phones.length).toBe(1);
      expect(fullContact.emails.some((e) => e.is_primary)).toBe(true);
    });
  });

  describe('Search Functionality', () => {
    it('should search contacts by partial name', async () => {
      // Create two contacts with similar names
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Roger Federer',
        data: { first_name: 'Roger', last_name: 'Federer' },
      });
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Roger Williams',
        data: { first_name: 'Roger', last_name: 'Williams' },
      });
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Smith',
        data: { first_name: 'John', last_name: 'Smith' },
      });

      const result = await env.searchService.searchEntities({
        type: 'Contact',
        name_contains: 'Roger',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(2);
      expect(result.data!.every((e) => e.name.includes('Roger'))).toBe(true);
    });

    it('should handle case-insensitive search', async () => {
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Michael Scott',
        data: { first_name: 'Michael', last_name: 'Scott' },
      });

      const result = await env.searchService.searchEntities({
        type: 'Contact',
        name_contains: 'michael',
        limit: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThan(0);
    });

    it('should return empty results for non-existent contact', async () => {
      // Create some contacts
      await env.entityService.createEntity(testContacts[0]);

      const result = await env.searchService.searchEntities({
        type: 'Contact',
        name_contains: 'NonExistent Person XYZ',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(0);
    });
  });

  describe('Data Integrity', () => {
    it('should have consistent entity counts after bulk creation', async () => {
      // Create entities
      for (const contact of testContacts) {
        await env.entityService.createEntity(contact);
      }
      for (const email of testEmails) {
        await env.entityService.createEntity(email);
      }
      for (const phone of testPhones) {
        await env.entityService.createEntity(phone);
      }

      // Query counts by type
      const contactsResult = await env.searchService.searchEntities({
        type: 'Contact',
        limit: 100,
      });
      const emailsResult = await env.searchService.searchEntities({
        type: 'Email',
        limit: 100,
      });
      const phonesResult = await env.searchService.searchEntities({
        type: 'Phone',
        limit: 100,
      });

      expect(contactsResult.data!.length).toBe(3);
      expect(emailsResult.data!.length).toBe(3);
      expect(phonesResult.data!.length).toBe(1);
    });

    it('should have valid relation counts', async () => {
      // Create contact with email
      const contactResult = await env.entityService.createEntity(testContacts[0]);
      const emailResult = await env.entityService.createEntity(testEmails[0]);

      await env.relationshipService.createRelation({
        from: contactResult.data!.id,
        to: emailResult.data!.id,
        type: 'has_email',
      });

      // Verify relation was created
      const relations = await env.relationshipService.queryRelations({
        from_entity_id: contactResult.data!.id,
      });

      expect(relations.success).toBe(true);
      expect(relations.data!.length).toBe(1);
    });

    it('should have no orphaned relations', async () => {
      // Create contact and email with relationship
      const contactResult = await env.entityService.createEntity(testContacts[0]);
      const emailResult = await env.entityService.createEntity(testEmails[0]);

      await env.relationshipService.createRelation({
        from: contactResult.data!.id,
        to: emailResult.data!.id,
        type: 'has_email',
      });

      // Verify both entities in relation exist
      const relations = await env.relationshipService.queryRelations({
        from_entity_id: contactResult.data!.id,
      });

      for (const relation of relations.data!) {
        const fromEntity = await env.entityService.getEntity(
          relation.from_entity_id
        );
        const toEntity = await env.entityService.getEntity(
          relation.to_entity_id
        );

        expect(fromEntity.success).toBe(true);
        expect(fromEntity.data).toBeDefined();
        expect(toEntity.success).toBe(true);
        expect(toEntity.data).toBeDefined();
      }
    });
  });
});
