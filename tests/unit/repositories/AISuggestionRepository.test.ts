/**
 * Tests for AISuggestionRepository
 *
 * Tests CRUD operations, approval workflow, and audit logging.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real in-memory database
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  AISuggestionRepository,
  type CreateSuggestionInput,
  type SuggestionStatus,
} from '../../../src/repositories/AISuggestionRepository';
// Build `ai_suggestions` from the REAL migrations so the CHECK constraints
// (suggestion_type whitelist incl. 'job_change', confidence range, status
// whitelist) are live in these tests. The previous hand-rolled schema had NO
// CHECK — 'job_change' inserts passed even before migration 20260713020000.
import { up as fixAiSuggestionsSchemaUp } from '../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';

// Create in-memory database with the migration-built schema
function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  const migrationDb = db as unknown as BetterSqlite3Ciphers.Database;

  // Real schema: base corrective migration, then the job_change CHECK widening.
  fixAiSuggestionsSchemaUp(migrationDb);
  widenJobChangeUp(migrationDb);

  // Audit table (created by an earlier base migration in production; the repo
  // only needs its columns here).
  db.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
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

describe('AISuggestionRepository', () => {
  let db: Database.Database;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    db = createTestDatabase();
    const mockDb = createMockDatabaseService(db);
    repo = new AISuggestionRepository(mockDb);
    // Clear the statement cache to avoid cross-test contamination
    // since each test creates a new in-memory database
    (repo as any).clearCache();
  });

  afterEach(() => {
    // Clear cache before closing to prevent stale statement references
    (repo as any).clearCache();
    db.close();
  });

  describe('create', () => {
    it('should create a new suggestion', async () => {
      const input: CreateSuggestionInput = {
        suggestionType: 'contact',
        payload: { first_name: 'John', last_name: 'Doe' },
        confidence: 0.85,
        sourceContext: 'gmail_import',
      };

      const row = await repo.create(input);

      expect(row.id).toBeDefined();
      expect(row.suggestion_type).toBe('contact');
      expect(row.confidence).toBe(0.85);
      expect(row.status).toBe('pending');
      expect(row.source_context).toBe('gmail_import');
      expect(JSON.parse(row.payload)).toEqual(input.payload);
    });

    it('accepts job_change and rejects an unknown suggestion_type (the real CHECK is live)', async () => {
      // 'job_change' is legal ONLY because migration 20260713020000 widened
      // the CHECK — this insert proves the widened whitelist is actually
      // enforced in this test DB rather than mocked away.
      const row = await repo.create({
        suggestionType: 'job_change',
        payload: { contact_id: 'c-1', sender_domain: 'newco.com' },
        confidence: 0.6,
      });
      expect(row.suggestion_type).toBe('job_change');

      await expect(
        repo.create({
          suggestionType: 'not_a_real_type' as any,
          payload: {},
          confidence: 0.5,
        })
      ).rejects.toThrow(/CHECK/i);
    });

    it('should create audit entry for creation', async () => {
      const input: CreateSuggestionInput = {
        suggestionType: 'company',
        payload: { name: 'Acme Inc' },
        confidence: 0.9,
      };

      const row = await repo.create(input);

      const audits = await repo.getAuditHistory(row.id);
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('created');
    });
  });

  describe('findById', () => {
    it('should find suggestion by ID', async () => {
      const input: CreateSuggestionInput = {
        suggestionType: 'contact',
        payload: { first_name: 'Jane' },
        confidence: 0.75,
      };

      const created = await repo.create(input);
      const found = await repo.findById(created.id);

      expect(found).not.toBeNull();
      expect(found?.id).toBe(created.id);
    });

    it('should return null for non-existent ID', async () => {
      const found = await repo.findById('non-existent-id');
      expect(found).toBeNull();
    });
  });

  describe('findByIdAsEntity', () => {
    it('should return entity with camelCase properties', async () => {
      const input: CreateSuggestionInput = {
        suggestionType: 'contact',
        payload: { first_name: 'Test' },
        confidence: 0.8,
        sourceContext: 'test_source',
      };

      const created = await repo.create(input);
      const entity = await repo.findByIdAsEntity(created.id);

      expect(entity).not.toBeNull();
      expect(entity?.suggestionType).toBe('contact');
      expect(entity?.sourceContext).toBe('test_source');
      expect(entity?.payload).toEqual(input.payload);
    });
  });

  describe('updatePayload', () => {
    it('should replace the payload without touching status or reviewed_at (Story 59.3)', async () => {
      const created = await repo.create({
        suggestionType: 'job_change',
        payload: { contact_id: 'c-1', sender_domain: 'newco.com' },
        confidence: 0.6,
        sourceContext: 'job_change_domain_v1',
      });

      const updated = await repo.updatePayload(created.id, {
        contact_id: 'c-1',
        sender_domain: 'newco.com',
        linkedin_dma: { new_company: 'NewCo', dedup_key: 'k1' },
      });

      expect(updated).not.toBeNull();
      expect(updated?.status).toBe('pending');
      expect(updated?.reviewed_at).toBeNull();
      expect(JSON.parse(updated!.payload)).toEqual({
        contact_id: 'c-1',
        sender_domain: 'newco.com',
        linkedin_dma: { new_company: 'NewCo', dedup_key: 'k1' },
      });

      // Persisted — a fresh read sees the same replaced payload.
      const reread = await repo.findById(created.id);
      expect(JSON.parse(reread!.payload).linkedin_dma).toEqual({
        new_company: 'NewCo',
        dedup_key: 'k1',
      });
    });

    it('should write no audit row (no status transition)', async () => {
      const created = await repo.create({
        suggestionType: 'job_change',
        payload: { contact_id: 'c-1' },
        confidence: 0.6,
      });
      const auditsBefore = await repo.getAuditHistory(created.id);

      await repo.updatePayload(created.id, { contact_id: 'c-1', extra: true });

      const auditsAfter = await repo.getAuditHistory(created.id);
      expect(auditsAfter).toHaveLength(auditsBefore.length);
    });

    it('should return null for a non-existent id', async () => {
      const result = await repo.updatePayload('non-existent-id', {
        anything: true,
      });
      expect(result).toBeNull();
    });
  });

  describe('findPending', () => {
    it('should return pending suggestions sorted by confidence', async () => {
      // Create suggestions with different confidences
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Low' },
        confidence: 0.5,
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'High' },
        confidence: 0.95,
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Medium' },
        confidence: 0.75,
      });

      const pending = await repo.findPending();

      expect(pending).toHaveLength(3);
      expect(pending[0].confidence).toBe(0.95);
      expect(pending[1].confidence).toBe(0.75);
      expect(pending[2].confidence).toBe(0.5);
    });

    it('should respect limit parameter', async () => {
      for (let i = 0; i < 5; i++) {
        await repo.create({
          suggestionType: 'contact',
          payload: { name: `Contact ${i}` },
          confidence: 0.8,
        });
      }

      const pending = await repo.findPending(3);
      expect(pending).toHaveLength(3);
    });
  });

  describe('findWithOptions', () => {
    beforeEach(async () => {
      // Create various suggestions
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Contact 1' },
        confidence: 0.9,
      });
      await repo.create({
        suggestionType: 'company',
        payload: { name: 'Company 1' },
        confidence: 0.7,
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Contact 2' },
        confidence: 0.5,
      });
    });

    it('should filter by type', async () => {
      const results = await repo.findWithOptions({ suggestionType: 'contact' });
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.suggestionType === 'contact')).toBe(true);
    });

    it('should filter by minimum confidence', async () => {
      const results = await repo.findWithOptions({ minConfidence: 0.8 });
      expect(results).toHaveLength(1);
      expect(results[0].confidence).toBeGreaterThanOrEqual(0.8);
    });

    it('should filter by maximum confidence', async () => {
      const results = await repo.findWithOptions({ maxConfidence: 0.6 });
      expect(results).toHaveLength(1);
      expect(results[0].confidence).toBeLessThanOrEqual(0.6);
    });

    it('should support pagination', async () => {
      const page1 = await repo.findWithOptions({ limit: 2, offset: 0 });
      const page2 = await repo.findWithOptions({ limit: 2, offset: 2 });

      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(1);
    });

    it('filters by entityId via json_extract on the payload (patch)', async () => {
      // Flood the table with suggestions for OTHER contacts, then queue one
      // for the target. With an entityId filter pushed into SQL, the target's
      // conflict is still found under a small LIMIT — it never scrolls off a
      // capped page the way an unscoped scan + JS post-filter would.
      for (let i = 0; i < 250; i++) {
        await repo.create({
          suggestionType: 'contact',
          payload: { entity_id: `other-${i}`, field: 'company' },
          confidence: 1,
          sourceContext: 'linkedin_capture',
        });
      }
      await repo.create({
        suggestionType: 'contact',
        payload: { entity_id: 'target-123', field: 'company' },
        confidence: 1,
        sourceContext: 'linkedin_capture',
      });

      const results = await repo.findWithOptions({
        suggestionType: 'contact',
        sourceContext: 'linkedin_capture',
        entityId: 'target-123',
        limit: 10,
      });

      expect(results).toHaveLength(1);
      expect((results[0].payload as { entity_id?: string }).entity_id).toBe(
        'target-123'
      );
    });
  });

  describe('approve', () => {
    it('should update status to approved', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      const approved = await repo.approve(created.id, 'user-123');

      expect(approved).not.toBeNull();
      expect(approved?.status).toBe('approved');
      expect(approved?.reviewedBy).toBe('user-123');
      expect(approved?.reviewedAt).toBeDefined();
    });

    it('should create audit entry for approval', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await repo.approve(created.id, 'user-123');

      const audits = await repo.getAuditHistory(created.id);
      expect(audits).toHaveLength(2); // created + approved
      expect(audits[1].action).toBe('approved');
      expect(audits[1].userId).toBe('user-123');
    });

    it('should return null for already processed suggestion', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await repo.approve(created.id, 'user-1');
      const secondApproval = await repo.approve(created.id, 'user-2');

      expect(secondApproval).toBeNull();
    });
  });

  describe('dismiss', () => {
    it('should update status to dismissed', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      const dismissed = await repo.dismiss(created.id, 'user-123');

      expect(dismissed).not.toBeNull();
      expect(dismissed?.status).toBe('dismissed');
      expect(dismissed?.reviewedBy).toBe('user-123');
    });

    it('should create audit entry for dismissal', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await repo.dismiss(created.id, 'user-123');

      const audits = await repo.getAuditHistory(created.id);
      expect(audits[1].action).toBe('dismissed');
    });
  });

  describe('defer', () => {
    it('should update status to deferred', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      const deferred = await repo.defer(created.id, 'user-123');

      expect(deferred).not.toBeNull();
      expect(deferred?.status).toBe('deferred');
    });

    it('should create audit entry for deferral', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await repo.defer(created.id, 'user-123');

      const audits = await repo.getAuditHistory(created.id);
      expect(audits[1].action).toBe('deferred');
    });
  });

  describe('bulkApprove', () => {
    it('should approve multiple suggestions', async () => {
      const ids: string[] = [];

      for (let i = 0; i < 3; i++) {
        const created = await repo.create({
          suggestionType: 'contact',
          payload: { name: `Contact ${i}` },
          confidence: 0.8,
        });
        ids.push(created.id);
      }

      const count = await repo.bulkApprove(ids, 'user-123');

      expect(count).toBe(3);

      // Verify all are approved
      for (const id of ids) {
        const suggestion = await repo.findByIdAsEntity(id);
        expect(suggestion?.status).toBe('approved');
      }
    });

    it('should not approve already processed suggestions', async () => {
      const created1 = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Contact 1' },
        confidence: 0.8,
      });
      const created2 = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Contact 2' },
        confidence: 0.8,
      });

      // Pre-approve one
      await repo.approve(created1.id, 'user-1');

      const count = await repo.bulkApprove(
        [created1.id, created2.id],
        'user-2'
      );

      // Only one should be newly approved
      expect(count).toBe(1);
    });
  });

  describe('bulkDismiss', () => {
    it('should dismiss multiple suggestions', async () => {
      const ids: string[] = [];

      for (let i = 0; i < 3; i++) {
        const created = await repo.create({
          suggestionType: 'contact',
          payload: { name: `Contact ${i}` },
          confidence: 0.8,
        });
        ids.push(created.id);
      }

      const count = await repo.bulkDismiss(ids, 'user-123');

      expect(count).toBe(3);
    });
  });

  describe('getCountByStatus', () => {
    it('should return correct counts', async () => {
      // Create suggestions with different statuses
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Pending 1' },
        confidence: 0.8,
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Pending 2' },
        confidence: 0.8,
      });

      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'To approve' },
        confidence: 0.8,
      });
      await repo.approve(created.id, 'user-1');

      const counts = await repo.getCountByStatus();

      expect(counts.pending).toBe(2);
      expect(counts.approved).toBe(1);
      expect(counts.dismissed).toBe(0);
      expect(counts.deferred).toBe(0);
    });
  });

  describe('getAuditHistory', () => {
    it('should return audit history in chronological order', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      await repo.defer(created.id, 'user-1');
      await repo.approve(created.id, 'user-2');

      const audits = await repo.getAuditHistory(created.id);

      expect(audits).toHaveLength(3); // created + deferred + approved
      expect(audits[0].action).toBe('created');
      expect(audits[1].action).toBe('deferred');
      expect(audits[2].action).toBe('approved');
    });
  });

  describe('delete', () => {
    it('should delete suggestion', async () => {
      const created = await repo.create({
        suggestionType: 'contact',
        payload: { name: 'Test' },
        confidence: 0.8,
      });

      const deleted = await repo.delete(created.id);
      expect(deleted).toBe(true);

      const found = await repo.findById(created.id);
      expect(found).toBeNull();
    });

    it('should return false for non-existent ID', async () => {
      const deleted = await repo.delete('non-existent-id');
      expect(deleted).toBe(false);
    });
  });
});
