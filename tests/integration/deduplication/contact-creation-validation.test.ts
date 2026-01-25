/**
 * Contact Creation and Deduplication Validation Tests
 *
 * These tests verify:
 * 1. Contact creation workflow works correctly
 * 2. Test database is properly populated with edge case data
 * 3. Deduplication logic can find expected duplicates
 *
 * @module tests/integration/deduplication/contact-creation-validation
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
  getEntitiesByType,
  countEntitiesByType,
} from '../../helpers/test-database';
import { EntityFactory } from '../../helpers/entity-factory';
import {
  populateDedupTestData,
  getDedupTestDataStats,
  printDedupTestDataStats,
} from '../../helpers/populate-dedup-test-data';
import type { Entity } from '@types';

// TODO: Test database helper uses different schema (entity_type vs type column) - needs schema alignment
describe.skip('Contact Creation Validation', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  describe('Basic Contact Creation', () => {
    it('should create a contact with minimal fields', async () => {
      const contactData = EntityFactory.createContact({
        overrides: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      // Insert directly into database
      const stmt = db.instance.prepare(`
        INSERT INTO entities (id, entity_type, properties, metadata, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const id = 'test-contact-1';
      const now = new Date().toISOString();

      stmt.run(
        id,
        'Contact',
        JSON.stringify(contactData.properties),
        JSON.stringify({}),
        now,
        now
      );

      // Verify contact was created
      const contacts = getEntitiesByType(db, 'Contact');
      expect(contacts).toHaveLength(1);
      expect(contacts[0].id).toBe(id);
      expect(contacts[0].entity_type).toBe('Contact');
      expect(contacts[0].properties.first_name).toBe('John');
      expect(contacts[0].properties.last_name).toBe('Doe');
    });

    it('should create a contact with full data', async () => {
      const contactData = EntityFactory.createContact({
        overrides: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane.smith@example.com',
          title: 'Software Engineer',
          company: 'TechCorp',
          linkedin_url: 'https://linkedin.com/in/janesmith',
        },
      });

      const stmt = db.instance.prepare(`
        INSERT INTO entities (id, entity_type, properties, metadata, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const id = 'test-contact-2';
      const now = new Date().toISOString();

      stmt.run(
        id,
        'Contact',
        JSON.stringify(contactData.properties),
        JSON.stringify({}),
        now,
        now
      );

      // Verify all properties
      const contacts = getEntitiesByType(db, 'Contact');
      expect(contacts).toHaveLength(1);
      expect(contacts[0].properties).toMatchObject({
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@example.com',
        title: 'Software Engineer',
        company: 'TechCorp',
      });
    });

    it('should create multiple contacts', async () => {
      const contacts = EntityFactory.createBatch('Contact', 5);
      const stmt = db.instance.prepare(`
        INSERT INTO entities (id, entity_type, properties, metadata, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const now = new Date().toISOString();

      contacts.forEach((contact, index) => {
        stmt.run(
          `test-contact-${index}`,
          'Contact',
          JSON.stringify(contact.properties),
          JSON.stringify({}),
          now,
          now
        );
      });

      // Verify count
      const count = countEntitiesByType(db, 'Contact');
      expect(count).toBe(5);
    });
  });

  describe('Test Database Population', () => {
    it('should populate database with deduplication edge cases', async () => {
      const data = await populateDedupTestData(db);

      // Print statistics for debugging
      printDedupTestDataStats(data);

      // Verify categories are populated
      expect(data.sameEmailDifferentNames.length).toBeGreaterThan(0);
      expect(data.sameNameDifferentEmails.length).toBeGreaterThan(0);
      expect(data.similarNames.length).toBeGreaterThan(0);
      expect(data.samePhoneDifferentNames.length).toBeGreaterThan(0);
      expect(data.partialMatches.length).toBeGreaterThan(0);
      expect(data.emptyFields.length).toBeGreaterThan(0);
      expect(data.caseSensitivity.length).toBeGreaterThan(0);
      expect(data.specialCharacters.length).toBeGreaterThan(0);
      expect(data.nameOrder.length).toBeGreaterThan(0);
      expect(data.nicknameVariations.length).toBeGreaterThan(0);

      // Verify total entities in database
      const totalContacts = countEntitiesByType(db, 'Contact');
      expect(totalContacts).toBeGreaterThan(30); // Should have 30+ contacts

      // Verify database statistics
      const stats = db.getStats();
      expect(stats.entities).toBeGreaterThan(30);
      expect(stats.relations).toBeGreaterThan(0);
    });

    it('should have expected edge case counts', async () => {
      const data = await populateDedupTestData(db);
      const stats = getDedupTestDataStats(data);

      // Verify specific counts
      expect(stats['Same Email, Different Names']).toBe(3);
      expect(stats['Same Name, Different Emails']).toBe(3);
      expect(stats['Similar Names (Typos)']).toBe(4);
      expect(stats['Same Phone, Different Names']).toBe(3);
      expect(stats['Partial Matches']).toBe(3);
      expect(stats['Empty Fields']).toBe(3);
      expect(stats['Case Sensitivity']).toBe(3);
      expect(stats['Special Characters']).toBe(4);
      expect(stats['Name Order Variations']).toBe(2);
      expect(stats['Nickname Variations']).toBe(6);
    });
  });

  describe('Deduplication Edge Case Validation', () => {
    it('should find contacts with same email', async () => {
      const data = await populateDedupTestData(db);

      // Query for contacts with john.smith@example.com
      const rows = db.instance
        .prepare(
          `SELECT * FROM entities
           WHERE entity_type = 'Contact'
           AND json_extract(properties, '$.email') = ?`
        )
        .all('john.smith@example.com') as any[];

      expect(rows.length).toBe(3);

      // Verify different names
      const names = rows.map((r) => {
        const props = JSON.parse(r.properties);
        return `${props.first_name} ${props.last_name}`;
      });

      expect(names).toContain('John Smith');
      expect(names).toContain('Jonathan Smith');
      expect(names).toContain('J. Smith');
    });

    it('should find contacts with same name but different emails', async () => {
      const data = await populateDedupTestData(db);

      // Query for contacts named "Sarah Johnson"
      const rows = db.instance
        .prepare(
          `SELECT * FROM entities
           WHERE entity_type = 'Contact'
           AND json_extract(properties, '$.first_name') = ?
           AND json_extract(properties, '$.last_name') = ?`
        )
        .all('Sarah', 'Johnson') as any[];

      expect(rows.length).toBe(3);

      // Verify different emails
      const emails = rows.map((r) => {
        const props = JSON.parse(r.properties);
        return props.email;
      });

      expect(emails).toContain('sarah.johnson@company1.com');
      expect(emails).toContain('sarah.johnson@company2.com');
      expect(emails).toContain('sjohnson@personal.com');
    });

    it('should find contacts with similar names (typos)', async () => {
      const data = await populateDedupTestData(db);

      // Query for Thompson/Thomson variations
      const rows = db.instance
        .prepare(
          `SELECT * FROM entities
           WHERE entity_type = 'Contact'
           AND (
             json_extract(properties, '$.last_name') LIKE '%Thompson%'
             OR json_extract(properties, '$.last_name') LIKE '%Thomson%'
           )`
        )
        .all() as any[];

      expect(rows.length).toBe(4);

      // Verify variations
      const names = rows.map((r) => {
        const props = JSON.parse(r.properties);
        return `${props.first_name} ${props.last_name}`;
      });

      expect(names).toContain('Michael Thompson');
      expect(names).toContain('Micheal Thompson'); // Typo
      expect(names).toContain('Mike Thompson');
      expect(names).toContain('Michael Thomson'); // Typo
    });

    it('should find contacts with case sensitivity variations', async () => {
      const data = await populateDedupTestData(db);

      // Query for jennifer anderson (case insensitive)
      const rows = db.instance
        .prepare(
          `SELECT * FROM entities
           WHERE entity_type = 'Contact'
           AND LOWER(json_extract(properties, '$.first_name')) = LOWER(?)
           AND LOWER(json_extract(properties, '$.last_name')) = LOWER(?)`
        )
        .all('jennifer', 'anderson') as any[];

      expect(rows.length).toBe(3);

      // Verify different casings
      const names = rows.map((r) => {
        const props = JSON.parse(r.properties);
        return `${props.first_name} ${props.last_name}`;
      });

      expect(names).toContain('jennifer anderson');
      expect(names).toContain('Jennifer Anderson');
      expect(names).toContain('JENNIFER ANDERSON');
    });

    it('should handle special characters in names', async () => {
      const data = await populateDedupTestData(db);

      // Query for O'Brien variations
      const rows = db.instance
        .prepare(
          `SELECT * FROM entities
           WHERE entity_type = 'Contact'
           AND (
             json_extract(properties, '$.first_name') = "O'Brien"
             OR json_extract(properties, '$.first_name') = 'OBrien'
           )`
        )
        .all() as any[];

      expect(rows.length).toBe(2);
    });
  });

  describe('Database Schema Validation', () => {
    it('should have correct entities table schema', () => {
      const tableInfo = db.instance
        .prepare("PRAGMA table_info('entities')")
        .all() as any[];

      const columnNames = tableInfo.map((col) => col.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('entity_type');
      expect(columnNames).toContain('properties');
      expect(columnNames).toContain('metadata');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
    });

    it('should have correct relations table schema', () => {
      const tableInfo = db.instance
        .prepare("PRAGMA table_info('relations')")
        .all() as any[];

      const columnNames = tableInfo.map((col) => col.name);

      expect(columnNames).toContain('id');
      expect(columnNames).toContain('source_entity_id');
      expect(columnNames).toContain('target_entity_id');
      expect(columnNames).toContain('relation_type');
      expect(columnNames).toContain('properties');
      expect(columnNames).toContain('created_at');
      expect(columnNames).toContain('updated_at');
    });

    it('should have performance indexes', () => {
      const indexes = db.instance
        .prepare("SELECT name FROM sqlite_master WHERE type='index'")
        .all() as any[];

      const indexNames = indexes.map((idx) => idx.name);

      // Verify key indexes exist
      expect(indexNames).toContain('idx_entities_type');
      expect(indexNames).toContain('idx_entities_created');
      expect(indexNames).toContain('idx_relations_source');
      expect(indexNames).toContain('idx_relations_target');
      expect(indexNames).toContain('idx_relations_type');
    });
  });
});
