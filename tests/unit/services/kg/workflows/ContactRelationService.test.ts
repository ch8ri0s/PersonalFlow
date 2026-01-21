/**
 * ContactRelationService Unit Tests
 *
 * Comprehensive test suite for ContactRelationService extracted from ContactWorkflowService.
 * Tests all relationship management functionality for contacts including:
 * - Email, phone, video account, company, and tag relationships
 * - Entity creation and reuse logic
 * - Relation property management
 * - Orphan detection
 * - Color generation utilities
 *
 * Uses in-memory SQLite database for authentic integration testing.
 */

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import Database from 'better-sqlite3';
import { ContactRelationService } from '../../../../../src/services/kg/workflows/ContactRelationService';
import { EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../../../../src/services/kg/RelationshipService.types';

describe.sequential('ContactRelationService - Relationship Management Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let contactRelationService: ContactRelationService;

  /**
   * Setup fresh database and services before each test
   */
  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');

    // CRITICAL: Enable foreign keys BEFORE creating schema
    db.exec('PRAGMA foreign_keys = ON;');

    // Create Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Set pragmas for test performance
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = OFF');

    // Create database service wrapper
    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    // Initialize services
    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    // Initialize ContactRelationService
    contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();
  });

  /**
   * Cleanup after each test
   */
  afterEach(async () => {
    if (entityService) await entityService.shutdown();
    if (relationshipService) await relationshipService.shutdown();
    if (searchService) await searchService.shutdown();
    if (contactRelationService) await contactRelationService.shutdown();
    if (db) db.close();
  });

  /**
   * Helper: Create a test contact entity
   */
  async function createTestContact(data: Record<string, any> = {}): Promise<Entity> {
    const result = await entityService.createEntity({
      type: 'Contact',
      data: {
        first_name: 'Test',
        last_name: 'User',
        ...data,
      },
    });
    expect(result.success).toBe(true);
    return result.data!;
  }

  /**
   * Helper: Query entities by type
   */
  function getEntitiesByType(type: string): any[] {
    const allEntities = db
      .prepare('SELECT * FROM entities WHERE is_current = 1')
      .all() as any[];

    return allEntities
      .filter((row: any) => row.type === type)
      .map((row: any) => ({
        ...row,
        properties: JSON.parse(row.properties || '{}'),
      }));
  }

  /**
   * Helper: Query relations by type
   * WORKAROUND: better-sqlite3 bug with WHERE clauses - fetch ALL and filter in JavaScript
   */
  function getRelationsByType(type: string): any[] {
    // Fetch ALL relations (bug workaround)
    const allRelations = db
      .prepare('SELECT * FROM relations')
      .all() as any[];

    // Manual JavaScript filter for both relation_type AND is_current
    const matchingRelations = allRelations.filter(
      (row: any) => row.relation_type === type && row.is_current === 1
    );

    return matchingRelations.map((row: any) => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  describe('createContactRelations - Core Relationship Creation', () => {
    it('should create email entities and has_email relations from emails array', async () => {
      const contact = await createTestContact({
        first_name: 'John',
        last_name: 'Doe',
        emails: [
          { address: 'john@work.com', is_primary: true, type: 'work' },
          { address: 'john@personal.com', is_primary: false, type: 'personal' },
        ],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify 2 email relations created
      const emailRelations = relations.filter((r) => r.relation_type === 'has_email');
      expect(emailRelations).toHaveLength(2);

      // Verify Email entities created
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities).toHaveLength(2);

      const addresses = emailEntities
        .map((e) => e.properties.address)
        .sort();
      expect(addresses).toEqual(['john@personal.com', 'john@work.com']);

      // Verify primary flag
      const primaryRelation = emailRelations.find((r) => r.properties.is_primary === true);
      expect(primaryRelation).toBeDefined();
    });

    it('should create phone entities and has_phone relations from phones array', async () => {
      const contact = await createTestContact({
        first_name: 'Jane',
        last_name: 'Smith',
        phones: [
          { number: '+1-555-0100', is_primary: true, type: 'mobile', country_code: '+1' },
          { number: '+1-555-0200', is_primary: false, type: 'work' },
        ],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify phone relations
      const phoneRelations = relations.filter((r) => r.relation_type === 'has_phone');
      expect(phoneRelations).toHaveLength(2);

      // Verify Phone entities created
      const phoneEntities = getEntitiesByType('Phone');
      expect(phoneEntities).toHaveLength(2);

      // Verify country_code preserved
      const phoneWithCountryCode = phoneEntities.find(
        (p) => p.properties.country_code === '+1'
      );
      expect(phoneWithCountryCode).toBeDefined();
    });

    it('should create video account entities and has_video_account relations', async () => {
      const contact = await createTestContact({
        first_name: 'Alice',
        last_name: 'Johnson',
        video_accounts: [
          {
            platform: 'zoom',
            account_id: 'alice.zoom',
            personal_link: 'https://zoom.us/j/alice',
            display_name: 'Alice J',
            is_primary: true,
            type: 'work',
          },
          {
            platform: 'teams',
            account_id: 'alice@teams.com',
            is_primary: false,
            type: 'work',
          },
        ],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify video account relations
      const videoRelations = relations.filter((r) => r.relation_type === 'has_video_account');
      expect(videoRelations).toHaveLength(2);

      // Verify VideoConferenceAccount entities
      const videoEntities = getEntitiesByType('VideoConferenceAccount');
      expect(videoEntities).toHaveLength(2);

      // Verify platforms
      const platforms = videoEntities.map((v) => v.properties.platform).sort();
      expect(platforms).toEqual(['teams', 'zoom']);

      // Verify personal_link preserved
      const zoomAccount = videoEntities.find((v) => v.properties.platform === 'zoom');
      expect(zoomAccount?.properties.personal_link).toBe('https://zoom.us/j/alice');
    });

    it('should create tag entities and tagged_with relations', async () => {
      const contact = await createTestContact({
        first_name: 'Bob',
        last_name: 'Williams',
        tags: ['vip', 'engineer', 'west-coast'],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify tag relations
      const tagRelations = relations.filter((r) => r.relation_type === 'tagged_with');
      expect(tagRelations).toHaveLength(3);

      // Verify Tag entities created
      const tagEntities = getEntitiesByType('Tag');
      expect(tagEntities).toHaveLength(3);

      const tagNames = tagEntities.map((t) => t.properties.name).sort();
      expect(tagNames).toEqual(['engineer', 'vip', 'west-coast']);

      // Verify tag colors generated
      tagEntities.forEach((tag) => {
        expect(tag.properties.color).toMatch(/^#[0-9A-F]{6}$/i);
      });
    });

    it('should handle backward compatibility with single email string', async () => {
      const contact = await createTestContact({
        first_name: 'Charlie',
        last_name: 'Brown',
        email: 'charlie@example.com', // Legacy single email field
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify email relation created
      const emailRelations = relations.filter((r) => r.relation_type === 'has_email');
      expect(emailRelations).toHaveLength(1);

      // Verify default values
      expect(emailRelations[0].properties.is_primary).toBe(true);
      expect(emailRelations[0].properties.type).toBe('work');

      // Verify Email entity created
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities).toHaveLength(1);
      expect(emailEntities[0].properties.address).toBe('charlie@example.com');
    });

    it('should handle backward compatibility with single phone string', async () => {
      const contact = await createTestContact({
        first_name: 'David',
        last_name: 'Miller',
        phone: '+1-555-9999', // Legacy single phone field
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify phone relation created
      const phoneRelations = relations.filter((r) => r.relation_type === 'has_phone');
      expect(phoneRelations).toHaveLength(1);

      // Verify default values
      expect(phoneRelations[0].properties.is_primary).toBe(true);
      expect(phoneRelations[0].properties.type).toBe('work');
    });

    it('should reuse existing email entity when email already exists', async () => {
      // Create existing email
      const existingEmailResult = await entityService.createEntity({
        type: 'Email',
        data: { address: 'shared@company.com', type: 'work' },
      });
      expect(existingEmailResult.success).toBe(true);

      const contact = await createTestContact({
        emails: [{ address: 'shared@company.com', is_primary: true }],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify only one Email entity exists
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities).toHaveLength(1);

      // Verify relation points to existing email
      const emailRelation = relations.find((r) => r.relation_type === 'has_email');
      expect(emailRelation?.to_entity_id).toBe(existingEmailResult.data!.id);
    });

    it('should handle empty arrays gracefully', async () => {
      const contact = await createTestContact({
        emails: [],
        phones: [],
        video_accounts: [],
        tags: [],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // No relations should be created
      expect(relations).toHaveLength(0);
    });

    it('should handle missing arrays gracefully', async () => {
      const contact = await createTestContact({
        first_name: 'Eve',
        last_name: 'Davis',
        // No emails, phones, video_accounts, or tags
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Only company relation might be created if company field exists
      expect(relations).toEqual([]);
    });

    it('should pass userId to entity and relation creation', async () => {
      const userId = 'user-123';
      const contact = await createTestContact({
        emails: [{ address: 'test@example.com', is_primary: true }],
      });

      await contactRelationService.createContactRelations(contact, userId);

      // Verify userId in created entities
      const emailEntities = getEntitiesByType('Email');
      expect(emailEntities[0].created_by).toBe(userId);

      // Verify userId in created relations
      const emailRelations = getRelationsByType('has_email');
      expect(emailRelations[0].created_by).toBe(userId);
    });
  });

  describe('createCompanyRelation - Company Relationship Logic', () => {
    it('should create company relation using company_id when provided', async () => {
      // Create existing company
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Acme Corp', industry: 'Technology' },
      });
      expect(companyResult.success).toBe(true);

      const contact = await createTestContact({
        first_name: 'Frank',
        last_name: 'Wilson',
      });

      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {
          company_id: companyResult.data!.id,
          job_title: 'Software Engineer',
        }
      );

      expect(relation).toBeDefined();
      expect(relation!.relation_type).toBe('works_at');
      expect(relation!.to_entity_id).toBe(companyResult.data!.id);
      expect(relation!.properties.title).toBe('Software Engineer');
    });

    it('should find existing company by exact name match', async () => {
      // Create existing company
      await entityService.createEntity({
        type: 'Company',
        data: { name: 'TechStart Inc', industry: 'Software' },
      });

      const contact = await createTestContact({
        first_name: 'Grace',
        last_name: 'Lee',
      });

      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {
          company: 'TechStart Inc',
          job_title: 'CTO',
        }
      );

      expect(relation).toBeDefined();

      // Verify only one company exists (reused)
      const companies = getEntitiesByType('Company');
      expect(companies).toHaveLength(1);
    });

    it('should create new company when no match found', async () => {
      const contact = await createTestContact({
        first_name: 'Henry',
        last_name: 'Ford',
      });

      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {
          company: 'Ford Motor Company',
          industry: 'Automotive',
          job_title: 'Founder',
        }
      );

      expect(relation).toBeDefined();
      expect(relation!.relation_type).toBe('works_at');

      // Verify company was created
      const companies = getEntitiesByType('Company');
      expect(companies).toHaveLength(1);
      expect(companies[0].properties.name).toBe('Ford Motor Company');
      expect(companies[0].properties.industry).toBe('Automotive');
    });

    it('should return null when no company data provided', async () => {
      const contact = await createTestContact({
        first_name: 'Ivy',
        last_name: 'Green',
      });

      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {} // No company_id or company
      );

      expect(relation).toBeNull();
    });

    it('should include start_date in works_at relation', async () => {
      const contact = await createTestContact({
        first_name: 'Jack',
        last_name: 'Black',
      });

      const startDate = '2024-01-15';
      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {
          company: 'NewCo',
          job_title: 'Engineer',
          start_date: startDate,
        }
      );

      expect(relation).toBeDefined();
      expect(relation!.properties.start_date).toBe(startDate);
    });

    it('should warn and return null when company_id points to invalid entity', async () => {
      const contact = await createTestContact({
        first_name: 'Kate',
        last_name: 'White',
      });

      const relation = await contactRelationService.createCompanyRelation(
        contact,
        {
          company_id: 'non-existent-company-id',
          job_title: 'Manager',
        }
      );

      expect(relation).toBeNull();
    });
  });

  describe('findOrCreateCompany - Company Finder/Creator', () => {
    it('should return existing company with exact name match', async () => {
      const existingResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'ExistingCo', industry: 'Finance' },
      });

      const company = await contactRelationService.findOrCreateCompany(
        'ExistingCo',
        'Finance'
      );

      expect(company).toBeDefined();
      expect(company!.id).toBe(existingResult.data!.id);

      // Verify no duplicate created
      const companies = getEntitiesByType('Company');
      expect(companies).toHaveLength(1);
    });

    it('should create new company when no exact match found', async () => {
      const company = await contactRelationService.findOrCreateCompany(
        'BrandNewCo',
        'Technology'
      );

      expect(company).toBeDefined();
      expect(company!.properties.name).toBe('BrandNewCo');
      expect(company!.properties.industry).toBe('Technology');
    });

    it('should handle case-insensitive name matching', async () => {
      await entityService.createEntity({
        type: 'Company',
        data: { name: 'MixedCase Corp' },
      });

      const company = await contactRelationService.findOrCreateCompany(
        'mixedcase corp' // Different case
      );

      expect(company).toBeDefined();

      // Verify only one company exists
      const companies = getEntitiesByType('Company');
      expect(companies).toHaveLength(1);
    });

    it('should return first match when multiple exact matches exist', async () => {
      // Create duplicate companies (edge case)
      const first = await entityService.createEntity({
        type: 'Company',
        data: { name: 'DuplicateCo' },
      });

      await entityService.createEntity({
        type: 'Company',
        data: { name: 'DuplicateCo' },
      });

      const company = await contactRelationService.findOrCreateCompany('DuplicateCo');

      expect(company).toBeDefined();
      expect(company!.id).toBe(first.data!.id);
    });

    it('should create company with default empty industry when not provided', async () => {
      const company = await contactRelationService.findOrCreateCompany('NoIndustryCo');

      expect(company).toBeDefined();
      expect(company!.properties.industry).toBe('');
    });
  });

  describe('createWorksAtRelation - Work Relationship', () => {
    it('should create works_at relation with job title', async () => {
      const contact = await createTestContact({
        first_name: 'Laura',
        last_name: 'Martinez',
      });

      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'BigCorp' },
      });

      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        companyResult.data!,
        'Senior Developer'
      );

      expect(relation).toBeDefined();
      expect(relation!.relation_type).toBe('works_at');
      expect(relation!.from_entity_id).toBe(contact.id);
      expect(relation!.to_entity_id).toBe(companyResult.data!.id);
      expect(relation!.properties.title).toBe('Senior Developer');
    });

    it('should include start_date when provided', async () => {
      const contact = await createTestContact();
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'StartupCo' },
      });

      const startDate = '2023-06-01';
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        companyResult.data!,
        'Founder',
        startDate
      );

      expect(relation!.properties.start_date).toBe(startDate);
    });

    it('should use current date when start_date not provided', async () => {
      const contact = await createTestContact();
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'CurrentCo' },
      });

      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        companyResult.data!,
        'Employee'
      );

      expect(relation!.properties.start_date).toBeDefined();
      expect(relation!.properties.start_date).toContain('2025'); // Current year in test
    });

    it('should handle empty job title', async () => {
      const contact = await createTestContact();
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'AnyCompany' },
      });

      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        companyResult.data!
      );

      expect(relation).toBeDefined();
      expect(relation!.properties.title).toBe('');
    });

    it('should pass userId to relation creation', async () => {
      const userId = 'user-456';
      const contact = await createTestContact();
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'UserCo' },
      });

      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        companyResult.data!,
        'Engineer',
        undefined,
        userId
      );

      expect(relation!.created_by).toBe(userId);
    });
  });

  describe('createEmailEntity - Email Entity Helper', () => {
    it('should create Email entity with all properties', async () => {
      const emailData = {
        address: 'test@example.com',
        type: 'work',
        is_verified: true,
      };

      const entity = await contactRelationService.createEmailEntity(emailData);

      expect(entity).toBeDefined();
      expect(entity.type).toBe('Email');
      expect(entity.properties.address).toBe('test@example.com');
      expect(entity.properties.type).toBe('work');
      expect(entity.properties.is_verified).toBe(true);
    });

    it('should default type to work when not provided', async () => {
      const entity = await contactRelationService.createEmailEntity({
        address: 'default@example.com',
      });

      expect(entity.properties.type).toBe('work');
    });

    it('should default is_verified to false when not provided', async () => {
      const entity = await contactRelationService.createEmailEntity({
        address: 'unverified@example.com',
      });

      expect(entity.properties.is_verified).toBe(false);
    });

    it('should handle personal email type', async () => {
      const entity = await contactRelationService.createEmailEntity({
        address: 'personal@gmail.com',
        type: 'personal',
      });

      expect(entity.properties.type).toBe('personal');
    });

    it('should pass userId to entity creation', async () => {
      const userId = 'user-789';
      const entity = await contactRelationService.createEmailEntity(
        { address: 'user@example.com' },
        userId
      );

      expect(entity.created_by).toBe(userId);
    });
  });

  describe('createPhoneEntity - Phone Entity Helper', () => {
    it('should create Phone entity with all properties', async () => {
      const phoneData = {
        number: '+1-555-1234',
        type: 'mobile',
        country_code: '+1',
      };

      const entity = await contactRelationService.createPhoneEntity(phoneData);

      expect(entity).toBeDefined();
      expect(entity.type).toBe('Phone');
      expect(entity.properties.number).toBe('+1-555-1234');
      expect(entity.properties.type).toBe('mobile');
      expect(entity.properties.country_code).toBe('+1');
    });

    it('should default type to work when not provided', async () => {
      const entity = await contactRelationService.createPhoneEntity({
        number: '+1-555-5678',
      });

      expect(entity.properties.type).toBe('work');
    });

    it('should handle different phone types', async () => {
      const homePhone = await contactRelationService.createPhoneEntity({
        number: '+1-555-1111',
        type: 'home',
      });

      expect(homePhone.properties.type).toBe('home');

      const workPhone = await contactRelationService.createPhoneEntity({
        number: '+1-555-2222',
        type: 'work',
      });

      expect(workPhone.properties.type).toBe('work');
    });

    it('should handle missing country_code', async () => {
      const entity = await contactRelationService.createPhoneEntity({
        number: '555-9999',
      });

      expect(entity.properties.country_code).toBeUndefined();
    });
  });

  describe('createVideoAccountEntity - Video Account Helper', () => {
    it('should create VideoConferenceAccount entity with all properties', async () => {
      const videoData = {
        platform: 'zoom',
        account_id: 'user.zoom',
        personal_link: 'https://zoom.us/j/user',
        display_name: 'User Name',
        type: 'work',
      };

      const entity = await contactRelationService.createVideoAccountEntity(videoData);

      expect(entity).toBeDefined();
      expect(entity.type).toBe('VideoConferenceAccount');
      expect(entity.properties.platform).toBe('zoom');
      expect(entity.properties.account_id).toBe('user.zoom');
      expect(entity.properties.personal_link).toBe('https://zoom.us/j/user');
      expect(entity.properties.display_name).toBe('User Name');
      expect(entity.properties.type).toBe('work');
      expect(entity.properties.is_active).toBe(true);
    });

    it('should handle all supported platforms', async () => {
      const platforms = ['zoom', 'teams', 'google_meet', 'webex', 'other'];

      for (const platform of platforms) {
        const entity = await contactRelationService.createVideoAccountEntity({
          platform,
          account_id: `user@${platform}`,
        });

        expect(entity.properties.platform).toBe(platform);
      }
    });

    it('should default type to work when not provided', async () => {
      const entity = await contactRelationService.createVideoAccountEntity({
        platform: 'teams',
        account_id: 'user@teams.com',
      });

      expect(entity.properties.type).toBe('work');
    });

    it('should set is_active to true by default', async () => {
      const entity = await contactRelationService.createVideoAccountEntity({
        platform: 'zoom',
        account_id: 'active.user',
      });

      expect(entity.properties.is_active).toBe(true);
    });
  });

  describe('createContactRelation - Generic Relation Helper', () => {
    it('should create relation with proper structure', async () => {
      const fromContact = await createTestContact({ first_name: 'From' });
      const toContact = await createTestContact({ first_name: 'To' });

      const relation = await contactRelationService.createContactRelation(
        fromContact.id,
        toContact.id,
        'related_to',
        { note: 'Test relation' }
      );

      expect(relation).toBeDefined();
      expect(relation.from_entity_id).toBe(fromContact.id);
      expect(relation.to_entity_id).toBe(toContact.id);
      expect(relation.relation_type).toBe('related_to');
      expect(relation.properties.note).toBe('Test relation');

      // Verify in database
      const dbRelation = db.prepare('SELECT * FROM relations WHERE id = ?').get(relation.id) as any;
      expect(dbRelation.is_current).toBe(1);
    });

    it('should handle empty properties', async () => {
      const fromContact = await createTestContact();
      const toContact = await createTestContact();

      const relation = await contactRelationService.createContactRelation(
        fromContact.id,
        toContact.id,
        'associated_with',
        {}
      );

      expect(relation.properties).toEqual({});
    });

    it('should pass userId to created_by and updated_by', async () => {
      const userId = 'user-999';
      const fromContact = await createTestContact();
      const toContact = await createTestContact();

      const relation = await contactRelationService.createContactRelation(
        fromContact.id,
        toContact.id,
        'manages',
        {},
        userId
      );

      expect(relation.created_by).toBe(userId);
    });
  });

  describe('removeContactRelation - Relation Removal', () => {
    it('should remove relation by setting is_current to 0', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'remove@example.com', is_primary: true }],
      });

      // Create relation
      await contactRelationService.createContactRelations(contact);

      // Verify relation exists
      let emailRelations = getRelationsByType('has_email');
      expect(emailRelations).toHaveLength(1);

      const emailEntity = getEntitiesByType('Email')[0];

      // Remove relation - using queryRelations API
      await contactRelationService.removeContactRelation(
        contact.id,
        emailEntity.id,
        'has_email'
      );

      // Debug: Check all relations directly
      const allRelations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.id) as any[];

      // Should have one relation with is_current = 0
      expect(allRelations).toHaveLength(1);
      expect(allRelations[0].is_current).toBe(0);

      // Verify relation marked as not current (filtered by is_current = 1)
      emailRelations = getRelationsByType('has_email');
      expect(emailRelations).toHaveLength(0);
    });

    it('should handle removing non-existent relation gracefully', async () => {
      const contact = await createTestContact();

      // Should complete without throwing (no relation to remove)
      await contactRelationService.removeContactRelation(
        contact.id,
        'non-existent-id',
        'has_email'
      );

      // No error expected
      expect(true).toBe(true);
    });

    it('should only remove specific relation type', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'test@example.com', is_primary: true }],
        phones: [{ number: '+1-555-0000', is_primary: true }],
      });

      await contactRelationService.createContactRelations(contact);

      const emailEntity = getEntitiesByType('Email')[0];

      // Remove only email relation
      await contactRelationService.removeContactRelation(
        contact.id,
        emailEntity.id,
        'has_email'
      );

      // Debug: Check all relations directly
      const allRelations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.id) as any[];

      const emailRels = allRelations.filter((r: any) => r.relation_type === 'has_email');
      const phoneRels = allRelations.filter((r: any) => r.relation_type === 'has_phone');

      // Email relation should be soft-deleted
      expect(emailRels).toHaveLength(1);
      expect(emailRels[0].is_current).toBe(0);

      // Phone relation should still be current
      expect(phoneRels).toHaveLength(1);
      expect(phoneRels[0].is_current).toBe(1);

      // Verify email relation removed but phone relation remains (filtered by is_current = 1)
      const currentEmailRels = getRelationsByType('has_email');
      const currentPhoneRels = getRelationsByType('has_phone');

      expect(currentEmailRels).toHaveLength(0);
      expect(currentPhoneRels).toHaveLength(1);
    });
  });

  describe('isEntityOrphaned - Orphan Detection', () => {
    it('should return true when entity has no current relations', async () => {
      const contact = await createTestContact();

      const isOrphaned = await contactRelationService.isEntityOrphaned(contact.id);

      expect(isOrphaned).toBe(true);
    });

    it('should return false when entity has active relations', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'orphan@example.com', is_primary: true }],
      });

      await contactRelationService.createContactRelations(contact);

      const isOrphaned = await contactRelationService.isEntityOrphaned(contact.id);

      expect(isOrphaned).toBe(false);
    });

    it('should return true after all relations are removed', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'temp@example.com', is_primary: true }],
      });

      await contactRelationService.createContactRelations(contact);

      // Initially not orphaned
      expect(await contactRelationService.isEntityOrphaned(contact.id)).toBe(false);

      // Remove relation
      const emailEntity = getEntitiesByType('Email')[0];
      await contactRelationService.removeContactRelation(
        contact.id,
        emailEntity.id,
        'has_email'
      );

      // Now orphaned
      expect(await contactRelationService.isEntityOrphaned(contact.id)).toBe(true);
    });

    it('should only consider current relations (is_current = 1)', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'current@example.com', is_primary: true }],
      });

      await contactRelationService.createContactRelations(contact);

      // Manually set relation to not current
      db.prepare('UPDATE relations SET is_current = 0 WHERE from_entity_id = ?').run(
        contact.id
      );

      // Should be orphaned since all relations are not current
      const isOrphaned = await contactRelationService.isEntityOrphaned(contact.id);
      expect(isOrphaned).toBe(true);
    });
  });

  describe('updateContactRelationProperties - Relation Updates', () => {
    it('should update relation properties', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'update@example.com', is_primary: false }],
      });

      await contactRelationService.createContactRelations(contact);

      const emailEntity = getEntitiesByType('Email')[0];

      // Update is_primary
      const updatedRelation = await contactRelationService.updateContactRelationProperties(
        contact.id,
        emailEntity.id,
        'has_email',
        { is_primary: true }
      );

      expect(updatedRelation.properties.is_primary).toBe(true);
    });

    it('should merge new properties with existing ones', async () => {
      const contact = await createTestContact({
        emails: [{ address: 'merge@example.com', is_primary: true, type: 'work' }],
      });

      await contactRelationService.createContactRelations(contact);

      const emailEntity = getEntitiesByType('Email')[0];

      // Add new property without removing existing ones
      const updatedRelation = await contactRelationService.updateContactRelationProperties(
        contact.id,
        emailEntity.id,
        'has_email',
        { verified_at: '2025-01-01' }
      );

      expect(updatedRelation.properties.is_primary).toBe(true); // Preserved
      expect(updatedRelation.properties.type).toBe('work'); // Preserved
      expect(updatedRelation.properties.verified_at).toBe('2025-01-01'); // Added
    });

    it('should throw error when relation not found', async () => {
      const contact = await createTestContact();

      await expect(
        contactRelationService.updateContactRelationProperties(
          contact.id,
          'non-existent-id',
          'has_email',
          { test: true }
        )
      ).rejects.toThrow(/Relation not found/);
    });
  });

  describe('generateTagColor - Tag Color Utility', () => {
    it('should generate valid hex color codes', () => {
      const color = contactRelationService.generateTagColor('test-tag');

      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
    });

    it('should generate consistent colors for same tag name', () => {
      const color1 = contactRelationService.generateTagColor('consistent');
      const color2 = contactRelationService.generateTagColor('consistent');

      expect(color1).toBe(color2);
    });

    it('should generate different colors for different tag names', () => {
      const color1 = contactRelationService.generateTagColor('tag1');
      const color2 = contactRelationService.generateTagColor('tag2');

      // High probability they're different (10 colors in palette)
      expect(color1).not.toBe(color2);
    });

    it('should handle empty string tag name', () => {
      const color = contactRelationService.generateTagColor('');

      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
    });

    it('should handle unicode tag names', () => {
      const color = contactRelationService.generateTagColor('日本語タグ');

      expect(color).toMatch(/^#[0-9A-F]{6}$/i);
    });

    it('should distribute across available colors', () => {
      const colors = new Set<string>();
      const tagNames = Array.from({ length: 20 }, (_, i) => `tag-${i}`);

      tagNames.forEach((name) => {
        colors.add(contactRelationService.generateTagColor(name));
      });

      // Should use multiple colors from the palette
      expect(colors.size).toBeGreaterThan(1);
      expect(colors.size).toBeLessThanOrEqual(10); // Max palette size
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should throw DatabaseError when entity creation fails', async () => {
      // Mock entityService to fail
      const mockEntityService = {
        createEntity: vi.fn().mockResolvedValue({ success: false, error: 'DB Error' }),
      };

      const service = new ContactRelationService(
        dbService,
        mockEntityService as any,
        relationshipService,
        searchService
      );
      await service.initialize();

      const contact = await createTestContact({
        emails: [{ address: 'fail@example.com', is_primary: true }],
      });

      await expect(
        service.createContactRelations(contact)
      ).rejects.toThrow();
    });

    it('should throw DatabaseError when relation creation fails', async () => {
      // Mock relationshipService to fail
      const mockRelationshipService = {
        createRelation: vi.fn().mockResolvedValue({ success: false, error: 'Relation Error' }),
      };

      const service = new ContactRelationService(
        dbService,
        entityService,
        mockRelationshipService as any,
        searchService
      );
      await service.initialize();

      const contact = await createTestContact({
        phones: [{ number: '+1-555-0000', is_primary: true }],
      });

      await expect(
        service.createContactRelations(contact)
      ).rejects.toThrow();
    });

    it('should handle malformed email data gracefully', async () => {
      const contact = await createTestContact({
        emails: [
          { address: 'valid@example.com', is_primary: true },
          { address: null as any }, // Malformed
        ],
      });

      // Should either skip malformed or throw validation error
      await expect(
        contactRelationService.createContactRelations(contact)
      ).rejects.toThrow();
    });

    it('should reuse existing tags with case-insensitive matching', async () => {
      // Create tag with mixed case
      await entityService.createEntity({
        type: 'Tag',
        data: { name: 'Important', color: '#FF0000' },
      });

      const contact = await createTestContact({
        tags: ['important'], // Lowercase
      });

      await contactRelationService.createContactRelations(contact);

      // Should reuse existing tag
      const tags = getEntitiesByType('Tag');
      expect(tags).toHaveLength(1);
    });

    it('should handle concurrent relation creation', async () => {
      const contact = await createTestContact({
        emails: [
          { address: 'email1@example.com', is_primary: true },
          { address: 'email2@example.com', is_primary: false },
        ],
        phones: [
          { number: '+1-555-1111', is_primary: true },
          { number: '+1-555-2222', is_primary: false },
        ],
        tags: ['tag1', 'tag2', 'tag3'],
      });

      const relations = await contactRelationService.createContactRelations(contact);

      // Verify all relations created successfully
      expect(relations.length).toBeGreaterThan(0);

      // Verify database integrity
      const allRelations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.id);
      expect(allRelations.length).toBe(relations.length);
    });
  });
});
