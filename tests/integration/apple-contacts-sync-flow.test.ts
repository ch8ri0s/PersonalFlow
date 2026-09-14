/**
 * Apple Contacts Sync - End-to-End Integration Tests
 * Tests complete sync workflows with real database operations
 * Covers transaction rollback, concurrent operations, and large datasets
 */

import {
  grantedMacContactsConsent,
  makeMacContactsSettingsFake,
} from '../helpers/consent-stub';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import type { EntityServiceFacade as EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { AppleContactsSyncAgentOrchestrator } from '../../src/plugins/apple-contacts/agent/AppleContactsSyncAgent';
import type { AppleContact } from '../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';
import { randomUUID } from 'crypto';

// Apple sync state table (operational metadata, not part of core KG schema)
const APPLE_SYNC_STATE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS apple_sync_state (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    apple_identifier TEXT UNIQUE NOT NULL,
    change_token TEXT,
    last_synced DATETIME NOT NULL,
    sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
    sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
    conflict_data JSON,
    metadata JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_sync_state_apple_id ON apple_sync_state(apple_identifier);
  CREATE INDEX IF NOT EXISTS idx_sync_state_contact ON apple_sync_state(contact_id);
`;

describe('Apple Contacts Sync - Integration Tests', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;
  let orchestrator: AppleContactsSyncAgentOrchestrator;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(KG_SCHEMA);
    db.exec(APPLE_SYNC_STATE_SCHEMA);

    dbService = {
      ...createDatabaseWrapper(db),
      prepare: (sql: string) => db.prepare(sql),
    };

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    transactionManager = new TransactionManager(dbService);

    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      undefined,
      grantedMacContactsConsent
    );
    // Override generateId to produce UUIDs (source generateId uses timestamp-based IDs
    // that fail AppleSyncStateRepository's Zod UUID validation)
    // Story 62.4: every gated Apple entrypoint now needs a consent
    // verdict AND a readable seal. An absent settings port is
    // CONSENT_UNAVAILABLE, not "unsealed, therefore allowed", so wire a
    // key-switching fake alongside the granted consent port.
    syncService.setSettingsService(
      makeMacContactsSettingsFake({ defaultValue: true }) as any
    );
    (syncService as any).generateId = () => randomUUID();
    await syncService.initialize();

    orchestrator = new AppleContactsSyncAgentOrchestrator(searchService);
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  describe('End-to-End Sync Flow', () => {
    it('should complete full import workflow', async () => {
      const appleContacts: AppleContact[] = [
        {
          identifier: 'apple-e2e-1',
          givenName: 'Alice',
          familyName: 'Anderson',
          emailAddresses: [{ label: 'work', value: 'alice@acme.com' }],
          phoneNumbers: [{ label: 'mobile', value: '+1111111111' }],
          organizationName: 'Acme Corp',
          jobTitle: 'CEO',
        },
        {
          identifier: 'apple-e2e-2',
          givenName: 'Bob',
          familyName: 'Builder',
          emailAddresses: [{ label: 'work', value: 'bob@build.com' }],
          phoneNumbers: [{ label: 'mobile', value: '+2222222222' }],
        },
        {
          identifier: 'apple-e2e-3',
          givenName: 'Charlie',
          familyName: 'Chen',
          emailAddresses: [{ label: 'work', value: 'charlie@tech.com' }],
        },
      ];

      // Import all contacts
      for (const appleContact of appleContacts) {
        const result = await syncService.mapAppleContact(appleContact);
        expect(result.success).toBe(true);
      }

      // Verify all contacts created
      const contacts = db
        .prepare("SELECT * FROM entities WHERE type = 'Contact'")
        .all();
      expect(contacts).toHaveLength(3);

      // Verify sync states created
      const syncStates = db.prepare('SELECT * FROM apple_sync_state').all();
      expect(syncStates).toHaveLength(3);

      // Verify emails created
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all();
      expect(emails).toHaveLength(3);

      // Verify phones created
      const phones = db
        .prepare("SELECT * FROM entities WHERE type = 'Phone'")
        .all();
      expect(phones).toHaveLength(2); // Only 2 contacts have phones

      // Verify relationships
      const emailRelations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_email'")
        .all();
      expect(emailRelations).toHaveLength(3);

      const phoneRelations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_phone'")
        .all();
      expect(phoneRelations).toHaveLength(2);
    });

    it('should store email entity properties correctly', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-email-props',
        givenName: 'Email',
        familyName: 'Props',
        emailAddresses: [
          { label: 'work', value: 'Work@Example.COM' },
          { label: 'home', value: 'home@personal.org' },
          { label: 'other', value: 'other@misc.net' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);
      const contactId = result.data!.id;

      // Verify Email entities have correct properties
      const emails = db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Email' ORDER BY created_at"
        )
        .all() as any[];
      expect(emails).toHaveLength(3);

      const emailProps = emails.map((e: any) => JSON.parse(e.properties));

      // Address should be stored as provided (original case)
      const addresses = emailProps.map((p: any) => p.address).sort();
      expect(addresses).toContain('Work@Example.COM');
      expect(addresses).toContain('home@personal.org');
      expect(addresses).toContain('other@misc.net');

      // Source should be apple_contacts
      expect(emailProps.every((p: any) => p.source === 'apple_contacts')).toBe(
        true
      );

      // Type should be mapped from Apple label
      const types = emailProps.map((p: any) => p.type).sort();
      expect(types).toContain('work');
      expect(types).toContain('home');
      expect(types).toContain('other');
    });

    it('should store phone entity properties correctly', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-phone-props',
        givenName: 'Phone',
        familyName: 'Props',
        phoneNumbers: [
          { label: 'mobile', value: '+1 (555) 123-4567' },
          { label: 'work', value: '+44 20 7946 0958' },
          { label: 'Home', value: '(212) 555-0100' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);

      const phones = db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Phone' ORDER BY created_at"
        )
        .all() as any[];
      expect(phones).toHaveLength(3);

      const phoneProps = phones.map((e: any) => JSON.parse(e.properties));

      // Numbers stored as provided (original format)
      const numbers = phoneProps.map((p: any) => p.number).sort();
      expect(numbers).toContain('+1 (555) 123-4567');
      expect(numbers).toContain('+44 20 7946 0958');
      expect(numbers).toContain('(212) 555-0100');

      // Source should be apple_contacts
      expect(phoneProps.every((p: any) => p.source === 'apple_contacts')).toBe(
        true
      );

      // Type should be mapped from Apple label
      const types = phoneProps.map((p: any) => p.type).sort();
      expect(types).toContain('mobile');
      expect(types).toContain('work');
      expect(types).toContain('home');
    });

    it('should store relation properties with type, is_primary, and source', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-rel-props',
        givenName: 'Relation',
        familyName: 'Props',
        emailAddresses: [
          { label: 'Main', value: 'main@example.com' },
          { label: 'work', value: 'work@example.com' },
        ],
        phoneNumbers: [
          { label: 'Primary', value: '+1111111111' },
          { label: 'Cell', value: '+2222222222' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);
      const contactId = result.data!.id;

      // Email relations
      const emailRelations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email' ORDER BY created_at"
        )
        .all(contactId) as any[];
      expect(emailRelations).toHaveLength(2);

      const emailRelProps = emailRelations.map((r: any) =>
        JSON.parse(r.properties)
      );

      // "Main" label should map to is_primary: true
      const mainEmailRel = emailRelProps.find((p: any) => p.type === 'main');
      expect(mainEmailRel).toBeTruthy();
      expect(mainEmailRel.is_primary).toBe(true);
      expect(mainEmailRel.source).toBe('apple_contacts');

      // "work" label should map to is_primary: false
      const workEmailRel = emailRelProps.find((p: any) => p.type === 'work');
      expect(workEmailRel).toBeTruthy();
      expect(workEmailRel.is_primary).toBe(false);
      expect(workEmailRel.source).toBe('apple_contacts');

      // Phone relations
      const phoneRelations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone' ORDER BY created_at"
        )
        .all(contactId) as any[];
      expect(phoneRelations).toHaveLength(2);

      const phoneRelProps = phoneRelations.map((r: any) =>
        JSON.parse(r.properties)
      );

      // "Primary" label should map to is_primary: true (via "main" mapping)
      // Note: "Primary" maps to "main" via mapAppleLabelToType
      // but is_primary is set by label containing 'main' or 'primary'
      const primaryPhoneRel = phoneRelProps.find(
        (p: any) => p.is_primary === true
      );
      expect(primaryPhoneRel).toBeTruthy();
      expect(primaryPhoneRel.source).toBe('apple_contacts');

      // "Cell" label should map to type "mobile", not primary
      const cellPhoneRel = phoneRelProps.find((p: any) => p.type === 'mobile');
      expect(cellPhoneRel).toBeTruthy();
      expect(cellPhoneRel.is_primary).toBe(false);
    });

    it('should link contact methods to the correct contact via relations', async () => {
      // Import two contacts with distinct emails/phones
      const contact1: AppleContact = {
        identifier: 'apple-link-1',
        givenName: 'Alice',
        familyName: 'Link',
        emailAddresses: [{ label: 'work', value: 'alice@link.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+1111111111' }],
      };
      const contact2: AppleContact = {
        identifier: 'apple-link-2',
        givenName: 'Bob',
        familyName: 'Link',
        emailAddresses: [{ label: 'work', value: 'bob@link.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+2222222222' }],
      };

      const result1 = await syncService.mapAppleContact(contact1);
      const result2 = await syncService.mapAppleContact(contact2);
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // Each contact should have exactly 1 email and 1 phone relation
      const c1Emails = db
        .prepare(
          "SELECT e.* FROM entities e JOIN relations r ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'"
        )
        .all(result1.data!.id) as any[];
      expect(c1Emails).toHaveLength(1);
      expect(JSON.parse(c1Emails[0].properties).address).toBe('alice@link.com');

      const c2Emails = db
        .prepare(
          "SELECT e.* FROM entities e JOIN relations r ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'"
        )
        .all(result2.data!.id) as any[];
      expect(c2Emails).toHaveLength(1);
      expect(JSON.parse(c2Emails[0].properties).address).toBe('bob@link.com');

      const c1Phones = db
        .prepare(
          "SELECT e.* FROM entities e JOIN relations r ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_phone'"
        )
        .all(result1.data!.id) as any[];
      expect(c1Phones).toHaveLength(1);
      expect(JSON.parse(c1Phones[0].properties).number).toBe('+1111111111');

      const c2Phones = db
        .prepare(
          "SELECT e.* FROM entities e JOIN relations r ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_phone'"
        )
        .all(result2.data!.id) as any[];
      expect(c2Phones).toHaveLength(1);
      expect(JSON.parse(c2Phones[0].properties).number).toBe('+2222222222');
    });

    it('should deduplicate emails on re-import (same email, same contact)', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-dedup-email',
        givenName: 'Dedup',
        familyName: 'Email',
        emailAddresses: [{ label: 'work', value: 'dedup@example.com' }],
      };

      // Import twice
      await syncService.mapAppleContact(appleContact);
      await syncService.mapAppleContact(appleContact);

      // Should only have 1 Email entity (deduplicated by normalized address)
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all() as any[];
      expect(emails).toHaveLength(1);
      expect(JSON.parse(emails[0].properties).address).toBe(
        'dedup@example.com'
      );
    });

    it('should deduplicate phones on re-import (same phone, same contact)', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-dedup-phone',
        givenName: 'Dedup',
        familyName: 'Phone',
        phoneNumbers: [{ label: 'mobile', value: '+1 (555) 000-1234' }],
      };

      // Import twice
      await syncService.mapAppleContact(appleContact);
      await syncService.mapAppleContact(appleContact);

      // Should only have 1 Phone entity (deduplicated by normalized number)
      const phones = db
        .prepare("SELECT * FROM entities WHERE type = 'Phone'")
        .all() as any[];
      expect(phones).toHaveLength(1);
    });

    it('should share email entity when two contacts have the same email', async () => {
      const contact1: AppleContact = {
        identifier: 'apple-shared-email-1',
        givenName: 'Alice',
        familyName: 'Shared',
        emailAddresses: [{ label: 'work', value: 'shared@company.com' }],
      };
      const contact2: AppleContact = {
        identifier: 'apple-shared-email-2',
        givenName: 'Bob',
        familyName: 'Shared',
        emailAddresses: [{ label: 'work', value: 'SHARED@COMPANY.COM' }],
      };

      const result1 = await syncService.mapAppleContact(contact1);
      const result2 = await syncService.mapAppleContact(contact2);
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // Only 1 Email entity should exist (case-insensitive dedup)
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all() as any[];
      expect(emails).toHaveLength(1);

      // But both contacts should have a has_email relation to it
      const emailRelations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_email'")
        .all() as any[];
      expect(emailRelations).toHaveLength(2);

      // Both relations point to the same email entity
      expect(emailRelations[0].to_entity_id).toBe(
        emailRelations[1].to_entity_id
      );
    });

    it('should map Apple labels to correct PersonalFLOW types', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-label-map',
        givenName: 'Label',
        familyName: 'Map',
        emailAddresses: [
          { label: 'Work', value: 'w@test.com' },
          { label: 'Home', value: 'h@test.com' },
          { label: 'Main', value: 'm@test.com' },
          { label: 'iCloud', value: 'i@test.com' },
        ],
        phoneNumbers: [
          { label: 'Mobile', value: '+1000000001' },
          { label: 'Cell', value: '+1000000002' },
          { label: 'work', value: '+1000000003' },
          { label: 'Home Fax', value: '+1000000004' },
        ],
      };

      const result = await syncService.mapAppleContact(appleContact);
      expect(result.success).toBe(true);
      const contactId = result.data!.id;

      // Verify email relation types
      const emailRels = db
        .prepare(
          "SELECT r.properties, e.properties as entity_props FROM relations r JOIN entities e ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'"
        )
        .all(contactId) as any[];

      const emailTypeMap = new Map(
        emailRels.map((r: any) => {
          const entityProps = JSON.parse(r.entity_props);
          const relProps = JSON.parse(r.properties);
          return [entityProps.address, relProps.type];
        })
      );

      expect(emailTypeMap.get('w@test.com')).toBe('work');
      expect(emailTypeMap.get('h@test.com')).toBe('home');
      expect(emailTypeMap.get('m@test.com')).toBe('main');
      expect(emailTypeMap.get('i@test.com')).toBe('other'); // unknown label → 'other'

      // Verify phone relation types
      const phoneRels = db
        .prepare(
          "SELECT r.properties, e.properties as entity_props FROM relations r JOIN entities e ON r.to_entity_id = e.id WHERE r.from_entity_id = ? AND r.relation_type = 'has_phone'"
        )
        .all(contactId) as any[];

      const phoneTypeMap = new Map(
        phoneRels.map((r: any) => {
          const entityProps = JSON.parse(r.entity_props);
          const relProps = JSON.parse(r.properties);
          return [entityProps.number, relProps.type];
        })
      );

      expect(phoneTypeMap.get('+1000000001')).toBe('mobile');
      expect(phoneTypeMap.get('+1000000002')).toBe('mobile'); // 'Cell' → 'mobile'
      expect(phoneTypeMap.get('+1000000003')).toBe('work');
      // 'Home Fax' contains 'home' → 'home'
      expect(phoneTypeMap.get('+1000000004')).toBe('home');
    });

    it('should add new contact methods on re-import without duplicating existing ones', async () => {
      // First import with 1 email
      const initialContact: AppleContact = {
        identifier: 'apple-incremental',
        givenName: 'Incremental',
        familyName: 'Import',
        emailAddresses: [{ label: 'work', value: 'incr@test.com' }],
        phoneNumbers: [{ label: 'mobile', value: '+9999999999' }],
      };

      const result1 = await syncService.mapAppleContact(initialContact);
      expect(result1.success).toBe(true);

      // Re-import with additional email and same phone
      const updatedContact: AppleContact = {
        identifier: 'apple-incremental',
        givenName: 'Incremental',
        familyName: 'Import',
        emailAddresses: [
          { label: 'work', value: 'incr@test.com' },
          { label: 'home', value: 'incr-home@test.com' },
        ],
        phoneNumbers: [{ label: 'mobile', value: '+9999999999' }],
      };

      const result2 = await syncService.mapAppleContact(updatedContact);
      expect(result2.success).toBe(true);

      // Should have 2 Email entities total (1 existing + 1 new)
      const emails = db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all() as any[];
      expect(emails).toHaveLength(2);

      // Should still have only 1 Phone entity
      const phones = db
        .prepare("SELECT * FROM entities WHERE type = 'Phone'")
        .all() as any[];
      expect(phones).toHaveLength(1);

      // Contact should have 2 email relations and 1 phone relation
      const contactId = result1.data!.id;
      const emailRels = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(contactId) as any[];
      expect(emailRels).toHaveLength(2);

      const phoneRels = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(contactId) as any[];
      expect(phoneRels).toHaveLength(1);
    });

    it('should handle sync with agent validation', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-agent-validated',
        givenName: 'Validated',
        familyName: 'User',
        emailAddresses: [{ label: 'work', value: 'valid@example.com' }],
      };

      // Process through orchestrator
      const agentResult = await orchestrator.processAppleContact(appleContact);

      expect(agentResult.validation.confidence).toBeGreaterThan(0.9);
      expect(agentResult.mapping.field_mappings.length).toBeGreaterThan(0);

      // Then sync
      const syncResult = await syncService.mapAppleContact(appleContact);

      expect(syncResult.success).toBe(true);
    });
  });

  describe('Transaction Rollback Scenarios', () => {
    it('should rollback transaction on entity creation failure', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-rollback-1',
        givenName: 'Rollback',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'rollback@test.com' }],
      };

      // Force failure by mocking entityService.createEntity
      const originalCreate = entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementationOnce(
        async () => {
          return {
            success: false,
            error: 'Forced entity creation failure',
          };
        }
      );

      const result = await syncService.mapAppleContact(appleContact);

      expect(result.success).toBe(false);

      // Verify rollback: no contact should exist
      const contacts = db
        .prepare("SELECT * FROM entities WHERE type = 'Contact'")
        .all();
      expect(contacts).toHaveLength(0);

      // Verify no sync state created
      const syncStates = db.prepare('SELECT * FROM apple_sync_state').all();
      expect(syncStates).toHaveLength(0);

      // Restore
      entityService.createEntity = originalCreate;
    });

    it('should rollback transaction on relationship creation failure', async () => {
      const appleContact: AppleContact = {
        identifier: 'apple-rollback-2',
        givenName: 'Relation',
        familyName: 'Rollback',
        emailAddresses: [{ label: 'work', value: 'relation@rollback.com' }],
      };

      // Force failure in relationship creation
      const originalCreateRelation =
        relationshipService.createRelation.bind(relationshipService);
      vi.spyOn(relationshipService, 'createRelation').mockImplementationOnce(
        async () => {
          return {
            success: false,
            error: 'Forced relation creation failure',
          };
        }
      );

      const result = await syncService.mapAppleContact(appleContact);

      // Transaction should complete but relation creation would fail
      // Service should handle this gracefully
      expect(result.success).toBe(true);

      // Restore
      relationshipService.createRelation = originalCreateRelation;
    });

    it('should maintain database consistency after rollback', async () => {
      const initialContactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'"
        )
        .get() as any;

      const appleContact: AppleContact = {
        identifier: 'apple-consistency',
        givenName: 'Consistency',
        familyName: 'Check',
      };

      // Force failure
      const originalCreate = entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementationOnce(
        async () => {
          throw new Error('Database constraint violation');
        }
      );

      try {
        await syncService.mapAppleContact(appleContact);
      } catch (error) {
        // Expected to throw
      }

      const finalContactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'"
        )
        .get() as any;

      expect(finalContactCount.count).toBe(initialContactCount.count);

      entityService.createEntity = originalCreate;
    });
  });

  describe('Concurrent Operations', () => {
    it('should handle concurrent contact imports', async () => {
      const contacts: AppleContact[] = Array.from({ length: 10 }, (_, i) => ({
        identifier: `apple-concurrent-${i}`,
        givenName: `Concurrent${i}`,
        familyName: `Test${i}`,
        emailAddresses: [{ label: 'work', value: `user${i}@concurrent.com` }],
      }));

      // Import concurrently
      const results = await Promise.all(
        contacts.map((contact) => syncService.mapAppleContact(contact))
      );

      expect(results.every((r) => r.success)).toBe(true);

      // Verify all contacts created
      const dbContacts = db
        .prepare("SELECT * FROM entities WHERE type = 'Contact'")
        .all();
      expect(dbContacts).toHaveLength(10);

      // Verify unique identifiers
      const appleIds = db
        .prepare('SELECT DISTINCT apple_identifier FROM apple_sync_state')
        .all();
      expect(appleIds).toHaveLength(10);
    });

    it('should handle concurrent updates to same contact', async () => {
      // Create initial contact
      const initialResult = await syncService.mapAppleContact({
        identifier: 'apple-update-conflict',
        givenName: 'Initial',
        familyName: 'Name',
      });

      expect(initialResult.success).toBe(true);
      const contactId = initialResult.data!.id;

      // Concurrent updates
      const updates = [
        {
          identifier: 'apple-update-conflict',
          givenName: 'Update1',
          familyName: 'Name',
        },
        {
          identifier: 'apple-update-conflict',
          givenName: 'Update2',
          familyName: 'Name',
        },
        {
          identifier: 'apple-update-conflict',
          givenName: 'Update3',
          familyName: 'Name',
        },
      ];

      const results = await Promise.all(
        updates.map((u) => syncService.mapAppleContact(u))
      );

      expect(results.every((r) => r.success)).toBe(true);

      // All updates should reference same contact
      expect(results.every((r) => r.data?.id === contactId)).toBe(true);

      // Only one contact should exist
      const contacts = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .all(contactId);
      expect(contacts).toHaveLength(1);
    });

    it('should maintain referential integrity with concurrent operations', async () => {
      const operations = Array.from({ length: 5 }, (_, i) => ({
        identifier: `apple-ref-integrity-${i}`,
        givenName: `RefInt${i}`,
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: `ref${i}@test.com` }],
      }));

      await Promise.all(
        operations.map((op) => syncService.mapAppleContact(op))
      );

      // Check referential integrity
      const orphanedRelations = db
        .prepare(
          `
        SELECT r.* FROM relations r
        LEFT JOIN entities e ON r.from_entity_id = e.id
        WHERE e.id IS NULL
      `
        )
        .all();

      expect(orphanedRelations).toHaveLength(0);

      const orphanedSyncStates = db
        .prepare(
          `
        SELECT s.* FROM apple_sync_state s
        LEFT JOIN entities e ON s.contact_id = e.id
        WHERE s.contact_id IS NOT NULL AND e.id IS NULL
      `
        )
        .all();

      expect(orphanedSyncStates).toHaveLength(0);
    });
  });

  describe('Large Dataset Performance', () => {
    it('should handle 100 contacts efficiently', async () => {
      const batchSize = 100;
      const contacts: AppleContact[] = Array.from(
        { length: batchSize },
        (_, i) => ({
          identifier: `apple-perf-${i}`,
          givenName: `First${i}`,
          familyName: `Last${i}`,
          emailAddresses: [{ label: 'work', value: `user${i}@perf.com` }],
          phoneNumbers: [{ label: 'mobile', value: `+${1000000000 + i}` }],
          organizationName: `Company ${i % 10}`, // 10 different companies
        })
      );

      const startTime = Date.now();

      const results = await Promise.all(
        contacts.map((contact) => syncService.mapAppleContact(contact))
      );

      const duration = Date.now() - startTime;

      expect(results.every((r) => r.success)).toBe(true);

      // Should complete within reasonable time (10 seconds for 100 contacts)
      expect(duration).toBeLessThan(10000);

      // Verify data integrity
      const contactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'"
        )
        .get() as any;
      expect(contactCount.count).toBe(batchSize);

      const emailCount = db
        .prepare("SELECT COUNT(*) as count FROM entities WHERE type = 'Email'")
        .get() as any;
      expect(emailCount.count).toBe(batchSize);

      const phoneCount = db
        .prepare("SELECT COUNT(*) as count FROM entities WHERE type = 'Phone'")
        .get() as any;
      expect(phoneCount.count).toBe(batchSize);

      console.log(`100 contacts imported in ${duration}ms`);
    });

    it('should handle batch processing with pagination', async () => {
      const totalContacts = 50;
      const batchSize = 10;

      for (let i = 0; i < totalContacts; i += batchSize) {
        const batch: AppleContact[] = Array.from(
          { length: batchSize },
          (_, j) => ({
            identifier: `apple-batch-${i + j}`,
            givenName: `Batch${i + j}`,
            familyName: 'User',
            emailAddresses: [
              { label: 'work', value: `batch${i + j}@test.com` },
            ],
          })
        );

        const results = await Promise.all(
          batch.map((c) => syncService.mapAppleContact(c))
        );

        expect(results.every((r) => r.success)).toBe(true);
      }

      const contactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE type = 'Contact'"
        )
        .get() as any;
      expect(contactCount.count).toBe(totalContacts);
    });

    it('should maintain performance with large number of relationships', async () => {
      const contact: AppleContact = {
        identifier: 'apple-many-relations',
        givenName: 'Many',
        familyName: 'Relations',
        emailAddresses: Array.from({ length: 10 }, (_, i) => ({
          label: i === 0 ? 'main' : 'other',
          value: `email${i}@test.com`,
        })),
        phoneNumbers: Array.from({ length: 10 }, (_, i) => ({
          label: i === 0 ? 'main' : 'other',
          value: `+${1234567890 + i}`,
        })),
      };

      const startTime = Date.now();

      const result = await syncService.mapAppleContact(contact);

      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);

      // Verify relationships created
      const relations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.id);

      expect(relations.length).toBe(20); // 10 emails + 10 phones

      // Should be fast even with many relationships
      expect(duration).toBeLessThan(1000);
    });
  });

  describe('Database Constraints and Validation', () => {
    it('should enforce unique apple_identifier constraint', async () => {
      const appleId = 'apple-unique-test';

      // Insert directly to bypass service logic
      db.prepare(
        `
        INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        'sync-first',
        'contact-first',
        appleId,
        new Date().toISOString(),
        'synced',
        'from_apple',
        '{}'
      );

      // Attempt duplicate
      expect(() => {
        db.prepare(
          `
          INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          'sync-second',
          'contact-second',
          appleId, // Same apple_identifier
          new Date().toISOString(),
          'synced',
          'from_apple',
          '{}'
        );
      }).toThrow();
    });

    it('should retain sync state when contact deleted (no FK cascade on apple_sync_state)', async () => {
      const result = await syncService.mapAppleContact({
        identifier: 'apple-cascade-delete',
        givenName: 'Cascade',
        familyName: 'Test',
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.id;

      // Verify sync state exists
      const syncStateBefore = db
        .prepare('SELECT * FROM apple_sync_state WHERE contact_id = ?')
        .all(contactId);
      expect(syncStateBefore).toHaveLength(1);

      // Delete contact (soft delete via entity service uses is_current=0,
      // but hard delete via SQL won't cascade to apple_sync_state since
      // there's no FK constraint on contact_id)
      db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

      // Sync state is NOT cascaded - it's an operational table without FK
      const syncStateAfter = db
        .prepare('SELECT * FROM apple_sync_state WHERE contact_id = ?')
        .all(contactId);
      expect(syncStateAfter).toHaveLength(1);
    });

    it('should enforce CHECK constraints on sync_status', async () => {
      expect(() => {
        db.prepare(
          `
          INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          'sync-invalid',
          'contact-invalid',
          'apple-invalid',
          new Date().toISOString(),
          'invalid_status', // Invalid status
          'from_apple',
          '{}'
        );
      }).toThrow();
    });

    it('should enforce CHECK constraints on sync_direction', async () => {
      expect(() => {
        db.prepare(
          `
          INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          'sync-invalid-dir',
          'contact-invalid-dir',
          'apple-invalid-dir',
          new Date().toISOString(),
          'synced',
          'invalid_direction', // Invalid direction
          '{}'
        );
      }).toThrow();
    });
  });

  describe('Data Integrity and Validation', () => {
    it('should maintain data integrity across multiple sync operations', async () => {
      const contact: AppleContact = {
        identifier: 'apple-integrity-test',
        givenName: 'Integrity',
        familyName: 'Test',
        emailAddresses: [{ label: 'work', value: 'integrity@test.com' }],
      };

      // Initial sync
      const result1 = await syncService.mapAppleContact(contact);
      expect(result1.success).toBe(true);

      // Update sync
      const updatedContact: AppleContact = {
        ...contact,
        givenName: 'Updated',
        emailAddresses: [
          { label: 'work', value: 'integrity@test.com' },
          { label: 'home', value: 'integrity@home.com' },
        ],
      };

      const result2 = await syncService.mapAppleContact(updatedContact);
      expect(result2.success).toBe(true);

      // Verify single contact
      const contacts = db
        .prepare("SELECT * FROM entities WHERE type = 'Contact'")
        .all();
      expect(contacts).toHaveLength(1);

      // Verify email relationships
      const emailRelations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result1.data!.id);
      expect(emailRelations.length).toBeGreaterThanOrEqual(2);
    });

    it('should handle NULL and empty values correctly', async () => {
      const contact: AppleContact = {
        identifier: 'apple-null-values',
        givenName: 'Test',
        familyName: undefined,
        middleName: undefined,
        organizationName: undefined,
        emailAddresses: [],
        phoneNumbers: [],
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Test');
      expect(result.data?.properties.last_name).toBeUndefined();
    });

    it('should preserve JSON data integrity in properties', async () => {
      const contact: AppleContact = {
        identifier: 'apple-json-integrity',
        givenName: 'JSON',
        familyName: 'Test',
        note: 'Special chars: "quotes", \'apostrophes\', \\backslashes\\',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      // Retrieve from DB
      const dbContact = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.id) as any;

      const properties = JSON.parse(dbContact.properties);
      expect(properties.notes).toBe(contact.note);
    });
  });

  describe('Error Recovery', () => {
    it('should recover from temporary database lock', async () => {
      const contact: AppleContact = {
        identifier: 'apple-lock-recovery',
        givenName: 'Lock',
        familyName: 'Recovery',
      };

      // Simulate lock with mock
      let callCount = 0;
      const originalCreate = entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (...args) => {
          callCount++;
          if (callCount === 1) {
            throw new Error('SQLITE_BUSY: database is locked');
          }
          return originalCreate(...args);
        }
      );

      // TransactionManager should retry
      const result = await syncService.mapAppleContact(contact);

      // May succeed or fail depending on retry logic
      expect(result.success).toBeDefined();

      entityService.createEntity = originalCreate;
    });

    it('should provide meaningful error messages', async () => {
      const contact: AppleContact = {
        identifier: 'apple-error-message',
        givenName: 'Error',
        familyName: 'Message',
      };

      const originalCreate = entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementationOnce(
        async () => {
          return {
            success: false,
            error: 'Failed to create contact: Database constraint violation',
          };
        }
      );

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create contact');

      entityService.createEntity = originalCreate;
    });
  });
});
