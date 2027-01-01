// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — assistants propose relations, on a fully migrated SQLite
 * database: the real `link-contacts` handler over the real
 * `AgentReadService` (scope + the 95.1 duplicate rule) and the real
 * suggestion repository, then accept / dismiss through
 * `SuggestionApprovalService` → `SuggestionWorkflowService` with the real
 * relationship facade. Every row of the spec's I/O matrix.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { AgentReadService } from '../../src/services/kg/agentSurface/AgentReadService';
import { AgentScopeRepository } from '../../src/repositories/AgentScopeRepository';
import { AISuggestionRepository } from '../../src/repositories/AISuggestionRepository';
import { SuggestionApprovalService } from '../../src/services/kg/workflows/SuggestionApprovalService';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type GraphChangePort,
  type RecordingGraphChangePort,
} from '../../src/services/kg/graphChange';
import { LINK_CONTACTS } from '../../src/mcp/catalog/entries';
import { checkScopedArguments } from '../../src/mcp/catalog/scopeCheck';
import { createLinkContactsHandler } from '../../src/mcp/plugins/relationships/tools/linkContacts';
import { RelationProposalService } from '../../src/services/kg/agentSurface/RelationProposalService';
import type {
  AgentHandlerServices,
  AgentToolCaller,
} from '../../src/mcp/catalog/handlerTypes';
import {
  findServedEntry,
  ledgerCatalog,
} from '../../src/electron/main/agentDispatcher/ledgerCatalog';
import { AGENT_PENDING_CAP } from '../../src/shared/agentSurface/agentProposal';
import { LINK_CONTEXT_MAX_CHARS } from '../../src/mcp/catalog/vocabularies';

const CALLER: AgentToolCaller = {
  host_id: 'claude-desktop',
  session_id: 'sess-95-7',
  at: '2026-12-30T10:00:00.000Z',
};

let db: BetterSqlite3.Database;
let wrapper: ReturnType<typeof createDatabaseWrapper>;
let reads: AgentReadService;
let relations: RelationshipServiceFacade;
let suggestions: AISuggestionRepository;
let recording: RecordingGraphChangePort;
let port: GraphChangePort;

