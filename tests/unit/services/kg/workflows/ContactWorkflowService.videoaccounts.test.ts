/**
 * ContactWorkflowService Video Account Tests
 *
 * Comprehensive tests for VideoConferenceAccount entity creation and relation management
 * Tests 0/1/n video account combinations and edge cases
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';

describe.sequential('ContactWorkflowService - Video Account Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let workflowService: ContactWorkflowService;
  let mockOpikService: any;

  async function setupDatabase() {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = OFF');
    db.exec(KG_SCHEMA);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    const transactionDb = {
      run: async (sql: string) => {
        db.exec(sql);
      },
      get: (sql: string) => db.prepare(sql).get(),
      all: (sql: string) => db.prepare(sql).all(),
      prepare: (sql: string) => db.prepare(sql),
      beginTransaction: () => db.exec('BEGIN TRANSACTION'),
      commit: () => db.exec('COMMIT'),
      rollback: () => db.exec('ROLLBACK'),
    };

    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('EU'); // Use EU/Swiss format for phone validation
    transactionManager = new TransactionManager(transactionDb);

    mockOpikService = {
      startTrace: vi.fn().mockResolvedValue('trace-123'),
      endTrace: vi.fn().mockResolvedValue(undefined),
      startSpan: vi.fn().mockResolvedValue('span-123'),
      endSpan: vi.fn().mockResolvedValue(undefined),
    };

    workflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      mockOpikService
    );

    await workflowService.initialize();
  }

  async function cleanupDatabase() {
    if (entityService) await entityService.shutdown();
    if (relationshipService) await relationshipService.shutdown();
    if (searchService) await searchService.shutdown();
    if (workflowService) await workflowService.shutdown();
    if (db) db.close();
  }

  function getEntitiesByType(type: string): any[] {
    const allEntities = db
      .prepare('SELECT * FROM entities WHERE is_current = 1')
      .all() as any[];

    const filteredEntities = allEntities.filter(
      (row: any) => row.type === type
    );

    return filteredEntities.map((row: any) => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  beforeEach(async () => {
    await setupDatabase();
  });

  afterEach(async () => {
    await cleanupDatabase();
  });

  describe('Video Account Creation (0/1/n combinations)', () => {
    it('should create contact with 0 video accounts', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Johnson',
          video_accounts: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccounts = getEntitiesByType('VideoConferenceAccount');
      expect(videoAccounts.length).toBe(0);

      const videoRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations.length).toBe(0);
    });

    it('should create contact with 1 video account (Zoom)', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Smith',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'bob.smith@company.com',
              personal_link: 'https://zoom.us/j/1234567890',
              display_name: 'Bob Smith',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccounts = getEntitiesByType('VideoConferenceAccount');
      expect(videoAccounts.length).toBe(1);
      expect(videoAccounts[0].properties.platform).toBe('zoom');
      expect(videoAccounts[0].properties.account_id).toBe(
        'bob.smith@company.com'
      );
      expect(videoAccounts[0].properties.personal_link).toBe(
        'https://zoom.us/j/1234567890'
      );

      const videoRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations.length).toBe(1);
      expect(videoRelations[0].properties.is_primary).toBe(true);
      expect(videoRelations[0].properties.type).toBe('work');
    });

    it('should create contact with 2 video accounts (Zoom + Teams)', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'charlie@company.com',
              personal_link: 'https://zoom.us/j/1111111111',
              is_primary: true,
              type: 'work',
            },
            {
              platform: 'teams',
              account_id: 'charlie.brown@company.com',
              personal_link: 'https://teams.microsoft.com/meet/charlie',
              is_primary: false,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccounts = getEntitiesByType('VideoConferenceAccount');
      expect(videoAccounts.length).toBe(2);

      const platforms = videoAccounts
        .map((v: any) => v.properties.platform)
        .sort();
      expect(platforms).toEqual(['teams', 'zoom']);

      const videoRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations.length).toBe(2);

      const primaryRelation = videoRelations.find(
        (r) => r.properties.is_primary === true
      );
      expect(primaryRelation).toBeDefined();
    });

    it('should create contact with 3 video accounts (Zoom + Teams + Google Meet)', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Diana',
          last_name: 'Prince',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'diana@company.com',
              is_primary: true,
              type: 'work',
            },
            {
              platform: 'teams',
              account_id: 'diana.prince@company.com',
              is_primary: false,
              type: 'work',
            },
            {
              platform: 'google_meet',
              account_id: 'diana.prince@gmail.com',
              is_primary: false,
              type: 'personal',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccounts = getEntitiesByType('VideoConferenceAccount');
      expect(videoAccounts.length).toBe(3);

      const videoRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations.length).toBe(3);
    });

    it('should create contact with 5 video accounts (max realistic)', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Eve',
          last_name: 'Adams',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'eve@work.com',
              is_primary: true,
              type: 'work',
            },
            {
              platform: 'teams',
              account_id: 'eve.adams@company.com',
              is_primary: false,
              type: 'work',
            },
            {
              platform: 'google_meet',
              account_id: 'eve.adams@gmail.com',
              is_primary: false,
              type: 'personal',
            },
            {
              platform: 'webex',
              account_id: 'eve.adams@webex.com',
              is_primary: false,
              type: 'work',
            },
            {
              platform: 'other',
              account_id: 'eve@custom.com',
              is_primary: false,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccounts = getEntitiesByType('VideoConferenceAccount');
      expect(videoAccounts.length).toBe(5);

      const videoRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelations.length).toBe(5);
    });
  });

  describe('Video Account with Mixed Relations', () => {
    it('should create contact with emails, phones, and video accounts', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Frank',
          last_name: 'Miller',
          emails: [{ address: 'frank@company.com', is_primary: true }],
          phones: [{ number: '+41 79 123 45 67', is_primary: true }],
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'frank@company.com',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      if (!result.success) {
        console.log('========== MIXED RELATIONS TEST FAILED ==========');
        console.log('Error:', result.error);
        console.log('Full result:', JSON.stringify(result, null, 2));
      }

      expect(result.success).toBe(true);

      // Verify all entity types created
      expect(getEntitiesByType('Contact').length).toBe(1);
      expect(getEntitiesByType('Email').length).toBe(1);
      expect(getEntitiesByType('Phone').length).toBe(1);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(1);

      // Verify all relation types
      const relations = result.data!.created_relations;
      expect(relations.some((r) => r.relation_type === 'has_email')).toBe(true);
      expect(relations.some((r) => r.relation_type === 'has_phone')).toBe(true);
      expect(
        relations.some((r) => r.relation_type === 'has_video_account')
      ).toBe(true);
    });

    it('should create contact with 2 emails, 2 phones, 2 video accounts', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Grace',
          last_name: 'Lee',
          emails: [
            { address: 'grace@work.com', is_primary: true },
            { address: 'grace@personal.com', is_primary: false },
          ],
          phones: [
            { number: '+41 79 111 11 11', is_primary: true },
            { number: '+41 79 222 22 22', is_primary: false },
          ],
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'grace@work.com',
              is_primary: true,
              type: 'work',
            },
            {
              platform: 'teams',
              account_id: 'grace.lee@company.com',
              is_primary: false,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('Email').length).toBe(2);
      expect(getEntitiesByType('Phone').length).toBe(2);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(2);
    });
  });

  describe('Video Account Platform Types', () => {
    it('should handle Zoom platform correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Henry',
          last_name: 'Ford',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'henry@company.com',
              personal_link: 'https://zoom.us/j/9876543210',
              display_name: 'Henry Ford (CEO)',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('zoom');
      expect(videoAccount.properties.personal_link).toContain('zoom.us');
    });

    it('should handle Microsoft Teams platform correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Irene',
          last_name: 'Cooper',
          video_accounts: [
            {
              platform: 'teams',
              account_id: 'irene.cooper@company.com',
              personal_link: 'https://teams.microsoft.com/meet/irene',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('teams');
    });

    it('should handle Google Meet platform correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Jack',
          last_name: 'Ryan',
          video_accounts: [
            {
              platform: 'google_meet',
              account_id: 'jack.ryan@gmail.com',
              personal_link: 'https://meet.google.com/abc-defg-hij',
              is_primary: true,
              type: 'personal',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('google_meet');
    });

    it('should handle Webex platform correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Kelly',
          last_name: 'Thompson',
          video_accounts: [
            {
              platform: 'webex',
              account_id: 'kelly.thompson@webex.com',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('webex');
    });

    it('should handle other/custom platform correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Laura',
          last_name: 'Martinez',
          video_accounts: [
            {
              platform: 'other',
              account_id: 'laura@custom-platform.com',
              display_name: 'Laura on CustomMeet',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('other');
    });
  });

  describe('Video Account Edge Cases', () => {
    it('should handle undefined video_accounts gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Mike',
          last_name: 'Nelson',
          video_accounts: undefined,
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(0);
    });

    it('should handle null video_accounts gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Nancy',
          last_name: 'White',
          video_accounts: null as any,
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(getEntitiesByType('VideoConferenceAccount').length).toBe(0);
    });

    it('should handle video account without optional fields', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Oscar',
          last_name: 'Garcia',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'oscar@company.com',
              // No personal_link, display_name, is_primary, or type
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.platform).toBe('zoom');
      expect(videoAccount.properties.account_id).toBe('oscar@company.com');
      expect(videoAccount.properties.type).toBe('work'); // Default value
      expect(videoAccount.properties.is_active).toBe(true);

      const videoRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'has_video_account'
      );
      expect(videoRelation!.properties.is_primary).toBe(false); // Default value
      expect(videoRelation!.properties.type).toBe('work'); // Default value
    });

    it('should handle video account with personal_link only', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Paula',
          last_name: 'Anderson',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'paula@company.com',
              personal_link: 'https://zoom.us/j/personal-link',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const videoAccount = getEntitiesByType('VideoConferenceAccount')[0];
      expect(videoAccount.properties.personal_link).toBe(
        'https://zoom.us/j/personal-link'
      );
    });
  });

  describe('Database Verification', () => {
    it('should persist video accounts correctly in database', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Quinn',
          last_name: 'Roberts',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'quinn@company.com',
              personal_link: 'https://zoom.us/j/1234567890',
              display_name: 'Quinn Roberts',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Query database directly
      const videoAccount = db
        .prepare(
          'SELECT * FROM entities WHERE type = ? AND is_current = 1'
        )
        .get('VideoConferenceAccount') as any;

      expect(videoAccount).toBeDefined();
      const props = JSON.parse(videoAccount.properties);
      expect(props.platform).toBe('zoom');
      expect(props.account_id).toBe('quinn@company.com');
      expect(props.personal_link).toBe('https://zoom.us/j/1234567890');
      expect(props.display_name).toBe('Quinn Roberts');
      expect(props.is_active).toBe(true);

      // Verify relation exists
      const relation = db
        .prepare(
          'SELECT * FROM relations WHERE relation_type = ? AND is_current = 1'
        )
        .get('has_video_account') as any;

      expect(relation).toBeDefined();
      const relProps = JSON.parse(relation.properties);
      expect(relProps.is_primary).toBe(true);
      expect(relProps.type).toBe('work');
    });

    it('should validate contact data through schema', async () => {
      // Test that validation is actually working by testing an invalid contact
      const result = await workflowService.createContact({
        contact_data: {
          first_name: '',  // Empty string should fail validation (min(1))
          last_name: '',   // Empty string should fail validation (min(1))
        },
        skip_deduplication: true,
        create_relations: true,
      });

      // Should fail validation
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/First name is required|Last name is required/);
    });

    it('should create relations with correct foreign keys', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Rachel',
          last_name: 'Green',
          video_accounts: [
            {
              platform: 'zoom',
              account_id: 'rachel@company.com',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;

      // Verify relations exist
      const relations = db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?'
        )
        .all(contactId, 'has_video_account');

      expect(relations.length).toBe(1);

      // Verify relation has correct foreign keys
      const relation: any = relations[0];
      expect(relation.from_entity_id).toBe(contactId);
      expect(relation.to_entity_id).toBeDefined();

      // Verify the VideoConferenceAccount entity exists
      const videoAccount = db
        .prepare('SELECT * FROM entities WHERE id = ? AND type = ?')
        .get(relation.to_entity_id, 'VideoConferenceAccount');

      expect(videoAccount).toBeDefined();
    });
  });
});
