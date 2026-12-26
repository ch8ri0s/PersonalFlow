// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — one row per person relation, against real SQLite and the real
 * RelationshipServiceFacade (the service behind IPC `kg:relation:create`),
 * reached through the MCP `link-contacts` handler.
 *
 * A duplicate reverse / inverse fact is refused by `RelationshipValidator`
 * with a message naming the stored relation — the assistant never sees a raw
 * `UNIQUE constraint failed`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
import { createTestDatabaseService } from '../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { createLinkContactsHandler } from '../../src/mcp/plugins/relationships/tools/linkContacts';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';

describe('person relations: duplicate facts (real services, Story 95.1)', () => {
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let link: ReturnType<typeof createLinkContactsHandler>;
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
    link = createLinkContactsHandler({
      relationshipService,
      agentReadService: {
        getEntity: async (_scope: unknown, id: string) => {
          const r = await entityService.getEntity(id);
          return r.data ?? null;
        },
      },
    } as never);
  });

  it('link-contacts refuses a symmetric reverse with the naming message', async () => {
    const first = await callLink({ from_id: ben, to_id: ana, type: 'knows' });
    expect(first.isError).toBeUndefined();

    const dup = await callLink({ from_id: ana, to_id: ben, type: 'knows' });
    expect(dup.isError).toBe(true);
    expect(dup.text).toContain(
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz'
    );
    expect(dup.text).not.toContain('UNIQUE constraint failed');
  });

  it('link-contacts refuses reports_to when manages is already current', async () => {
    await callLink({ from_id: ben, to_id: ana, type: 'manages' });

    const dup = await callLink({
      from_id: ana,
      to_id: ben,
      type: 'reports_to',
    });
    expect(dup.isError).toBe(true);
    expect(dup.text).toContain(
      'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz manages Ana Ruiz'
    );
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
    expect(dup.error).toContain(
      'Ana Ruiz and Ben Ortiz are already recorded: Ana Ruiz is a colleague of Ben Ortiz'
    );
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
