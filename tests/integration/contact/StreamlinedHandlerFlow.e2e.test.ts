// @vitest-environment node
/**
 * E2E Integration Test: Streamlined Handler Flow → DB Entity Verification
 *
 * Simulates the exact two-phase flow from contactCRUDHandlers.ts:
 *   Phase 1: check_only (duplicate check, no entity creation)
 *   Phase 2: create with skip_deduplication (actual creation)
 *
 * Verifies DB state after each phase for ALL contact creation combinations:
 *   - Minimal contact (name only)
 *   - Contact with emails
 *   - Contact with phones
 *   - Contact with company
 *   - Contact with tags
 *   - Contact with all contact methods + company + tags
 *   - Duplicate detection flow (check_only finds dup → confirm create)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createContactWorkflowService,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import { KG_SCHEMA } from '../../setup/testSchema';

// ─── DB Query Helpers ────────────────────────────────────────────────
function makeHelpers(db: Database.Database) {
  const getEntitiesByType = (type: string): any[] => {
    return db
      .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
      .all(type) as any[];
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

  const countAllEntities = (): number => {
    return (
      db
        .prepare('SELECT COUNT(*) as cnt FROM entities WHERE is_current = 1')
        .get() as any
    ).cnt;
  };

  const countAllRelations = (): number => {
    return (
      db
        .prepare('SELECT COUNT(*) as cnt FROM relations WHERE is_current = 1')
        .get() as any
    ).cnt;
  };

  return {
    getEntitiesByType,
    getEntityById,
    parseProps,
    getRelations,
    getRelationProps,
    countAllEntities,
    countAllRelations,
  };
}

// ─── Two-Phase Handler Simulation ────────────────────────────────────
/**
 * Simulates the exact flow from contactCRUDHandlers.ts `contact:streamlined:create`
 *
 * Phase 1: check_only (no creation)
 * Phase 2: create with skip_deduplication (actual creation)
 *
 * Returns the Phase 2 result.
 */
async function simulateStreamlinedHandlerFlow(
  workflow: ContactWorkflowService,
  contactData: Record<string, unknown>,
  options?: { skipDuplicateCheck?: boolean; skipCompanyExtraction?: boolean }
) {
  const skipDuplicateCheck = options?.skipDuplicateCheck ?? false;

  // Phase 1: Duplicate check (mirrors handler lines 170-228)
  if (!skipDuplicateCheck) {
    const checkResult = await workflow.createContact({
      contact_data: contactData,
      auto_deduplicate: true,
      skip_deduplication: false,
      check_only: true,
      create_relations: false,
    });

    // If duplicates found, return confirmation request (handler lines 181-221)
    if (
      checkResult.success &&
      checkResult.data?.requires_confirmation &&
      checkResult.data.duplicates_found.length > 0
    ) {
      return {
        phase: 'confirmation_required' as const,
        checkResult,
        duplicates: checkResult.data.duplicates_found,
      };
    }

    // If check failed, fall through to create (handler lines 222-228)
  }

  // Phase 2: Actual creation (handler lines 230-257)
  const createResult = await workflow.createContact({
    contact_data: contactData,
    auto_deduplicate: false,
    skip_deduplication: true,
    create_relations: true,
    skip_company_extraction: options?.skipCompanyExtraction,
  });

  return {
    phase: 'created' as const,
    createResult,
  };
}

