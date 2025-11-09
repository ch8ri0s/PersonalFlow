/**
 * Integration Test: Contact Retrieval from DEV Database
 *
 * Tests the complete flow: Database → EntityService → RelationshipService → Frontend
 * Verifies that contacts migrated from legacy schema are properly retrieved with their relations
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { join } from 'path';
import { homedir } from 'os';
import { MainDatabaseService } from '../../src/main/db/MainDatabaseService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipService } from '../../src/services/kg/RelationshipService';
import { SearchService } from '../../src/services/kg/SearchService';

describe('Contact Retrieval Integration Tests', () => {
  let db: MainDatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;

  const DEV_DB_PATH = join(
    homedir(),
    'Library',
    'Application Support',
    'PersonalFlow',
    'database-dev.db'
  );

  beforeAll(async () => {
    // Use actual DEV database
    db = new MainDatabaseService(DEV_DB_PATH);
    await db.initialize();

    // Initialize services with real database
    entityService = new EntityService(db as any);
    await entityService.initialize();

    relationshipService = new RelationshipService(db as any);
    await relationshipService.initialize();

    searchService = new SearchService(db as any);
    await searchService.initialize();
  });

  afterAll(async () => {
    await db.close();
  });

  describe('Contact Entity Retrieval', () => {
    it('should retrieve Roger Federer contact entity', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        query: 'Roger Federer',
        limit: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entities.length).toBeGreaterThan(0);

      const roger = result.data!.entities[0];
      expect(roger.type).toBe('Contact');
      expect(roger.name).toBe('Roger Federer');

      const props = JSON.parse(roger.properties);
      expect(props.first_name).toBe('Roger');
      expect(props.last_name).toBe('Federer');
    });

    it('should retrieve Vlad Dracula contact entity', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        query: 'Vlad Dracula',
        limit: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entities.length).toBeGreaterThan(0);

      const vlad = result.data!.entities[0];
      expect(vlad.type).toBe('Contact');
      expect(vlad.name).toBe('Vlad Dracula');

      const props = JSON.parse(vlad.properties);
      expect(props.first_name).toBe('Vlad');
      expect(props.last_name).toBe('Dracula');
    });

    it('should retrieve all contacts (19 total)', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        limit: 50,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entities.length).toBe(19);
      expect(result.data!.total).toBe(19);
    });
  });

  describe('Contact-Email Relationships', () => {
    it('should retrieve Roger Federer with email relationship', async () => {
      // Find Roger Federer
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'Roger Federer',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const rogerId = contactResult.data!.entities[0].id;

      // Get email relations
      const relationsResult = await relationshipService.getRelations({
        fromEntityId: rogerId,
        relationType: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data).toBeDefined();
      expect(relationsResult.data!.length).toBe(1);

      const emailRelation = relationsResult.data![0];
      expect(emailRelation.relation_type).toBe('has_email');

      // Get the email entity
      const emailResult = await entityService.getEntity({
        id: emailRelation.to_entity_id,
      });

      expect(emailResult.success).toBe(true);
      const emailProps = JSON.parse(emailResult.data!.properties);
      expect(emailProps.address).toBe('john.doe@logitech.com');
    });

    it('should retrieve Roger Fedrer (typo) with correct email', async () => {
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'Roger Fedrer',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const rogerId = contactResult.data!.entities[0].id;

      const relationsResult = await relationshipService.getRelations({
        fromEntityId: rogerId,
        relationType: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(1);

      const emailRelation = relationsResult.data![0];
      const emailResult = await entityService.getEntity({
        id: emailRelation.to_entity_id,
      });

      const emailProps = JSON.parse(emailResult.data!.properties);
      expect(emailProps.address).toBe('roger@rolex.com');
    });

    it('should find contacts with multiple emails', async () => {
      // Dana Scully has 2 emails
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'Dana Scully',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const danaId = contactResult.data!.entities[0].id;

      const relationsResult = await relationshipService.getRelations({
        fromEntityId: danaId,
        relationType: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(2);

      // Check primary email flag
      const hasPrimary = relationsResult.data!.some((rel) => {
        const props = JSON.parse(rel.properties || '{}');
        return props.is_primary === true || props.is_primary === 1;
      });
      expect(hasPrimary).toBe(true);
    });

    it('should handle contacts with no email (Vlad Dracula)', async () => {
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'Vlad Dracula',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const vladId = contactResult.data!.entities[0].id;

      const relationsResult = await relationshipService.getRelations({
        fromEntityId: vladId,
        relationType: 'has_email',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(0);
    });
  });

  describe('Contact-Phone Relationships', () => {
    it('should retrieve One Method contact with phone', async () => {
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'One Method',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.entities[0].id;

      const relationsResult = await relationshipService.getRelations({
        fromEntityId: contactId,
        relationType: 'has_phone',
      });

      expect(relationsResult.success).toBe(true);
      expect(relationsResult.data!.length).toBe(1);

      const phoneRelation = relationsResult.data![0];
      const phoneResult = await entityService.getEntity({
        id: phoneRelation.to_entity_id,
      });

      expect(phoneResult.success).toBe(true);
      expect(phoneResult.data!.type).toBe('Phone');

      const phoneProps = JSON.parse(phoneResult.data!.properties);
      expect(phoneProps.number).toBeDefined();
    });
  });

  describe('Full Contact Data Assembly', () => {
    it('should assemble complete contact with all relations', async () => {
      // Get Many Methods contact (has multiple emails)
      const contactResult = await searchService.searchEntities({
        type: 'Contact',
        query: 'Many Methods',
        limit: 1,
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data!.entities[0];
      const contactProps = JSON.parse(contact.properties);

      // Get all relations
      const emailsResult = await relationshipService.getRelations({
        fromEntityId: contact.id,
        relationType: 'has_email',
      });

      const phonesResult = await relationshipService.getRelations({
        fromEntityId: contact.id,
        relationType: 'has_phone',
      });

      expect(emailsResult.success).toBe(true);
      expect(phonesResult.success).toBe(true);

      // Assemble full contact object (similar to frontend)
      const fullContact = {
        id: contact.id,
        first_name: contactProps.first_name,
        last_name: contactProps.last_name,
        display_name: contactProps.display_name,
        bio: contactProps.bio,
        emails: await Promise.all(
          emailsResult.data!.map(async (rel) => {
            const emailEntity = await entityService.getEntity({
              id: rel.to_entity_id,
            });
            const emailProps = JSON.parse(emailEntity.data!.properties);
            const relProps = JSON.parse(rel.properties || '{}');
            return {
              address: emailProps.address,
              subtype: emailProps.subtype,
              is_primary: relProps.is_primary,
            };
          })
        ),
        phones: await Promise.all(
          phonesResult.data!.map(async (rel) => {
            const phoneEntity = await entityService.getEntity({
              id: rel.to_entity_id,
            });
            const phoneProps = JSON.parse(phoneEntity.data!.properties);
            const relProps = JSON.parse(rel.properties || '{}');
            return {
              number: phoneProps.number,
              subtype: phoneProps.subtype,
              is_primary: relProps.is_primary,
            };
          })
        ),
      };

      expect(fullContact.first_name).toBe('Many');
      expect(fullContact.last_name).toBe('Methods');
      expect(fullContact.emails.length).toBe(2);
      expect(fullContact.emails.some((e) => e.is_primary)).toBe(true);
    });
  });

  describe('Search Functionality', () => {
    it('should search contacts by partial name', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        query: 'Roger',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities.length).toBeGreaterThanOrEqual(2); // Roger Federer + Roger Fedrer
      expect(result.data!.entities.every((e) => e.name.includes('Roger'))).toBe(
        true
      );
    });

    it('should handle case-insensitive search', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        query: 'vlad dracula',
        limit: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities.length).toBeGreaterThan(0);
    });

    it('should return empty results for non-existent contact', async () => {
      const result = await searchService.searchEntities({
        type: 'Contact',
        query: 'NonExistent Person',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data!.entities.length).toBe(0);
    });
  });

  describe('Data Integrity', () => {
    it('should have consistent entity counts', async () => {
      const stats = await db.all(
        'SELECT type, COUNT(*) as count FROM entities GROUP BY type',
        []
      );

      const entityCounts = stats.reduce((acc: any, row: any) => {
        acc[row.type] = row.count;
        return acc;
      }, {});

      expect(entityCounts.Contact).toBe(19);
      expect(entityCounts.Company).toBe(3);
      expect(entityCounts.Email).toBe(9);
      expect(entityCounts.Phone).toBe(1);
      expect(entityCounts.Tag).toBe(15);
    });

    it('should have valid relation counts', async () => {
      const relations = await db.all(
        'SELECT COUNT(*) as count FROM relations',
        []
      );
      expect(relations[0].count).toBe(10);
    });

    it('should have no orphaned relations', async () => {
      const orphans = await db.all(
        `
        SELECT r.id
        FROM relations r
        LEFT JOIN entities e1 ON r.from_entity_id = e1.id
        LEFT JOIN entities e2 ON r.to_entity_id = e2.id
        WHERE e1.id IS NULL OR e2.id IS NULL
      `,
        []
      );

      expect(orphans.length).toBe(0);
    });
  });
});
