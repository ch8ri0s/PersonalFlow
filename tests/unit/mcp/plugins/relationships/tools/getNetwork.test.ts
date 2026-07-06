import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerGetNetwork } from '../../../../../../src/mcp/plugins/relationships/tools/getNetwork';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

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
        getRelations: vi.fn(),
      } as any,
    };
    registerGetNetwork(mock_server, mock_services as ServiceContainer);
  });

  it('returns degree-1 connections', async () => {
    (mock_services.entityService as any).getEntity
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'c-1', properties: { first_name: 'Alice' } },
      })
      .mockResolvedValue({
        success: true,
        data: {
          id: 'c-2',
          properties: {
            first_name: 'Bob',
            last_name: 'Smith',
            company: 'Beta',
          },
        },
      });

    (mock_services.relationshipService as any).getRelations.mockResolvedValue({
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
    (mock_services.relationshipService as any).getRelations.mockResolvedValue({
      success: true,
      data: [],
    });

    const result = await tool_handler({ contact_id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.connections).toEqual([]);
    expect(data.total).toBe(0);
  });

  it('uses numeric depth (not string)', async () => {
    (mock_services.entityService as any).getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c-1', properties: {} },
    });
    (mock_services.relationshipService as any).getRelations.mockResolvedValue({
      success: true,
      data: [],
    });

    // depth=2 as number (not string "2")
    const result = await tool_handler({ contact_id: 'c-1', depth: 2 });
    expect(result).not.toHaveProperty('isError');
  });
});