// ─── Test Suite ──────────────────────────────────────────────────────
describe('Streamlined Handler Flow → DB Entity Verification', () => {
  let workflow: ContactWorkflowService;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let db: Database.Database;
  let h: ReturnType<typeof makeHelpers>;

  beforeEach(async () => {
    vi.clearAllMocks();

    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);
    searchService = createSearchServiceFacade(db);
    workflow = createContactWorkflowService(
      db,
      entityService,
      relationshipService,
      searchService
    );

    h = makeHelpers(db);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db?.close();
  });

  // ─── A. Minimal Contact ──────────────────────────────────────────
  describe('A. Minimal contact (name only)', () => {
    it('should create exactly 1 Contact entity with correct properties', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Jane',
        last_name: 'Doe',
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      // DB: exactly 1 Contact entity
      const contacts = h.getEntitiesByType('Contact');
      expect(contacts.length).toBe(1);

      const props = h.parseProps(contacts[0]);
      expect(props.first_name).toBe('Jane');
      expect(props.last_name).toBe('Doe');

      // DB: no other entity types
      expect(h.getEntitiesByType('Email').length).toBe(0);
      expect(h.getEntitiesByType('Phone').length).toBe(0);
      expect(h.getEntitiesByType('Company').length).toBe(0);
      expect(h.getEntitiesByType('Tag').length).toBe(0);

      // DB: no relations (no contact methods)
      expect(h.countAllRelations()).toBe(0);
    });
  });

  // ─── B. Contact with Emails ──────────────────────────────────────
  describe('B. Contact with emails', () => {
    it('should create Contact + Email entities with has_email relations', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Alice',
        last_name: 'Email',
        emails: [
          {
            address: 'alice.work@corp.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
          {
            address: 'alice@gmail.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
        ],
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      const contactId = result.createResult!.data!.contact.id;

      // DB: 1 Contact
      const contacts = h.getEntitiesByType('Contact');
      expect(contacts.length).toBe(1);

      // DB: 2 Email entities
      const emails = h.getEntitiesByType('Email');
      expect(emails.length).toBe(2);

      const addresses = emails.map((e) => h.parseProps(e).address).sort();
      expect(addresses).toEqual(['alice.work@corp.com', 'alice@gmail.com']);

      // DB: 2 has_email relations
      const emailRels = h.getRelations(contactId, 'has_email');
      expect(emailRels.length).toBe(2);

      // Each relation points to a valid Email entity
      for (const rel of emailRels) {
        const emailEntity = h.getEntityById(rel.to_entity_id);
        expect(emailEntity).toBeDefined();
        expect(emailEntity.type).toBe('Email');
      }

      // Verify primary flag on relation
      const primaryRel = emailRels.find((r) => {
        const props = h.getRelationProps(r);
        return props.is_primary === true || props.is_primary === 1;
      });
      expect(primaryRel).toBeDefined();
      const primaryEmail = h.getEntityById(primaryRel!.to_entity_id);
      expect(h.parseProps(primaryEmail).address).toBe('alice.work@corp.com');
    });
  });

  // ─── C. Contact with Phones ──────────────────────────────────────
  describe('C. Contact with phones', () => {
    it('should create Contact + Phone entities with has_phone relations', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Bob',
        last_name: 'Phone',
        phones: [
          {
            number: '+12025551234',
            type: 'mobile',
            is_primary: true,
            country_code: 'US',
          },
          {
            number: '+33612345678',
            type: 'work',
            is_primary: false,
            country_code: 'FR',
          },
        ],
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      const contactId = result.createResult!.data!.contact.id;

      // DB: 1 Contact
      expect(h.getEntitiesByType('Contact').length).toBe(1);

      // DB: 2 Phone entities
      const phones = h.getEntitiesByType('Phone');
      expect(phones.length).toBe(2);

      const numbers = phones.map((e) => h.parseProps(e).number).sort();
      expect(numbers).toEqual(['+12025551234', '+33612345678']);

      // DB: 2 has_phone relations
      const phoneRels = h.getRelations(contactId, 'has_phone');
      expect(phoneRels.length).toBe(2);

      for (const rel of phoneRels) {
        const phoneEntity = h.getEntityById(rel.to_entity_id);
        expect(phoneEntity).toBeDefined();
        expect(phoneEntity.type).toBe('Phone');
      }
    });
  });

  // ─── D. Contact with Company ─────────────────────────────────────
  describe('D. Contact with company', () => {
    it('should create Contact + Company entity with works_at relation', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Eve',
        last_name: 'Worker',
        company: 'Acme Corp',
        job_title: 'Senior Engineer',
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      const contactId = result.createResult!.data!.contact.id;

      // DB: 1 Contact
      expect(h.getEntitiesByType('Contact').length).toBe(1);

      // DB: 1 Company entity
      const companies = h.getEntitiesByType('Company');
      expect(companies.length).toBe(1);
      expect(companies[0].name).toBe('Acme Corp');

      // DB: works_at relation
      const worksAtRels = h.getRelations(contactId, 'works_at');
      expect(worksAtRels.length).toBe(1);
      expect(worksAtRels[0].to_entity_id).toBe(companies[0].id);

      // Verify job_title on relation or contact properties
      const contactProps = h.parseProps(h.getEntitiesByType('Contact')[0]);
      expect(contactProps.job_title).toBe('Senior Engineer');
    });

    it('should reuse existing Company entity (not duplicate)', async () => {
      // Create first contact at Acme Corp
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'First',
        last_name: 'Employee',
        company: 'Acme Corp',
      });

      // Create second contact at Acme Corp
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Second',
        last_name: 'Employee',
        company: 'Acme Corp',
      });

      // DB: 2 Contacts, but only 1 Company
      expect(h.getEntitiesByType('Contact').length).toBe(2);
      expect(h.getEntitiesByType('Company').length).toBe(1);
    });
  });

  // ─── E. Contact with Tags ────────────────────────────────────────
  describe('E. Contact with tags', () => {
    it('should create Contact + Tag entities with tagged_with relations', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Frank',
        last_name: 'Tagged',
        tags: ['VIP', 'Partner'],
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      const contactId = result.createResult!.data!.contact.id;

      // DB: 1 Contact
      expect(h.getEntitiesByType('Contact').length).toBe(1);

      // DB: 2 Tag entities
      const tags = h.getEntitiesByType('Tag');
      expect(tags.length).toBe(2);
      const tagNames = tags.map((t) => t.name).sort();
      expect(tagNames).toEqual(['Partner', 'VIP']);

      // DB: 2 tagged_with relations
      const tagRels = h.getRelations(contactId, 'tagged_with');
      expect(tagRels.length).toBe(2);
    });

    it('should reuse existing Tag entity (not duplicate)', async () => {
      // Create first contact with VIP tag
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Tag',
        last_name: 'First',
        tags: ['VIP'],
      });

      // Create second contact with same VIP tag
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Tag',
        last_name: 'Second',
        tags: ['VIP'],
      });

      // DB: 2 Contacts, but only 1 Tag (VIP reused)
      expect(h.getEntitiesByType('Contact').length).toBe(2);
      expect(h.getEntitiesByType('Tag').length).toBe(1);
    });
  });

  // ─── F. Full Contact (all methods + company + tags) ──────────────
  describe('F. Full contact with all contact methods, company, and tags', () => {
    it('should create all entity types with correct relations', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Complete',
        last_name: 'Contact',
        job_title: 'CTO',
        company: 'MegaCorp',
        emails: [
          {
            address: 'complete@megacorp.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
          {
            address: 'complete@gmail.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+15551234567',
            type: 'mobile',
            is_primary: true,
            country_code: 'US',
          },
        ],
        tags: ['VIP', 'Executive', 'Client'],
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      const contactId = result.createResult!.data!.contact.id;

      // DB: entity counts
      expect(h.getEntitiesByType('Contact').length).toBe(1);
      expect(h.getEntitiesByType('Email').length).toBe(2);
      expect(h.getEntitiesByType('Phone').length).toBe(1);
      expect(h.getEntitiesByType('Company').length).toBe(1);
      expect(h.getEntitiesByType('Tag').length).toBe(3);

      // DB: relation counts
      expect(h.getRelations(contactId, 'has_email').length).toBe(2);
      expect(h.getRelations(contactId, 'has_phone').length).toBe(1);
      expect(h.getRelations(contactId, 'works_at').length).toBe(1);
      expect(h.getRelations(contactId, 'tagged_with').length).toBe(3);

      // Verify contact properties
      const contactProps = h.parseProps(h.getEntitiesByType('Contact')[0]);
      expect(contactProps.first_name).toBe('Complete');
      expect(contactProps.last_name).toBe('Contact');
      expect(contactProps.job_title).toBe('CTO');

      // Verify company
      const company = h.getEntitiesByType('Company')[0];
      expect(company.name).toBe('MegaCorp');

      // Verify total entities: 1 Contact + 2 Email + 1 Phone + 1 Company + 3 Tag = 8
      expect(h.countAllEntities()).toBe(8);
    });
  });

  // ─── G. Two-Phase with Duplicate Detection ───────────────────────
  describe('G. Two-phase flow with duplicate detection', () => {
    it('should NOT create any entities during Phase 1 (check_only)', async () => {
      // Phase 1 only — should not create anything
      const checkResult = await workflow.createContact({
        contact_data: {
          first_name: 'Ghost',
          last_name: 'Contact',
          emails: [
            { address: 'ghost@example.com', type: 'work', is_primary: true },
          ],
        },
        auto_deduplicate: true,
        skip_deduplication: false,
        check_only: true,
        create_relations: false,
      });

      expect(checkResult.success).toBe(true);

      // DB: absolutely empty
      expect(h.countAllEntities()).toBe(0);
      expect(h.countAllRelations()).toBe(0);
    });

    it('should detect duplicate and pause → then create on confirm', async () => {
      // Step 1: Create initial contact
      const initial = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Duplicate',
        last_name: 'Target',
        emails: [
          {
            address: 'dup@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });
      expect(initial.phase).toBe('created');
      expect(initial.createResult!.success).toBe(true);

      const entitiesAfterFirst = h.countAllEntities();
      const relationsAfterFirst = h.countAllRelations();

      // Step 2: Try to create similar contact → handler Phase 1 returns confirmation
      const dupFlow = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Duplicate',
        last_name: 'Target',
        emails: [
          {
            address: 'dup2@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });

      expect(dupFlow.phase).toBe('confirmation_required');
      expect(dupFlow.duplicates!.length).toBeGreaterThan(0);

      // DB: no new entities created during Phase 1
      expect(h.countAllEntities()).toBe(entitiesAfterFirst);
      expect(h.countAllRelations()).toBe(relationsAfterFirst);

      // Step 3: User confirms → create with skip_deduplication (Phase 2 directly)
      const confirmResult = await workflow.createContact({
        contact_data: {
          first_name: 'Duplicate',
          last_name: 'Target',
          emails: [
            {
              address: 'dup2@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        auto_deduplicate: false,
        skip_deduplication: true,
        create_relations: true,
      });

      expect(confirmResult.success).toBe(true);

      // DB: now 2 Contacts, each with their own Email
      expect(h.getEntitiesByType('Contact').length).toBe(2);
      expect(h.getEntitiesByType('Email').length).toBe(2);
    });

    it('should create exactly 1 contact for the full no-duplicate handler flow', async () => {
      // Simulate exact handler flow for a unique contact
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Unique',
        last_name: 'Person',
        emails: [
          {
            address: 'unique@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+15559999999',
            type: 'mobile',
            is_primary: true,
            country_code: 'US',
          },
        ],
        company: 'UniqueCorp',
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      // DB: exactly 1 of each
      expect(h.getEntitiesByType('Contact').length).toBe(1);
      expect(h.getEntitiesByType('Email').length).toBe(1);
      expect(h.getEntitiesByType('Phone').length).toBe(1);
      expect(h.getEntitiesByType('Company').length).toBe(1);

      // Total: 1 Contact + 1 Email + 1 Phone + 1 Company = 4
      expect(h.countAllEntities()).toBe(4);
    });
  });

  // ─── H. Legacy Single-Field Format ───────────────────────────────
  describe('H. Legacy single-field format (backward compatibility)', () => {
    it('should handle legacy single email field', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Legacy',
        last_name: 'Email',
        email: 'legacy@test.com',
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      // DB: Email entity created from legacy field
      const emails = h.getEntitiesByType('Email');
      expect(emails.length).toBe(1);
      expect(h.parseProps(emails[0]).address).toBe('legacy@test.com');

      // DB: has_email relation
      const contactId = result.createResult!.data!.contact.id;
      expect(h.getRelations(contactId, 'has_email').length).toBe(1);
    });

    it('should handle legacy single phone field', async () => {
      const result = await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Legacy',
        last_name: 'Phone',
        phone: '+15550001111',
      });

      expect(result.phase).toBe('created');
      expect(result.createResult!.success).toBe(true);

      // DB: Phone entity created from legacy field
      const phones = h.getEntitiesByType('Phone');
      expect(phones.length).toBe(1);
      expect(h.parseProps(phones[0]).number).toBe('+15550001111');

      // DB: has_phone relation
      const contactId = result.createResult!.data!.contact.id;
      expect(h.getRelations(contactId, 'has_phone').length).toBe(1);
    });
  });

  // ─── I. Multiple Sequential Contacts ─────────────────────────────
  describe('I. Multiple sequential contact creations', () => {
    it('should maintain correct entity counts across multiple creations', async () => {
      // Contact 1: minimal
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'First',
        last_name: 'Person',
      });
      expect(h.getEntitiesByType('Contact').length).toBe(1);
      expect(h.countAllEntities()).toBe(1);

      // Contact 2: with email + company
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Second',
        last_name: 'Person',
        emails: [
          {
            address: 'second@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        company: 'SharedCorp',
      });
      // 2 Contacts + 1 Email + 1 Company = 4
      expect(h.getEntitiesByType('Contact').length).toBe(2);
      expect(h.getEntitiesByType('Email').length).toBe(1);
      expect(h.getEntitiesByType('Company').length).toBe(1);
      expect(h.countAllEntities()).toBe(4);

      // Contact 3: with phone + same company + tag
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Third',
        last_name: 'Person',
        phones: [
          {
            number: '+15553333333',
            type: 'work',
            is_primary: true,
            country_code: 'US',
          },
        ],
        company: 'SharedCorp',
        tags: ['VIP'],
      });
      // 3 Contacts + 1 Email + 1 Phone + 1 Company (reused) + 1 Tag = 7
      expect(h.getEntitiesByType('Contact').length).toBe(3);
      expect(h.getEntitiesByType('Email').length).toBe(1);
      expect(h.getEntitiesByType('Phone').length).toBe(1);
      expect(h.getEntitiesByType('Company').length).toBe(1); // reused
      expect(h.getEntitiesByType('Tag').length).toBe(1);
      expect(h.countAllEntities()).toBe(7);

      // Contact 4: with email + phone + different company + same tag
      await simulateStreamlinedHandlerFlow(workflow, {
        first_name: 'Fourth',
        last_name: 'Person',
        emails: [
          {
            address: 'fourth@other.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+15554444444',
            type: 'mobile',
            is_primary: true,
            country_code: 'US',
          },
        ],
        company: 'OtherCorp',
        tags: ['VIP'],
      });
      // 4 Contacts + 2 Emails + 2 Phones + 2 Companies + 1 Tag (reused) = 11
      expect(h.getEntitiesByType('Contact').length).toBe(4);
      expect(h.getEntitiesByType('Email').length).toBe(2);
      expect(h.getEntitiesByType('Phone').length).toBe(2);
      expect(h.getEntitiesByType('Company').length).toBe(2);
      expect(h.getEntitiesByType('Tag').length).toBe(1); // VIP reused
      expect(h.countAllEntities()).toBe(11);
    });
  });
});
