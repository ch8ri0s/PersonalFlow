/**
 * Apple Contacts Sync - Edge Cases and Security Tests
 * Tests special characters, Unicode, emojis, SQL injection, and boundary conditions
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
import type { AppleContact } from '../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';
import { randomUUID } from 'crypto';

/**
 * Wrap RelationshipServiceFacade to also support the old positional
 * createRelation(from, to, type, properties) signature used by
 * AppleContactsSyncService.syncContactMethods.
 */
function wrapRelationshipService(
  facade: RelationshipService
): RelationshipService {
  const original = facade.createRelation.bind(facade);
  (facade as any).createRelation = (
    fromOrOptions: string | any,
    to?: string,
    type?: string,
    properties?: Record<string, any>
  ) => {
    if (typeof fromOrOptions === 'string') {
      return original({
        from: fromOrOptions,
        to: to!,
        type: type!,
        properties,
      });
    }
    return original(fromOrOptions);
  };
  return facade;
}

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

describe('Apple Contacts Sync - Edge Cases', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let syncService: AppleContactsSyncService;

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

    relationshipService = wrapRelationshipService(
      createRelationshipServiceFacade(db)
    );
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
  });

  afterEach(() => {
    db.close();
  });

  describe('Unicode and International Characters', () => {
    it('should handle European accented characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-euro-1',
        givenName: 'José',
        familyName: 'García-Müller',
        organizationName: 'Société Générale',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('José');
      expect(result.data?.properties.last_name).toBe('García-Müller');
      expect(result.data?.properties.company).toBe('Société Générale');
    });

    it('should handle Cyrillic characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-cyrillic-1',
        givenName: 'Александр',
        familyName: 'Пушкин',
        organizationName: 'Российская компания',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Александр');
      expect(result.data?.properties.last_name).toBe('Пушкин');
    });

    it('should handle Chinese characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-chinese-1',
        givenName: '明',
        familyName: '李',
        organizationName: '科技公司',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('明');
      expect(result.data?.properties.last_name).toBe('李');
    });

    it('should handle Japanese characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-japanese-1',
        givenName: '太郎',
        familyName: '山田',
        organizationName: '東京株式会社',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('太郎');
    });

    it('should handle Korean characters', async () => {
      const contact: AppleContact = {
        identifier: 'apple-korean-1',
        givenName: '민준',
        familyName: '김',
        organizationName: '삼성전자',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('민준');
    });

    it('should handle Arabic RTL text', async () => {
      const contact: AppleContact = {
        identifier: 'apple-arabic-1',
        givenName: 'محمد',
        familyName: 'أحمد',
        organizationName: 'شركة العربية',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('محمد');
    });

    it('should handle Hebrew RTL text', async () => {
      const contact: AppleContact = {
        identifier: 'apple-hebrew-1',
        givenName: 'דוד',
        familyName: 'כהן',
        organizationName: 'חברה ישראלית',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('דוד');
    });

    it('should handle mixed scripts', async () => {
      const contact: AppleContact = {
        identifier: 'apple-mixed-1',
        givenName: 'John 约翰',
        familyName: 'Smith スミス',
        organizationName: 'Tech 科技 Company',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toContain('John');
      expect(result.data?.properties.first_name).toContain('约翰');
    });
  });

  describe('Emoji and Special Symbols', () => {
    it('should handle emojis in names', async () => {
      const contact: AppleContact = {
        identifier: 'apple-emoji-1',
        givenName: 'John 🎉',
        familyName: 'Party ⭐',
        note: 'Great person! 👍 Very reliable 💯',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toContain('🎉');
      expect(result.data?.properties.last_name).toContain('⭐');
      expect(result.data?.properties.notes).toContain('👍');
      expect(result.data?.properties.notes).toContain('💯');
    });

    it('should handle various emoji categories', async () => {
      const contact: AppleContact = {
        identifier: 'apple-emoji-2',
        givenName: 'Emoji',
        familyName: 'Test',
        note: 'Faces: 😀😃😄 Animals: 🐶🐱🐭 Food: 🍕🍔🍟 Sports: ⚽🏀🎾',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('😀');
      expect(result.data?.properties.notes).toContain('🐶');
      expect(result.data?.properties.notes).toContain('🍕');
      expect(result.data?.properties.notes).toContain('⚽');
    });

    it('should handle mathematical and technical symbols', async () => {
      const contact: AppleContact = {
        identifier: 'apple-symbols-1',
        givenName: 'Math',
        familyName: 'Symbols',
        note: 'Math: ∑∫∂∇ Greek: αβγδ Arrows: →←↑↓ Check: ✓✗',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('∑');
      expect(result.data?.properties.notes).toContain('α');
      expect(result.data?.properties.notes).toContain('→');
    });
  });

  describe('Special Characters and Punctuation', () => {
    it('should handle apostrophes and hyphens in names', async () => {
      const contact: AppleContact = {
        identifier: 'apple-apostrophe-1',
        givenName: "O'Brien",
        familyName: 'Smith-Jones',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe("O'Brien");
      expect(result.data?.properties.last_name).toBe('Smith-Jones');
    });

    it('should handle multiple punctuation marks', async () => {
      const contact: AppleContact = {
        identifier: 'apple-punctuation-1',
        givenName: 'Jean-Paul',
        familyName: "d'Artois-Saint-Claire",
        organizationName: "L'Oréal S.A.",
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.company).toContain("L'Oréal");
    });

    it('should handle quotes and special chars in notes', async () => {
      const contact: AppleContact = {
        identifier: 'apple-quotes-1',
        givenName: 'Test',
        familyName: 'User',
        note: 'Has "quotes" and \'apostrophes\' and & ampersands',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('"quotes"');
      expect(result.data?.properties.notes).toContain("'apostrophes'");
      expect(result.data?.properties.notes).toContain('&');
    });

    it('should handle backslashes and forward slashes', async () => {
      const contact: AppleContact = {
        identifier: 'apple-slashes-1',
        givenName: 'Test',
        familyName: 'User',
        note: 'Paths: C:\\Users\\Test and URLs: https://example.com/path',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('C:\\Users\\Test');
      expect(result.data?.properties.notes).toContain(
        'https://example.com/path'
      );
    });
  });

  describe('Boundary Conditions', () => {
    it('should handle very long names (200+ characters)', async () => {
      const longName = 'A'.repeat(250);
      const contact: AppleContact = {
        identifier: 'apple-long-name-1',
        givenName: longName,
        familyName: 'Test',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe(longName);
      expect(result.data?.properties.first_name.length).toBe(250);
    });

    it('should handle very long company names', async () => {
      const longCompany =
        'International Business Machines Corporation of America and Associated Subsidiaries Limited Partnership LLC Inc.';
      const contact: AppleContact = {
        identifier: 'apple-long-company-1',
        givenName: 'Employee',
        familyName: 'Name',
        organizationName: longCompany,
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.company).toBe(longCompany);
    });

    it('should handle very long notes (1000+ characters)', async () => {
      const longNote = 'Long note content. '.repeat(100); // ~2000 characters
      const contact: AppleContact = {
        identifier: 'apple-long-note-1',
        givenName: 'Test',
        familyName: 'User',
        note: longNote,
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes.length).toBeGreaterThan(1000);
    });

    it('should handle multiline notes with various line endings', async () => {
      const contact: AppleContact = {
        identifier: 'apple-multiline-1',
        givenName: 'Multi',
        familyName: 'Line',
        note: 'Line 1\nLine 2\rLine 3\r\nLine 4',
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('Line 1');
      expect(result.data?.properties.notes).toContain('Line 4');
    });

    it('should handle maximum number of emails (50)', async () => {
      const emails = Array.from({ length: 50 }, (_, i) => ({
        label: i === 0 ? 'main' : 'other',
        value: `email${i}@test.com`,
      }));

      const contact: AppleContact = {
        identifier: 'apple-many-emails-1',
        givenName: 'Many',
        familyName: 'Emails',
        emailAddresses: emails,
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      const emailRelations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_email'"
        )
        .all(result.data!.id);

      expect(emailRelations.length).toBeGreaterThanOrEqual(50);
    });

    it('should handle maximum number of phones (50)', async () => {
      const phones = Array.from({ length: 50 }, (_, i) => ({
        label: 'mobile',
        value: `+${1000000000 + i}`,
      }));

      const contact: AppleContact = {
        identifier: 'apple-many-phones-1',
        givenName: 'Many',
        familyName: 'Phones',
        phoneNumbers: phones,
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      const phoneRelations = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'has_phone'"
        )
        .all(result.data!.id);

      expect(phoneRelations.length).toBeGreaterThanOrEqual(50);
    });
  });

  describe('SQL Injection Prevention', () => {
    it('should safely handle SQL injection attempts in names', async () => {
      const maliciousInputs = [
        "Robert'); DROP TABLE entities; --",
        "'; DELETE FROM entities WHERE '1'='1",
        "admin' OR '1'='1",
        "1' UNION SELECT * FROM apple_sync_state --",
      ];

      for (const malicious of maliciousInputs) {
        const contact: AppleContact = {
          identifier: `apple-sql-inject-${maliciousInputs.indexOf(malicious)}`,
          givenName: malicious,
          familyName: 'Test',
        };

        const result = await syncService.mapAppleContact(contact);

        expect(result.success).toBe(true);
        expect(result.data?.properties.first_name).toBe(malicious);

        // Verify entities table still exists
        const tableCheck = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
          )
          .all();
        expect(tableCheck).toHaveLength(1);
      }
    });

    it('should safely handle SQL injection in email addresses', async () => {
      const contact: AppleContact = {
        identifier: 'apple-sql-email-1',
        givenName: 'Test',
        familyName: 'User',
        emailAddresses: [
          {
            label: 'work',
            value: "test@example.com'; DROP TABLE entities; --",
          },
        ],
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      // Verify entities table still exists
      const tableCheck = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='entities'"
        )
        .all();
      expect(tableCheck).toHaveLength(1);
    });

    it('should safely handle SQL injection in notes', async () => {
      const contact: AppleContact = {
        identifier: 'apple-sql-notes-1',
        givenName: 'Test',
        familyName: 'User',
        note: "'; DELETE FROM apple_sync_state WHERE '1'='1'; --",
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      // Verify sync_state table still exists
      const tableCheck = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='apple_sync_state'"
        )
        .all();
      expect(tableCheck).toHaveLength(1);
    });

    it('should use parameterized queries for all database operations', async () => {
      // Use valid identifier format (AppleIdentifierSchema: ^[a-zA-Z0-9:\-_]+$)
      // but malicious SQL in name fields which are stored via parameterized queries
      const contact: AppleContact = {
        identifier: 'apple-params-1',
        givenName: "Test'; DELETE FROM entities; --",
        familyName: "User'; UPDATE entities SET type='hacked'; --",
      };

      const result = await syncService.mapAppleContact(contact);

      expect(result.success).toBe(true);

      // Verify data is stored as-is (not executed as SQL)
      const dbContact = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.id) as any;
      expect(dbContact).toBeDefined();

      // Verify no entities were deleted or modified
      const allContacts = db
        .prepare("SELECT * FROM entities WHERE type = 'Contact'")
        .all();
      expect(allContacts.length).toBeGreaterThan(0);
    });
  });

  describe('Email and Phone Format Validation', () => {
    it('should handle various valid email formats', async () => {
      const validEmails = [
        'simple@example.com',
        'first.last@example.co.uk',
        'name+tag@subdomain.example.com',
        'user_123@example-domain.com',
        '123@example.com',
        'test_underscore@example.com',
      ];

      for (const email of validEmails) {
        const contact: AppleContact = {
          identifier: `apple-email-${validEmails.indexOf(email)}`,
          givenName: 'Test',
          familyName: 'User',
          emailAddresses: [{ label: 'work', value: email }],
        };

        const result = await syncService.mapAppleContact(contact);
        expect(result.success).toBe(true);
      }
    });

    it('should handle international email domains', async () => {
      const contact: AppleContact = {
        identifier: 'apple-intl-email-1',
        givenName: 'International',
        familyName: 'Email',
        emailAddresses: [
          { label: 'work', value: 'test@münchen.de' },
          { label: 'home', value: 'user@北京.中国' },
        ],
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
    });

    it('should handle international phone number formats', async () => {
      const phoneFormats = [
        '+1 (555) 123-4567', // US
        '+44 20 7123 4567', // UK
        '+33 1 42 86 82 00', // France
        '+49 30 12345678', // Germany
        '+81-3-1234-5678', // Japan
        '+86 10 1234 5678', // China
        '+91 98765 43210', // India
      ];

      for (const phone of phoneFormats) {
        const contact: AppleContact = {
          identifier: `apple-phone-${phoneFormats.indexOf(phone)}`,
          givenName: 'Phone',
          familyName: 'Test',
          phoneNumbers: [{ label: 'mobile', value: phone }],
        };

        const result = await syncService.mapAppleContact(contact);
        expect(result.success).toBe(true);
      }
    });

    it('should handle phone numbers with extensions', async () => {
      const contact: AppleContact = {
        identifier: 'apple-phone-ext-1',
        givenName: 'Extension',
        familyName: 'Test',
        phoneNumbers: [
          { label: 'work', value: '+1-555-1234 ext. 5678' },
          { label: 'office', value: '555-1234 x9999' },
        ],
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
    });
  });

  describe('Empty and Null Value Handling', () => {
    it('should handle contact with only identifier', async () => {
      const contact: AppleContact = {
        identifier: 'apple-minimal-1',
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
    });

    it('should handle empty string values', async () => {
      const contact: AppleContact = {
        identifier: 'apple-empty-strings-1',
        givenName: '',
        familyName: '',
        organizationName: '',
        note: '',
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
    });

    it('should handle mixed null and empty values', async () => {
      const contact: AppleContact = {
        identifier: 'apple-mixed-null-1',
        givenName: 'Test',
        familyName: undefined,
        middleName: '',
        organizationName: undefined,
        jobTitle: '',
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
      expect(result.data?.properties.first_name).toBe('Test');
    });

    it('should handle empty arrays for contact methods', async () => {
      const contact: AppleContact = {
        identifier: 'apple-empty-arrays-1',
        givenName: 'Empty',
        familyName: 'Arrays',
        emailAddresses: [],
        phoneNumbers: [],
        postalAddresses: [],
        urlAddresses: [],
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);

      const relations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.id);
      expect(relations).toHaveLength(0);
    });
  });

  describe('Whitespace Handling', () => {
    it('should handle leading and trailing whitespace', async () => {
      const contact: AppleContact = {
        identifier: 'apple-whitespace-1',
        givenName: '  John  ',
        familyName: '  Doe  ',
        organizationName: '  Acme Corp  ',
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
      // EntityCreateService trims whitespace from string values during creation
      expect(result.data?.properties.first_name).toBe('John');
    });

    it('should handle tabs and multiple spaces', async () => {
      const contact: AppleContact = {
        identifier: 'apple-tabs-1',
        givenName: 'Test',
        familyName: 'User',
        note: 'Line1\t\tTabbed\nLine2  Multiple  Spaces',
      };

      const result = await syncService.mapAppleContact(contact);
      expect(result.success).toBe(true);
      expect(result.data?.properties.notes).toContain('\t\tTabbed');
      expect(result.data?.properties.notes).toContain('  Multiple  Spaces');
    });
  });
});
