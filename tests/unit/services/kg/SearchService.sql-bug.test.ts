import Database from 'better-sqlite3';
import { SearchService } from '../../../../src/services/kg/SearchService';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';
// Import from Facade as per architecture guidelines (CLAUDE.md)
import { RelationshipService } from '../../../../src/services/kg/RelationshipServiceFacade';
import type { DatabaseService } from '../../../../src/types/services';
import type { RequestContext } from '../../../../src/types/RequestContext';
import { v4 as uuidv4 } from 'uuid';

describe('SearchService SQL Bug - findByProperty returns wrong entity type', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let searchService: SearchService;
  let entityService: EntityService;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Create schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        is_current INTEGER DEFAULT 1,
        valid_from DATETIME,
        valid_to DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        created_by TEXT,
        updated_by TEXT,
        encrypted_properties TEXT
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_email_value
        ON entities(json_extract(properties, '$.address'))
        WHERE type = 'Email';
    `);

    // Initialize services - create mock DatabaseService
    dbService = { db } as DatabaseService;

    entityService = new EntityService(dbService, {} as any, {} as any);
    await entityService.initialize();

    const relationshipService = new RelationshipService(
      dbService,
      entityService
    );
    await relationshipService.initialize();

    searchService = new SearchService(
      dbService,
      entityService,
      relationshipService,
      {} as any,
      {} as any
    );
    await searchService.initialize();

    // Insert test data
    // 1. Contact with emails array in properties
    const contactId = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `
    ).run(
      contactId,
      'Contact',
      'Alice Johnson',
      JSON.stringify({
        first_name: 'Alice',
        last_name: 'Johnson',
        emails: [
          { address: 'alice.work@example.com', is_primary: true, type: 'work' },
          {
            address: 'alice.personal@gmail.com',
            is_primary: false,
            type: 'personal',
          },
        ],
      })
    );

    // 2. Email entities (separate entities as per KG architecture)
    const email1Id = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `
    ).run(
      email1Id,
      'Email',
      'alice.work@example.com',
      JSON.stringify({ address: 'alice.work@example.com', type: 'work' })
    );

    const email2Id = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `
    ).run(
      email2Id,
      'Email',
      'alice.personal@gmail.com',
      JSON.stringify({ address: 'alice.personal@gmail.com', type: 'personal' })
    );

    // 3. Another contact without the email
    const contact2Id = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
    `
    ).run(
      contact2Id,
      'Contact',
      'Bob Smith',
      JSON.stringify({
        first_name: 'Bob',
        last_name: 'Smith',
        emails: [],
      })
    );
  });

  afterEach(() => {
    db.close();
  });

  describe('Bug Reproduction', () => {
    it('should ONLY return Email entities when searching for type=Email', async () => {
      // This test reproduces the bug where findByProperty returns Contact entities
      // when it should only return Email entities

      const result = await searchService.findByProperty(
        'Email',
        'address',
        'alice.work@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Log for debugging
      if (result.data && result.data.length > 0) {
        console.log(
          'Found entities:',
          result.data.map((e) => ({
            id: e.id,
            type: e.type,
            name: e.name,
          }))
        );
      }

      // CRITICAL ASSERTION: All returned entities MUST be of type 'Email'
      result.data?.forEach((entity) => {
        expect(entity.type).toBe('Email');
      });

      // Should return exactly one Email entity
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].type).toBe('Email');
      expect(result.data?.[0].name).toBe('alice.work@example.com');
    });

    it('should not return Contact entities even if they have matching email in arrays', async () => {
      // Verify that Contact entities with emails arrays are NOT returned
      const result = await searchService.findByProperty(
        'Email',
        'address',
        'alice.work@example.com'
      );

      expect(result.success).toBe(true);

      // No Contact entities should be returned
      const contactEntities = result.data?.filter((e) => e.type === 'Contact');
      expect(contactEntities?.length).toBe(0);
    });

    it('should correctly use type filter in SQL WHERE clause', async () => {
      // Test the raw SQL to understand the issue
      const sql = `
        SELECT * FROM entities
        WHERE type = ?
          AND json_extract(properties, '$.' || ?) = ?
          AND is_current = 1
        ORDER BY created_at DESC
      `;

      const stmt = db.prepare(sql);
      const rows = stmt.all('Email', 'address', 'alice.work@example.com');

      console.log(
        'Raw SQL query results:',
        rows.map((r: any) => ({
          type: r.type,
          name: r.name,
        }))
      );

      // All results should be Email type
      rows.forEach((row: any) => {
        expect(row.type).toBe('Email');
      });
    });

    it('should work correctly with fixed query using parameterized path', async () => {
      // Test the recommended fix: use full path as parameter
      const fixedSql = `
        SELECT * FROM entities
        WHERE type = ?
          AND json_extract(properties, ?) = ?
          AND is_current = 1
        ORDER BY created_at DESC
      `;

      const stmt = db.prepare(fixedSql);
      const rows = stmt.all('Email', '$.address', 'alice.work@example.com');

      expect(rows.length).toBe(1);
      expect((rows[0] as any).type).toBe('Email');
      expect((rows[0] as any).name).toBe('alice.work@example.com');
    });
  });

  describe('Analysis of json_extract behavior', () => {
    it('should understand how json_extract handles different property structures', () => {
      // Test what json_extract returns for different entity types
      const analysisQuery = db.prepare(`
        SELECT
          type,
          name,
          json_extract(properties, '$.address') as direct_address,
          json_extract(properties, '$.emails') as emails_array,
          json_extract(properties, '$.emails[0].address') as first_email_address
        FROM entities
        ORDER BY type, name
      `);

      const results = analysisQuery.all();
      console.log('json_extract analysis:', results);

      // Contact entities should NOT have $.address
      const contacts = results.filter((r: any) => r.type === 'Contact');
      contacts.forEach((contact: any) => {
        expect(contact.direct_address).toBeNull();
        expect(contact.emails_array).toBeDefined();
      });

      // Email entities should have $.address
      const emails = results.filter((r: any) => r.type === 'Email');
      emails.forEach((email: any) => {
        expect(email.direct_address).toBeDefined();
        expect(email.emails_array).toBeNull();
      });
    });

    it('should verify parameter binding order', () => {
      // Test if parameters are bound in the correct order
      const debugQuery = db.prepare(`
        SELECT
          ? as param1,
          ? as param2,
          ? as param3,
          type,
          json_extract(properties, '$.' || ?) as extracted
        FROM entities
        WHERE type = ?
          AND json_extract(properties, '$.' || ?) = ?
        LIMIT 1
      `);

      const result = debugQuery.get(
        'p1',
        'p2',
        'p3', // SELECT clause params
        'address', // json_extract in SELECT
        'Email', // WHERE type = ?
        'address', // WHERE json_extract path
        'alice.work@example.com' // WHERE json_extract value
      ) as any;

      console.log('Parameter binding test:', {
        param1: result.param1,
        param2: result.param2,
        param3: result.param3,
        type: result.type,
        extracted: result.extracted,
      });

      expect(result.param1).toBe('p1');
      expect(result.param2).toBe('p2');
      expect(result.param3).toBe('p3');
    });
  });

  describe('Recommended Fix', () => {
    it('should fix the issue by using parameterized path instead of concatenation', async () => {
      // The fix: modify SearchService.findByProperty to use parameterized path
      // Instead of: json_extract(properties, '$.' || ?)
      // Use: json_extract(properties, ?)
      // And pass '$.address' as the parameter

      // Mock the fixed implementation
      const fixedFindByProperty = async (
        entity_type: string,
        property_path: string,
        value: any
      ) => {
        const sql = `
          SELECT * FROM entities
          WHERE type = ?
            AND json_extract(properties, ?) = ?
            AND is_current = 1
          ORDER BY created_at DESC
        `;

        const fullPath = `$.${property_path}`;
        const stmt = db.prepare(sql);
        const rows = stmt.all(entity_type, fullPath, value);

        return {
          success: true,
          data: rows,
        };
      };

      const result = await fixedFindByProperty(
        'Email',
        'address',
        'alice.work@example.com'
      );

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(1);
      expect((result.data[0] as any).type).toBe('Email');
      expect((result.data[0] as any).name).toBe('alice.work@example.com');
    });
  });
});
