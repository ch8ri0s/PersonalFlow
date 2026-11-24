/**
 * E2E Tests: Suggestion Approval — Relationships & Company Transitions
 *
 * Source-agnostic tests for the suggestion approval flow using REAL KG services
 * (EntityServiceFacade, RelationshipServiceFacade). Suggestions can originate
 * from any data source (Gmail, CSV import, contact sync, etc.).
 *
 * Verifies:
 * - Company relationship creation (works_at) via approval
 * - Matched company linking (existing company via matched_company_id)
 * - Company transitions (contact moves from Company A → Company B)
 * - Relation property verification (is_primary, is_current, source, confidence)
 * - Bulk operations, dismissal/blocklist, audit trail, and status guards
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
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  assertRelationExists,
  assertEntityRelationCount,
} from './helpers/assertions';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import { applyEmploymentConflict } from '../../../src/electron/handlers/migrated/suggestionHandlers';
import { CompanyRelationManager } from '../../../src/services/kg/workflows/contactRelation/company/CompanyRelationManager';
import { ObservationRepository } from '../../../src/repositories/ObservationRepository';
import { createDatabaseWrapper } from '../../helpers/facade-factory';

// ---------------------------------------------------------------------------
// AI Suggestions DDL (from migrations 20260210 + 20260211)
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
    -- Story 77.6 (migration 20261125000000): before-values of changed rows.
    before_json TEXT,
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

  CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
  CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
  CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
  CREATE INDEX IF NOT EXISTS idx_suggestions_source ON ai_suggestions(source_context);
  CREATE INDEX IF NOT EXISTS idx_suggestion_audit_suggestion_id ON ai_suggestion_audit(suggestion_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_dismissed_email_blocklist_email ON dismissed_email_blocklist(email);
`;

// ---------------------------------------------------------------------------
// Helper: wrap KGTestEnvironment dbService for SuggestionApprovalService
// ---------------------------------------------------------------------------

/**
 * SuggestionApprovalService calls this.db?.beginTransaction() / commitTransaction() / rollbackTransaction().
 * The KG test env dbService exposes beginTransaction/commit/rollback.
 * We add commitTransaction and rollbackTransaction as aliases.
 */
function createApprovalDbService(env: KGTestEnvironment): any {
  return {
    ...env.dbService,
    commitTransaction: () => env.dbService.commit(),
    rollbackTransaction: () => env.dbService.rollback(),
  };
}

// ---------------------------------------------------------------------------
// Test constants — intentionally source-agnostic
// ---------------------------------------------------------------------------

