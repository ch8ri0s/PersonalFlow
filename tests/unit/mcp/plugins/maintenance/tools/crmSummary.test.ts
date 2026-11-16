import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';

import { catalogRegistrar } from '../../contacts/mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
} from '../../../../../helpers/gapRollupTestDb';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerCrmSummary = catalogRegistrar('crm-summary');

describe('crm-summary tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  const mock_prepare = vi.fn();
  const mock_get = vi.fn();
  const mock_all = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_prepare.mockReturnValue({ get: mock_get, all: mock_all });
    mock_get.mockReturnValue({ count: 0 });
    mock_all.mockReturnValue([]);

    mock_services = {
      entityService: {
        queryEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { total: 0, entities: [] },
        }),
      } as any,
      db: {
        db: { prepare: mock_prepare },
      } as any,
    };
    registerCrmSummary(mock_server, mock_services as ServiceContainer);
  });

  it('returns complete CRM summary', async () => {
    (mock_services.entityService as any).queryEntities
      .mockResolvedValueOnce({ success: true, data: { total: 42 } }) // contacts
      .mockResolvedValueOnce({ success: true, data: { total: 8 } }) // companies
      .mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'c-1',
              properties: { first_name: 'Alice' },
              created_at: '2026-03-20',
            },
          ],
        },
      }); // recent

    mock_get
      .mockReturnValueOnce({ count: 100 }) // relationships
      .mockReturnValueOnce({ count: 5 }) // orphans
      .mockReturnValueOnce({ count: 12 }); // missing info

    mock_all.mockReturnValue([
      { tag: 'vip', count: 15 },
      { tag: 'tech', count: 10 },
    ]);

    const result = await tool_handler({});
    const data = JSON.parse(result.content[0].text);

    expect(data.total_contacts).toBe(42);
    expect(data.total_companies).toBe(8);
    expect(data.total_relationships).toBe(100);
    expect(data.recent_contacts).toHaveLength(1);
    expect(data.orphan_contacts).toBe(5);
    expect(data.contacts_missing_info).toBe(12);
    expect(data.top_tags).toEqual([
      { tag: 'vip', count: 15 },
      { tag: 'tech', count: 10 },
    ]);
  });

  it('returns an error response when the entity query fails', async () => {
    (mock_services.entityService as any).queryEntities.mockRejectedValue(
      new Error('DB offline')
    );

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('DB offline');
  });

  it('scopes each entity query by type, with paging in the options', async () => {
    await tool_handler({});

    // The filter key is `type`; limit and sort live in the options argument.
    // Unknown filter keys are dropped silently, which used to make both
    // totals count every entity type and let Notes or Consent rows into
    // recent_contacts.
    const calls = (mock_services.entityService as any).queryEntities.mock.calls;
    expect(calls).toEqual([
      [{ type: 'Contact' }, { limit: 1 }],
      [{ type: 'Company' }, { limit: 1 }],
      [
        { type: 'Contact' },
        { limit: 5, order_by: 'created_at', order_direction: 'DESC' },
      ],
    ]);
  });

  it('reports a failed entity query result as an error, never as 0', async () => {
    (mock_services.entityService as any).queryEntities
      .mockResolvedValueOnce({ success: true, data: { total: 3 } })
      .mockResolvedValueOnce({ success: false, error: 'query refused' })
      .mockResolvedValueOnce({ success: true, data: { entities: [] } });

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('query refused');
  });

  it('reports a failed metric query as an error, never as 0', async () => {
    mock_get.mockImplementation(() => {
      throw new Error('no such table: relations');
    });

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('no such table: relations');
  });

  it('reports a failed orphan query as an error', async () => {
    mock_get.mockReturnValueOnce({ count: 1 }).mockImplementation(() => {
      throw new Error('orphan query failed');
    });

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('orphan query failed');
  });

  it('reports a failed missing-info query as an error', async () => {
    mock_get
      .mockReturnValueOnce({ count: 1 })
      .mockReturnValueOnce({ count: 1 })
      .mockImplementation(() => {
        throw new Error('missing-info query failed');
      });

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('missing-info query failed');
  });

  it('reports a failed tags query as an error', async () => {
    mock_all.mockImplementation(() => {
      throw new Error('tags query failed');
    });

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('tags query failed');
  });
});

/**
 * Real SQLite (archived beads PersonalFlow-tk8): the metric SQL runs against
 * the real `entities.type` column. With the old `e.entity_type` filter every
 * query fails, so this block is red against the pre-fix tool.
 */
describe('crm-summary tool on real SQLite', () => {
  let rawDb: Database.Database;
  let tool_handler: any;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    const seed = gapRollupSeeder(rawDb);
    seed.entity('c-orphan', 'Contact', { properties: { tags: ['vip'] } });
    seed.entity('c-linked', 'Contact', {
      properties: { emails: ['a@x.test'], tags: ['vip', 'tech'] },
    });
    seed.entity('c-incoming', 'Contact', {
      properties: { phones: ['+41 79'] },
    });
    seed.entity('c-deleted', 'Contact', { isCurrent: 0 });
    seed.entity('co-1', 'Company', { properties: { tags: ['vip'] } });
    seed.relation('r-1', 'c-linked', 'co-1', 'works_at');
    seed.relation('r-2', 'co-1', 'c-incoming', 'employs');
    seed.relation('r-ended', 'c-orphan', 'co-1', 'works_at', { isCurrent: 0 });

    const server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    registerCrmSummary(
      server as any,
      {
        entityService: {
          queryEntities: vi.fn().mockResolvedValue({
            success: true,
            data: { total: 0, entities: [] },
          }),
        },
        db: gapRollupDbAccess(rawDb),
      } as unknown as ServiceContainer
    );
  });

  afterEach(() => {
    rawDb.close();
  });

  it('reports real orphan, missing-info and tag values', async () => {
    const result = await tool_handler({});
    expect(result.isError).toBeUndefined();
    const data = JSON.parse(result.content[0].text);

    expect(data.total_relationships).toBe(2);
    expect(data.orphan_contacts).toBe(1);
    // c-orphan has neither emails nor phones; the other two each have one.
    expect(data.contacts_missing_info).toBe(1);
    expect(data.top_tags).toEqual([
      { tag: 'vip', count: 2 },
      { tag: 'tech', count: 1 },
    ]);
  });

  it('treats a non-array emails or tags and invalid properties JSON as no entries', async () => {
    const seed = gapRollupSeeder(rawDb);
    seed.entity('c-string-email', 'Contact', {
      properties: { emails: 'a@x.test' },
    });
    seed.entity('c-string-tags', 'Contact', {
      properties: { phones: ['+41 79'], tags: 'vip' },
    });
    rawDb
      .prepare(
        `INSERT INTO entities (id, type, properties) VALUES ('c-bad-json', 'Contact', '{not json')`
      )
      .run();

    const result = await tool_handler({});
    expect(result.isError).toBeUndefined();
    const data = JSON.parse(result.content[0].text);

    // c-orphan, c-string-email and c-bad-json have no email or phone entries.
    expect(data.contacts_missing_info).toBe(3);
    expect(data.orphan_contacts).toBe(4);
    expect(data.top_tags).toEqual([
      { tag: 'vip', count: 2 },
      { tag: 'tech', count: 1 },
    ]);
  });

  it('does not count a contact with deleted_at set as an orphan', async () => {
    gapRollupSeeder(rawDb).entity('c-deleted-at', 'Contact', {
      deletedAt: '2026-03-01 00:00:00',
    });

    const data = JSON.parse((await tool_handler({})).content[0].text);
    expect(data.orphan_contacts).toBe(1);
  });
});
