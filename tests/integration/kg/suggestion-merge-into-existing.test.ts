// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — on a real SQLite KG:
 * - "Merge into existing": the ticked proposed fields land on the flagged
 *   contact (email added as an extra, name / company through the shared diff
 *   engine with provenance), the suggestion is approved, no contact is
 *   created, the audit names the changed rows, the contact is announced.
 *   Every refusal writes nothing and leaves the proposal pending.
 * - Approval looks an inferred company up (domain, then name) before it
 *   creates one.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getEntityCount,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
import { ObservationRepository } from '../../../src/repositories/ObservationRepository';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import { createProposalMergeApplier } from '../../../src/electron/services/proposalMergeApply';
import { createRecordingGraphChangePort } from '../../../src/services/kg/graphChange';
import { DISMISSED_EMAIL_BLOCKLIST_DDL } from '../../helpers/blocklist-schema';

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
    before_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
  );
  ${DISMISSED_EMAIL_BLOCKLIST_DDL}
`;

/**
 * The harness wrapper cannot nest a transaction; production
 * (`MainDatabaseService`) nests through savepoints. Same here.
 */
function nestingDbService(env: KGTestEnvironment): any {
  let depth = 0;
  const begin = () => {
    env.db.exec(depth === 0 ? 'BEGIN' : `SAVEPOINT sp_${depth}`);
    depth++;
  };
  const commit = () => {
    depth--;
    env.db.exec(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT sp_${depth}`);
  };
  const rollback = () => {
    depth--;
    if (depth === 0) env.db.exec('ROLLBACK');
    else
      env.db.exec(
        `ROLLBACK TO SAVEPOINT sp_${depth}; RELEASE SAVEPOINT sp_${depth}`
      );
  };
  return {
    ...env.dbService,
    beginTransaction: begin,
    commit,
    rollback,
    commitTransaction: commit,
    rollbackTransaction: rollback,
  };
}

