import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../../contacts/mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerGetNetwork = catalogRegistrar('get-network');

describe('get-network tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    mock_services = {
      entityService: {
        getEntity: vi.fn(),
      } as any,
      relationshipService: {
        getEntityRelations: vi.fn(),
      } as any,
    };
    registerGetNetwork(mock_server, mock_services as ServiceContainer);
  });

  it('returns degree-1 connections', async () => {
    (mock_services.entityService as any).getEntity
      .mockResolvedValueOnce({
        success: true,
        data: {
          id: 'c-1',
          type: 'Contact',
          properties: { first_name: 'Alice' },
        },
      })
      .mockResolvedValue({
        success: true,
        data: {
          id: 'c-2',
          type: 'Contact',
          properties: {
            first_name: 'Bob',
            last_name: 'Smith',
            company: 'Beta',
          },
        },
      });

    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          from_entity_id: 'c-1',
          to_entity_id: 'c-2',
          relation_type: 'knows',
          properties: {},
        },
      ],
    });

    const result = await tool_handler({ contact_id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.center.first_name).toBe('Alice');
    expect(data.connections).toHaveLength(1);
    expect(data.connections[0].degree).toBe(1);
    expect(data.connections[0].contact.first_name).toBe('Bob');
  });

  it('returns error when center contact not found', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: false,
      data: null,
    });

    const result = await tool_handler({ contact_id: 'bad-id' });
    expect(result.isError).toBe(true);
  });

  it('returns empty connections when no relations exist', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [],
    });

    const result = await tool_handler({ contact_id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.connections).toEqual([]);
    expect(data.total).toBe(0);
  });

  it('skips attribute relations and labels companies by type', async () => {
    const entities: Record<string, any> = {
      'c-1': { id: 'c-1', type: 'Contact', properties: { first_name: 'Ada' } },
      'co-1': { id: 'co-1', type: 'Company', name: 'Analytical Engines' },
    };
    (mock_services.entityService as any).getEntity.mockImplementation(
      // eslint-disable-next-line security/detect-object-injection
      async (id: string) => ({ success: true, data: entities[id] })
    );
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          from_entity_id: 'c-1',
          to_entity_id: 'e-1',
          relation_type: 'has_email',
        },
        {
          from_entity_id: 'c-1',
          to_entity_id: 'p-1',
          relation_type: 'has_phone',
        },
        {
          from_entity_id: 'c-1',
          to_entity_id: 't-1',
          relation_type: 'tagged_with',
        },
        {
          from_entity_id: 'c-1',
          to_entity_id: 'x-1',
          relation_type: 'prefers',
        },
        {
          from_entity_id: 'c-1',
          to_entity_id: 'co-1',
          relation_type: 'works_at',
        },
      ],
    });

    const data = JSON.parse(
      (await tool_handler({ contact_id: 'c-1' })).content[0].text
    );

    expect(data.connections).toEqual([
      {
        contact: { id: 'co-1', type: 'Company', name: 'Analytical Engines' },
        relationship: { type: 'works_at', context: null },
        degree: 1,
      },
    ]);
  });

  it('walks degree 2 from each degree-1 contact without revisiting', async () => {
    const entities: Record<string, any> = {
      a: { id: 'a', type: 'Contact', properties: { first_name: 'Ada' } },
      g: { id: 'g', type: 'Contact', properties: { first_name: 'Grace' } },
      t: { id: 't', type: 'Contact', properties: { first_name: 'Alan' } },
    };
    (mock_services.entityService as any).getEntity.mockImplementation(
      // eslint-disable-next-line security/detect-object-injection
      async (id: string) => ({ success: true, data: entities[id] })
    );
    const relations: Record<string, any[]> = {
      a: [{ from_entity_id: 'a', to_entity_id: 'g', relation_type: 'knows' }],
      g: [
        { from_entity_id: 'a', to_entity_id: 'g', relation_type: 'knows' },
        { from_entity_id: 't', to_entity_id: 'g', relation_type: 'knows' },
      ],
    };
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockImplementation(async (id: string) => ({
      success: true,
      // eslint-disable-next-line security/detect-object-injection
      data: relations[id] ?? [],
    }));

    const data = JSON.parse(
      (await tool_handler({ contact_id: 'a', depth: 2 })).content[0].text
    );

    expect(data.connections.map((c: any) => [c.contact.id, c.degree])).toEqual([
      ['g', 1],
      ['t', 2],
    ]);
  });

  it('uses numeric depth (not string)', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [],
    });

    // depth=2 as number (not string "2")
    const result = await tool_handler({ contact_id: 'c-1', depth: 2 });
    expect(result).not.toHaveProperty('isError');
  });
});