function contact(id: string, first: string, last: string): string {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, 'Contact', ?, ?, 1)`
  ).run(
    id,
    `${first} ${last}`,
    JSON.stringify({ first_name: first, last_name: last })
  );
  return id;
}

interface ToolAnswer {
  isError: boolean;
  text: string;
  body: Record<string, any>;
}

/** `link-contacts` as the ledger runs it: scope check, then the handler. */
async function link(
  args: Record<string, unknown>,
  extra: { mode?: 'propose' | 'direct'; caller?: AgentToolCaller } = {}
): Promise<ToolAnswer> {
  const scope = reads.buildScope();
  const refused = await checkScopedArguments(LINK_CONTACTS, args, reads, scope);
  const handler = createLinkContactsHandler({
    agentReadService: reads,
    relationProposalService: new RelationProposalService({
      suggestionRepository: suggestions,
    }),
  } as unknown as AgentHandlerServices);
  const result =
    refused ??
    (await handler(args as never, { scope, caller: CALLER, ...extra }));
  const text = result.content[0].text;
  return {
    isError: result.isError === true,
    text,
    body: result.isError ? {} : JSON.parse(text),
  };
}

function approval(): SuggestionApprovalService {
  return new SuggestionApprovalService(wrapper, {
    entityService: createEntityServiceFacade(db, wrapper) as never,
    relationshipService: relations as never,
    graphChangePort: port,
  });
}

function relationRows(): Array<Record<string, unknown>> {
  return db
    .prepare(
      `SELECT from_entity_id, to_entity_id, relation_type, properties, created_by, is_current
       FROM relations WHERE deleted_at IS NULL ORDER BY rowid`
    )
    .all() as Array<Record<string, unknown>>;
}

function suggestionRows(): Array<Record<string, any>> {
  return (
    db
      .prepare(
        `SELECT id, suggestion_type, status, source_context, confidence, payload
         FROM ai_suggestions ORDER BY rowid`
      )
      .all() as Array<Record<string, any>>
  ).map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  wrapper = {
    ...createDatabaseWrapper(db as never),
    // The names the approval workflow opens its transaction with.
    beginTransaction: () => db.exec('BEGIN'),
    commitTransaction: () => db.exec('COMMIT'),
    rollbackTransaction: () => {
      if (db.inTransaction) db.exec('ROLLBACK');
    },
  };
  recording = createRecordingGraphChangePort();
  port = withAfterCommitDelivery(recording);
  reads = new AgentReadService({
    db: wrapper,
    scopeRepository: new AgentScopeRepository(wrapper),
  } as never);
  relations = createRelationshipServiceFacade(db as never, {
    dbWrapper: wrapper,
    graphChangePort: port,
  });
  await relations.initialize();
  suggestions = new AISuggestionRepository(wrapper, { graphChangePort: port });
  contact('ana', 'Ana', 'Ruiz');
  contact('ben', 'Ben', 'Ortiz');
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES ('acme', 'Company', 'Acme', '{}', 1)`
  ).run();
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('link-contacts proposes (Story 95.7)', () => {
  it('Propose: one pending new_relation row, no relation, proposed(id)', async () => {
    recording.clear();
    const answer = await link({
      from_id: 'ana',
      to_id: 'ben',
      type: 'colleague_of',
      context: 'Same team at Acme',
    });

    expect(answer.body).toMatchObject({
      result: 'proposed',
      proposal: {
        type: 'colleague_of',
        from: { id: 'ana', name: 'Ana Ruiz' },
        to: { id: 'ben', name: 'Ben Ortiz' },
        context: 'Same team at Acme',
      },
    });
    expect(relationRows()).toEqual([]);
    const rows = suggestionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: answer.body.suggestion_id,
      suggestion_type: 'new_relation',
      status: 'pending',
      source_context: 'agent:claude-desktop',
      confidence: 0.5,
      payload: {
        from_id: 'ana',
        to_id: 'ben',
        relation_type: 'colleague_of',
        context: 'Same team at Acme',
        provenance: {
          host_id: 'claude-desktop',
          session_id: 'sess-95-7',
          tool: 'link-contacts',
          origin: 'pasted_content',
          at: CALLER.at,
        },
      },
    });
    // The 'suggestion' announce, nothing on any contact.
    expect(recording.changes).toEqual([
      expect.objectContaining({
        entity_type: 'suggestion',
        operation: 'created',
        entity_ids: [answer.body.suggestion_id],
      }),
    ]);
  });

  it('Direct grant: still a proposal', async () => {
    const answer = await link(
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      { mode: 'direct' }
    );
    expect(answer.body.result).toBe('proposed');
    expect(relationRows()).toEqual([]);
    expect(suggestionRows()).toHaveLength(1);
  });

  it('Bad type: refused by the schema, no row', () => {
    for (const type of ['works_at', 'met_at', 'formerly_at']) {
      const parsed = LINK_CONTACTS.input.safeParse({
        from_id: 'ana',
        to_id: 'ben',
        type,
      });
      expect(parsed.success).toBe(false);
    }
    expect(suggestionRows()).toEqual([]);
  });

  it('Non-person: a Company endpoint is "Contact not found", no row', async () => {
    const answer = await link({ from_id: 'ana', to_id: 'acme', type: 'knows' });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain('Contact not found: acme');
    expect(suggestionRows()).toEqual([]);
  });

  it('Non-person: a deleted contact answers like a missing one, no row', async () => {
    db.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'ben'`).run();
    const answer = await link({ from_id: 'ana', to_id: 'ben', type: 'knows' });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain('No PersonalFLOW record with id');
    expect(suggestionRows()).toEqual([]);
  });

  it('Self: refused invalid, no row', async () => {
    const answer = await link({ from_id: 'ana', to_id: 'ana', type: 'knows' });
    expect(answer.body).toMatchObject({ result: 'refused', reason: 'invalid' });
    expect(suggestionRows()).toEqual([]);
  });

  it.each([
    ['the same fact', 'ana', 'ben', 'colleague_of', false],
    ['the symmetric reverse', 'ben', 'ana', 'colleague_of', false],
    ['the inverse (manages)', 'ben', 'ana', 'manages', false],
    ['an ended fact', 'ana', 'ben', 'colleague_of', true],
  ] as const)(
    'Already recorded: %s answers already_recorded, no row',
    async (_label, from, to, type, ended) => {
      const created = await relations.createRelation({ from, to, type });
      expect(created.success).toBe(true);
      if (ended) await relations.endRelation(created.data!.id, '2026-12-01');

      const proposedType = type === 'manages' ? 'reports_to' : 'colleague_of';
      const answer = await link({
        from_id: 'ana',
        to_id: 'ben',
        type: proposedType,
      });

      expect(answer.body).toMatchObject({
        result: 'refused',
        reason: 'already_recorded',
        existing: {
          type,
          from: { id: from },
          to: { id: to },
          ended,
        },
      });
      expect(answer.body.message).toMatch(/^Already recorded/);
      expect(suggestionRows()).toEqual([]);
      expect(relationRows()).toHaveLength(1);
    }
  );

  it.each([
    ['the same fact', 'ana', 'ben', 'colleague_of', 'colleague_of'],
    ['the symmetric reverse', 'ben', 'ana', 'colleague_of', 'colleague_of'],
    ['the inverse', 'ben', 'ana', 'manages', 'reports_to'],
  ] as const)(
    'Repeat: %s already waiting answers already_pending with its id, no second row',
    async (_label, from, to, firstType, secondType) => {
      const first = await link({ from_id: from, to_id: to, type: firstType });
      expect(first.body.result).toBe('proposed');

      const again = await link({
        from_id: 'ana',
        to_id: 'ben',
        type: secondType,
      });

      expect(again.body).toMatchObject({
        result: 'refused',
        reason: 'already_pending',
        suggestion_id: first.body.suggestion_id,
      });
      expect(suggestionRows()).toHaveLength(1);
    }
  );

  it('Repeat: a deferred proposal from another host also answers already_pending', async () => {
    const first = await link(
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      { caller: { ...CALLER, host_id: 'codex', session_id: 's-2' } }
    );
    db.prepare(`UPDATE ai_suggestions SET status = 'deferred'`).run();

    const again = await link({ from_id: 'ben', to_id: 'ana', type: 'knows' });

    expect(again.body).toMatchObject({
      reason: 'already_pending',
      suggestion_id: first.body.suggestion_id,
    });
  });

  it('Dismissed: the same fact dismissed before answers dismissed, no row', async () => {
    const first = await link({
      from_id: 'ana',
      to_id: 'ben',
      type: 'reports_to',
    });
    await approval().dismissSuggestion(first.body.suggestion_id, 'user-1');

    const again = await link({ from_id: 'ben', to_id: 'ana', type: 'manages' });

    expect(again.body).toMatchObject({
      result: 'refused',
      reason: 'dismissed',
    });
    expect(suggestionRows()).toHaveLength(1);
  });

  it('A one-way type read the other way is another fact: proposed', async () => {
    await link({ from_id: 'ana', to_id: 'ben', type: 'mentored_by' });
    const other = await link({
      from_id: 'ben',
      to_id: 'ana',
      type: 'mentored_by',
    });
    expect(other.body.result).toBe('proposed');
    expect(suggestionRows()).toHaveLength(2);
  });

  it('Origin: stamped on the provenance; an unknown one reads pasted_content', async () => {
    await link({
      from_id: 'ana',
      to_id: 'ben',
      type: 'knows',
      origin: 'user_request',
    });
    expect(suggestionRows()[0].payload.provenance.origin).toBe('user_request');
    expect(
      LINK_CONTACTS.input.parse({
        from_id: 'ana',
        to_id: 'ben',
        type: 'knows',
        origin: 'telepathy',
      }).origin
    ).toBeUndefined();
  });

  it('Context: over the free-text cap is refused by the schema', () => {
    const parsed = LINK_CONTACTS.input.safeParse({
      from_id: 'ana',
      to_id: 'ben',
      type: 'knows',
      context: 'x'.repeat(LINK_CONTEXT_MAX_CHARS + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it('Pending cap: no row past the per-session cap', async () => {
    const insert = db.prepare(
      `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
       VALUES (?, 'contact', ?, 0.5, 'agent:claude-desktop')`
    );
    const payload = JSON.stringify({ provenance: { session_id: 'sess-95-7' } });
    db.transaction(() => {
      for (let i = 0; i < AGENT_PENDING_CAP; i++)
        insert.run(`cap-${i}`, payload);
    })();

    const answer = await link({ from_id: 'ana', to_id: 'ben', type: 'knows' });

    expect(answer.body).toMatchObject({
      result: 'refused',
      reason: 'pending_cap',
    });
    expect(
      suggestionRows().filter((r) => r.suggestion_type === 'new_relation')
    ).toEqual([]);
  });
});

describe('accepting and dismissing a relation proposal (Story 95.7)', () => {
  async function propose(type = 'reports_to', context?: string) {
    const answer = await link({
      from_id: 'ana',
      to_id: 'ben',
      type,
      ...(context && { context }),
    });
    expect(answer.body.result).toBe('proposed');
    return answer.body.suggestion_id as string;
  }

  it('Accept: the relation is created, the suggestion approved, both profiles update', async () => {
    const id = await propose('reports_to', 'Ben runs her team');
    recording.clear();

    const result = await approval().approveSuggestion(id, 'user-1');

    expect(result.error).toBeUndefined();
    expect(result.success).toBe(true);
    expect(result.data?.duplicate).toBeUndefined();
    expect(result.data?.relation).toMatchObject({
      from_entity_id: 'ana',
      to_entity_id: 'ben',
      relation_type: 'reports_to',
    });
    expect(relationRows()).toEqual([
      expect.objectContaining({
        from_entity_id: 'ana',
        to_entity_id: 'ben',
        relation_type: 'reports_to',
        // The assistant that proposed it, as every applier stamps (77.6).
        created_by: 'agent:claude-desktop',
        is_current: 1,
      }),
    ]);
    expect(JSON.parse(relationRows()[0].properties as string)).toMatchObject({
      context: 'Ben runs her team',
    });
    expect(suggestionRows()[0].status).toBe('approved');

    // Both profiles: each lists it from its own side, and both endpoints
    // were announced after COMMIT.
    const anaList = await relations.listPersonRelationsForContact('ana');
    const benList = await relations.listPersonRelationsForContact('ben');
    expect(anaList.data).toEqual([
      expect.objectContaining({
        relation_type: 'reports_to',
        side: 'from',
        other_contact_id: 'ben',
      }),
    ]);
    expect(benList.data).toEqual([
      expect.objectContaining({
        relation_type: 'reports_to',
        side: 'to',
        other_contact_id: 'ana',
      }),
    ]);
    const announced = recording.changes
      .filter((c) => c.entity_type === 'Contact')
      .flatMap((c) => c.entity_ids);
    expect(announced).toEqual(expect.arrayContaining(['ana', 'ben']));
  });

  it('Accept: a headless proposal (no caller) is attributed to the reviewer', async () => {
    const answer = await link(
      { from_id: 'ana', to_id: 'ben', type: 'knows' },
      { caller: undefined }
    );
    expect(suggestionRows()[0].source_context).toBe('mcp-agent');

    await approval().approveSuggestion(answer.body.suggestion_id, 'user-1');

    expect(relationRows()).toEqual([
      expect.objectContaining({ relation_type: 'knows', created_by: 'user-1' }),
    ]);
  });

  it('Accept duplicate: approved, no new relation, the stored relation reported', async () => {
    const id = await propose('reports_to');
    // Added in the app meanwhile, as the inverse.
    await relations.createRelation({ from: 'ben', to: 'ana', type: 'manages' });

    const result = await approval().approveSuggestion(id, 'user-1');

    expect(result.success).toBe(true);
    expect(result.data?.relation).toBeUndefined();
    expect(result.data?.duplicate).toEqual({
      from_entity_id: 'ben',
      from_name: 'Ben Ortiz',
      to_entity_id: 'ana',
      to_name: 'Ana Ruiz',
      relation_type: 'manages',
      is_ended: false,
    });
    expect(relationRows()).toHaveLength(1);
    const [row] = suggestionRows();
    expect(row.status).toBe('approved');
    expect(row.payload.accepted_as_duplicate).toEqual(result.data?.duplicate);
  });

  it('Another refusal at accept time leaves it pending with the error', async () => {
    const id = await propose('knows');
    db.prepare(`UPDATE entities SET type = 'Company' WHERE id = 'ben'`).run();

    const result = await approval().approveSuggestion(id, 'user-1');

    expect(result.success).toBe(false);
    expect(result.error).toContain('knows links two people');
    expect(suggestionRows()[0].status).toBe('pending');
    expect(relationRows()).toEqual([]);
  });

  it('Dismiss: dismissed, no relation, nothing blocklisted', async () => {
    const id = await propose('knows');

    const result = await approval().dismissSuggestion(id, 'user-1');

    expect(result.success).toBe(true);
    expect(suggestionRows()[0].status).toBe('dismissed');
    expect(relationRows()).toEqual([]);
    expect(
      db.prepare(`SELECT COUNT(*) AS n FROM dismissed_email_blocklist`).get()
    ).toEqual({ n: 0 });
  });

  it('Unknown kind: approving a row of an unregistered kind still throws', async () => {
    db.prepare(
      `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
       VALUES ('s-end', 'end_relation', '{}', 0.5, 'agent:claude-desktop')`
    ).run();

    const result = await approval().approveSuggestion('s-end', 'user-1');

    expect(result.success).toBe(false);
    expect(result.error).toContain(
      'No applier for suggestion type "end_relation"'
    );
    expect(
      db.prepare(`SELECT status FROM ai_suggestions WHERE id = 's-end'`).get()
    ).toEqual({ status: 'pending' });
  });
});

describe('the served catalog (Story 95.7)', () => {
  it('lists link-contacts and not remove-relation', () => {
    const names = ledgerCatalog('full').tools.map((t) => t.name);
    expect(names).toContain('link-contacts');
    expect(names).not.toContain('remove-relation');
    expect(findServedEntry('full', 'link-contacts')?.class).toBe('write');
    expect(findServedEntry('full', 'remove-relation')).toBeNull();
  });
});