/** Generic source context; tests are not coupled to any specific data source */
const TEST_SOURCE = 'integration_test';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Suggestion Approval — Relationships & Company Transitions (Real KG)', () => {
  let env: KGTestEnvironment;
  let approvalDbService: any;
  let repo: AISuggestionRepository;
  let approvalService: SuggestionApprovalService;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();

    // Add AI suggestion tables to the in-memory DB
    env.db.exec(AI_SUGGESTIONS_DDL);

    approvalDbService = createApprovalDbService(env);
    repo = new AISuggestionRepository(approvalDbService);
    (repo as any).clearCache();

    approvalService = new SuggestionApprovalService(approvalDbService, {
      entityService: env.entityService,
      relationshipService: env.relationshipService,
    });
  });

  afterEach(async () => {
    (repo as any).clearCache();
    await teardownKGTestEnvironment(env);
  });

  // -------------------------------------------------------------------------
  // 1. Nominal: Email + New Company
  // -------------------------------------------------------------------------

  describe('Nominal: Email + New Company', () => {
    it('should create Contact, Email, Company entities + has_email, works_at relations', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Alice',
          last_name: 'Johnson',
          email: 'alice@acme.com',
          company: {
            company_name: 'Acme Corp',
            domain: 'acme.com',
            confidence: 0.85,
          },
        },
        confidence: 0.9,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.entity).toBeDefined();
      expect(result.data!.emailEntity).toBeDefined();
      expect(result.data!.companyEntity).toBeDefined();

      // 3 entities: Contact, Email, Company
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(1);

      // 2 relations: has_email, works_at
      expect(getRelationCount(env.db, 'has_email')).toBe(1);
      expect(getRelationCount(env.db, 'works_at')).toBe(1);
    });

    it('should set correct Email entity properties', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Bob',
          last_name: 'Smith',
          email: 'bob@techco.com',
          company: {
            company_name: 'TechCo',
            domain: 'techco.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      const emailId = result.data!.emailEntity!.id;

      const emailRow = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(emailId) as any;
      const props = JSON.parse(emailRow.properties);

      expect(props.address).toBe('bob@techco.com');
      expect(props.type).toBe('work');
      expect(props.is_verified).toBe(false);
    });

    it('should set correct has_email relation properties', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Carol',
          last_name: 'Davis',
          email: 'carol@corp.com',
          company: {
            company_name: 'Corp Inc',
            domain: 'corp.com',
            confidence: 0.7,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      const contactId = result.data!.entity!.id;
      const emailId = result.data!.emailEntity!.id;

      const rel = env.db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'has_email'"
        )
        .get(contactId, emailId) as any;

      expect(rel).toBeDefined();
      const relProps = JSON.parse(rel.properties);
      expect(relProps.is_primary).toBe(true);
      expect(relProps.type).toBe('work');
      expect(rel.source).toBe('suggestion_approval');
    });

    it('should set correct Company entity properties', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Dan',
          last_name: 'Evans',
          email: 'dan@megacorp.io',
          company: {
            company_name: 'MegaCorp',
            domain: 'megacorp.io',
            confidence: 0.9,
          },
        },
        confidence: 0.88,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      const companyId = result.data!.companyEntity!.id;

      const companyRow = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(companyId) as any;
      const props = JSON.parse(companyRow.properties);

      expect(props.name).toBe('MegaCorp');
      expect(props.domain).toBe('megacorp.io');
    });

    it('should set correct works_at relation properties and confidence', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Eve',
          last_name: 'Franklin',
          email: 'eve@startup.io',
          company: {
            company_name: 'StartupIO',
            domain: 'startup.io',
            confidence: 0.85,
          },
        },
        confidence: 0.9,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      const contactId = result.data!.entity!.id;
      const companyId = result.data!.companyEntity!.id;

      const rel = env.db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'works_at'"
        )
        .get(contactId, companyId) as any;

      expect(rel).toBeDefined();
      const relProps = JSON.parse(rel.properties);
      expect(relProps.is_current).toBe(true);
      expect(relProps.source).toBe('suggestion_approval');
      expect(rel.confidence).toBeCloseTo(0.85, 2);
      expect(rel.source).toBe('suggestion_approval');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Nominal: Existing Company (matched_company_id)
  // -------------------------------------------------------------------------

  describe('Nominal: Existing Company (matched_company_id)', () => {
    it('should link to existing Company and not create a new one', async () => {
      // Pre-create a company via the real entity service
      const companyResult = await env.entityService.createEntity('Company', {
        name: 'ExistingCorp',
        domain: 'existingcorp.com',
      });
      expect(companyResult.success).toBe(true);
      const existingCompanyId = companyResult.data!.id;

      expect(getEntityCount(env.db, 'Company')).toBe(1);

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Grace',
          last_name: 'Hopper',
          email: 'grace@existingcorp.com',
          company: {
            company_name: 'ExistingCorp',
            domain: 'existingcorp.com',
            confidence: 0.95,
            matched_company_id: existingCompanyId,
          },
        },
        confidence: 0.9,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      // Company count stays 1 — no new company created
      expect(getEntityCount(env.db, 'Company')).toBe(1);

      // works_at should point to existing company
      const rel = env.db
        .prepare(
          "SELECT * FROM relations WHERE relation_type = 'works_at' AND is_current = 1"
        )
        .get() as any;

      expect(rel).toBeDefined();
      expect(rel.to_entity_id).toBe(existingCompanyId);
      expect(rel.from_entity_id).toBe(result.data!.entity!.id);
    });

    it('should propagate company confidence from payload to works_at relation', async () => {
      const companyResult = await env.entityService.createEntity('Company', {
        name: 'HighConfCo',
        domain: 'highconf.com',
      });
      const companyId = companyResult.data!.id;

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Henry',
          last_name: 'Adams',
          email: 'henry@highconf.com',
          company: {
            company_name: 'HighConfCo',
            confidence: 0.97,
            matched_company_id: companyId,
          },
        },
        confidence: 0.88,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      const rel = env.db
        .prepare("SELECT * FROM relations WHERE relation_type = 'works_at'")
        .get() as any;

      expect(rel.confidence).toBeCloseTo(0.97, 2);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Nominal: Partial Data
  // -------------------------------------------------------------------------

  describe('Nominal: Partial Data', () => {
    it('should create Contact + Email with no company when no company in payload', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Irene',
          last_name: 'Kim',
          email: 'irene@solo.com',
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(0);
      expect(getRelationCount(env.db, 'has_email')).toBe(1);
      expect(getRelationCount(env.db, 'works_at')).toBe(0);
    });

    it('should create Contact only when no email and no company', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Jack',
          last_name: 'Doe',
        },
        confidence: 0.5,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(0);
      expect(getEntityCount(env.db, 'Company')).toBe(0);
      expect(getRelationCount(env.db)).toBe(0);
    });

    it('should approve deferred suggestion with same outcome as pending', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Kate',
          last_name: 'Morgan',
          email: 'kate@deferred.com',
        },
        confidence: 0.65,
        sourceContext: TEST_SOURCE,
      });

      // Defer first
      const deferResult = await approvalService.deferSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(deferResult.success).toBe(true);

      // Approve the deferred suggestion
      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);
      expect(result.data!.entity).toBeDefined();

      expect(getEntityCount(env.db, 'Contact')).toBe(1);

      // Suggestion status should be 'approved'
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestion.id) as any;
      expect(row.status).toBe('approved');
    });
  });

  // -------------------------------------------------------------------------
  // 4. Company Transitions
  // -------------------------------------------------------------------------

  describe('Company Transitions', () => {
    it('should create two separate contacts when same person suggested at different companies', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Liam',
          last_name: 'Nash',
          email: 'liam@companyA.com',
          company: {
            company_name: 'Company A',
            domain: 'companyA.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Liam',
          last_name: 'Nash',
          email: 'liam@companyB.com',
          company: {
            company_name: 'Company B',
            domain: 'companyB.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const r1 = await approvalService.approveSuggestion(s1.id, 'test-user');
      const r2 = await approvalService.approveSuggestion(s2.id, 'test-user');

      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);

      // Two separate contacts (no auto-merge)
      expect(getEntityCount(env.db, 'Contact')).toBe(2);
      expect(getEntityCount(env.db, 'Company')).toBe(2);
      expect(getRelationCount(env.db, 'works_at')).toBe(2);
    });

    it('should link multiple contacts to same existing company via matched_company_id', async () => {
      // Pre-create shared company
      const companyResult = await env.entityService.createEntity('Company', {
        name: 'SharedCorp',
        domain: 'sharedcorp.com',
      });
      const sharedCompanyId = companyResult.data!.id;

      const names = [
        { first_name: 'Mia', last_name: 'Lee' },
        { first_name: 'Noah', last_name: 'Park' },
        { first_name: 'Olivia', last_name: 'Chen' },
      ];

      for (const name of names) {
        const s = await repo.create({
          suggestionType: 'contact',
          payload: {
            ...name,
            email: `${name.first_name.toLowerCase()}@sharedcorp.com`,
            company: {
              company_name: 'SharedCorp',
              confidence: 0.9,
              matched_company_id: sharedCompanyId,
            },
          },
          confidence: 0.88,
          sourceContext: TEST_SOURCE,
        });

        const result = await approvalService.approveSuggestion(
          s.id,
          'test-user'
        );
        expect(result.success).toBe(true);
      }

      // 1 Company entity (pre-created), 3 contacts
      expect(getEntityCount(env.db, 'Company')).toBe(1);
      expect(getEntityCount(env.db, 'Contact')).toBe(3);

      // 3 works_at relations all pointing to the same company
      const worksAtRelations = env.db
        .prepare(
          "SELECT * FROM relations WHERE relation_type = 'works_at' AND is_current = 1"
        )
        .all() as any[];

      expect(worksAtRelations.length).toBe(3);
      for (const rel of worksAtRelations) {
        expect(rel.to_entity_id).toBe(sharedCompanyId);
      }
    });
  });

  // -------------------------------------------------------------------------
  // 5. Corner Cases
  // -------------------------------------------------------------------------

  describe('Corner Cases', () => {
    it('should not create Company when company object has missing company_name', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Pat',
          last_name: 'Quinn',
          email: 'pat@nowhere.com',
          company: { domain: 'nowhere.com', confidence: 0.5 },
        },
        confidence: 0.75,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Company')).toBe(0);
      expect(getRelationCount(env.db, 'works_at')).toBe(0);
    });

    it('should extract company name from camelCase companyName field', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Ray',
          last_name: 'Scott',
          email: 'ray@camelco.com',
          company: {
            companyName: 'CamelCo',
            domain: 'camelco.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);
      expect(result.data!.companyEntity).toBeDefined();

      const companyRow = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.companyEntity!.id) as any;
      const props = JSON.parse(companyRow.properties);
      expect(props.name).toBe('CamelCo');
    });

    it('should extract company name from name field', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Sam',
          last_name: 'Taylor',
          email: 'sam@nameco.com',
          company: { name: 'NameCo', domain: 'nameco.com', confidence: 0.8 },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);
      expect(result.data!.companyEntity).toBeDefined();

      const companyRow = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.companyEntity!.id) as any;
      const props = JSON.parse(companyRow.properties);
      expect(props.name).toBe('NameCo');
    });

    it('should link to existing company via camelCase matchedCompanyId', async () => {
      const companyResult = await env.entityService.createEntity('Company', {
        name: 'CamelMatchCo',
        domain: 'camelmatch.com',
      });
      const companyId = companyResult.data!.id;

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Tina',
          last_name: 'Uma',
          email: 'tina@camelmatch.com',
          company: {
            companyName: 'CamelMatchCo',
            confidence: 0.9,
            matchedCompanyId: companyId,
          },
        },
        confidence: 0.88,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      // Should not create a new company
      expect(getEntityCount(env.db, 'Company')).toBe(1);

      const rel = env.db
        .prepare("SELECT * FROM relations WHERE relation_type = 'works_at'")
        .get() as any;
      expect(rel.to_entity_id).toBe(companyId);
    });

    it('should create Email from primary_email field', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Victor',
          last_name: 'Wang',
          primary_email: 'victor@primary.com',
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Email')).toBe(1);

      const emailEntities = env.db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(1);
      const props = JSON.parse(emailEntities[0].properties);
      expect(props.address).toBe('victor@primary.com');
    });

    it('should create Email from camelCase primaryEmail field', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Wendy',
          last_name: 'Xu',
          primaryEmail: 'wendy@camel.com',
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      expect(getEntityCount(env.db, 'Email')).toBe(1);

      const emailEntities = env.db
        .prepare("SELECT * FROM entities WHERE type = 'Email'")
        .all() as any[];
      expect(emailEntities.length).toBe(1);
      const props = JSON.parse(emailEntities[0].properties);
      expect(props.address).toBe('wendy@camel.com');
    });

    it('should create Contact only when no relationshipService is provided', async () => {
      const noRelApprovalService = new SuggestionApprovalService(
        approvalDbService,
        {
          entityService: env.entityService,
          // no relationshipService
        }
      );

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Yuri',
          last_name: 'Zhang',
          email: 'yuri@norel.com',
          company: {
            company_name: 'NoRelCo',
            domain: 'norel.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await noRelApprovalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      // Only 1 entity (Contact), no Email or Company
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(0);
      expect(getEntityCount(env.db, 'Company')).toBe(0);
      expect(getRelationCount(env.db)).toBe(0);
    });

    it('should rollback on entity creation failure and keep suggestion pending', async () => {
      // Create a service with a failing entityService
      const failingEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Simulated creation failure',
        }),
      };

      const failingService = new SuggestionApprovalService(approvalDbService, {
        entityService: failingEntityService as any,
        relationshipService: env.relationshipService,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Zach',
          last_name: 'Fail',
          email: 'zach@fail.com',
        },
        confidence: 0.7,
        sourceContext: TEST_SOURCE,
      });

      const result = await failingService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create entity');

      // Suggestion stays pending
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestion.id) as any;
      expect(row.status).toBe('pending');

      // No entities created (the real env entity service wasn't called)
      expect(getEntityCount(env.db, 'Contact')).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 6. Bulk Operations
  // -------------------------------------------------------------------------

  describe('Bulk Operations', () => {
    it('should bulk approve multiple valid suggestions', async () => {
      const suggestions = [];
      for (let i = 0; i < 3; i++) {
        const s = await repo.create({
          suggestionType: 'contact',
          payload: {
            first_name: `Bulk${i}`,
            last_name: `User${i}`,
            email: `bulk${i}@test.com`,
          },
          confidence: 0.8,
          sourceContext: TEST_SOURCE,
        });
        suggestions.push(s);
      }

      const result = await approvalService.bulkApprove(
        suggestions.map((s) => s.id),
        'batch-user'
      );

      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(3);
      expect(result.data!.failed).toBe(0);

      expect(getEntityCount(env.db, 'Contact')).toBe(3);

      // All should be approved
      const approvedCount = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE status = 'approved'"
        )
        .get() as any;
      expect(approvedCount.count).toBe(3);
    });

    it('should handle mix of valid and already-approved in bulk', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Mix', last_name: 'A', email: 'mixA@test.com' },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Mix', last_name: 'B', email: 'mixB@test.com' },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      // Approve s1 first
      await approvalService.approveSuggestion(s1.id, 'test-user');

      // Bulk approve both (s1 already approved, s2 pending)
      const result = await approvalService.bulkApprove(
        [s1.id, s2.id],
        'batch-user'
      );

      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(1);
      expect(result.data!.failed).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // 7. Dismissal + Blocklist Integration
  // -------------------------------------------------------------------------

  describe('Dismissal + Blocklist Integration', () => {
    it('should add dismissed email to blocklist', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Oscar',
          last_name: 'Palmer',
          email: 'oscar@spam.com',
        },
        confidence: 0.4,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.dismissSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      const isBlocked = await approvalService.isEmailBlocked('oscar@spam.com');
      expect(isBlocked).toBe(true);
    });

    it('should normalize blocklist email to lowercase', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Upper',
          last_name: 'Case',
          email: 'UPPER@CASE.COM',
        },
        confidence: 0.4,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(suggestion.id, 'test-user');

      expect(await approvalService.isEmailBlocked('upper@case.com')).toBe(true);
      expect(await approvalService.isEmailBlocked('UPPER@CASE.COM')).toBe(true);
    });

    it('should remove email from blocklist', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Removable',
          last_name: 'Entry',
          email: 'removable@test.com',
        },
        confidence: 0.3,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(suggestion.id, 'test-user');
      expect(await approvalService.isEmailBlocked('removable@test.com')).toBe(
        true
      );

      const removed =
        await approvalService.removeFromBlocklist('removable@test.com');
      expect(removed).toBe(true);
      expect(await approvalService.isEmailBlocked('removable@test.com')).toBe(
        false
      );
    });

    it('should not create blocklist entry when dismissed suggestion has no email', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'NoEmail',
          last_name: 'Person',
        },
        confidence: 0.3,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(suggestion.id, 'test-user');

      const blockedEmails = await approvalService.getBlockedEmails();
      expect(blockedEmails.length).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 8. Audit Trail Integrity
  // -------------------------------------------------------------------------

  describe('Audit Trail Integrity', () => {
    it('should record created → approved → entity_created audit trail', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Audit',
          last_name: 'Trail',
          email: 'audit@trail.com',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(suggestion.id, 'audit-user');

      const audits = await repo.getAuditHistory(suggestion.id);
      const actions = audits.map((a) => a.action);

      expect(actions).toContain('created');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');
      expect(audits.length).toBeGreaterThanOrEqual(3);

      // Verify order: created before approved before entity_created
      const createdIdx = actions.indexOf('created');
      const approvedIdx = actions.indexOf('approved');
      const entityCreatedIdx = actions.indexOf('entity_created');
      expect(createdIdx).toBeLessThan(approvedIdx);
      expect(approvedIdx).toBeLessThan(entityCreatedIdx);
    });

    it('should record created → deferred → approved → entity_created trail', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Deferred',
          last_name: 'Trail',
          email: 'deferred@trail.com',
        },
        confidence: 0.65,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.deferSuggestion(suggestion.id, 'defer-user');
      await approvalService.approveSuggestion(suggestion.id, 'approve-user');

      const audits = await repo.getAuditHistory(suggestion.id);
      const actions = audits.map((a) => a.action);

      expect(actions).toContain('created');
      expect(actions).toContain('deferred');
      expect(actions).toContain('approved');
      expect(actions).toContain('entity_created');
    });

    it('should record created → dismissed trail', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Dismiss',
          last_name: 'Trail',
          email: 'dismiss@trail.com',
        },
        confidence: 0.4,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(suggestion.id, 'dismiss-user');

      const audits = await repo.getAuditHistory(suggestion.id);
      const actions = audits.map((a) => a.action);

      expect(actions).toContain('created');
      expect(actions).toContain('dismissed');
      expect(actions).not.toContain('entity_created');
    });

    it('should link entity_created audit entityId to actual entity in DB', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Link',
          last_name: 'Audit',
          email: 'link@audit.com',
        },
        confidence: 0.9,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'link-user'
      );
      const createdEntityId = result.data!.entity!.id;

      const audits = await repo.getAuditHistory(suggestion.id);
      const entityCreatedAudit = audits.find(
        (a) => a.action === 'entity_created'
      );

      expect(entityCreatedAudit).toBeDefined();
      expect(entityCreatedAudit!.entityId).toBe(createdEntityId);

      // Cross-reference: entity actually exists in KG
      const entityRow = env.db
        .prepare('SELECT id FROM entities WHERE id = ?')
        .get(createdEntityId);
      expect(entityRow).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // 9. Suggestion Status Guards
  // -------------------------------------------------------------------------

  describe('Suggestion Status Guards', () => {
    it('should not approve an already-approved suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Guard',
          last_name: 'A',
          email: 'guard.a@test.com',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(suggestion.id, 'user-1');
      const second = await approvalService.approveSuggestion(
        suggestion.id,
        'user-2'
      );

      expect(second.success).toBe(false);
      expect(second.error).toContain('already processed');
    });

    it('should not approve a dismissed suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Guard',
          last_name: 'B',
          email: 'guard.b@test.com',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(suggestion.id, 'user-1');
      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'user-2'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('already processed');
    });

    it('should not approve a non-existent suggestion', async () => {
      const result = await approvalService.approveSuggestion(
        'non-existent-id',
        'user-1'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should not defer an already-approved suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Guard',
          last_name: 'C',
          email: 'guard.c@test.com',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(suggestion.id, 'user-1');
      const result = await approvalService.deferSuggestion(
        suggestion.id,
        'user-2'
      );

      expect(result.success).toBe(false);
    });

    it('should not dismiss an already-approved suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Guard',
          last_name: 'D',
          email: 'guard.d@test.com',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(suggestion.id, 'user-1');
      const result = await approvalService.dismissSuggestion(
        suggestion.id,
        'user-2'
      );

      expect(result.success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 10. Partial Relationship Failure Resilience
  // -------------------------------------------------------------------------

  describe('Partial Relationship Failure Resilience', () => {
    it('should succeed approval even when has_email relation creation throws', async () => {
      // Relationship service that fails on has_email but succeeds on works_at
      const failingRelService = {
        createRelation: vi.fn().mockImplementation(async (opts: any) => {
          if (opts.type === 'has_email') {
            throw new Error('Simulated has_email relation failure');
          }
          return env.relationshipService.createRelation(opts);
        }),
      };

      const partialService = new SuggestionApprovalService(approvalDbService, {
        entityService: env.entityService,
        relationshipService: failingRelService as any,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Partial',
          last_name: 'EmailFail',
          email: 'partial@emailfail.com',
          company: {
            company_name: 'PartialCo',
            domain: 'partial.com',
            confidence: 0.8,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await partialService.approveSuggestion(
        suggestion.id,
        'test-user'
      );

      // Approval succeeds despite email relation failure
      expect(result.success).toBe(true);
      expect(result.data!.entity).toBeDefined();

      // Contact entity still created
      expect(getEntityCount(env.db, 'Contact')).toBe(1);

      // Email entity may have been created but relation failed
      // (createEmailRelationship catches and logs warnings)
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestion.id) as any;
      expect(row.status).toBe('approved');
    });

    it('should succeed approval even when works_at relation creation throws', async () => {
      const failingRelService = {
        createRelation: vi.fn().mockImplementation(async (opts: any) => {
          if (opts.type === 'works_at') {
            throw new Error('Simulated works_at relation failure');
          }
          return env.relationshipService.createRelation(opts);
        }),
      };

      const partialService = new SuggestionApprovalService(approvalDbService, {
        entityService: env.entityService,
        relationshipService: failingRelService as any,
      });

      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Partial',
          last_name: 'CompanyFail',
          email: 'partial@companyfail.com',
          company: {
            company_name: 'FailCo',
            domain: 'failco.com',
            confidence: 0.9,
          },
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await partialService.approveSuggestion(
        suggestion.id,
        'test-user'
      );

      // Approval succeeds despite company relation failure
      expect(result.success).toBe(true);
      expect(result.data!.entity).toBeDefined();

      // Contact and Email entities created; has_email relation created
      expect(getEntityCount(env.db, 'Contact')).toBe(1);
      expect(getEntityCount(env.db, 'Email')).toBe(1);
      expect(getRelationCount(env.db, 'has_email')).toBe(1);

      // works_at relation NOT created due to failure
      expect(getRelationCount(env.db, 'works_at')).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 11. Confidence Fallback Behavior
  // -------------------------------------------------------------------------

  describe('Confidence Fallback Behavior', () => {
    it('should default works_at confidence to 0.5 when company.confidence is missing', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'NoConf',
          last_name: 'Test',
          email: 'noconf@test.com',
          company: { company_name: 'NoConfCo', domain: 'noconf.com' },
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      const rel = env.db
        .prepare("SELECT * FROM relations WHERE relation_type = 'works_at'")
        .get() as any;

      expect(rel).toBeDefined();
      expect(rel.confidence).toBeCloseTo(0.5, 2);
    });

    it('should preserve works_at confidence of 0 when company.confidence is explicitly 0', async () => {
      // With ?? (nullish coalescing), 0 is preserved as a valid confidence
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'ZeroConf',
          last_name: 'Test',
          email: 'zeroconf@test.com',
          company: {
            company_name: 'ZeroConfCo',
            domain: 'zeroconf.com',
            confidence: 0,
          },
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      const rel = env.db
        .prepare("SELECT * FROM relations WHERE relation_type = 'works_at'")
        .get() as any;

      expect(rel).toBeDefined();
      // (company.confidence as number) ?? 0.5 → 0 ?? 0.5 → 0
      expect(rel.confidence).toBeCloseTo(0, 2);
    });
  });

  // -------------------------------------------------------------------------
  // 12. Company Without Domain
  // -------------------------------------------------------------------------

  describe('Company Without Domain', () => {
    it('should create Company entity with name only when domain is missing', async () => {
      const suggestion = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'NoDomain',
          last_name: 'Test',
          email: 'nodomain@test.com',
          company: { company_name: 'NoDomainCo', confidence: 0.7 },
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);
      expect(result.data!.companyEntity).toBeDefined();

      const companyRow = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.companyEntity!.id) as any;
      const props = JSON.parse(companyRow.properties);

      expect(props.name).toBe('NoDomainCo');
      expect(props.domain).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
  // 13. Non-Contact Suggestion Types
  // -------------------------------------------------------------------------

  describe('Non-Contact Suggestion Types', () => {
    it('should NOT create email or company relations for company-type suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'company',
        payload: {
          name: 'DirectCompany',
          domain: 'directcompany.com',
          email: 'info@directcompany.com',
          company: { company_name: 'Nested', confidence: 0.8 },
        },
        confidence: 0.9,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      // Should create a Company entity (mapped from suggestion type)
      expect(getEntityCount(env.db, 'Company')).toBe(1);

      // Should NOT create Email entity or any relations (only contacts get those)
      expect(getEntityCount(env.db, 'Email')).toBe(0);
      expect(getRelationCount(env.db, 'has_email')).toBe(0);
      expect(getRelationCount(env.db, 'works_at')).toBe(0);
    });

    it('should NOT create email relations for email-type suggestion', async () => {
      const suggestion = await repo.create({
        suggestionType: 'email',
        payload: {
          address: 'standalone@test.com',
          type: 'work',
        },
        confidence: 0.85,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'test-user'
      );
      expect(result.success).toBe(true);

      // Creates an Email entity directly (mapped from suggestion type)
      expect(getEntityCount(env.db, 'Email')).toBe(1);

      // No relationships — email-type suggestions don't create has_email or works_at
      expect(getRelationCount(env.db)).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 14. Service-Level createSuggestion / createSuggestions
  // -------------------------------------------------------------------------

  describe('Service-Level Suggestion Creation', () => {
    it('should create suggestion via service-level createSuggestion', async () => {
      const result = await approvalService.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name: 'ServiceCreate', last_name: 'Test' },
        confidence: 0.7,
        sourceContext: TEST_SOURCE,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.suggestionType).toBe('contact');
      expect(result.data!.status).toBe('pending');
      expect(result.data!.payload).toEqual({
        first_name: 'ServiceCreate',
        last_name: 'Test',
      });
    });

    it('should create multiple suggestions via service-level createSuggestions', async () => {
      const result = await approvalService.createSuggestions([
        {
          suggestionType: 'contact',
          payload: { first_name: 'Batch', last_name: 'One' },
          confidence: 0.8,
          sourceContext: TEST_SOURCE,
        },
        {
          suggestionType: 'contact',
          payload: { first_name: 'Batch', last_name: 'Two' },
          confidence: 0.75,
          sourceContext: TEST_SOURCE,
        },
      ]);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data![0].payload).toEqual({
        first_name: 'Batch',
        last_name: 'One',
      });
      expect(result.data![1].payload).toEqual({
        first_name: 'Batch',
        last_name: 'Two',
      });
    });
  });

  // -------------------------------------------------------------------------
  // 15. Bulk Dismiss with Verification
  // -------------------------------------------------------------------------

  describe('Bulk Dismiss', () => {
    it('should bulk dismiss pending suggestions and verify DB state', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'BulkD',
          last_name: 'One',
          email: 'bd1@test.com',
        },
        confidence: 0.5,
        sourceContext: TEST_SOURCE,
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'BulkD',
          last_name: 'Two',
          email: 'bd2@test.com',
        },
        confidence: 0.5,
        sourceContext: TEST_SOURCE,
      });

      const result = await approvalService.bulkDismiss(
        [s1.id, s2.id],
        'bulk-user'
      );
      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(2);
      expect(result.data!.failed).toBe(0);

      // Verify DB state
      const dismissed = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE status = 'dismissed'"
        )
        .get() as any;
      expect(dismissed.count).toBe(2);

      // No entities should have been created
      expect(getEntityCount(env.db, 'Contact')).toBe(0);
    });

    it('should not bulk dismiss already-approved suggestions', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'BulkDA',
          last_name: 'Approved',
          email: 'bda@test.com',
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(s1.id, 'user-1');

      const result = await approvalService.bulkDismiss([s1.id], 'bulk-user');
      expect(result.success).toBe(true);
      expect(result.data!.succeeded).toBe(0);
      expect(result.data!.failed).toBe(1);

      // Status should remain approved
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(s1.id) as any;
      expect(row.status).toBe('approved');
    });
  });

  // -------------------------------------------------------------------------
  // 16. clearBySource (Data Source Disconnection)
  // -------------------------------------------------------------------------

  describe('clearBySource', () => {
    it('should delete only pending suggestions for the given source', async () => {
      // Create suggestions from two sources
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Source', last_name: 'A' },
        confidence: 0.8,
        sourceContext: 'source_a',
      });
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Source', last_name: 'B' },
        confidence: 0.8,
        sourceContext: 'source_b',
      });

      const deleted = await repo.clearBySource('source_a');
      expect(deleted).toBe(1);

      // source_b still exists
      const remaining = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE source_context = 'source_b'"
        )
        .get() as any;
      expect(remaining.count).toBe(1);

      // source_a gone
      const cleared = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE source_context = 'source_a'"
        )
        .get() as any;
      expect(cleared.count).toBe(0);
    });

    it('should preserve approved/dismissed suggestions when clearing a source', async () => {
      const pending = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Clear',
          last_name: 'Pending',
          email: 'pending@clear.com',
        },
        confidence: 0.8,
        sourceContext: 'to_clear',
      });
      const approved = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Clear',
          last_name: 'Approved',
          email: 'approved@clear.com',
        },
        confidence: 0.8,
        sourceContext: 'to_clear',
      });
      const dismissed = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Clear',
          last_name: 'Dismissed',
          email: 'dismissed@clear.com',
        },
        confidence: 0.8,
        sourceContext: 'to_clear',
      });

      await approvalService.approveSuggestion(approved.id, 'user-1');
      await approvalService.dismissSuggestion(dismissed.id, 'user-1');

      const deleted = await repo.clearBySource('to_clear');
      expect(deleted).toBe(1); // Only pending one deleted

      // Approved and dismissed still exist
      const remaining = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE source_context = 'to_clear'"
        )
        .get() as any;
      expect(remaining.count).toBe(2);
    });
  });

  // -------------------------------------------------------------------------
  // 17. Blocklist Deduplication
  // -------------------------------------------------------------------------

  describe('Blocklist Deduplication', () => {
    it('should not create duplicate blocklist entries for same email (INSERT OR IGNORE)', async () => {
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Dup',
          last_name: 'One',
          email: 'dup@blocklist.com',
        },
        confidence: 0.4,
        sourceContext: TEST_SOURCE,
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Dup',
          last_name: 'Two',
          email: 'dup@blocklist.com',
        },
        confidence: 0.4,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.dismissSuggestion(s1.id, 'test-user');
      await approvalService.dismissSuggestion(s2.id, 'test-user');

      // Only one blocklist entry despite two dismissals of same email
      const blocklistCount = env.db
        .prepare(
          'SELECT COUNT(*) as count FROM dismissed_email_blocklist WHERE email = ?'
        )
        .get('dup@blocklist.com') as any;

      expect(blocklistCount.count).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // 18. archiveStale (Time-Based Suggestion Expiry)
  // -------------------------------------------------------------------------

  describe('archiveStale', () => {
    it('should archive pending suggestions older than specified days', async () => {
      // Insert a suggestion with artificially old created_at
      const id = 'stale-suggestion-1';
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 40); // 40 days ago
      const oldIso = oldDate.toISOString();

      env.db
        .prepare(
          `
        INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
        VALUES (?, 'contact', '{"first_name":"Stale"}', 0.5, 'pending', ?, ?, ?)
      `
        )
        .run(id, TEST_SOURCE, oldIso, oldIso);

      // Also create a recent pending suggestion
      await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Recent' },
        confidence: 0.5,
        sourceContext: TEST_SOURCE,
      });

      const archived = await repo.archiveStale(30);
      expect(archived).toBe(1); // Only the old one

      // Verify state
      const staleRow = env.db
        .prepare(
          'SELECT status, archive_reason FROM ai_suggestions WHERE id = ?'
        )
        .get(id) as any;
      expect(staleRow.status).toBe('archived');
      expect(staleRow.archive_reason).toBe('auto_expired');

      // Recent suggestion untouched
      const pendingCount = env.db
        .prepare(
          "SELECT COUNT(*) as count FROM ai_suggestions WHERE status = 'pending'"
        )
        .get() as any;
      expect(pendingCount.count).toBe(1);
    });

    it('should not archive approved or dismissed suggestions', async () => {
      // Insert old approved and dismissed suggestions
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 60);
      const oldIso = oldDate.toISOString();

      env.db
        .prepare(
          `
        INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
        VALUES (?, 'contact', '{"first_name":"OldApproved"}', 0.8, 'approved', ?, ?, ?)
      `
        )
        .run('old-approved', TEST_SOURCE, oldIso, oldIso);

      env.db
        .prepare(
          `
        INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
        VALUES (?, 'contact', '{"first_name":"OldDismissed"}', 0.3, 'dismissed', ?, ?, ?)
      `
        )
        .run('old-dismissed', TEST_SOURCE, oldIso, oldIso);

      const archived = await repo.archiveStale(30);
      expect(archived).toBe(0);

      // Both still in their original status
      const approved = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get('old-approved') as any;
      expect(approved.status).toBe('approved');

      const dismissed = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get('old-dismissed') as any;
      expect(dismissed.status).toBe('dismissed');
    });

    it('should accept custom archive reason', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 15);
      const oldIso = oldDate.toISOString();

      env.db
        .prepare(
          `
        INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
        VALUES (?, 'contact', '{"first_name":"CustomReason"}', 0.5, 'pending', ?, ?, ?)
      `
        )
        .run('custom-reason', TEST_SOURCE, oldIso, oldIso);

      const archived = await repo.archiveStale(7, 'source_disconnected');
      expect(archived).toBe(1);

      const row = env.db
        .prepare('SELECT archive_reason FROM ai_suggestions WHERE id = ?')
        .get('custom-reason') as any;
      expect(row.archive_reason).toBe('source_disconnected');
    });
  });

  // -------------------------------------------------------------------------
  // 19. Suggestion Counts
  // -------------------------------------------------------------------------

  describe('Suggestion Counts', () => {
    it('should return accurate counts by status', async () => {
      // Create suggestions in various states
      const s1 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Count', last_name: 'Pending' },
        confidence: 0.5,
        sourceContext: TEST_SOURCE,
      });
      const s2 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Count',
          last_name: 'Approved',
          email: 'count@test.com',
        },
        confidence: 0.8,
        sourceContext: TEST_SOURCE,
      });
      const s3 = await repo.create({
        suggestionType: 'contact',
        payload: {
          first_name: 'Count',
          last_name: 'Dismissed',
          email: 'dismiss@test.com',
        },
        confidence: 0.3,
        sourceContext: TEST_SOURCE,
      });
      const s4 = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: 'Count', last_name: 'Deferred' },
        confidence: 0.6,
        sourceContext: TEST_SOURCE,
      });

      await approvalService.approveSuggestion(s2.id, 'user');
      await approvalService.dismissSuggestion(s3.id, 'user');
      await approvalService.deferSuggestion(s4.id, 'user');

      const countsResult = await approvalService.getSuggestionCounts();
      expect(countsResult.success).toBe(true);

      const counts = countsResult.data!;
      expect(counts.pending).toBe(1);
      expect(counts.approved).toBe(1);
      expect(counts.dismissed).toBe(1);
      expect(counts.deferred).toBe(1);
      expect(counts.total).toBe(4);
    });
  });

  // -------------------------------------------------------------------------
  // Story 56.3 — employment_conflict approval routing
  // -------------------------------------------------------------------------
  describe('Story 56.3: employment_conflict approval routing', () => {
    const conflictPayload = {
      kind: 'employment_conflict',
      contact_id: 'jane',
      extracted_company_id: 'co-globex',
      extracted_company_name: 'Globex',
      period_start: '2021',
      period_end: '2021',
    };

    it('approving calls the employmentConflictApplier and marks the suggestion approved', async () => {
      const applier = vi.fn().mockResolvedValue({ success: true });
      const svc = new SuggestionApprovalService(approvalDbService, {
        entityService: env.entityService,
        relationshipService: env.relationshipService,
        employmentConflictApplier: applier,
      });
      const suggestion = await repo.create({
        suggestionType: 'relationship',
        payload: conflictPayload,
        confidence: 0.8,
        sourceContext: 'career_history_backfill',
      });

      const result = await svc.approveSuggestion(suggestion.id, 'user-1');

      expect(result.success).toBe(true);
      expect(applier).toHaveBeenCalledTimes(1);
      expect(applier.mock.calls[0][0]).toMatchObject({
        kind: 'employment_conflict',
        contact_id: 'jane',
        extracted_company_id: 'co-globex',
      });
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestion.id) as { status: string };
      expect(row.status).toBe('approved');
    });

    it('approving without an applier leaves the suggestion pending (data-safe)', async () => {
      // approvalService (beforeEach) is wired WITHOUT an employmentConflictApplier.
      const suggestion = await repo.create({
        suggestionType: 'relationship',
        payload: conflictPayload,
        confidence: 0.8,
      });

      const result = await approvalService.approveSuggestion(
        suggestion.id,
        'user-1'
      );

      expect(result.success).toBe(false);
      const row = env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(suggestion.id) as { status: string };
      expect(row.status).toBe('pending');
    });

    it('review D2/D3/AC3: the REAL applier writes a full-ISO padded works_at + provenance observation and is idempotent', async () => {
      // Real Contact + Company so the canonical writer + relation validator run.
      const contactRes = await env.entityService.createEntity('Contact', {
        first_name: 'Ada',
        name: 'Ada Lovelace',
      });
      const companyRes = await env.entityService.createEntity('Company', {
        name: 'Globex',
      });
      const contactId = contactRes.data!.id;
      const companyId = companyRes.data!.id;

      const realPayload = {
        kind: 'employment_conflict',
        entity_id: contactId,
        contact_id: contactId,
        extracted_company_id: companyId,
        extracted_company_name: 'Globex',
        extracted_title: 'Engineer',
        // Year-only, exactly the case the raw createRelation path could not
        // persist (the validator rejects "2019").
        period_start: '2019',
        period_end: '2019',
        source: 'linkedin_enrichment',
        confidence: 0.8,
      };

      const companyRelationManager = new CompanyRelationManager({
        entityService: env.entityService,
        relationshipService: env.relationshipService,
        searchService: env.searchService,
      });
      const observationRepo = new ObservationRepository(
        createDatabaseWrapper(env.db)
      );
      const applier = (payload: Record<string, unknown>) =>
        applyEmploymentConflict(payload, {
          companyRelationManager,
          relationService: env.relationshipService,
          observationRepo,
        });

      const svc = new SuggestionApprovalService(approvalDbService, {
        entityService: env.entityService,
        relationshipService: env.relationshipService,
        employmentConflictApplier: applier,
      });
      const suggestion = await repo.create({
        suggestionType: 'relationship',
        payload: realPayload,
        confidence: 0.8,
        sourceContext: 'career_history_backfill',
      });

      const result = await svc.approveSuggestion(suggestion.id, 'user-1');
      expect(result.success).toBe(true);

      // Exactly one ended works_at, stored with full-ISO boundary-padded dates.
      const rels = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'works_at',
      });
      expect(rels.data).toHaveLength(1);
      const props = (rels.data![0] as { properties: Record<string, unknown> })
        .properties;
      expect(props.start_date).toBe('2019-01-01');
      expect(props.end_date).toBe('2019-12-31');
      expect(props.is_current).toBe(false);

      // AC3: a provenance observation was written on the contact.
      const obs = env.db
        .prepare(
          "SELECT COUNT(*) AS n FROM observations WHERE entity_id = ? AND observation_type = 'career_history_backfilled'"
        )
        .get(contactId) as { n: number };
      expect(obs.n).toBe(1);

      // Idempotency: re-applying the same confirmed conflict neither duplicates
      // the relation nor re-writes provenance (company + overlapping period).
      const again = await applier(realPayload);
      expect(again.success).toBe(true);
      const relsAfter = await env.relationshipService.queryRelations({
        from_entity_id: contactId,
        relation_type: 'works_at',
      });
      expect(relsAfter.data).toHaveLength(1);
      const obsAfter = env.db
        .prepare(
          "SELECT COUNT(*) AS n FROM observations WHERE entity_id = ? AND observation_type = 'career_history_backfilled'"
        )
        .get(contactId) as { n: number };
      expect(obsAfter.n).toBe(1);
    });
  });
});
