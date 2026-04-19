/**
 * E2E Tests: Suggestion Approval — Full Entity & Transaction Verification
 *
 * Complements suggestion-approval-relationships.test.ts with:
 * - Transaction commit/rollback via commitTransaction()/rollbackTransaction()
 * - Deep property verification of every created entity and relation
 * - Full lifecycle: pending → approve/dismiss/defer → verify DB state
 * - Entity cross-references (audit entityId matches KG entity)
 * - Relationship graph integrity after approval
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// CRITICAL: Unmock better-sqlite3 so we get real in-memory databases
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getEntityCount,
  getRelationCount,
  getAllEntitiesByType,
  getAllRelationsForEntity,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';

// ---------------------------------------------------------------------------
// AI Suggestions DDL (matches production schema)
// ---------------------------------------------------------------------------

const AI_SUGGESTIONS_DDL = `
  CREATE TABLE IF NOT EXISTS ai_suggestions (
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

  CREATE TABLE IF NOT EXISTS ai_suggestion_audit (
    id TEXT PRIMARY KEY,
    suggestion_id TEXT NOT NULL,
    action TEXT NOT NULL,
    user_id TEXT,
    entity_id TEXT,
    original_payload TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS dismissed_email_blocklist (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT 'user_dismissed',
    dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
    dismissed_by TEXT,
    suggestion_id TEXT,
    FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE SET NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_dismissed_email_blocklist_email
    ON dismissed_email_blocklist(email);
`;

// ---------------------------------------------------------------------------
// Helper: dbService wrapper with commitTransaction/rollbackTransaction
// ---------------------------------------------------------------------------

function createApprovalDbService(env: KGTestEnvironment): any {
  return {
    ...env.dbService,
    commitTransaction: () => env.dbService.commit(),
    rollbackTransaction: () => env.dbService.rollback(),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getEntityById(env: KGTestEnvironment, id: string): any {
  return env.db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
}

function getEntityProps(
  env: KGTestEnvironment,
  id: string
): Record<string, unknown> {
  const row = getEntityById(env, id);
  return row ? JSON.parse(row.properties) : {};
}

function getRelationsBetween(
  env: KGTestEnvironment,
  fromId: string,
  toId: string,
  type: string
): any[] {
  return env.db
    .prepare(
      'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ? AND is_current = 1'
    )
    .all(fromId, toId, type) as any[];
}

function getRelationProps(rel: any): Record<string, unknown> {
  return rel?.properties ? JSON.parse(rel.properties) : {};
}

function getSuggestionRow(env: KGTestEnvironment, id: string): any {
  return env.db.prepare('SELECT * FROM ai_suggestions WHERE id = ?').get(id);
}

function getAuditRows(env: KGTestEnvironment, suggestionId: string): any[] {
  return env.db
    .prepare(
      'SELECT * FROM ai_suggestion_audit WHERE suggestion_id = ? ORDER BY created_at ASC'
    )
    .all(suggestionId) as any[];
}

function getBlocklistRow(env: KGTestEnvironment, email: string): any {
  return env.db
    .prepare('SELECT * FROM dismissed_email_blocklist WHERE email = ?')
    .get(email.toLowerCase());
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Suggestion Approval E2E — Deep Entity & Transaction Verification', () => {
  let env: KGTestEnvironment;
  let dbService: any;
  let repo: AISuggestionRepository;
  let service: SuggestionApprovalService;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    env.db.exec(AI_SUGGESTIONS_DDL);

    dbService = createApprovalDbService(env);
    repo = new AISuggestionRepository(dbService);
    (repo as any).clearCache();

    service = new SuggestionApprovalService(dbService, {
      entityService: env.entityService,
      relationshipService: env.relationshipService,
    });
  });

  afterEach(async () => {
    (repo as any).clearCache();
    await teardownKGTestEnvironment(env);
  });

  // =========================================================================
  // APPROVE: Full contact with email + company
  // =========================================================================

  describe('Approve: full contact with email + company', () => {
    const PAYLOAD = {
      first_name: 'Jane',
      last_name: 'Doe',
      email: 'jane.doe@acme.com',
      occurrence_count: 15,
      first_seen_at: '2026-01-01T00:00:00Z',
      last_seen_at: '2026-02-15T00:00:00Z',
      classification: 'personal',
      company: {
        company_name: 'Acme Inc',
        domain: 'acme.com',
        confidence: 0.92,
      },
    };

    it('should create Contact entity with all payload properties', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      const contactId = result.data!.entity!.id;
      const row = getEntityById(env, contactId);
      const props = JSON.parse(row.properties);

      // Entity metadata
      expect(row.type).toBe('Contact');
      expect(row.is_current).toBe(1);
      expect(row.deleted_at).toBeNull();

      // All payload properties persisted (company sub-object removed before entity creation)
      expect(props.first_name).toBe('Jane');
      expect(props.last_name).toBe('Doe');
      expect(props.email).toBe('jane.doe@acme.com');
      expect(props.occurrence_count).toBe(15);
      expect(props.first_seen_at).toBe('2026-01-01T00:00:00Z');
      expect(props.last_seen_at).toBe('2026-02-15T00:00:00Z');
      expect(props.classification).toBe('personal');
      // company sub-object must NOT leak into Contact properties
      expect(props.company).toBeUndefined();
    });

    it('should create Email entity with address, type=work, is_verified=false', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      const emailId = result.data!.emailEntity!.id;
      const row = getEntityById(env, emailId);
      const props = JSON.parse(row.properties);

      expect(row.type).toBe('Email');
      expect(row.is_current).toBe(1);
      expect(props.address).toBe('jane.doe@acme.com');
      expect(props.type).toBe('work');
      expect(props.is_verified).toBe(false);
    });

    it('should create Company entity with name and domain', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      const companyId = result.data!.companyEntity!.id;
      const row = getEntityById(env, companyId);
      const props = JSON.parse(row.properties);

      expect(row.type).toBe('Company');
      expect(row.is_current).toBe(1);
      expect(props.name).toBe('Acme Inc');
      expect(props.domain).toBe('acme.com');
    });

    it('should create has_email relation: Contact → Email with correct properties', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      const contactId = result.data!.entity!.id;
      const emailId = result.data!.emailEntity!.id;

      const rels = getRelationsBetween(env, contactId, emailId, 'has_email');
      expect(rels).toHaveLength(1);

      const rel = rels[0];
      const relProps = getRelationProps(rel);

      expect(rel.is_current).toBe(1);
      expect(rel.source).toBe('suggestion_approval');
      expect(relProps.is_primary).toBe(true);
      expect(relProps.type).toBe('work');
    });

    it('should create works_at relation: Contact → Company with correct properties and confidence', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      const contactId = result.data!.entity!.id;
      const companyId = result.data!.companyEntity!.id;

      const rels = getRelationsBetween(env, contactId, companyId, 'works_at');
      expect(rels).toHaveLength(1);

      const rel = rels[0];
      const relProps = getRelationProps(rel);

      expect(rel.is_current).toBe(1);
      expect(rel.source).toBe('suggestion_approval');
      expect(rel.confidence).toBeCloseTo(0.92, 2); // from company.confidence
      expect(relProps.is_current).toBe(true);
      expect(relProps.source).toBe('suggestion_approval');
    });

    it('should update suggestion status and reviewed_by/reviewed_at', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      await service.approveSuggestion(suggestion.id, 'reviewer-1');

      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('approved');
      expect(row.reviewed_by).toBe('reviewer-1');
      expect(row.reviewed_at).toBeTruthy();
    });

    it('should produce complete audit trail with entity cross-reference', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(
        suggestion.id,
        'audit-user'
      );
      const contactId = result.data!.entity!.id;

      const audits = getAuditRows(env, suggestion.id);
      const actions = audits.map((a) => a.action);

      expect(actions).toContain('created');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');

      // entity_created audit links to actual KG entity
      const entityAudit = audits.find((a) => a.action === 'entity_created');
      expect(entityAudit!.entity_id).toBe(contactId);
      expect(entityAudit!.user_id).toBe('audit-user');

      // KG entity actually exists
      const kgEntity = getEntityById(env, contactId);
      expect(kgEntity).toBeDefined();
      expect(kgEntity.type).toBe('Contact');
    });

    it('should produce exactly 3 entities and 2 relations for full contact', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      await service.approveSuggestion(suggestion.id, 'user-1');

      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(1);
      expect(getEntityCount(env.db)).toBe(3);
      expect(getRelationCount(env.db, 'has_email')).toBe(1);
      expect(getRelationCount(env.db, 'works_at')).toBe(1);
      expect(getRelationCount(env.db)).toBe(2);
    });

    it('should return all created entities in ApprovalResult', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: PAYLOAD,
        confidence: 0.88,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      // All result fields populated
      expect(result.data!.suggestion).toBeDefined();
      expect(result.data!.suggestion.status).toBe('approved');
      expect(result.data!.entity).toBeDefined();
      expect(result.data!.entity!.id).toBeTruthy();
      expect(result.data!.emailEntity).toBeDefined();
      expect(result.data!.emailEntity!.id).toBeTruthy();
      expect(result.data!.emailRelation).toBeDefined();
      expect(result.data!.companyEntity).toBeDefined();
      expect(result.data!.companyEntity!.id).toBeTruthy();
      expect(result.data!.relation).toBeDefined(); // works_at relation
    });
  });

  // =========================================================================
  // APPROVE: contact with email only (no company)
  // =========================================================================

  describe('Approve: contact with email only', () => {
    it('should create Contact + Email + has_email, no Company or works_at', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Solo',
          last_name: 'Contact',
          email: 'solo@example.com',
        },
        confidence: 0.75,
        sourceContext: 'csv_import',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(0);
      expect(getRelationCount(env.db, 'has_email')).toBe(1);
      expect(getRelationCount(env.db, 'works_at')).toBe(0);

      // No company in result
      expect(result.data!.companyEntity).toBeUndefined();
      expect(result.data!.relation).toBeUndefined();
    });
  });

  // =========================================================================
  // APPROVE: contact with no email and no company
  // =========================================================================

  describe('Approve: contact with no email and no company', () => {
    it('should create only Contact entity with no relations', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Minimal',
          last_name: 'Contact',
        },
        confidence: 0.5,
        sourceContext: 'manual',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db)).toBe(1);
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getRelationCount(env.db)).toBe(0);

      expect(result.data!.emailEntity).toBeUndefined();
      expect(result.data!.emailRelation).toBeUndefined();
      expect(result.data!.companyEntity).toBeUndefined();
      expect(result.data!.relation).toBeUndefined();
    });
  });

  // =========================================================================
  // APPROVE: existing company via matched_company_id
  // =========================================================================

  describe('Approve: existing company via matched_company_id', () => {
    it('should link to existing Company, not create a new one, and verify works_at', async () => {
      // Pre-create company
      const companyResult = await env.entityService.createEntity('Company', {
        name: 'Pre-Existing Corp',
        domain: 'preexisting.com',
        industry: 'Technology',
      });
      const existingCompanyId = companyResult.data!.id;

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Linked',
          last_name: 'Employee',
          email: 'linked@preexisting.com',
          company: {
            company_name: 'Pre-Existing Corp',
            domain: 'preexisting.com',
            confidence: 0.95,
            matched_company_id: existingCompanyId,
          },
        },
        confidence: 0.9,
        sourceContext: 'gmail_scan',
      });

      const result = await service.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      // Still only 1 company
      expect(getEntityCount(env.db, 'Company')).toBe(1);
      // No new companyEntity created (linked to existing)
      expect(result.data!.companyEntity).toBeUndefined();

      // works_at relation points to pre-existing company
      const worksAt = env.db
        .prepare(
          "SELECT * FROM relations WHERE relation_type = 'works_at' AND is_current = 1"
        )
        .get() as any;
      expect(worksAt).toBeDefined();
      expect(worksAt.from_entity_id).toBe(result.data!.entity!.id);
      expect(worksAt.to_entity_id).toBe(existingCompanyId);
      expect(worksAt.confidence).toBeCloseTo(0.95, 2);

      // Pre-existing company still has original properties
      const companyProps = getEntityProps(env, existingCompanyId);
      expect(companyProps.name).toBe('Pre-Existing Corp');
      expect(companyProps.industry).toBe('Technology');
    });
  });

  // =========================================================================
  // DISMISS: no entities created, email added to blocklist
  // =========================================================================

  describe('Dismiss: no entities created, email blocklisted', () => {
    it('should not create any entities or relations when dismissing', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Rejected',
          last_name: 'Contact',
          email: 'rejected@spam.com',
          company: {
            company_name: 'SpamCo',
            domain: 'spam.com',
            confidence: 0.9,
          },
        },
        confidence: 0.3,
        sourceContext: 'gmail_scan',
      });

      const result = await service.dismissSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      // Zero entities, zero relations
      expect(getEntityCount(env.db)).toBe(0);
      expect(getRelationCount(env.db)).toBe(0);
    });

    it('should mark suggestion as dismissed with reviewer info', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Dismissed', email: 'dismissed@test.com' },
        confidence: 0.4,
        sourceContext: 'gmail_scan',
      });

      await service.dismissSuggestion(suggestion.id, 'dismisser-1');

      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('dismissed');
      expect(row.reviewed_by).toBe('dismisser-1');
      expect(row.reviewed_at).toBeTruthy();
    });

    it('should add email to blocklist with correct fields', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Blocked', email: 'BLOCKED@Test.COM' },
        confidence: 0.4,
        sourceContext: 'gmail_scan',
      });

      await service.dismissSuggestion(suggestion.id, 'blocker-1');

      // Blocklist stores normalized (lowercase) email
      const blockRow = getBlocklistRow(env, 'blocked@test.com');
      expect(blockRow).toBeDefined();
      expect(blockRow.email).toBe('blocked@test.com');
      expect(blockRow.dismissed_by).toBe('blocker-1');
      expect(blockRow.suggestion_id).toBe(suggestion.id);
      expect(blockRow.dismissed_at).toBeTruthy();

      // isEmailBlocked API works case-insensitively
      expect(await service.isEmailBlocked('blocked@test.com')).toBe(true);
      expect(await service.isEmailBlocked('BLOCKED@TEST.COM')).toBe(true);
    });

    it('should produce dismissed audit trail without entity_created', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'AuditDismiss',
          email: 'audit.dismiss@test.com',
        },
        confidence: 0.4,
        sourceContext: 'gmail_scan',
      });

      await service.dismissSuggestion(suggestion.id, 'dismiss-user');

      const audits = getAuditRows(env, suggestion.id);
      const actions = audits.map((a) => a.action);
      expect(actions).toContain('created');
      expect(actions).toContain('dismissed');
      expect(actions).not.toContain('approved');
      expect(actions).not.toContain('entity_created');
    });

    it('should prevent approving a dismissed suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Guard', email: 'guard@test.com' },
        confidence: 0.5,
        sourceContext: 'gmail_scan',
      });

      await service.dismissSuggestion(suggestion.id, 'user-1');
      const result = await service.approveSuggestion(suggestion.id, 'user-2');

      expect(result.success).toBe(false);
      expect(result.error).toContain('already processed');

      // Still no entities
      expect(getEntityCount(env.db)).toBe(0);
    });
  });

  // =========================================================================
  // DEFER (Snooze): then approve, then verify entities
  // =========================================================================

  describe('Defer (Snooze): lifecycle and entity creation', () => {
    it('should set status to deferred with reviewer info', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Deferred', email: 'deferred@test.com' },
        confidence: 0.6,
        sourceContext: 'gmail_scan',
      });

      const result = await service.deferSuggestion(suggestion.id, 'snoozer-1');
      expect(result.success).toBe(true);

      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('deferred');
      expect(row.reviewed_by).toBe('snoozer-1');
      expect(row.reviewed_at).toBeTruthy();

      // No entities created yet
      expect(getEntityCount(env.db)).toBe(0);
    });

    it('should create all entities when approving a deferred suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Snoozed',
          last_name: 'Then Approved',
          email: 'snoozed@acme.com',
          company: {
            company_name: 'SnoozeCorps',
            domain: 'snoozecorps.com',
            confidence: 0.8,
          },
        },
        confidence: 0.7,
        sourceContext: 'gmail_scan',
      });

      // Defer first
      await service.deferSuggestion(suggestion.id, 'snoozer');

      // Approve later
      const result = await service.approveSuggestion(suggestion.id, 'approver');
      expect(result.success).toBe(true);

      // All entities created
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(1);
      expect(getRelationCount(env.db, 'has_email')).toBe(1);
      expect(getRelationCount(env.db, 'works_at')).toBe(1);

      // Final status is approved
      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('approved');
    });

    it('should produce full deferred → approved audit trail', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'DeferAudit', email: 'defer.audit@test.com' },
        confidence: 0.6,
        sourceContext: 'gmail_scan',
      });

      await service.deferSuggestion(suggestion.id, 'defer-user');
      await service.approveSuggestion(suggestion.id, 'approve-user');

      const audits = getAuditRows(env, suggestion.id);
      const actions = audits.map((a) => a.action);

      expect(actions).toEqual(
        expect.arrayContaining([
          'created',
          'deferred',
          'approved',
          'entity_created',
        ])
      );

      // deferred audit has the defer user
      const deferAudit = audits.find((a) => a.action === 'deferred');
      expect(deferAudit!.user_id).toBe('defer-user');

      // approved audit has the approve user
      const approveAudit = audits.find((a) => a.action === 'approved');
      expect(approveAudit!.user_id).toBe('approve-user');
    });

    it('should allow dismissing a deferred suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'DeferDismiss',
          email: 'defer.dismiss@test.com',
        },
        confidence: 0.5,
        sourceContext: 'gmail_scan',
      });

      await service.deferSuggestion(suggestion.id, 'user-1');
      const result = await service.dismissSuggestion(suggestion.id, 'user-2');
      expect(result.success).toBe(true);

      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('dismissed');

      // Blocklist entry created
      expect(await service.isEmailBlocked('defer.dismiss@test.com')).toBe(true);

      // No entities
      expect(getEntityCount(env.db)).toBe(0);
    });

    it('should prevent deferring an already dismissed suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'NoDefer', email: 'no.defer@test.com' },
        confidence: 0.5,
        sourceContext: 'gmail_scan',
      });

      await service.dismissSuggestion(suggestion.id, 'user-1');
      const result = await service.deferSuggestion(suggestion.id, 'user-2');
      expect(result.success).toBe(false);
    });
  });

  // =========================================================================
  // TRANSACTION: rollback on failure leaves DB clean
  // =========================================================================

  describe('Transaction: rollback on failure', () => {
    it('should leave suggestion pending when entity creation fails', async () => {
      const failingEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Validation error: missing required field',
        }),
      };

      const failingService = new SuggestionApprovalService(dbService, {
        entityService: failingEntityService as any,
        relationshipService: env.relationshipService,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'FailCreate', email: 'fail@create.com' },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      const result = await failingService.approveSuggestion(
        suggestion.id,
        'user-1'
      );
      expect(result.success).toBe(false);

      // Suggestion still pending (transaction rolled back)
      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('pending');

      // No entities created
      expect(getEntityCount(env.db)).toBe(0);
      expect(getRelationCount(env.db)).toBe(0);
    });

    it('should leave DB clean when entity service throws an error', async () => {
      const throwingEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(new Error('Database connection lost')),
      };

      const throwingService = new SuggestionApprovalService(dbService, {
        entityService: throwingEntityService as any,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'ThrowCreate', email: 'throw@create.com' },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      const result = await throwingService.approveSuggestion(
        suggestion.id,
        'user-1'
      );
      expect(result.success).toBe(false);

      // Rolled back — suggestion still pending
      const row = getSuggestionRow(env, suggestion.id);
      expect(row.status).toBe('pending');
    });

    it('should allow retrying approval after a failed attempt', async () => {
      let callCount = 0;
      const intermittentEntityService = {
        createEntity: vi
          .fn()
          .mockImplementation(async (type: string, props: any) => {
            callCount++;
            if (callCount === 1) {
              return { success: false, error: 'Temporary failure' };
            }
            return env.entityService.createEntity(type, props);
          }),
      };

      const retryableService = new SuggestionApprovalService(dbService, {
        entityService: intermittentEntityService as any,
        relationshipService: env.relationshipService,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Retry',
          last_name: 'Test',
          email: 'retry@test.com',
        },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });

      // First attempt fails
      const result1 = await retryableService.approveSuggestion(
        suggestion.id,
        'user-1'
      );
      expect(result1.success).toBe(false);
      expect(getSuggestionRow(env, suggestion.id).status).toBe('pending');

      // Second attempt succeeds
      const result2 = await retryableService.approveSuggestion(
        suggestion.id,
        'user-1'
      );
      expect(result2.success).toBe(true);
      expect(getSuggestionRow(env, suggestion.id).status).toBe('approved');
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
    });
  });

  // =========================================================================
  // MULTIPLE APPROVALS: relationship graph integrity
  // =========================================================================

  describe('Multiple approvals: relationship graph integrity', () => {
    it('should create isolated entity subgraphs per approval (no cross-contamination)', async () => {
      const contacts = [
        {
          first_name: 'Alice',
          last_name: 'A',
          email: 'alice@a.com',
          company: { company_name: 'CompA', domain: 'a.com', confidence: 0.8 },
        },
        {
          first_name: 'Bob',
          last_name: 'B',
          email: 'bob@b.com',
          company: { company_name: 'CompB', domain: 'b.com', confidence: 0.9 },
        },
        {
          first_name: 'Charlie',
          last_name: 'C',
          email: 'charlie@c.com',
          // No company
        },
      ];

      const results = [];
      for (const payload of contacts) {
        const s = await repo.create({
          suggestionType: 'contact',
          payload,
          confidence: 0.85,
          sourceContext: 'gmail_scan',
        });
        const r = await service.approveSuggestion(s.id, 'user-1');
        expect(r.success).toBe(true);
        results.push(r.data!);
      }

      // Entity counts
      expect(getEntityCount(env.db, 'Contact')).toBe(3);
      expect(getEntityCount(env.db, 'Email')).toBe(3);
      expect(getEntityCount(env.db, 'Company')).toBe(2); // Only Alice and Bob have companies

      // Relation counts
      expect(getRelationCount(env.db, 'has_email')).toBe(3);
      expect(getRelationCount(env.db, 'works_at')).toBe(2);

      // Verify each contact's relations point to the correct entities
      for (let i = 0; i < 2; i++) {
        const contactId = results[i].entity!.id;
        const emailId = results[i].emailEntity!.id;
        const companyId = results[i].companyEntity!.id;

        // has_email: Contact → Email
        const emailRels = getRelationsBetween(
          env,
          contactId,
          emailId,
          'has_email'
        );
        expect(emailRels).toHaveLength(1);

        // works_at: Contact → Company
        const worksAtRels = getRelationsBetween(
          env,
          contactId,
          companyId,
          'works_at'
        );
        expect(worksAtRels).toHaveLength(1);
      }

      // Charlie has email but no company
      const charlieContactId = results[2].entity!.id;
      const charlieEmailId = results[2].emailEntity!.id;
      const charlieEmailRels = getRelationsBetween(
        env,
        charlieContactId,
        charlieEmailId,
        'has_email'
      );
      expect(charlieEmailRels).toHaveLength(1);

      // Charlie has no works_at
      const charlieRels = getAllRelationsForEntity(env.db, charlieContactId);
      const charlieWorksAt = charlieRels.filter(
        (r: any) => r.relation_type === 'works_at'
      );
      expect(charlieWorksAt).toHaveLength(0);
    });

    it('should handle mix of approve/dismiss/defer across multiple suggestions', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Approve', email: 'approve@mix.com' },
        confidence: 0.8,
        sourceContext: 'gmail_scan',
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Dismiss', email: 'dismiss@mix.com' },
        confidence: 0.3,
        sourceContext: 'gmail_scan',
      });
      const s3 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Defer', email: 'defer@mix.com' },
        confidence: 0.6,
        sourceContext: 'gmail_scan',
      });

      const r1 = await service.approveSuggestion(s1.id, 'user-1');
      const r2 = await service.dismissSuggestion(s2.id, 'user-1');
      const r3 = await service.deferSuggestion(s3.id, 'user-1');

      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r3.success).toBe(true);

      // Only approved suggestion created entities
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);

      // Dismissed email is blocked
      expect(await service.isEmailBlocked('dismiss@mix.com')).toBe(true);

      // Deferred is still reviewable
      expect(getSuggestionRow(env, s3.id).status).toBe('deferred');

      // Later approve the deferred one
      const r3Approve = await service.approveSuggestion(s3.id, 'user-2');
      expect(r3Approve.success).toBe(true);

      expect(getEntityCount(env.db, 'Contact')).toBe(2);
      expect(getEntityCount(env.db, 'Email')).toBe(2);
    });
  });

  // =========================================================================
  // BLOCKLIST: comprehensive verification
  // =========================================================================

  describe('Blocklist: comprehensive verification', () => {
    it('should list blocked emails', async () => {
      const emails = ['spam1@test.com', 'spam2@test.com', 'spam3@test.com'];

      for (const email of emails) {
        const s = await repo.create({
          suggestionType: 'contact',
          payload: { first_name: 'Spam', email },
          confidence: 0.2,
          sourceContext: 'gmail_scan',
        });
        await service.dismissSuggestion(s.id, 'user-1');
      }

      const blocked = await service.getBlockedEmails();
      expect(blocked).toHaveLength(3);
      expect(blocked).toEqual(expect.arrayContaining(emails));
    });

    it('should unblock email and allow re-suggestion', async () => {
      const s = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Unblock', email: 'unblock@test.com' },
        confidence: 0.3,
        sourceContext: 'gmail_scan',
      });
      await service.dismissSuggestion(s.id, 'user-1');
      expect(await service.isEmailBlocked('unblock@test.com')).toBe(true);

      const removed = await service.removeFromBlocklist('unblock@test.com');
      expect(removed).toBe(true);
      expect(await service.isEmailBlocked('unblock@test.com')).toBe(false);
    });

    it('should return false when removing non-existent email from blocklist', async () => {
      const removed = await service.removeFromBlocklist(
        'never-blocked@test.com'
      );
      expect(removed).toBe(false);
    });
  });

  // =========================================================================
  // QUERY: suggestion listing and filtering
  // =========================================================================

  describe('Query: suggestion listing and filtering', () => {
    it('should return pending suggestions sorted by confidence DESC', async () => {
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Low' },
        confidence: 0.3,
        sourceContext: 'test',
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'High' },
        confidence: 0.95,
        sourceContext: 'test',
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Mid' },
        confidence: 0.6,
        sourceContext: 'test',
      });

      const result = await service.getPendingSuggestions(10);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.data![0].confidence).toBeGreaterThanOrEqual(
        result.data![1].confidence
      );
      expect(result.data![1].confidence).toBeGreaterThanOrEqual(
        result.data![2].confidence
      );
    });

    it('should filter suggestions by status and type', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'C1' },
        confidence: 0.8,
        sourceContext: 'test',
      });
      await repo.create({
        suggestionType: 'company',
        payload: { name: 'Co1' },
        confidence: 0.7,
        sourceContext: 'test',
      });
      await service.approveSuggestion(s1.id, 'user');

      const pending = await service.querySuggestions({ status: 'pending' });
      expect(pending.success).toBe(true);
      expect(pending.data).toHaveLength(1); // Only the company suggestion

      const contacts = await service.querySuggestions({
        suggestionType: 'contact',
      });
      expect(contacts.success).toBe(true);
      expect(contacts.data).toHaveLength(1); // Only the approved contact
    });
  });

  // =========================================================================
  // COUNTS: accurate status tracking
  // =========================================================================

  describe('Counts: accurate status tracking', () => {
    it('should return accurate counts across all statuses', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'P1' },
        confidence: 0.8,
        sourceContext: 'test',
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'P2', email: 'p2@test.com' },
        confidence: 0.7,
        sourceContext: 'test',
      });
      const s3 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'P3', email: 'p3@test.com' },
        confidence: 0.3,
        sourceContext: 'test',
      });
      const s4 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'P4' },
        confidence: 0.5,
        sourceContext: 'test',
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'P5' },
        confidence: 0.4,
        sourceContext: 'test',
      });

      await service.approveSuggestion(s1.id, 'user');
      await service.dismissSuggestion(s2.id, 'user');
      await service.deferSuggestion(s3.id, 'user');
      await service.approveSuggestion(s4.id, 'user');

      const result = await service.getSuggestionCounts();
      expect(result.success).toBe(true);
      expect(result.data!.pending).toBe(1);
      expect(result.data!.approved).toBe(2);
      expect(result.data!.dismissed).toBe(1);
      expect(result.data!.deferred).toBe(1);
      expect(result.data!.total).toBe(5);
    });
  });
});
