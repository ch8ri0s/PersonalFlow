/**
 * Gmail Suggestion Pipeline Integration Tests
 *
 * End-to-end test of the full Gmail suggestion flow:
 *   1. Gmail scan discovers contacts
 *   2. createSuggestionsFromScan() creates pending suggestions in DB
 *   3. SuggestionApprovalService.approveSuggestion() approves → creates entity
 *   4. dismissSuggestion() dismisses → adds email to blocklist
 *   5. Dedup guard skips already-pending emails on re-scan
 *   6. Audit trail is recorded at every step
 *
 * Uses real in-memory SQLite + real AISuggestionRepository.
 * Mocks only external boundaries: entityService, relationshipService.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 so we get a real in-memory database
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { AISuggestionRepository } from '../../src/repositories/AISuggestionRepository';
import { SuggestionApprovalService } from '../../src/services/kg/workflows/SuggestionApprovalService';
import { createSuggestionsFromScan } from '../../src/plugins/gmail/handlers/gmailScanSuggestions';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

/** Fake discovered contacts (what GmailScanService.getDiscoveredContacts returns). */
function makeFakeContacts() {
  return [
    {
      email: 'alice@example.com',
      name: 'Alice Smith',
      first_seen_at: '2026-01-01T00:00:00Z',
      last_seen_at: '2026-02-01T00:00:00Z',
      occurrence_count: 8,
    },
    {
      email: 'bob@acme.co',
      name: 'Bob Jones',
      first_seen_at: '2026-01-15T00:00:00Z',
      last_seen_at: '2026-02-10T00:00:00Z',
      occurrence_count: 15,
    },
    {
      email: 'carol@startup.io',
      name: null,
      first_seen_at: '2026-02-05T00:00:00Z',
      last_seen_at: '2026-02-05T00:00:00Z',
      occurrence_count: 1,
    },
  ];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Gmail Suggestion Pipeline (E2E)', () => {
  let db: Database.Database;
  let dbService: any;
  let repo: AISuggestionRepository;
  let approvalService: SuggestionApprovalService;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let entityIdCounter: number;

  beforeEach(() => {
    db = createTestDatabase();
    dbService = createMockDatabaseService(db);
    repo = new AISuggestionRepository(dbService);
    (repo as any).clearCache();

    entityIdCounter = 0;

    mockEntityService = {
      createEntity: vi.fn().mockImplementation((type: string, props: any) => {
        entityIdCounter++;
        return {
          success: true,
          data: {
            id: `entity-${entityIdCounter}`,
            entity_type: type,
            name: props.first_name
              ? `${props.first_name} ${props.last_name || ''}`.trim()
              : props.name || 'Unknown',
            properties: props,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            is_current: 1,
          },
        };
      }),
    };

    mockRelationshipService = {
      createRelation: vi.fn().mockImplementation((opts: any) => ({
        success: true,
        data: {
          id: `rel-${Date.now()}`,
          from_entity_id: opts.from,
          to_entity_id: opts.to,
          relation_type: opts.type,
          properties: opts.properties,
          is_current: 1,
        },
      })),
    };

    approvalService = new SuggestionApprovalService(dbService, {
      entityService: mockEntityService,
      relationshipService: mockRelationshipService,
    });
  });

  afterEach(() => {
    (repo as any).clearCache();
    db.close();
  });

  // -------------------------------------------------------------------------
  // Phase 1: Gmail scan → suggestion creation
  // -------------------------------------------------------------------------

  describe('Phase 1: Scan → Suggestion Creation', () => {
    it('should create pending suggestions from Gmail scan results', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_discovered: 3,
        suggestions_created: 3,
        duplicates_skipped: 0,
        noise_filtered: 0,
      });

      // Verify suggestions in database
      const pending = await repo.findPending();
      expect(pending).toHaveLength(3);
      expect(pending.every((s) => s.status === 'pending')).toBe(true);
      expect(pending.every((s) => s.sourceContext === 'gmail_scan')).toBe(true);
    });

    it('should compute confidence scores using composite scoring (frequency + recency)', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      const byEmail = new Map(
        pending.map((s) => [(s.payload as any).email, s.confidence])
      );

      // All confidence values should be between 0 and 1
      for (const [, confidence] of byEmail) {
        expect(confidence).toBeGreaterThanOrEqual(0);
        expect(confidence).toBeLessThanOrEqual(1);
      }

      // Bob (15 occurrences, recent) should score higher than Carol (1 occurrence, less recent)
      expect(byEmail.get('bob@acme.co')!).toBeGreaterThan(
        byEmail.get('carol@startup.io')!
      );

      // Bob (15 occurrences) should score >= Alice (8 occurrences)
      expect(byEmail.get('bob@acme.co')!).toBeGreaterThanOrEqual(
        byEmail.get('alice@example.com')!
      );
    });

    it('should create audit entry for each created suggestion', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      for (const suggestion of pending) {
        const audits = await repo.getAuditHistory(suggestion.id);
        expect(audits).toHaveLength(1);
        expect(audits[0].action).toBe('created');
      }
    });

    it('should return error when no discovered contacts are available', async () => {
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: false }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('No discovered contacts available');
    });
  });

  // -------------------------------------------------------------------------
  // Phase 2: Deduplication on re-scan
  // -------------------------------------------------------------------------

  describe('Phase 2: Dedup Guard on Re-scan', () => {
    it('should skip already-pending emails on a second scan', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      // First scan
      await createSuggestionsFromScan(mockGmailScanService, repo);

      // Second scan with same contacts
      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      expect(result.success).toBe(true);
      expect(result.data!.suggestions_created).toBe(0);
      expect(result.data!.duplicates_skipped).toBe(3);

      // Still only 3 in DB
      const pending = await repo.findPending();
      expect(pending).toHaveLength(3);
    });

    it('should create suggestions only for new emails on partial re-scan', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      // First scan with 3 contacts
      await createSuggestionsFromScan(mockGmailScanService, repo);

      // Second scan adds a new contact
      const updatedContacts = [
        ...contacts,
        {
          email: 'dave@newco.com',
          name: 'Dave Wilson',
          first_seen_at: '2026-02-12T00:00:00Z',
          last_seen_at: '2026-02-12T00:00:00Z',
          occurrence_count: 3,
        },
      ];
      const mockGmailScanService2 = {
        getDiscoveredContacts: () => ({
          success: true,
          data: updatedContacts,
        }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService2,
        repo
      );

      expect(result.data!.suggestions_created).toBe(1);
      expect(result.data!.duplicates_skipped).toBe(3);

      const pending = await repo.findPending();
      expect(pending).toHaveLength(4);
    });

    it('should be case-insensitive for email dedup', async () => {
      const contacts = [
        {
          email: 'Alice@Example.COM',
          name: 'Alice',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-01-01T00:00:00Z',
          occurrence_count: 5,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      // Re-scan with lowercase version
      const contactsLower = [
        {
          email: 'alice@example.com',
          name: 'Alice',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-01-01T00:00:00Z',
          occurrence_count: 5,
        },
      ];
      const mockGmailScanService2 = {
        getDiscoveredContacts: () => ({ success: true, data: contactsLower }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService2,
        repo
      );

      expect(result.data!.duplicates_skipped).toBe(1);
      expect(result.data!.suggestions_created).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // Phase 3: Approval → entity creation
  // -------------------------------------------------------------------------

  describe('Phase 3: Approval → Entity Creation', () => {
    let suggestionIds: string[];

    beforeEach(async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      suggestionIds = pending.map((s) => s.id);
    });

    it('should approve a suggestion and create a Contact entity', async () => {
      const result = await approvalService.approveSuggestion(
        suggestionIds[0],
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entity).toBeDefined();
      expect(result.data!.suggestion.status).toBe('approved');

      // entityService.createEntity should have been called with 'Contact' type
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Contact',
        expect.objectContaining({
          email: expect.any(String),
        })
      );
    });

    it('should record entity_created audit entry on approval', async () => {
      const result = await approvalService.approveSuggestion(
        suggestionIds[0],
        'user-1'
      );

      const audits = await repo.getAuditHistory(suggestionIds[0]);
      // created + approved + entity_created
      expect(audits.length).toBeGreaterThanOrEqual(3);

      const entityCreatedAudit = audits.find(
        (a) => a.action === 'entity_created'
      );
      expect(entityCreatedAudit).toBeDefined();
      expect(entityCreatedAudit!.entityId).toBe(result.data!.entity!.id);
      expect(entityCreatedAudit!.userId).toBe('user-1');
    });

    it('should reject approval of already-approved suggestion', async () => {
      await approvalService.approveSuggestion(suggestionIds[0], 'user-1');
      const secondResult = await approvalService.approveSuggestion(
        suggestionIds[0],
        'user-2'
      );

      expect(secondResult.success).toBe(false);
      expect(secondResult.error).toContain('already processed');
    });

    it('should create company entity and works_at relation when payload has company info', async () => {
      // Create a suggestion with company info in payload
      const row = await repo.create({
        suggestionType: 'contact',
        payload: {
          email: 'exec@bigcorp.com',
          first_name: 'Jane',
          last_name: 'Executive',
          company: {
            company_name: 'BigCorp',
            domain: 'bigcorp.com',
            confidence: 0.9,
          },
        },
        confidence: 0.95,
        sourceContext: 'gmail_scan',
      });

      const result = await approvalService.approveSuggestion(row.id, 'user-1');

      expect(result.success).toBe(true);
      // Should have created contact entity, email entity, and company entity
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(3);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({ name: 'BigCorp', domain: 'bigcorp.com' })
      );
      // Should have created works_at relation
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'works_at',
          properties: expect.objectContaining({ is_current: true }),
        })
      );
      expect(result.data!.companyEntity).toBeDefined();
      expect(result.data!.relation).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // Phase 4: Dismissal → blocklist
  // -------------------------------------------------------------------------

  describe('Phase 4: Dismissal → Email Blocklist', () => {
    let suggestionIds: string[];

    beforeEach(async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      suggestionIds = pending.map((s) => s.id);
    });

    it('should dismiss a suggestion and add email to blocklist', async () => {
      const result = await approvalService.dismissSuggestion(
        suggestionIds[0],
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('dismissed');

      // Verify dismissed audit
      const audits = await repo.getAuditHistory(suggestionIds[0]);
      const dismissedAudit = audits.find((a) => a.action === 'dismissed');
      expect(dismissedAudit).toBeDefined();

      // Verify email is in blocklist
      const suggestion = await repo.findByIdAsEntity(suggestionIds[0]);
      const email = (suggestion?.payload as any)?.email;
      if (email) {
        const blocked = await approvalService.isEmailBlocked(email);
        expect(blocked).toBe(true);
      }
    });

    it('should list blocked emails after dismissals', async () => {
      await approvalService.dismissSuggestion(suggestionIds[0], 'user-1');
      await approvalService.dismissSuggestion(suggestionIds[1], 'user-1');

      const blockedEmails = await approvalService.getBlockedEmails();
      expect(blockedEmails.length).toBeGreaterThanOrEqual(2);
    });

    it('should allow unblocking an email', async () => {
      // Get email before dismissal
      const suggestion = await repo.findByIdAsEntity(suggestionIds[0]);
      const email = (
        (suggestion?.payload as any)?.email as string
      ).toLowerCase();

      await approvalService.dismissSuggestion(suggestionIds[0], 'user-1');

      // Verify blocked
      expect(await approvalService.isEmailBlocked(email)).toBe(true);

      // Unblock
      const removed = await approvalService.removeFromBlocklist(email);
      expect(removed).toBe(true);

      // Verify unblocked
      expect(await approvalService.isEmailBlocked(email)).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Phase 5: Defer workflow
  // -------------------------------------------------------------------------

  describe('Phase 5: Defer Workflow', () => {
    it('should defer a suggestion and allow later approval', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);
      const pending = await repo.findPending();
      const firstId = pending[0].id;

      // Defer
      const deferResult = await approvalService.deferSuggestion(
        firstId,
        'user-1'
      );
      expect(deferResult.success).toBe(true);
      expect(deferResult.data!.status).toBe('deferred');

      // Approve the deferred suggestion
      const approveResult = await approvalService.approveSuggestion(
        firstId,
        'user-1'
      );
      expect(approveResult.success).toBe(true);
      expect(approveResult.data!.suggestion.status).toBe('approved');
      expect(approveResult.data!.entity).toBeDefined();

      // Full audit trail: created → deferred → approved → entity_created
      const audits = await repo.getAuditHistory(firstId);
      const actions = audits.map((a) => a.action);
      expect(actions).toContain('created');
      expect(actions).toContain('deferred');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');
    });
  });

  // -------------------------------------------------------------------------
  // Phase 6: Bulk operations
  // -------------------------------------------------------------------------

  describe('Phase 6: Bulk Operations', () => {
    let suggestionIds: string[];

    beforeEach(async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      suggestionIds = pending.map((s) => s.id);
    });

    it('should bulk approve all suggestions and create entities', async () => {
      const result = await approvalService.bulkApprove(suggestionIds, 'user-1');

      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(3);
      expect(result.data!.failed).toBe(0);

      // Each approval creates a Contact entity + an Email entity = 2 per suggestion
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(6);
    });

    it('should bulk dismiss remaining suggestions', async () => {
      const result = await approvalService.bulkDismiss(suggestionIds, 'user-1');

      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(3);

      // Verify all dismissed
      for (const id of suggestionIds) {
        const suggestion = await repo.findByIdAsEntity(id);
        expect(suggestion?.status).toBe('dismissed');
      }
    });
  });

  // -------------------------------------------------------------------------
  // Phase 7: Counts and querying
  // -------------------------------------------------------------------------

  describe('Phase 7: Suggestion Counts', () => {
    it('should reflect correct counts after mixed operations', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();

      // Approve first, dismiss second, leave third pending
      await approvalService.approveSuggestion(pending[0].id, 'user-1');
      await approvalService.dismissSuggestion(pending[1].id, 'user-1');

      const counts = await approvalService.getSuggestionCounts();

      expect(counts.success).toBe(true);
      expect(counts.data!.pending).toBe(1);
      expect(counts.data!.approved).toBe(1);
      expect(counts.data!.dismissed).toBe(1);
      expect(counts.data!.total).toBe(3);
    });
  });

  // -------------------------------------------------------------------------
  // Phase 8: Clear by source (disconnect scenario)
  // -------------------------------------------------------------------------

  describe('Phase 8: Clear by Source (Gmail Disconnect)', () => {
    it('should clear all pending gmail_scan suggestions on disconnect', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      // Approve one to make sure clearBySource only clears pending
      const pending = await repo.findPending();
      await approvalService.approveSuggestion(pending[0].id, 'user-1');

      // Simulate disconnect by clearing pending gmail_scan suggestions
      const cleared = await repo.clearBySource('gmail_scan');

      expect(cleared).toBe(2); // 2 remaining pending, 1 was approved

      // Verify only 1 remains (the approved one)
      const all = await repo.findWithOptions({});
      expect(all).toHaveLength(1);
      expect(all[0].status).toBe('approved');
    });
  });

  // -------------------------------------------------------------------------
  // Phase 9: Archive stale suggestions
  // -------------------------------------------------------------------------

  describe('Phase 9: Archive Stale Suggestions', () => {
    it('should archive old pending suggestions', async () => {
      // Create a suggestion with old timestamp by direct SQL insert
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 45);
      const oldIso = oldDate.toISOString();

      db.prepare(
        `
        INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'pending', 'gmail_scan', ?, ?)
      `
      ).run(
        'old-suggestion-1',
        'contact',
        JSON.stringify({ email: 'old@example.com' }),
        0.5,
        oldIso,
        oldIso
      );

      // Create a recent one via repo
      await repo.create({
        suggestionType: 'contact',
        payload: { email: 'new@example.com' },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      const archived = await repo.archiveStale(30);

      expect(archived).toBe(1);

      // Old one is now archived
      const oldSuggestion = await repo.findByIdAsEntity('old-suggestion-1');
      expect(oldSuggestion?.status).toBe('archived');

      // Recent one is still pending
      const pending = await repo.findPending();
      expect(pending).toHaveLength(1);
      expect((pending[0].payload as any).email).toBe('new@example.com');
    });
  });

  // -------------------------------------------------------------------------
  // Phase 10: Smart Suggestion Intelligence (Story 5.7)
  // -------------------------------------------------------------------------

  describe('Phase 10: Smart Suggestion Intelligence', () => {
    it('should filter out automated service contacts (noreply, notifications)', async () => {
      const contacts = [
        ...makeFakeContacts(),
        {
          email: 'noreply@service.com',
          name: null,
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 50,
        },
        {
          email: 'notifications@app.io',
          name: 'App Notifications',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 100,
        },
        {
          email: 'do-not-reply@corp.com',
          name: null,
          first_seen_at: '2026-02-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 20,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      expect(result.success).toBe(true);
      expect(result.data!.suggestions_created).toBe(3); // Only human contacts
      expect(result.data!.noise_filtered).toBe(3); // 3 automated filtered

      // Verify no automated emails in suggestions
      const pending = await repo.findPending();
      const emails = pending.map((s) => (s.payload as any).email);
      expect(emails).not.toContain('noreply@service.com');
      expect(emails).not.toContain('notifications@app.io');
      expect(emails).not.toContain('do-not-reply@corp.com');
    });

    it('should filter out mailing list contacts (newsletter, marketing)', async () => {
      const contacts = [
        {
          email: 'alice@example.com',
          name: 'Alice Smith',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-01T00:00:00Z',
          occurrence_count: 8,
        },
        {
          email: 'newsletter@company.com',
          name: 'Company Newsletter',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 30,
        },
        {
          email: 'marketing@brand.io',
          name: 'Brand Marketing',
          first_seen_at: '2026-01-15T00:00:00Z',
          last_seen_at: '2026-02-05T00:00:00Z',
          occurrence_count: 12,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      expect(result.data!.suggestions_created).toBe(1); // Only Alice
      expect(result.data!.noise_filtered).toBe(2); // newsletter + marketing

      const pending = await repo.findPending();
      expect(pending).toHaveLength(1);
      expect((pending[0].payload as any).email).toBe('alice@example.com');
    });

    it('should enrich suggestions with parsed first_name and last_name', async () => {
      const contacts = [
        {
          email: 'jane.doe@company.com',
          name: 'Dr. Jane Doe Jr.',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 10,
        },
        {
          email: 'john.smith@example.com',
          name: null,
          first_seen_at: '2026-02-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 5,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      const byEmail = new Map(
        pending.map((s) => [(s.payload as any).email, s.payload as any])
      );

      // Dr. Jane Doe Jr. → first_name: Jane, last_name: Doe
      const jane = byEmail.get('jane.doe@company.com');
      expect(jane.first_name).toBe('Jane');
      expect(jane.last_name).toBe('Doe');

      // No display name → fallback to email prefix: john.smith → John, Smith
      const john = byEmail.get('john.smith@example.com');
      expect(john.first_name).toBe('John');
      expect(john.last_name).toBe('Smith');
    });

    it('should include classification in suggestion payload', async () => {
      const contacts = makeFakeContacts();
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      for (const suggestion of pending) {
        const payload = suggestion.payload as any;
        expect(payload.classification).toBeDefined();
        expect(['business_contact', 'personal_contact']).toContain(
          payload.classification
        );
      }
    });

    it('should use composite scoring (frequency + recency) instead of naive normalization', async () => {
      const contacts = [
        {
          email: 'frequent-recent@corp.com',
          name: 'Frequent Recent',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 40,
        },
        {
          email: 'rare-old@corp.com',
          name: 'Rare Old',
          first_seen_at: '2024-06-01T00:00:00Z',
          last_seen_at: '2024-06-01T00:00:00Z',
          occurrence_count: 1,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      await createSuggestionsFromScan(mockGmailScanService, repo);

      const pending = await repo.findPending();
      const byEmail = new Map(
        pending.map((s) => [(s.payload as any).email, s.confidence])
      );

      const frequentScore = byEmail.get('frequent-recent@corp.com')!;
      const rareScore = byEmail.get('rare-old@corp.com')!;

      // Frequent+recent should score MUCH higher than rare+old
      expect(frequentScore).toBeGreaterThan(rareScore);
      expect(frequentScore).toBeGreaterThan(0.5);
      expect(rareScore).toBeLessThan(0.3);

      // Under naive scoring (count/10), rare-old would be 0.1 and frequent-recent 1.0
      // Under composite scoring, rare-old gets near-zero recency (600+ days old)
      // This verifies the scoring is not naive count/10
    });

    it('should report total_discovered including filtered contacts', async () => {
      const contacts = [
        {
          email: 'human@corp.com',
          name: 'Human Person',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 5,
        },
        {
          email: 'noreply@service.com',
          name: null,
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 100,
        },
        {
          email: 'newsletter@updates.com',
          name: 'Updates',
          first_seen_at: '2026-01-01T00:00:00Z',
          last_seen_at: '2026-02-10T00:00:00Z',
          occurrence_count: 50,
        },
      ];
      const mockGmailScanService = {
        getDiscoveredContacts: () => ({ success: true, data: contacts }),
      } as any;

      const result = await createSuggestionsFromScan(
        mockGmailScanService,
        repo
      );

      // total_discovered includes ALL contacts, even filtered ones
      expect(result.data!.total_discovered).toBe(3);
      expect(result.data!.suggestions_created).toBe(1);
      expect(result.data!.noise_filtered).toBe(2);
      expect(result.data!.duplicates_skipped).toBe(0);

      // Math check: created + filtered + skipped = total
      expect(
        result.data!.suggestions_created +
          result.data!.noise_filtered +
          result.data!.duplicates_skipped
      ).toBe(result.data!.total_discovered);
    });
  });
});
