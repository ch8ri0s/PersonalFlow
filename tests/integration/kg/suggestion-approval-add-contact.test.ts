// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — approving an `add-contact` proposal through
 * SuggestionWorkflowService on real SQLite creates the contact with every
 * field the assistant sent, in one transaction:
 *
 *  - every email (the first primary) and phone, as entities and relations;
 *  - the company (looked up, else created) with `works_at`;
 *  - the tags, normalised into Tag entities and `tagged_with` relations;
 *  - the note with how-we-met, through the contact workflow's `addNote`.
 *
 * Provenance, the duplicate flag and the note text never reach entity
 * properties; a failing step rolls the whole approval back.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import { TagNormalizationService } from '../../../src/services/kg/workflows/TagNormalizationService';
import { KgContactEmailResolver } from '../../../src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import type { SuggestionApprovalDependencies } from '../../../src/services/kg/workflows/suggestionApproval/SuggestionApproval.types';
import { up as baseSuggestionsUp } from '../../../src/database/migrations/20260210000000-add-ai-suggestions-tables';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { up as widenAgentKindsUp } from '../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

const AGENT = 'agent:claude-desktop';

/** What add-contact queues (Story 77.4), provenance included. */
const PAYLOAD = {
  name: 'Marie Dupont',
  first_name: 'Marie',
  last_name: 'Dupont',
  email: 'marie@example.com',
  emails: ['marie@example.com', 'marie@home.org'],
  phones: ['+41 79 123 45 67'],
  company: {
    company_name: 'Example AG',
    domain: 'example.com',
    confidence: 0.5,
  },
  job_title: 'CTO',
  tags: ['Investor', 'zurich'],
  linkedin_url: 'https://linkedin.com/in/marie',
  note: 'Talked about the board seat.',
  how_we_met: 'Swiss fintech meetup',
  possible_duplicate_of: '22222222-2222-4222-8222-222222222222',
  provenance: {
    host_id: 'claude-desktop',
    session_id: 'sess-1',
    tool: 'add-contact',
    origin: 'user_request',
    at: '2026-11-28T10:00:00.000Z',
  },
};

/**
 * The production database service nests a transaction as a SAVEPOINT
 * (`MainDatabaseService`); the harness wrapper does not. `addNote` opens its
 * own transaction inside the approval's, so give the wrapper the same
 * nesting.
 */
function nestTransactions(env: KGTestEnvironment): void {
  const db = env.db;
  let depth = 0;
  env.dbService.beginTransaction = () => {
    db.prepare(depth === 0 ? 'BEGIN' : `SAVEPOINT sp_${depth}`).run();
    depth++;
  };
  env.dbService.commit = () => {
    depth--;
    db.prepare(depth === 0 ? 'COMMIT' : `RELEASE SAVEPOINT sp_${depth}`).run();
  };
  env.dbService.rollback = () => {
    depth--;
    if (depth === 0) {
      db.prepare('ROLLBACK').run();
      return;
    }
    db.prepare(`ROLLBACK TO SAVEPOINT sp_${depth}`).run();
    db.prepare(`RELEASE SAVEPOINT sp_${depth}`).run();
  };
  env.dbService.commitTransaction = env.dbService.commit;
  env.dbService.rollbackTransaction = env.dbService.rollback;
}

interface RelationRow {
  relation_type: string;
  to_entity_id: string;
  properties: string;
}

