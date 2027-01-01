/**
 * Tests for SuggestionApprovalService
 *
 * Tests the suggestion approval workflow including entity creation.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real in-memory database
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import type { CreateSuggestionInput } from '../../../src/repositories/AISuggestionRepository';
import { createRecordingGraphChangePort } from '../../../src/services/kg/graphChange';
import { DISMISSED_EMAIL_BLOCKLIST_DDL } from '../../helpers/blocklist-schema';

// Create in-memory database with required tables
function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');

  db.exec(`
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
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    ${DISMISSED_EMAIL_BLOCKLIST_DDL}


    CREATE INDEX idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX idx_suggestions_confidence ON ai_suggestions(confidence DESC);
  `);

  return db;
}

// Mock DatabaseService
// Implements the canonical IDatabaseAccess run()/get()/all() accessors (backed
// by the real :memory: db) so services that route through them — e.g.
// SuggestionBlocklistService — work, not just those reaching the raw .db handle.
function createMockDatabaseService(db: Database.Database): any {
  return {
    db,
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
    withTransaction: <T>(callback: () => T): T => callback(),
    beginTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  };
}

// Mock EntityService
function createMockEntityService() {
  return {
    createEntity: vi
      .fn()
      .mockImplementation(async (type: string, properties: any) => ({
        success: true,
        data: {
          id: `entity-${Date.now()}`,
          type,
          properties,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      })),
  };
}

// Mock RelationshipService
function createMockRelationshipService() {
  return {
    createRelation: vi.fn().mockImplementation(async (options: any) => ({
      success: true,
      data: {
        id: `relation-${Date.now()}`,
        from_entity_id: options.from,
        to_entity_id: options.to,
        relation_type: options.type,
        properties: options.properties,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    })),
  };
}

// Creates an Epic 46 email-metadata tag_link suggestion for approval tests.
function createTagLinkSuggestion(service: SuggestionApprovalService) {
  return service.createSuggestion({
    suggestionType: 'relationship',
    payload: {
      kind: 'tag_link',
      contactId: 'contact-1',
      tagId: 'tag-falcon',
      tagName: 'Project Falcon',
      evidence: [
        {
          messageId: 'm1',
          subjectExcerpt: 'Project Falcon kickoff',
          sourcePlugin: 'gmail',
          internalDate: '2026-06-01T00:00:00.000Z',
        },
      ],
    },
    confidence: 0.9,
    sourceContext: 'email_metadata_v1',
  });
}

describe('SuggestionApprovalService', () => {
  let db: Database.Database;
  let service: SuggestionApprovalService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockRelationshipService: ReturnType<typeof createMockRelationshipService>;

  beforeEach(() => {
    db = createTestDatabase();
    mockEntityService = createMockEntityService();
    mockRelationshipService = createMockRelationshipService();
    const mockDb = createMockDatabaseService(db);

    service = new SuggestionApprovalService(mockDb, {
      entityService: mockEntityService,
      relationshipService: mockRelationshipService,
    });
  });

  afterEach(() => {
    db.close();
    vi.clearAllMocks();
  });

  describe('createSuggestion', () => {
    it('should create a new suggestion', async () => {
      const input: CreateSuggestionInput = {
        suggestionType: 'contact',
        payload: { first_name: 'John', last_name: 'Doe' },
        confidence: 0.85,
        sourceContext: 'gmail_import',
      };

      const result = await service.createSuggestion(input);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.suggestionType).toBe('contact');
      expect(result.data?.confidence).toBe(0.85);
      expect(result.data?.status).toBe('pending');
    });
  });

  describe('createSuggestions', () => {
    it('should create multiple suggestions', async () => {
      const inputs: CreateSuggestionInput[] = [
        {
          suggestionType: 'contact',
          payload: { first_name: 'John' },
          confidence: 0.8,
        },
        {
          suggestionType: 'company',
          payload: { name: 'Acme Inc' },
          confidence: 0.9,
        },
      ];

      const result = await service.createSuggestions(inputs);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });
  });

  describe('getSuggestion', () => {
    it('should get suggestion by ID', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'Test' },
        confidence: 0.8,
      });

      const result = await service.getSuggestion(createResult.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(createResult.data?.id);
    });

    it('should return null for non-existent ID', async () => {
      const result = await service.getSuggestion('non-existent');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('getPendingSuggestions', () => {
    it('should return pending suggestions sorted by confidence', async () => {
      await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Low' },
        confidence: 0.5,
      });
      await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'High' },
        confidence: 0.95,
      });

      const result = await service.getPendingSuggestions();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data![0].confidence).toBeGreaterThan(
        result.data![1].confidence
      );
    });
  });

  describe('querySuggestions', () => {
    beforeEach(async () => {
      await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Contact' },
        confidence: 0.9,
      });
      await service.createSuggestion({
        suggestionType: 'company',
        payload: { name: 'Company' },
        confidence: 0.7,
      });
    });

    it('should filter by type', async () => {
      const result = await service.querySuggestions({
        suggestionType: 'contact',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].suggestionType).toBe('contact');
    });

    it('should filter by confidence range', async () => {
      const result = await service.querySuggestions({
        minConfidence: 0.8,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].confidence).toBeGreaterThanOrEqual(0.8);
    });
  });

  describe('approveSuggestion', () => {
    it('should approve suggestion and create entity', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John', last_name: 'Doe' },
        confidence: 0.85,
      });

      const result = await service.approveSuggestion(
        createResult.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.suggestion.status).toBe('approved');
      expect(result.data?.entity).toBeDefined();
      expect(mockEntityService.createEntity).toHaveBeenCalledWith('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });
    });

    it('should fail for non-existent suggestion', async () => {
      const result = await service.approveSuggestion(
        'non-existent',
        'user-123'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should fail for already processed suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John' },
        confidence: 0.8,
      });

      await service.approveSuggestion(createResult.data!.id, 'user-1');
      const result = await service.approveSuggestion(
        createResult.data!.id,
        'user-2'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('already processed');
    });

    it('should map suggestion type to entity type correctly', async () => {
      const companyResult = await service.createSuggestion({
        suggestionType: 'company',
        payload: { name: 'Acme Inc' },
        confidence: 0.9,
      });

      await service.approveSuggestion(companyResult.data!.id, 'user-123');

      expect(mockEntityService.createEntity).toHaveBeenCalledWith('Company', {
        name: 'Acme Inc',
      });
    });
  });

  // Story 95.7: an assistant's relation proposal, accepted by the user.
  describe('approveSuggestion (new_relation)', () => {
    const proposeRelation = () =>
      service.createSuggestion({
        suggestionType: 'new_relation',
        payload: {
          from_id: 'contact-a',
          to_id: 'contact-b',
          relation_type: 'reports_to',
          context: 'Same team page',
          provenance: { host_id: 'claude-desktop' },
        },
        confidence: 0.7,
        sourceContext: 'agent:claude-desktop',
      });

    it('creates the relation as the proposing assistant, with the context', async () => {
      const created = await proposeRelation();

      const result = await service.approveSuggestion(
        created.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.suggestion.status).toBe('approved');
      expect(result.data?.relation?.relation_type).toBe('reports_to');
      expect(result.data?.duplicate).toBeUndefined();
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-a',
          to: 'contact-b',
          type: 'reports_to',
          properties: { context: 'Same team page' },
          userId: 'agent:claude-desktop',
        })
      );
    });

    it('approves an already-recorded fact with nothing written and keeps it on the row', async () => {
      const stored = {
        from_entity_id: 'contact-b',
        from_name: null,
        to_entity_id: 'contact-a',
        to_name: null,
        relation_type: 'manages',
        is_ended: true,
      };
      mockRelationshipService.createRelation.mockResolvedValueOnce({
        success: false,
        error: 'already recorded',
        code: 'DUPLICATE_RELATION',
        details: stored,
      });
      const created = await proposeRelation();

      const result = await service.approveSuggestion(
        created.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.suggestion.status).toBe('approved');
      expect(result.data?.relation).toBeUndefined();
      expect(result.data?.duplicate).toEqual(stored);
      const row = await service.getSuggestion(created.data!.id);
      expect(row.data?.payload).toEqual(
        expect.objectContaining({
          from_id: 'contact-a',
          accepted_as_duplicate: stored,
        })
      );
    });
  });

  describe('dismissSuggestion', () => {
    it('should dismiss suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John' },
        confidence: 0.8,
      });

      const result = await service.dismissSuggestion(
        createResult.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('dismissed');
    });

    it('should not create entity on dismissal', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John' },
        confidence: 0.8,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });
  });

  describe('deferSuggestion', () => {
    it('should defer suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John' },
        confidence: 0.8,
      });

      const result = await service.deferSuggestion(
        createResult.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('deferred');
    });
  });

  describe('bulkApprove', () => {
    it('should approve multiple suggestions', async () => {
      const results = await Promise.all([
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { name: 'Contact 1' },
          confidence: 0.8,
        }),
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { name: 'Contact 2' },
          confidence: 0.85,
        }),
      ]);

      const ids = results.map((r) => r.data!.id);
      const result = await service.bulkApprove(ids, 'user-123');

      expect(result.success).toBe(true);
      expect(result.data?.succeeded).toBe(2);
      expect(result.data?.failed).toBe(0);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2);
    });

    it('should report failures correctly', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Contact 1' },
        confidence: 0.8,
      });

      const result = await service.bulkApprove(
        [createResult.data!.id, 'non-existent'],
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.succeeded).toBe(1);
      expect(result.data?.failed).toBe(1);
      expect(result.data?.errors).toHaveLength(1);
    });
  });

  describe('bulkDismiss', () => {
    it('should dismiss multiple suggestions', async () => {
      const results = await Promise.all([
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { name: 'Contact 1' },
          confidence: 0.8,
        }),
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { name: 'Contact 2' },
          confidence: 0.85,
        }),
      ]);

      const ids = results.map((r) => r.data!.id);
      const result = await service.bulkDismiss(ids, 'user-123');

      expect(result.success).toBe(true);
      expect(result.data?.succeeded).toBe(2);
    });
  });

  describe('getSuggestionCounts', () => {
    it('should return correct counts by status', async () => {
      // Create pending suggestions
      await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Pending 1' },
        confidence: 0.8,
      });
      await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Pending 2' },
        confidence: 0.7,
      });

      // Create and approve one
      const toApprove = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'To approve' },
        confidence: 0.9,
      });
      await service.approveSuggestion(toApprove.data!.id, 'user-1');

      const result = await service.getSuggestionCounts();

      expect(result.success).toBe(true);
      expect(result.data?.pending).toBe(2);
      expect(result.data?.approved).toBe(1);
      expect(result.data?.total).toBe(3);
    });
  });

  describe('getAuditHistory', () => {
    it('should return audit history', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await service.approveSuggestion(createResult.data!.id, 'user-123');

      const result = await service.getAuditHistory(createResult.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3); // created, approved, entity_created
    });
  });

  describe('company relationship on approval', () => {
    it('should create company and works_at relationship when contact has company info', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: {
          first_name: 'John',
          last_name: 'Doe',
          company: {
            company_name: 'Acme Inc',
            domain: 'acme.com',
            confidence: 0.9,
          },
        },
        confidence: 0.85,
      });

      const result = await service.approveSuggestion(
        createResult.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      // Contact entity should be created without company sub-object
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.not.objectContaining({ company: expect.anything() })
      );
      // Company entity should be created
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({ name: 'Acme Inc', domain: 'acme.com' })
      );
      // works_at relationship should be created
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'works_at',
          confidence: 0.9,
        })
      );
      expect(result.data?.companyEntity).toBeDefined();
      expect(result.data?.relation).toBeDefined();
    });

    it('should use matched_company_id instead of creating new company', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: {
          first_name: 'Jane',
          last_name: 'Smith',
          company: {
            company_name: 'Existing Corp',
            matched_company_id: 'existing-company-id',
            confidence: 0.95,
          },
        },
        confidence: 0.9,
      });

      const result = await service.approveSuggestion(
        createResult.data!.id,
        'user-123'
      );

      expect(result.success).toBe(true);
      // Should NOT create a new company entity (only Contact)
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.any(Object)
      );
      // Should create relationship to existing company
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'existing-company-id',
          type: 'works_at',
        })
      );
    });

    it('should not create relationship for non-contact suggestions', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'company',
        payload: {
          name: 'Acme Inc',
          company: { company_name: 'Nested' },
        },
        confidence: 0.9,
      });

      await service.approveSuggestion(createResult.data!.id, 'user-123');

      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('should not fail approval if relationship creation fails', async () => {
      mockRelationshipService.createRelation.mockRejectedValueOnce(
        new Error('Relationship creation failed')
      );

      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: {
          first_name: 'John',
          company: { company_name: 'Failing Corp', confidence: 0.8 },
        },
        confidence: 0.85,
      });

      const result = await service.approveSuggestion(
        createResult.data!.id,
        'user-123'
      );

      // Approval should still succeed
      expect(result.success).toBe(true);
      expect(result.data?.suggestion.status).toBe('approved');
      expect(result.data?.entity).toBeDefined();
    });
  });

  describe('email blocklist', () => {
    it('should add email to blocklist on dismissal of contact suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'John', email: 'john@example.com' },
        confidence: 0.8,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      const isBlocked = await service.isEmailBlocked('john@example.com');
      expect(isBlocked).toBe(true);
    });

    it('blocklists every address of a multi-email add-contact proposal (Story 77.4)', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: {
          first_name: 'Marie',
          email: 'marie@example.com',
          emails: ['marie@example.com', 'marie@home.org'],
        },
        confidence: 0.5,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      expect(await service.isEmailBlocked('marie@example.com')).toBe(true);
      expect(await service.isEmailBlocked('marie@home.org')).toBe(true);
    });

    it('bulk dismiss blocklists every address too (Story 77.4)', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: {
          first_name: 'Ana',
          email: 'ana@example.com',
          emails: ['ana@example.com', 'ana@home.org'],
        },
        confidence: 0.5,
      });

      await service.bulkDismiss([createResult.data!.id], 'user-123');

      expect(await service.isEmailBlocked('ana@home.org')).toBe(true);
    });

    it('should add email to blocklist on dismissal of email suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'email',
        payload: { address: 'spam@example.com' },
        confidence: 0.5,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      const isBlocked = await service.isEmailBlocked('spam@example.com');
      expect(isBlocked).toBe(true);
    });

    it('should normalize email case in blocklist', async () => {
      await service.addToBlocklist(
        'John@Example.COM',
        'user_dismissed',
        'user-1'
      );

      const isBlocked = await service.isEmailBlocked('john@example.com');
      expect(isBlocked).toBe(true);
    });

    it('should return false for non-blocked emails', async () => {
      const isBlocked = await service.isEmailBlocked('notblocked@example.com');
      expect(isBlocked).toBe(false);
    });

    it('should return list of blocked emails', async () => {
      await service.addToBlocklist('a@test.com', 'user_dismissed', 'user-1');
      await service.addToBlocklist('b@test.com', 'user_dismissed', 'user-1');

      const blocked = await service.getBlockedEmails();
      expect(blocked).toHaveLength(2);
      expect(blocked).toContain('a@test.com');
      expect(blocked).toContain('b@test.com');
    });

    it('should remove email from blocklist', async () => {
      await service.addToBlocklist(
        'removeme@test.com',
        'user_dismissed',
        'user-1'
      );

      const removed = await service.removeFromBlocklist('removeme@test.com');
      expect(removed).toBe(true);

      const isBlocked = await service.isEmailBlocked('removeme@test.com');
      expect(isBlocked).toBe(false);
    });

    it('should not add duplicate emails to blocklist', async () => {
      await service.addToBlocklist('dup@test.com', 'user_dismissed', 'user-1');
      await service.addToBlocklist('dup@test.com', 'user_dismissed', 'user-2');

      const blocked = await service.getBlockedEmails();
      expect(blocked.filter((e) => e === 'dup@test.com')).toHaveLength(1);
    });

    it('should not add to blocklist if suggestion has no email', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'company',
        payload: { name: 'No Email Corp' },
        confidence: 0.8,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      const blocked = await service.getBlockedEmails();
      expect(blocked).toHaveLength(0);
    });

    // Story 38.1: Blocklist schema fix — reason column
    it('persists user_dismissed reason when dismissing a contact suggestion', async () => {
      const createResult = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'Alice', email: 'alice@example.com' },
        confidence: 0.8,
      });

      await service.dismissSuggestion(createResult.data!.id, 'user-123');

      const row = db
        .prepare(
          "SELECT reason FROM dismissed_email_blocklist WHERE email = 'alice@example.com'"
        )
        .get() as { reason: string } | undefined;
      expect(row).toBeDefined();
      expect(row!.reason).toBe('user_dismissed');
    });

    // Story 38.1: bulkDismiss must also add emails to blocklist
    it('adds each email to blocklist when bulkDismiss is called', async () => {
      const results = await Promise.all([
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { first_name: 'Bob', email: 'bob@corp.com' },
          confidence: 0.8,
        }),
        service.createSuggestion({
          suggestionType: 'contact',
          payload: { first_name: 'Carol', email: 'carol@corp.com' },
          confidence: 0.85,
        }),
      ]);

      const ids = results.map((r) => r.data!.id);
      await service.bulkDismiss(ids, 'user-123');

      expect(await service.isEmailBlocked('bob@corp.com')).toBe(true);
      expect(await service.isEmailBlocked('carol@corp.com')).toBe(true);
    });
  });

  describe('linkedin_field_conflict approval guard (Story 50.5)', () => {
    function createFieldConflictSuggestion(svc: SuggestionApprovalService) {
      return svc.createSuggestion({
        suggestionType: 'contact',
        payload: {
          kind: 'linkedin_field_conflict',
          entity_id: 'contact-existing-1',
          field: 'company',
          prior_value: 'Initech',
          new_value: 'Acme Corp',
          source: 'linkedin_capture_2026-01-01T00:00:00.000Z',
          timestamp: '2026-01-01T00:00:00.000Z',
          first_name: 'Jane',
          last_name: 'Doe',
        },
        confidence: 1,
        sourceContext: 'linkedin_capture',
      });
    }

    it('routes approval through fieldConflictApplier instead of creating an entity', async () => {
      const fieldConflictApplier = vi.fn().mockResolvedValue({ success: true });
      const svcWithApplier = new SuggestionApprovalService(
        createMockDatabaseService(db),
        {
          entityService: mockEntityService,
          relationshipService: mockRelationshipService,
          fieldConflictApplier,
        }
      );

      const created = await createFieldConflictSuggestion(svcWithApplier);
      const result = await svcWithApplier.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(fieldConflictApplier).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'linkedin_field_conflict',
          entity_id: 'contact-existing-1',
          field: 'company',
        })
      );
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
      expect(result.data?.suggestion.status).toBe('approved');
      expect(result.data?.entity).toBeUndefined();
    });

    it('throws (suggestion stays pending) when fieldConflictApplier is not wired', async () => {
      // The default `service` in this suite's beforeEach has no
      // fieldConflictApplier dependency.
      const created = await createFieldConflictSuggestion(service);
      const result = await service.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();

      const stillPending = await service.getSuggestion(created.data!.id);
      expect(stillPending.data?.status).toBe('pending');
    });

    it('does not mark the suggestion approved when the applier reports failure', async () => {
      const fieldConflictApplier = vi.fn().mockResolvedValue({
        success: false,
        error: 'LINKEDIN_TAB_APPLY_DIFF_FAILED',
      });
      const svcWithApplier = new SuggestionApprovalService(
        createMockDatabaseService(db),
        {
          entityService: mockEntityService,
          relationshipService: mockRelationshipService,
          fieldConflictApplier,
        }
      );

      const created = await createFieldConflictSuggestion(svcWithApplier);
      const result = await svcWithApplier.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(false);
      const stillPending = await svcWithApplier.getSuggestion(created.data!.id);
      expect(stillPending.data?.status).toBe('pending');
    });

    it('announces the contact and the approved suggestion through the port after a successful approval (AD-28)', async () => {
      const fieldConflictApplier = vi.fn().mockResolvedValue({ success: true });
      const graphChangePort = createRecordingGraphChangePort();
      const svcWithPort = new SuggestionApprovalService(
        createMockDatabaseService(db),
        {
          entityService: mockEntityService,
          relationshipService: mockRelationshipService,
          fieldConflictApplier,
          graphChangePort,
        }
      );

      const created = await createFieldConflictSuggestion(svcWithPort);
      graphChangePort.clear();
      const result = await svcWithPort.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(graphChangePort.changes).toEqual([
        {
          entity_type: 'suggestion',
          operation: 'updated',
          entity_ids: [created.data!.id],
        },
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['contact-existing-1'],
        },
      ]);
    });

    it('announces nothing when the applier reports failure', async () => {
      const fieldConflictApplier = vi.fn().mockResolvedValue({
        success: false,
        error: 'LINKEDIN_TAB_APPLY_DIFF_FAILED',
      });
      const graphChangePort = createRecordingGraphChangePort();
      const svcWithPort = new SuggestionApprovalService(
        createMockDatabaseService(db),
        {
          entityService: mockEntityService,
          relationshipService: mockRelationshipService,
          fieldConflictApplier,
          graphChangePort,
        }
      );

      const created = await createFieldConflictSuggestion(svcWithPort);
      graphChangePort.clear();
      const result = await svcWithPort.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(false);
      expect(graphChangePort.changes).toEqual([]);
    });

    it('leaves ordinary contact-suggestion approval untouched (no kind field)', async () => {
      // Regression guard: the interception must key on
      // `payload.kind === 'linkedin_field_conflict'`, not merely
      // `suggestionType === 'contact'`.
      const created = await service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'Regular', last_name: 'Contact' },
        confidence: 0.9,
      });

      const result = await service.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({ first_name: 'Regular' })
      );
    });
  });

  describe('tag_link approval (Epic 46)', () => {
    it('creates a tagged_with relation without creating an entity', async () => {
      const created = await createTagLinkSuggestion(service);
      const result = await service.approveSuggestion(
        created.data!.id,
        'user-42'
      );

      expect(result.success).toBe(true);
      // No entity is created — both contact and tag already exist.
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
      // The tagged_with relation connects the contact to the shared tag.
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-1',
          to: 'tag-falcon',
          type: 'tagged_with',
          source: 'email_metadata_v1',
        })
      );
      expect(result.data?.relation).toBeDefined();
      expect(result.data?.entity).toBeUndefined();
    });

    it('carries source provenance (message ids + approver) onto the relation', async () => {
      const created = await createTagLinkSuggestion(service);
      await service.approveSuggestion(created.data!.id, 'user-42');

      const call = mockRelationshipService.createRelation.mock.calls[0][0];
      expect(call.properties).toMatchObject({
        source: 'email_metadata_v1',
        source_message_ids: ['m1'],
        approved_by: 'user-42',
      });
    });

    it('marks the suggestion approved', async () => {
      const created = await createTagLinkSuggestion(service);
      const result = await service.approveSuggestion(
        created.data!.id,
        'user-42'
      );
      expect(result.data?.suggestion.status).toBe('approved');
    });

    it('fails cleanly when contactId or tagId is missing', async () => {
      const created = await service.createSuggestion({
        suggestionType: 'relationship',
        payload: { kind: 'tag_link', tagId: 'tag-falcon' },
        confidence: 0.9,
        sourceContext: 'email_metadata_v1',
      });
      const result = await service.approveSuggestion(
        created.data!.id,
        'user-42'
      );
      expect(result.success).toBe(false);
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });
  });
});
