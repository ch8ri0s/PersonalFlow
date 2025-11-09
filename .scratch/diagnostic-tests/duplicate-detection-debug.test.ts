/**
 * Debug test for duplicate detection
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipService } from '../../src/services/kg/RelationshipService';
import { SearchService } from '../../src/services/kg/SearchService';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../src/types/services';
import { KG_SCHEMA } from '../setup/testSchema';

describe('Duplicate Detection Debug', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactWorkflowService: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    dbService = {
      db,
      get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
      all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
      run: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        const info = stmt.run(params);
        return Promise.resolve({
          changes: info.changes,
          lastID: info.lastInsertRowid,
        });
      },
      prepare: (sql: string) => db.prepare(sql),
      isConnected: () => true,
      initialize: async () => {},
    } as any;

    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('US');

    transactionManager = new TransactionManager(dbService);

    contactWorkflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );
    await contactWorkflowService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  it('should detect duplicate by exact email match', async () => {
    console.log('\n=== Step 1: Create first contact ===');
    const first = await contactWorkflowService.createContact({
      contact_data: {
        first_name: 'Roger',
        last_name: 'Federer',
        emails: [{ address: 'roger@federer.com', type: 'work', is_primary: true, is_verified: false }],
      },
      create_relations: true,
      skip_deduplication: true,
    });

    console.log('First contact result:', {
      success: first.success,
      contactId: first.data?.contact.id,
      error: first.error,
      relationsCreated: first.data?.created_relations.length,
    });

    expect(first.success).toBe(true);
    const firstContactId = first.data!.contact.id;

    // Check database state
    const allEntities = db.prepare('SELECT * FROM entities WHERE is_current = 1').all();
    const allRelations = db.prepare('SELECT * FROM relations WHERE is_current = 1').all();
    console.log('\nDatabase after first contact:');
    console.log('  Entities:', allEntities.map((e: any) => ({ id: e.id, type: e.type, name: e.name })));
    console.log('  Relations:', allRelations.map((r: any) => ({
      from: r.from_entity_id.substring(0, 8),
      to: r.to_entity_id.substring(0, 8),
      type: r.relation_type
    })));

    console.log('\n=== Step 2: Try to create duplicate ===');
    const duplicate = await contactWorkflowService.createContact({
      contact_data: {
        first_name: 'Roger',
        last_name: 'Fedrer', // Typo
        emails: [{ address: 'roger@federer.com', type: 'work', is_primary: true, is_verified: false }],
      },
      create_relations: true,
      skip_deduplication: false, // Enable detection
      auto_merge: false,
    });

    console.log('Duplicate detection result:', {
      success: duplicate.success,
      contactId: duplicate.data?.contact.id,
      duplicatesFound: duplicate.data?.duplicates_found?.length || 0,
      wasMerged: duplicate.data?.was_merged,
      warnings: duplicate.data?.warnings,
      error: duplicate.error,
    });

    if (duplicate.data?.duplicates_found) {
      console.log('Duplicates details:', duplicate.data.duplicates_found.map((d: any) => ({
        id: d.entity?.id || d.id,
        similarity: d.similarity,
        highlights: d.highlights,
      })));
    }

    expect(duplicate.success).toBe(true);
    expect(duplicate.data?.duplicates_found.length).toBeGreaterThan(0);

    const foundOriginal = duplicate.data?.duplicates_found.find(
      (d: any) => (d.entity?.id || d.id) === firstContactId
    );
    expect(foundOriginal).toBeDefined();
  });
});