describe('approving an add-contact proposal (Story 77.4)', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    env = await setupKGTestEnvironment();
    const raw = env.db as unknown as BetterSqlite3Ciphers.Database;
    await baseSuggestionsUp(raw);
    widenJobChangeUp(raw);
    widenAgentKindsUp(raw);
    nestTransactions(env);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  function service(
    extra: Partial<SuggestionApprovalDependencies> = {}
  ): SuggestionApprovalService {
    return new SuggestionApprovalService(env.dbService, {
      entityService: env.entityService as never,
      relationshipService: env.relationshipService as never,
      tagNormalizer: new TagNormalizationService(
        env.dbService,
        env.entityService as never,
        env.relationshipService as never
      ),
      noteWriter: env.contactWorkflowService as never,
      emailOwnership: {
        resolveContactIdByEmail: (address: string) =>
          new KgContactEmailResolver(
            env.searchService as never,
            env.relationshipService as never
          ).resolveContactIdByEmail(address),
        findByEmail: (address: string) =>
          env.searchService.findByEmail(address) as never,
      },
      ...extra,
    });
  }

  function insertProposal(id: string, payload: Record<string, unknown>) {
    env.db
      .prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
         VALUES (?, 'contact', ?, 0.5, ?)`
      )
      .run(id, JSON.stringify(payload), AGENT);
  }

  function relationsFrom(id: string): RelationRow[] {
    return env.db
      .prepare(
        `SELECT relation_type, to_entity_id, properties FROM relations
         WHERE from_entity_id = ? AND is_current = 1 ORDER BY rowid`
      )
      .all(id) as RelationRow[];
  }

  function entity(id: string): { type: string; properties: any } {
    const row = env.db
      .prepare(`SELECT type, properties FROM entities WHERE id = ?`)
      .get(id) as { type: string; properties: string };
    return { type: row.type, properties: JSON.parse(row.properties) };
  }

  function count(sql: string): number {
    return (env.db.prepare(sql).get() as { n: number }).n;
  }

  function status(id: string): string {
    return (
      env.db
        .prepare(`SELECT status FROM ai_suggestions WHERE id = ?`)
        .get(id) as { status: string }
    ).status;
  }

  it('creates the contact with every email, phone, company, tag and the note', async () => {
    insertProposal('s-add', PAYLOAD);

    const result = await service().approveSuggestion('s-add', 'user-1');

    expect(result.error).toBeUndefined();
    const contactId = result.data!.entity!.id;
    const contact = entity(contactId);
    expect(contact.properties).toMatchObject({
      first_name: 'Marie',
      last_name: 'Dupont',
      job_title: 'CTO',
      title: 'CTO',
      linkedin_url: 'https://linkedin.com/in/marie',
      emails: [
        { address: 'marie@example.com', type: 'other', is_primary: true },
        { address: 'marie@home.org', type: 'other', is_primary: false },
      ],
      phones: [{ number: '+41 79 123 45 67', type: 'other', is_primary: true }],
    });
    // Agent-only keys never reach entity properties.
    for (const key of [
      'provenance',
      'possible_duplicate_of',
      'agent_confidence',
      'note',
      'how_we_met',
      'company',
    ]) {
      expect(contact.properties, key).not.toHaveProperty(key);
    }

    const relations = relationsFrom(contactId);
    const byType = (type: string) =>
      relations.filter((r) => r.relation_type === type);

    const emails = byType('has_email').map((r) => ({
      address: entity(r.to_entity_id).properties.address,
      primary: JSON.parse(r.properties).is_primary,
    }));
    expect(emails).toEqual([
      { address: 'marie@example.com', primary: true },
      { address: 'marie@home.org', primary: false },
    ]);

    const phones = byType('has_phone').map(
      (r) => entity(r.to_entity_id).properties
    );
    expect(phones).toHaveLength(1);
    expect(phones[0].number).toBe('+41791234567');
    expect(phones[0].original_number).toBe('+41 79 123 45 67');

    const [worksAt] = byType('works_at');
    expect(entity(worksAt.to_entity_id).properties.name).toBe('Example AG');

    const tagNames = byType('tagged_with')
      .map((r) => entity(r.to_entity_id).properties.name)
      .sort();
    expect(tagNames.map((n: string) => n.toLowerCase())).toEqual([
      'investor',
      'zurich',
    ]);

    const [hasNote] = byType('has_note');
    const note = entity(hasNote.to_entity_id);
    expect(note.type).toBe('Note');
    expect(note.properties.title).toBe('Initial Notes');
    expect(note.properties.content).toContain('## How we met');
    expect(note.properties.content).toContain('Swiss fintech meetup');
    expect(note.properties.content).toContain('Talked about the board seat.');

    // The agent wrote the rows; the user reviewed.
    const createdBy = env.db
      .prepare(`SELECT created_by FROM entities WHERE id = ?`)
      .get(contactId) as { created_by: string };
    expect(createdBy.created_by).toBe(AGENT);
    expect(status('s-add')).toBe('approved');
  });

  it('links an existing company instead of creating a second one (77.2 lookup)', async () => {
    const company = await env.entityService.createEntity({
      type: 'Company',
      name: 'Example AG',
      data: { name: 'Example AG', domain: 'example.com' },
    } as never);
    insertProposal('s-co', PAYLOAD);

    const result = await service({
      companySearch: env.searchService as never,
    }).approveSuggestion('s-co', 'user-1');

    expect(result.error).toBeUndefined();
    const worksAt = relationsFrom(result.data!.entity!.id).find(
      (r) => r.relation_type === 'works_at'
    );
    expect(worksAt?.to_entity_id).toBe(company.data!.id);
    expect(
      count(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Company'`)
    ).toBe(1);
  });

  it('rolls everything back when a step fails: no contact, still pending', async () => {
    insertProposal('s-fail', PAYLOAD);
    const contactsBefore = count(
      `SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`
    );

    const result = await service({
      noteWriter: {
        addNote: vi.fn(async () => ({ success: false, error: 'disk full' })),
      },
    }).approveSuggestion('s-fail', 'user-1');

    expect(result.success).toBe(false);
    expect(status('s-fail')).toBe('pending');
    expect(
      count(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
    ).toBe(contactsBefore);
    expect(
      count(
        `SELECT COUNT(*) AS n FROM entities WHERE type IN ('Email', 'Phone', 'Tag')`
      )
    ).toBe(0);
  });

  it('refuses, writing nothing, when tags cannot be normalised (no normaliser wired)', async () => {
    insertProposal('s-tags', {
      ...PAYLOAD,
      note: undefined,
      how_we_met: undefined,
    });

    const result = await service({
      tagNormalizer: undefined,
    }).approveSuggestion('s-tags', 'user-1');

    expect(result.success).toBe(false);
    expect(status('s-tags')).toBe('pending');
    expect(
      count(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
    ).toBe(0);
  });

  async function contactOwning(address: string): Promise<string> {
    const contact = await env.entityService.createEntity({
      type: 'Contact',
      name: 'Other Person',
      data: { first_name: 'Other', last_name: 'Person' },
    } as never);
    const email = await env.entityService.createEntity({
      type: 'Email',
      name: address,
      data: { address },
    } as never);
    await env.relationshipService.createRelation({
      from: contact.data!.id,
      to: email.data!.id,
      type: 'has_email',
    });
    return contact.data!.id;
  }

  it('refuses the approval when an address now belongs to another contact; stays pending', async () => {
    insertProposal('s-owned', PAYLOAD);
    await contactOwning('marie@home.org');
    const contactsBefore = count(
      `SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`
    );

    const result = await service().approveSuggestion('s-owned', 'user-1');

    expect(result.success).toBe(false);
    expect(result.error).toContain('belongs to another contact');
    expect(status('s-owned')).toBe('pending');
    expect(
      count(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
    ).toBe(contactsBefore);
  });

  it('reuses an existing orphan Email entity instead of creating a second one', async () => {
    const orphan = await env.entityService.createEntity({
      type: 'Email',
      name: 'marie@home.org',
      data: { address: 'marie@home.org' },
    } as never);
    insertProposal('s-orphan', PAYLOAD);

    const result = await service().approveSuggestion('s-orphan', 'user-1');

    expect(result.error).toBeUndefined();
    const linked = relationsFrom(result.data!.entity!.id)
      .filter((r) => r.relation_type === 'has_email')
      .map((r) => r.to_entity_id);
    expect(linked).toContain(orphan.data!.id);
    expect(
      count(
        `SELECT COUNT(*) AS n FROM entities WHERE type = 'Email' AND json_extract(properties, '$.address') = 'marie@home.org'`
      )
    ).toBe(1);
  });

  it('audits the tag step: the tagged_with relations and the contact rewrite', async () => {
    // A case duplicate the stored list keeps but the tag normaliser drops,
    // so the tag step really rewrites the contact (a pure timestamp touch is
    // not a reliable change: it can land in the same millisecond).
    insertProposal('s-audit', {
      ...PAYLOAD,
      tags: ['Investor', 'investor', 'zurich'],
      note: undefined,
      how_we_met: undefined,
    });

    const result = await service().approveSuggestion('s-audit', 'user-1');

    expect(result.error).toBeUndefined();
    const contactId = result.data!.entity!.id;
    const audited = env.db
      .prepare(
        `SELECT action, entity_id, before_json FROM ai_suggestion_audit
         WHERE suggestion_id = 's-audit' AND action IN ('entity_created', 'entity_updated')`
      )
      .all() as Array<{
      action: string;
      entity_id: string;
      before_json: string | null;
    }>;
    const auditedIds = new Set(audited.map((a) => a.entity_id));
    const tagRelations = env.db
      .prepare(
        `SELECT id, to_entity_id FROM relations WHERE from_entity_id = ? AND relation_type = 'tagged_with'`
      )
      .all(contactId) as Array<{ id: string; to_entity_id: string }>;
    expect(tagRelations).toHaveLength(2);
    for (const rel of tagRelations) {
      expect(auditedIds.has(rel.id)).toBe(true);
      expect(auditedIds.has(rel.to_entity_id)).toBe(true);
    }
    // The duplicate "investor" is dropped from the stored tag list: the
    // rewrite is audited with the contact as it was before.
    expect(entity(contactId).properties.tags).toEqual(['Investor', 'zurich']);
    const rewrite = audited.find(
      (a) => a.action === 'entity_updated' && a.entity_id === contactId
    );
    expect(rewrite).toBeDefined();
    const before = JSON.parse(rewrite!.before_json!) as {
      row: { properties: string };
    };
    expect(JSON.parse(before.row.properties).tags).toEqual([
      'Investor',
      'investor',
      'zurich',
    ]);
  });

  it('refuses, writing nothing, when no note writer is wired', async () => {
    insertProposal('s-nowriter', PAYLOAD);

    const result = await service({ noteWriter: undefined }).approveSuggestion(
      's-nowriter',
      'user-1'
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('noteWriter');
    expect(status('s-nowriter')).toBe('pending');
    expect(
      count(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
    ).toBe(0);
  });

  it('a mailbox proposal approves exactly as before (one email, no extras)', async () => {
    insertProposal('s-mail', {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@analytical.test',
    });

    const result = await service({
      tagNormalizer: undefined,
      noteWriter: undefined,
    }).approveSuggestion('s-mail', 'user-1');

    expect(result.error).toBeUndefined();
    expect(result.data!.emailEntity).toBeDefined();
    const relations = relationsFrom(result.data!.entity!.id);
    expect(relations.map((r) => r.relation_type)).toEqual(['has_email']);
  });
});