describe('Story 77.2 — merge a flagged proposal into its existing contact', () => {
  let env: KGTestEnvironment;
  let repo: AISuggestionRepository;
  let service: SuggestionApprovalService;
  let port: ReturnType<typeof createRecordingGraphChangePort>;
  let johnId: string;
  let ownerId: string;

  async function createContact(
    first: string,
    last: string,
    email: string
  ): Promise<string> {
    const contact = await env.entityService.createEntity('Contact', {
      first_name: first,
      last_name: last,
    });
    const emailEntity = await env.entityService.createEntity('Email', {
      address: email,
      type: 'work',
    });
    await env.relationshipService.createRelation({
      from: contact.data!.id,
      to: emailEntity.data!.id,
      type: 'has_email',
      properties: { is_primary: true },
    });
    return contact.data!.id;
  }

  async function propose(payload: Record<string, unknown>): Promise<string> {
    const s = await repo.create({
      suggestionType: 'contact',
      payload,
      confidence: 0.5,
      sourceContext: 'agent:claude-code',
    });
    return s.id;
  }

  const flagged = (extra: Record<string, unknown> = {}) => ({
    email: 'jon@new.example',
    name: 'Jon Smith',
    first_name: 'Jon',
    last_name: 'Smith',
    possible_duplicate_of: johnId,
    company: { company_name: 'Acme', domain: 'acme.ch', confidence: 0.7 },
    ...extra,
  });

  const status = (id: string) =>
    (
      env.db
        .prepare('SELECT status FROM ai_suggestions WHERE id = ?')
        .get(id) as { status: string }
    ).status;

  const emailsOf = (contactId: string) =>
    (
      env.db
        .prepare(
          `SELECT json_extract(e.properties,'$.address') AS address,
                  json_extract(r.properties,'$.is_primary') AS is_primary
           FROM relations r JOIN entities e ON e.id = r.to_entity_id
           WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'
             AND r.is_current = 1`
        )
        .all(contactId) as Array<{ address: string; is_primary: number }>
    ).map((r) => ({ address: r.address, is_primary: !!r.is_primary }));

  const propsOf = (id: string) =>
    JSON.parse(
      (
        env.db
          .prepare('SELECT properties FROM entities WHERE id = ?')
          .get(id) as { properties: string }
      ).properties
    );

  const currentCompanyOf = (contactId: string) =>
    (
      env.db
        .prepare(
          `SELECT json_extract(c.properties,'$.name') AS name
           FROM relations r JOIN entities c ON c.id = r.to_entity_id
           WHERE r.from_entity_id = ? AND r.relation_type = 'works_at'
             AND r.is_current = 1`
        )
        .get(contactId) as { name: string } | undefined
    )?.name ?? null;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    env.db.exec(AI_SUGGESTIONS_DDL);
    const dbService = nestingDbService(env);
    port = createRecordingGraphChangePort();
    repo = new AISuggestionRepository(dbService);
    (repo as any).clearCache();
    service = new SuggestionApprovalService(dbService, {
      entityService: env.entityService,
      relationshipService: env.relationshipService,
      graphChangePort: port,
      companySearch: env.searchService as any,
      proposalMergeApplier: createProposalMergeApplier({
        entityService: env.entityService as any,
        relationService: env.relationshipService as any,
        observationRepository: new ObservationRepository(dbService),
        transactionManager: new TransactionManager(dbService),
        searchService: env.searchService as any,
      }),
    });
    johnId = await createContact('John', 'Smith', 'john@old.example');
    ownerId = await createContact('Other', 'Person', 'taken@acme.ch');
  });

  afterEach(async () => {
    (repo as any).clearCache();
    await teardownKGTestEnvironment(env);
  });

  it('email only: adds the email to the existing contact, approves, creates no contact', async () => {
    const id = await propose(flagged());
    const contactsBefore = getEntityCount(env.db, 'Contact');

    const result = await service.mergeIntoExisting(
      { suggestion_id: id, target_entity_id: johnId, fields: { email: true } },
      'user-1'
    );

    expect(result.success).toBe(true);
    expect(status(id)).toBe('approved');
    expect(getEntityCount(env.db, 'Contact')).toBe(contactsBefore);
    expect(emailsOf(johnId)).toEqual(
      expect.arrayContaining([
        { address: 'john@old.example', is_primary: true },
        { address: 'jon@new.example', is_primary: false },
      ])
    );
    expect(propsOf(johnId).first_name).toBe('John');
    expect(currentCompanyOf(johnId)).toBeNull();
    expect(
      port.changes.some(
        (c: any) => c.entity_type === 'Contact' && c.entity_ids.includes(johnId)
      )
    ).toBe(true);
    const audit = env.db
      .prepare('SELECT action FROM ai_suggestion_audit WHERE suggestion_id = ?')
      .all(id) as Array<{ action: string }>;
    expect(audit.map((a) => a.action)).toContain('entity_created');
  });

  it('name + company: updates the name and creates the first works_at, with provenance', async () => {
    const id = await propose(flagged());

    const result = await service.mergeIntoExisting(
      {
        suggestion_id: id,
        target_entity_id: johnId,
        fields: { name: true, company: true },
      },
      'user-1'
    );

    expect(result.success).toBe(true);
    expect(propsOf(johnId)).toMatchObject({
      first_name: 'Jon',
      last_name: 'Smith',
    });
    expect(currentCompanyOf(johnId)).toBe('Acme');
    const provenance = env.db
      .prepare(
        `SELECT COUNT(*) AS n FROM observations
         WHERE entity_id = ? AND data LIKE '%agent_proposal_merge_%'`
      )
      .get(johnId) as { n: number };
    expect(provenance.n).toBeGreaterThan(0);
    const updated = env.db
      .prepare(
        `SELECT before_json FROM ai_suggestion_audit
         WHERE suggestion_id = ? AND action = 'entity_updated' AND entity_id = ?`
      )
      .get(id, johnId) as { before_json: string } | undefined;
    expect(JSON.parse(updated!.before_json).row.properties).toContain('John');
  });

  it.each([
    ['nothing ticked', () => ({}), 'NO_FIELDS'],
    [
      'email owned by another contact',
      () => ({ email: true }),
      'EMAIL_OWNED_BY_OTHER',
    ],
  ])(
    'refused (%s): nothing changes, proposal stays pending',
    async (_l, fields, code) => {
      const id = await propose(flagged({ email: 'taken@acme.ch' }));
      const relationsBefore = env.db
        .prepare('SELECT COUNT(*) AS n FROM relations')
        .get() as { n: number };

      const result = await service.mergeIntoExisting(
        { suggestion_id: id, target_entity_id: johnId, fields: fields() },
        'user-1'
      );

      expect(result).toMatchObject({ success: false, code });
      expect(status(id)).toBe('pending');
      expect(
        env.db.prepare('SELECT COUNT(*) AS n FROM relations').get()
      ).toEqual(relationsBefore);
      expect(emailsOf(ownerId)).toHaveLength(1);
    }
  );

  it('refused when the target is not the flagged contact', async () => {
    const id = await propose(flagged());
    const result = await service.mergeIntoExisting(
      { suggestion_id: id, target_entity_id: ownerId, fields: { email: true } },
      'user-1'
    );
    expect(result).toMatchObject({
      success: false,
      code: 'NOT_FLAGGED_TARGET',
    });
    expect(status(id)).toBe('pending');
  });

  it('refused when the flagged contact was deleted', async () => {
    const id = await propose(flagged());
    await env.entityService.deleteEntity(johnId);
    const result = await service.mergeIntoExisting(
      { suggestion_id: id, target_entity_id: johnId, fields: { email: true } },
      'user-1'
    );
    expect(result).toMatchObject({ success: false, code: 'TARGET_NOT_FOUND' });
    expect(status(id)).toBe('pending');
  });

  it('refused when the suggestion is no longer pending', async () => {
    const id = await propose(flagged());
    await service.dismissSuggestion(id, 'user-1');
    const result = await service.mergeIntoExisting(
      { suggestion_id: id, target_entity_id: johnId, fields: { email: true } },
      'user-1'
    );
    expect(result).toMatchObject({
      success: false,
      code: 'NOT_PENDING_CONTACT',
    });
  });

  it('keep as new: approving a flagged proposal creates a new contact without the flag', async () => {
    const id = await propose(flagged());
    const result = await service.approveSuggestion(id, 'user-1');
    expect(result.success).toBe(true);
    const created = propsOf(result.data!.entity!.id);
    expect(created.possible_duplicate_of).toBeUndefined();
    expect(result.data!.entity!.id).not.toBe(johnId);
  });

  it('company: matches an existing company by domain instead of creating a second one', async () => {
    const acme = await env.entityService.createEntity('Company', {
      name: 'Acme Corporation',
      domain: 'acme.ch',
    });
    const companiesBefore = getEntityCount(env.db, 'Company');
    const id = await propose(flagged());

    const result = await service.mergeIntoExisting(
      {
        suggestion_id: id,
        target_entity_id: johnId,
        fields: { company: true },
      },
      'user-1'
    );

    expect(result.success).toBe(true);
    expect(getEntityCount(env.db, 'Company')).toBe(companiesBefore);
    const worksAt = env.db
      .prepare(
        `SELECT to_entity_id FROM relations
         WHERE from_entity_id = ? AND relation_type = 'works_at' AND is_current = 1`
      )
      .all(johnId) as Array<{ to_entity_id: string }>;
    expect(worksAt.map((r) => r.to_entity_id)).toEqual([acme.data!.id]);
  });

  it('company: a created company carries the domain and is not stamped linkedin_diff', async () => {
    const id = await propose(flagged());
    await service.mergeIntoExisting(
      {
        suggestion_id: id,
        target_entity_id: johnId,
        fields: { company: true },
      },
      'user-1'
    );
    const row = env.db
      .prepare(
        `SELECT source, properties FROM entities
         WHERE type = 'Company' AND json_extract(properties,'$.name') = 'Acme'`
      )
      .get() as { source: string; properties: string };
    expect(row.source).not.toBe('linkedin_diff');
    expect(JSON.parse(row.properties).domain).toBe('acme.ch');
  });

  it('company onto a contact with a current employer: the prior works_at ends, the new one is current', async () => {
    const globex = await env.entityService.createEntity('Company', {
      name: 'Globex',
    });
    await env.relationshipService.createRelation({
      from: johnId,
      to: globex.data!.id,
      type: 'works_at',
      properties: { is_current: true },
    });
    const id = await propose(flagged());

    const result = await service.mergeIntoExisting(
      {
        suggestion_id: id,
        target_entity_id: johnId,
        fields: { company: true },
      },
      'user-1'
    );

    expect(result.success).toBe(true);
    expect(currentCompanyOf(johnId)).toBe('Acme');
    const prior = env.db
      .prepare(
        `SELECT is_current, valid_to FROM relations
         WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'works_at'`
      )
      .get(johnId, globex.data!.id) as { is_current: number; valid_to: string };
    expect(prior.is_current === 0 || prior.valid_to !== null).toBe(true);
  });

  it('a merge failing after the email is linked rolls everything back', async () => {
    const id = await propose(flagged());
    const emailsBefore = getEntityCount(env.db, 'Email');
    const update = vi
      .spyOn(env.entityService as any, 'updateEntity')
      .mockResolvedValue({ success: false, error: 'forced failure' });

    const result = await service.mergeIntoExisting(
      {
        suggestion_id: id,
        target_entity_id: johnId,
        fields: { email: true, name: true },
      },
      'user-1'
    );
    update.mockRestore();

    expect(result.success).toBe(false);
    expect(status(id)).toBe('pending');
    expect(getEntityCount(env.db, 'Email')).toBe(emailsBefore);
    expect(emailsOf(johnId)).toEqual([
      { address: 'john@old.example', is_primary: true },
    ]);
  });

  it('a deferred flagged proposal can be merged', async () => {
    const id = await propose(flagged());
    await service.deferSuggestion(id, 'user-1');
    const result = await service.mergeIntoExisting(
      { suggestion_id: id, target_entity_id: johnId, fields: { email: true } },
      'user-1'
    );
    expect(result.success).toBe(true);
    expect(status(id)).toBe('approved');
  });

  describe('company on approval', () => {
    it('links an existing company matched by domain instead of creating one', async () => {
      const acme = await env.entityService.createEntity('Company', {
        name: 'Acme Corporation',
        domain: 'acme.ch',
      });
      const companiesBefore = getEntityCount(env.db, 'Company');
      const id = await propose({
        email: 'jane@acme.ch',
        first_name: 'Jane',
        last_name: 'Doe',
        company: { company_name: 'Acme', domain: 'acme.ch', confidence: 0.7 },
      });

      const result = await service.approveSuggestion(id, 'user-1');

      expect(result.success).toBe(true);
      expect(getEntityCount(env.db, 'Company')).toBe(companiesBefore);
      expect(result.data!.relation!.to_entity_id).toBe(acme.data!.id);
    });

    it('links an existing company matched by name (hint, no domain)', async () => {
      const acme = await env.entityService.createEntity('Company', {
        name: 'Acme',
      });
      const id = await propose({
        email: 'jane@gmail.com',
        first_name: 'Jane',
        company: { company_name: 'Acme', domain: '', confidence: 0.5 },
      });
      const result = await service.approveSuggestion(id, 'user-1');
      expect(result.data!.relation!.to_entity_id).toBe(acme.data!.id);
      expect(result.data!.companyEntity).toBeUndefined();
    });

    it('creates the company when none matches', async () => {
      const companiesBefore = getEntityCount(env.db, 'Company');
      const id = await propose({
        email: 'jane@initech.example',
        first_name: 'Jane',
        company: {
          company_name: 'Initech',
          domain: 'initech.example',
          confidence: 0.7,
        },
      });
      const result = await service.approveSuggestion(id, 'user-1');
      expect(getEntityCount(env.db, 'Company')).toBe(companiesBefore + 1);
      expect(result.data!.companyEntity).toBeDefined();
    });
  });
});
