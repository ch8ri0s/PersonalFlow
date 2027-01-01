// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — one row per person relation, against real SQLite and the real
 * RelationshipServiceFacade (the service behind IPC `kg:relation:create`),
 * reached through the MCP `link-contacts` handler (Story 95.7: which answers
 * `already_recorded` and proposes nothing).
 *
 * A duplicate reverse / inverse fact is refused by `RelationshipValidator`
 * with a message naming the stored relation — the assistant never sees a raw
 * `UNIQUE constraint failed`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
import { createTestDatabaseService } from '../helpers/test-database';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { createLinkContactsHandler } from '../../src/mcp/plugins/relationships/tools/linkContacts';
import { AgentReadService } from '../../src/services/kg/agentSurface/AgentReadService';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';

describe('person relations: duplicate facts (real services, Story 95.1)', () => {
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let link: ReturnType<typeof createLinkContactsHandler>;
  let createProposal: ReturnType<typeof vi.fn>;
  let ana: string;
  let ben: string;

  async function createContact(first: string, last: string): Promise<string> {
    const result = await entityService.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last },
    });
    if (!result.data) throw new Error(`createEntity failed: ${result.error}`);
    return result.data.id;
  }

  async function callLink(args: {
    from_id: string;
    to_id: string;
    type: string;
  }): Promise<{ isError?: boolean; text: string }> {
    const result = (await link(args as never, { scope: {} } as never)) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    return { isError: result.isError, text: result.content[0].text };
  }

  beforeEach(async () => {
    const dbService = createTestDatabaseService();
    entityService = createEntityServiceFacade(dbService.db);
    relationshipService = createRelationshipServiceFacade(dbService.db);
    ana = await createContact('Ana', 'Ruiz');
    await relationshipService.initialize();
    ben = await createContact('Ben', 'Ortiz');
    const getEntity = async (_scope: unknown, id: string) => {
      const r = await entityService.getEntity(id);
      return r.data ?? null;
    };
    createProposal = vi.fn();
    link = createLinkContactsHandler({
      agentReadService: {
        getEntity,
        // The real AgentReadService method, over this database.
        findRecordedPersonFact: (scope: unknown, request: unknown) =>
          AgentReadService.prototype.findRecordedPersonFact.call(
            { getEntity, deps: { db: createDatabaseWrapper(dbService.db) } },
            scope as never,
            request as never
          ),
      },
      aiSuggestionRepository: { create: createProposal },
    } as never);
  });

  // Story 95.7: link-contacts only proposes; its duplicate check is the same
  // 95.1 rule, answered `already_recorded` before any proposal is written.
  it('link-contacts refuses a symmetric reverse as already recorded', async () => {
    await relationshipService.createRelation({
      from: ben,
      to: ana,
      type: 'knows',
    });

    const dup = await callLink({ from_id: ana, to_id: ben, type: 'knows' });
    expect(dup.isError).toBeUndefined();
    expect(JSON.parse(dup.text)).toMatchObject({
      result: 'refused',
      reason: 'already_recorded',
      existing: { type: 'knows', from: { id: ben }, to: { id: ana } },
    });
    expect(dup.text).not.toContain('UNIQUE constraint failed');
    expect(createProposal).not.toHaveBeenCalled();
  });

  it('link-contacts refuses reports_to when manages is already current', async () => {
    await relationshipService.createRelation({
      from: ben,
      to: ana,
      type: 'manages',
    });

    const dup = await callLink({
      from_id: ana,
      to_id: ben,
      type: 'reports_to',
    });
    expect(JSON.parse(dup.text)).toMatchObject({
      result: 'refused',
      reason: 'already_recorded',
      existing: { type: 'manages', ended: false },
    });
    expect(createProposal).not.toHaveBeenCalled();
  });

  it('a same-direction repeat is refused by name, not by the unique index', async () => {
    await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'colleague_of',
    });
    const dup = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'colleague_of',
    });
    expect(dup.success).toBe(false);
    // Exact: MCP assistants receive this string; the add dialog (Story 95.2)
    // words its own refusal from `details`.
    expect(dup.error).toBe(
      'Ana Ruiz and Ben Ortiz are already recorded: Ana Ruiz is a colleague of Ben Ortiz'
    );
  });

  it('re-adding an ended relation is refused, naming it, with the ended flag (95.2)', async () => {
    const first = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'colleague_of',
    });
    expect(first.success).toBe(true);
    const ended = await relationshipService.endRelation(
      first.data!.id,
      '2026-12-27'
    );
    expect(ended.success).toBe(true);
    const again = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'colleague_of',
    });
    expect(again.success).toBe(false);
    // English for MCP: names the relation, no Past guidance (the app words
    // its own refusal from `details`).
    expect(again.error).toBe(
      'Ana Ruiz and Ben Ortiz are already recorded: Ana Ruiz is a colleague of Ben Ortiz'
    );
    expect(again.code).toBe('DUPLICATE_RELATION');
    expect(again.details).toMatchObject({
      from_entity_id: ana,
      to_entity_id: ben,
      relation_type: 'colleague_of',
      is_ended: true,
    });
  });

  /** Create `from -[type]-> to`, then end it. */
  async function createEnded(from: string, to: string, type: string) {
    const created = await relationshipService.createRelation({
      from,
      to,
      type,
    });
    expect(created.success).toBe(true);
    const ended = await relationshipService.endRelation(
      created.data!.id,
      '2026-12-27'
    );
    expect(ended.success).toBe(true);
  }

  it('an ended symmetric reverse refuses the re-add (95.2)', async () => {
    await createEnded(ben, ana, 'knows');

    const again = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'knows',
    });

    expect(again.success).toBe(false);
    expect(again.code).toBe('DUPLICATE_RELATION');
    expect(again.details).toMatchObject({
      from_entity_id: ben,
      to_entity_id: ana,
      relation_type: 'knows',
      is_ended: true,
    });
  });

  it('an ended inverse (manages) refuses reports_to (95.2)', async () => {
    await createEnded(ben, ana, 'manages');

    const again = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'reports_to',
    });

    expect(again.success).toBe(false);
    expect(again.code).toBe('DUPLICATE_RELATION');
    expect(again.details).toMatchObject({
      from_entity_id: ben,
      to_entity_id: ana,
      relation_type: 'manages',
      is_ended: true,
    });
  });

  it('reports the current blocking row over an ended one (95.2)', async () => {
    await createEnded(ana, ben, 'knows');
    // The current reverse cannot be added while the ended row blocks it, so
    // it is written with validation off (legacy data can hold both).
    relationshipService.setValidationEnabled(false);
    const current = await relationshipService.createRelation({
      from: ben,
      to: ana,
      type: 'knows',
    });
    expect(current.success).toBe(true);
    relationshipService.setValidationEnabled(true);

    const again = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'knows',
    });

    expect(again.success).toBe(false);
    expect(again.details).toMatchObject({
      from_entity_id: ben,
      to_entity_id: ana,
      relation_type: 'knows',
      is_ended: false,
    });
  });

  it('the reverse of a directed, non-inverse type is a different fact', async () => {
    await relationshipService.createRelation({
      from: ben,
      to: ana,
      type: 'mentored_by',
    });
    const other = await relationshipService.createRelation({
      from: ana,
      to: ben,
      type: 'mentored_by',
    });
    expect(other.success).toBe(true);
  });
});
