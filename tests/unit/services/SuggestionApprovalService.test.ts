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

    CREATE INDEX idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX idx_suggestions_confidence ON ai_suggestions(confidence DESC);
  `);

  return db;
}

// Mock DatabaseService
function createMockDatabaseService(db: Database.Database): any {
  return {
    db,
    withTransaction: <T>(callback: () => T): T => callback(),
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

describe('SuggestionApprovalService', () => {
  let db: Database.Database;
  let service: SuggestionApprovalService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;

  beforeEach(() => {
    db = createTestDatabase();
    mockEntityService = createMockEntityService();
    const mockDb = createMockDatabaseService(db);

    service = new SuggestionApprovalService(mockDb, {
      entityService: mockEntityService,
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
});
