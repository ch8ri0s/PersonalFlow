/**
 * SuggestionApproval Integration Test
 *
 * Verifies the full approval workflow: when an AI suggestion is approved,
 * the corresponding entity is actually created in the database.
 *
 * Uses a real in-memory SQLite database (not mocks) to verify end-to-end
 * data integrity through the approval pipeline:
 *   1. Create a pending suggestion in the DB
 *   2. Approve it via SuggestionApprovalService
 *   3. Verify the suggestion status changed to 'approved'
 *   4. Verify the Contact entity was created in the entities table
 *   5. Verify entity properties (first_name, last_name, email)
 *   6. Verify audit trail in suggestion_audit_log
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// CRITICAL: Unmock better-sqlite3 so we get a real in-memory database
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { AISuggestionRepository } from '../../src/repositories/AISuggestionRepository';
import { SuggestionApprovalService } from '../../src/services/kg/workflows/SuggestionApprovalService';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Create an in-memory SQLite database with all required tables:
 * - entities (KG core table)
 * - ai_suggestions (suggestion pipeline)
 * - ai_suggestion_audit (audit trail)
 * - dismissed_email_blocklist (dismissal tracking)
 */
function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');

  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      properties TEXT NOT NULL DEFAULT '{}',
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_from TEXT NOT NULL DEFAULT (datetime('now')),
      valid_to TEXT,
      created_by TEXT,
      source TEXT DEFAULT 'manual'
    );

    CREATE TABLE ai_suggestions (
      id TEXT PRIMARY KEY,
      suggestion_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      confidence REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      source_context TEXT,
      parent_operation_id TEXT,
      reviewed_at TEXT,
      reviewed_by TEXT,
      archived_at TEXT,
      archive_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
    );

    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties TEXT NOT NULL DEFAULT '{}',
      confidence REAL,
      source TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_from TEXT NOT NULL DEFAULT (datetime('now')),
      valid_to TEXT,
      created_by TEXT,
      FOREIGN KEY (from_entity_id) REFERENCES entities(id),
      FOREIGN KEY (to_entity_id) REFERENCES entities(id)
    );

    CREATE TABLE dismissed_email_blocklist (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT 'user_dismissed',
      dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
      dismissed_by TEXT,
      suggestion_id TEXT,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE SET NULL
    );

    CREATE INDEX idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX idx_suggestions_source ON ai_suggestions(source_context);
    CREATE INDEX idx_suggestion_audit_suggestion_id ON ai_suggestion_audit(suggestion_id);
    CREATE UNIQUE INDEX idx_dismissed_email_blocklist_email ON dismissed_email_blocklist(email);
  `);

  return db;
}

/**
 * Create a mock DatabaseService wrapper that exposes the real SQLite instance.
 * BaseRepository accesses DB via (this.db as any).db.prepare().
 */
function createMockDatabaseService(db: Database.Database): any {
  return {
    db,
    // Canonical IDatabaseAccess accessors backed by the real :memory: db, so
    // services routing through run()/get()/all() (e.g. SuggestionBlocklistService)
    // hit the database instead of an undefined method.
    get: async (sql: string, params?: any[]) =>
      params && params.length > 0
        ? db.prepare(sql).get(...params)
        : db.prepare(sql).get(),
    all: async (sql: string, params?: any[]) =>
      params && params.length > 0
        ? db.prepare(sql).all(...params)
        : db.prepare(sql).all(),
    run: async (sql: string, params?: any[]) =>
      params && params.length > 0
        ? db.prepare(sql).run(...params)
        : db.prepare(sql).run(),
    prepare: (sql: string) => db.prepare(sql),
    isConnected: () => true,
    initialize: vi.fn().mockResolvedValue(undefined),
    dbGet: vi.fn().mockResolvedValue({ '1': 1 }),
    withTransaction: <T>(callback: () => T): T => callback(),
    beginTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  };
}

/**
 * Create a real relationshipService that actually inserts into the relations table.
 */
function createRealRelationshipService(db: Database.Database) {
  return {
    createRelation: vi
      .fn()
      .mockImplementation(
        (options: {
          from: string;
          to: string;
          type: string;
          properties?: Record<string, unknown>;
          confidence?: number;
          source?: string;
          userId?: string;
        }) => {
          const id = uuidv4();
          const now = new Date().toISOString();
          const propertiesJson = JSON.stringify(options.properties || {});

          db.prepare(
            `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, is_current, valid_from, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `
          ).run(
            id,
            options.from,
            options.to,
            options.type,
            propertiesJson,
            options.confidence || null,
            options.source || null,
            now,
            options.userId || null
          );

          return {
            success: true,
            data: {
              id,
              from_entity_id: options.from,
              to_entity_id: options.to,
              relation_type: options.type,
              properties: options.properties || {},
              is_current: 1,
              created_at: now,
            },
          };
        }
      ),
  };
}

/**
 * Create a real entityService that actually inserts into the entities table.
 * This is the key difference from the pipeline test -- we verify the entity
 * row exists in the database after approval.
 */
function createRealEntityService(db: Database.Database) {
  return {
    createEntity: vi
      .fn()
      .mockImplementation(
        (type: string, properties: Record<string, unknown>) => {
          const id = uuidv4();
          const now = new Date().toISOString();
          const propertiesJson = JSON.stringify(properties);

          db.prepare(
            `
        INSERT INTO entities (id, entity_type, properties, is_current, valid_from, created_by, source)
        VALUES (?, ?, ?, 1, ?, 'test-user', 'suggestion_approval')
      `
          ).run(id, type, propertiesJson, now);

          return {
            success: true,
            data: {
              id,
              entity_type: type,
              name: (properties.first_name as string)
                ? `${properties.first_name} ${properties.last_name || ''}`.trim()
                : (properties.name as string) || 'Unknown',
              properties,
              created_at: now,
              updated_at: now,
              is_current: 1,
            },
          };
        }
      ),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SuggestionApproval Integration (Real DB)', () => {
  let db: Database.Database;
  let dbService: any;
  let repo: AISuggestionRepository;
  let approvalService: SuggestionApprovalService;
  let entityService: ReturnType<typeof createRealEntityService>;
  let relationshipService: ReturnType<typeof createRealRelationshipService>;

  beforeEach(() => {
    db = createTestDatabase();
    dbService = createMockDatabaseService(db);
    repo = new AISuggestionRepository(dbService);
    (repo as any).clearCache();

    entityService = createRealEntityService(db);
    relationshipService = createRealRelationshipService(db);

    approvalService = new SuggestionApprovalService(dbService, {
      entityService,
      relationshipService,
    });
  });

  afterEach(() => {
    (repo as any).clearCache();
    db.close();
  });

  // -------------------------------------------------------------------------
  // Core approval flow: suggestion -> entity creation
  // -------------------------------------------------------------------------

  describe('Approve Contact Suggestion -> Entity Created', () => {
    it('should create a Contact entity in the entities table when a suggestion is approved', async () => {
      // 1. Create a pending contact suggestion in the DB
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Alice',
          last_name: 'Johnson',
          email: 'alice.johnson@example.com',
        },
        confidence: 0.85,
        sourceContext: 'gmail_scan',
      });

      expect(suggestionRow.status).toBe('pending');

      // 2. Approve the suggestion
      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'test-user'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // 3. Verify the suggestion status changed to 'approved' in the DB
      const updatedSuggestion = db
        .prepare('SELECT * FROM ai_suggestions WHERE id = ?')
        .get(suggestionRow.id) as any;

      expect(updatedSuggestion.status).toBe('approved');
      expect(updatedSuggestion.reviewed_by).toBe('test-user');
      expect(updatedSuggestion.reviewed_at).toBeTruthy();

      // 4. Verify a Contact entity was created in the entities table
      const createdEntityId = result.data!.entity!.id;
      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(createdEntityId) as any;

      expect(entityRow).toBeDefined();
      expect(entityRow.entity_type).toBe('Contact');
      expect(entityRow.is_current).toBe(1);
      expect(entityRow.source).toBe('suggestion_approval');

      // 5. Verify the entity has the correct properties
      const properties = JSON.parse(entityRow.properties);
      expect(properties.first_name).toBe('Alice');
      expect(properties.last_name).toBe('Johnson');
      expect(properties.email).toBe('alice.johnson@example.com');

      // 6. Verify an Email entity was created in the entities table
      const emailEntity = db
        .prepare("SELECT * FROM entities WHERE entity_type = 'Email'")
        .get() as any;
      expect(emailEntity).toBeDefined();
      const emailProps = JSON.parse(emailEntity.properties);
      expect(emailProps.address).toBe('alice.johnson@example.com');

      // 7. Verify a has_email relationship was created
      const emailRelation = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_email'")
        .get() as any;
      expect(emailRelation).toBeDefined();
      expect(emailRelation.from_entity_id).toBe(createdEntityId);
      expect(emailRelation.to_entity_id).toBe(emailEntity.id);

      // 8. Verify an audit entry was created for entity_created
      const auditRows = db
        .prepare(
          'SELECT * FROM ai_suggestion_audit WHERE suggestion_id = ? ORDER BY created_at ASC'
        )
        .all(suggestionRow.id) as any[];

      const entityCreatedAudit = auditRows.find(
        (a: any) => a.action === 'entity_created'
      );
      expect(entityCreatedAudit).toBeDefined();
      expect(entityCreatedAudit.entity_id).toBe(createdEntityId);
      expect(entityCreatedAudit.user_id).toBe('test-user');
    });

    it('should persist the entity with valid_from timestamp', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Bob',
          last_name: 'Smith',
          email: 'bob@company.com',
        },
        confidence: 0.9,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'admin'
      );

      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.entity!.id) as any;

      expect(entityRow.valid_from).toBeTruthy();
      expect(entityRow.valid_to).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Audit trail completeness
  // -------------------------------------------------------------------------

  describe('Audit Trail', () => {
    it('should record full audit trail: created -> approved -> entity_created', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Carol',
          last_name: 'Davis',
          email: 'carol@startup.io',
        },
        confidence: 0.75,
        sourceContext: 'gmail_scan',
      });

      await approvalService.approveSuggestion(suggestionRow.id, 'reviewer-1');

      const audits = await repo.getAuditHistory(suggestionRow.id);
      const actions = audits.map((a) => a.action);

      // Should have: created (from repo.create), approved (from repo.approve), entity_created (from service)
      expect(actions).toContain('created');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');
      expect(audits.length).toBeGreaterThanOrEqual(3);
    });

    it('should record the correct user in each audit entry', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Diana',
          last_name: 'Evans',
          email: 'diana@corp.com',
        },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      await approvalService.approveSuggestion(suggestionRow.id, 'approver-42');

      const audits = await repo.getAuditHistory(suggestionRow.id);

      const approvedAudit = audits.find((a) => a.action === 'approved');
      expect(approvedAudit!.userId).toBe('approver-42');

      const entityCreatedAudit = audits.find(
        (a) => a.action === 'entity_created'
      );
      expect(entityCreatedAudit!.userId).toBe('approver-42');
    });

    it('should link audit entity_id to the actually created entity', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Eve',
          last_name: 'Franklin',
          email: 'eve@example.com',
        },
        confidence: 0.92,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      const createdEntityId = result.data!.entity!.id;

      const audits = await repo.getAuditHistory(suggestionRow.id);
      const entityCreatedAudit = audits.find(
        (a) => a.action === 'entity_created'
      );

      expect(entityCreatedAudit!.entityId).toBe(createdEntityId);

      // Verify this entity actually exists in the DB
      const entityRow = db
        .prepare('SELECT id FROM entities WHERE id = ?')
        .get(createdEntityId) as any;
      expect(entityRow).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // Entity properties verification
  // -------------------------------------------------------------------------

  describe('Entity Properties', () => {
    it('should store all payload fields as entity properties', async () => {
      const payload = {
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'grace.hopper@navy.mil',
        phone: '+1-555-0199',
        bio: 'Computer scientist and naval officer',
      };

      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload,
        confidence: 0.95,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );

      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.entity!.id) as any;

      const properties = JSON.parse(entityRow.properties);
      expect(properties.first_name).toBe('Grace');
      expect(properties.last_name).toBe('Hopper');
      expect(properties.email).toBe('grace.hopper@navy.mil');
      expect(properties.phone).toBe('+1-555-0199');
      expect(properties.bio).toBe('Computer scientist and naval officer');
    });

    it('should strip company sub-object from entity properties', async () => {
      const payload = {
        first_name: 'Frank',
        last_name: 'Lloyd',
        email: 'frank@buildco.com',
        company: {
          company_name: 'BuildCo',
          domain: 'buildco.com',
          confidence: 0.8,
        },
      };

      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );

      // Verify the entity was created
      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.entity!.id) as any;

      const properties = JSON.parse(entityRow.properties);

      // Contact properties should be present
      expect(properties.first_name).toBe('Frank');
      expect(properties.last_name).toBe('Lloyd');
      expect(properties.email).toBe('frank@buildco.com');

      // Company sub-object should be stripped from the contact entity
      expect(properties.company).toBeUndefined();
    });

    it('should handle minimal payload with only email', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          email: 'minimal@test.com',
        },
        confidence: 0.3,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );

      expect(result.success).toBe(true);

      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.entity!.id) as any;

      const properties = JSON.parse(entityRow.properties);
      expect(properties.email).toBe('minimal@test.com');
    });
  });

  // -------------------------------------------------------------------------
  // Email entity + has_email relationship on contact approval
  // -------------------------------------------------------------------------

  describe('Email Entity + has_email Relationship', () => {
    it('should create an Email entity when approving a contact with email', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Sam',
          last_name: 'Wilson',
          email: 'sam.wilson@avengers.com',
        },
        confidence: 0.85,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      // Verify Email entity exists
      const emailEntities = db
        .prepare("SELECT * FROM entities WHERE entity_type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(1);

      const emailProps = JSON.parse(emailEntities[0].properties);
      expect(emailProps.address).toBe('sam.wilson@avengers.com');
      expect(emailProps.type).toBe('work');

      // Verify returned emailEntity
      expect(result.data!.emailEntity).toBeDefined();
      expect(result.data!.emailEntity!.id).toBe(emailEntities[0].id);
    });

    it('should create has_email relationship between Contact and Email', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Natasha',
          last_name: 'Romanoff',
          email: 'natasha@shield.gov',
        },
        confidence: 0.9,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      const contactId = result.data!.entity!.id;

      // Verify has_email relation
      const relations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_email'")
        .all() as any[];
      expect(relations.length).toBe(1);
      expect(relations[0].from_entity_id).toBe(contactId);

      const emailEntity = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(relations[0].to_entity_id) as any;
      expect(emailEntity).toBeDefined();
      expect(emailEntity.entity_type).toBe('Email');

      // Verify returned emailRelation
      expect(result.data!.emailRelation).toBeDefined();
      expect(result.data!.emailRelation!.relation_type).toBe('has_email');
    });

    it('should not create Email entity when payload has no email', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'NoEmail',
          last_name: 'Person',
        },
        confidence: 0.5,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      // Should only have the Contact entity, no Email entity
      const emailEntities = db
        .prepare("SELECT * FROM entities WHERE entity_type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(0);

      // No has_email relation
      const relations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'has_email'")
        .all() as any[];
      expect(relations.length).toBe(0);
    });

    it('should not create Email entity for non-contact suggestion types', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'company',
        payload: {
          name: 'TestCorp',
          email: 'info@testcorp.com',
        },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      // No Email entity for company suggestions
      const emailEntities = db
        .prepare("SELECT * FROM entities WHERE entity_type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(0);
    });

    it('should use primary_email field when email field is absent', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Tony',
          last_name: 'Stark',
          primary_email: 'tony@starkindustries.com',
        },
        confidence: 0.95,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      const emailEntities = db
        .prepare("SELECT * FROM entities WHERE entity_type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(1);

      const emailProps = JSON.parse(emailEntities[0].properties);
      expect(emailProps.address).toBe('tony@starkindustries.com');
    });
  });

  // -------------------------------------------------------------------------
  // Error handling and edge cases
  // -------------------------------------------------------------------------

  describe('Error Handling', () => {
    it('should reject approval of a non-existent suggestion', async () => {
      const result = await approvalService.approveSuggestion(
        'non-existent-id',
        'user-1'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should reject double approval of the same suggestion', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Henry',
          last_name: 'Adams',
          email: 'henry@example.com',
        },
        confidence: 0.7,
        sourceContext: 'gmail_scan',
      });

      // First approval should succeed
      const firstResult = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(firstResult.success).toBe(true);

      // Second approval should fail
      const secondResult = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-2'
      );
      expect(secondResult.success).toBe(false);
      expect(secondResult.error).toContain('already processed');

      // Verify only one Contact entity was created (plus its Email entity)
      const contactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE entity_type = 'Contact'"
        )
        .get() as any;
      expect(contactCount.count).toBe(1);
    });

    it('should reject approval of a dismissed suggestion', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Iris',
          last_name: 'Cooper',
          email: 'iris@example.com',
        },
        confidence: 0.6,
        sourceContext: 'gmail_scan',
      });

      // Dismiss first
      await approvalService.dismissSuggestion(suggestionRow.id, 'user-1');

      // Attempt to approve dismissed suggestion
      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-2'
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('already processed');

      // Verify no entity was created
      const entityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(entityCount.count).toBe(0);
    });

    it('should not create entity when entityService.createEntity fails', async () => {
      // Override entityService to simulate failure
      entityService.createEntity.mockImplementationOnce(() => ({
        success: false,
        error: 'Database constraint violation',
      }));

      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Jack',
          last_name: 'Broken',
          email: 'jack@broken.com',
        },
        confidence: 0.7,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create entity');

      // Verify no entity was created in the DB
      const entityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(entityCount.count).toBe(0);

      // The suggestion should still be pending (not updated to approved)
      // since the entity creation failed before the status update
      const suggestion = db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestionRow.id) as any;
      expect(suggestion.status).toBe('pending');
    });
  });

  // -------------------------------------------------------------------------
  // Deferred suggestion approval
  // -------------------------------------------------------------------------

  describe('Deferred Suggestion Approval', () => {
    it('should allow approving a deferred suggestion and create the entity', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Kate',
          last_name: 'Morgan',
          email: 'kate@deferred.com',
        },
        confidence: 0.65,
        sourceContext: 'gmail_scan',
      });

      // Defer the suggestion first
      const deferResult = await approvalService.deferSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(deferResult.success).toBe(true);
      expect(deferResult.data!.status).toBe('deferred');

      // Approve the deferred suggestion
      const approveResult = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(approveResult.success).toBe(true);

      // Verify entity was created in the DB
      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(approveResult.data!.entity!.id) as any;

      expect(entityRow).toBeDefined();
      expect(entityRow.entity_type).toBe('Contact');

      const properties = JSON.parse(entityRow.properties);
      expect(properties.first_name).toBe('Kate');
      expect(properties.last_name).toBe('Morgan');
      expect(properties.email).toBe('kate@deferred.com');

      // Verify full audit trail: created -> deferred -> approved -> entity_created
      const audits = await repo.getAuditHistory(suggestionRow.id);
      const actions = audits.map((a) => a.action);
      expect(actions).toContain('created');
      expect(actions).toContain('deferred');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');
    });
  });

  // -------------------------------------------------------------------------
  // Multiple approvals: verify DB state consistency
  // -------------------------------------------------------------------------

  describe('Multiple Approvals', () => {
    it('should create separate entities for each approved suggestion', async () => {
      const suggestions = [
        { first_name: 'Liam', last_name: 'Anderson', email: 'liam@a.com' },
        { first_name: 'Mia', last_name: 'Brown', email: 'mia@b.com' },
        { first_name: 'Noah', last_name: 'Clark', email: 'noah@c.com' },
      ];

      const createdSuggestions = [];
      for (const payload of suggestions) {
        const row = await repo.create({
          suggestionType: 'contact',
          payload,
          confidence: 0.8,
          sourceContext: 'gmail_scan',
        });
        createdSuggestions.push(row);
      }

      // Approve all three
      for (const suggestion of createdSuggestions) {
        const result = await approvalService.approveSuggestion(
          suggestion.id,
          'batch-user'
        );
        expect(result.success).toBe(true);
      }

      // Verify 3 entities exist in the DB
      const entityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE entity_type = ?')
        .get('Contact') as any;
      expect(entityCount.count).toBe(3);

      // Verify each entity has unique properties
      const entities = db
        .prepare(
          'SELECT properties FROM entities WHERE entity_type = ? ORDER BY valid_from ASC'
        )
        .all('Contact') as any[];

      const emails = entities.map((e: any) => JSON.parse(e.properties).email);
      expect(emails).toContain('liam@a.com');
      expect(emails).toContain('mia@b.com');
      expect(emails).toContain('noah@c.com');

      // Verify all 3 suggestions are approved
      const approvedCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE status = 'approved'"
        )
        .get() as any;
      expect(approvedCount.count).toBe(3);
    });
  });

  // -------------------------------------------------------------------------
  // Dismissal: email blocklist interaction
  // -------------------------------------------------------------------------

  describe('Dismissal and Blocklist', () => {
    it('should add dismissed contact email to blocklist', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Oscar',
          last_name: 'Palmer',
          email: 'oscar@spam.com',
        },
        confidence: 0.4,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.dismissSuggestion(
        suggestionRow.id,
        'user-1'
      );
      expect(result.success).toBe(true);

      // Verify suggestion is dismissed in DB
      const suggestion = db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestionRow.id) as any;
      expect(suggestion.status).toBe('dismissed');

      // Verify email is in blocklist
      const blocked = await approvalService.isEmailBlocked('oscar@spam.com');
      expect(blocked).toBe(true);

      // Verify no entity was created
      const entityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(entityCount.count).toBe(0);
    });

    it('should not create entity when suggestion is dismissed', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Patricia',
          last_name: 'Quinn',
          email: 'patricia@unwanted.com',
        },
        confidence: 0.3,
        sourceContext: 'gmail_scan',
      });

      await approvalService.dismissSuggestion(suggestionRow.id, 'user-1');

      // entityService.createEntity should NOT have been called
      expect(entityService.createEntity).not.toHaveBeenCalled();

      // No entities in the DB
      const entityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(entityCount.count).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // Company suggestion type
  // -------------------------------------------------------------------------

  describe('Non-Contact Suggestion Types', () => {
    it('should create a Company entity when approving a company suggestion', async () => {
      const suggestionRow = await repo.create({
        suggestionType: 'company',
        payload: {
          name: 'Acme Corp',
          domain: 'acme.com',
          industry: 'Technology',
        },
        confidence: 0.9,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(
        suggestionRow.id,
        'user-1'
      );

      expect(result.success).toBe(true);

      // Verify entityService was called with 'Company' type
      expect(entityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({
          name: 'Acme Corp',
          domain: 'acme.com',
          industry: 'Technology',
        })
      );

      // Verify the entity exists in the DB
      const entityRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.entity!.id) as any;

      expect(entityRow).toBeDefined();
      expect(entityRow.entity_type).toBe('Company');

      const properties = JSON.parse(entityRow.properties);
      expect(properties.name).toBe('Acme Corp');
      expect(properties.domain).toBe('acme.com');
    });
  });

  // -------------------------------------------------------------------------
  // Suggestion counts after mixed operations
  // -------------------------------------------------------------------------

  describe('Suggestion Counts Consistency', () => {
    it('should reflect accurate counts after approve, dismiss, and defer operations', async () => {
      // Create 4 suggestions
      const payloads = [
        { first_name: 'A', last_name: 'One', email: 'a@test.com' },
        { first_name: 'B', last_name: 'Two', email: 'b@test.com' },
        { first_name: 'C', last_name: 'Three', email: 'c@test.com' },
        { first_name: 'D', last_name: 'Four', email: 'd@test.com' },
      ];

      const ids: string[] = [];
      for (const payload of payloads) {
        const row = await repo.create({
          suggestionType: 'contact',
          payload,
          confidence: 0.7,
          sourceContext: 'gmail_scan',
        });
        ids.push(row.id);
      }

      // Approve first, dismiss second, defer third, leave fourth pending
      await approvalService.approveSuggestion(ids[0], 'user-1');
      await approvalService.dismissSuggestion(ids[1], 'user-1');
      await approvalService.deferSuggestion(ids[2], 'user-1');

      const counts = await approvalService.getSuggestionCounts();

      expect(counts.success).toBe(true);
      expect(counts.data!.approved).toBe(1);
      expect(counts.data!.dismissed).toBe(1);
      expect(counts.data!.deferred).toBe(1);
      expect(counts.data!.pending).toBe(1);
      expect(counts.data!.total).toBe(4);

      // Verify exactly 1 Contact entity was created (only the approved one)
      // (plus its Email entity, so 2 total entities)
      const contactCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE entity_type = 'Contact'"
        )
        .get() as any;
      expect(contactCount.count).toBe(1);

      const emailCount = db
        .prepare(
          "SELECT COUNT(*) as count FROM entities WHERE entity_type = 'Email'"
        )
        .get() as any;
      expect(emailCount.count).toBe(1);
    });
  });
});
