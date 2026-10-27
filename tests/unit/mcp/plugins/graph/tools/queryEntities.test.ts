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
const registerQueryEntities = catalogRegistrar('query-entities');

describe('query-entities tool', () => {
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
      entityService: { queryEntities: vi.fn() } as any,
    };
    registerQueryEntities(mock_server, mock_services as ServiceContainer);
  });

  it('queries by type with is_current filter', async () => {
    (mock_services.entityService as any).queryEntities.mockResolvedValue({
      success: true,
      data: {
        entities: [{ id: 'co-1', type: 'Company', name: 'Acme' }],
        total: 1,
      },
    });

    const result = await tool_handler({ type: 'Company' });
    expect(
      (mock_services.entityService as any).queryEntities
    ).toHaveBeenCalledWith(
      { type: 'Company', is_current: true },
      { limit: 20 }
    );
    const data = JSON.parse(result.content[0].text);
    expect(data.entities[0].name).toBe('Acme');
    expect(data.truncated).toBe(false);
  });

  it('clamps limit to 50', async () => {
    (mock_services.entityService as any).queryEntities.mockResolvedValue({
      success: true,
      data: { entities: [], total: 0 },
    });

    await tool_handler({ type: 'Contact', limit: 999 });
    expect(
      (mock_services.entityService as any).queryEntities
    ).toHaveBeenCalledWith(expect.anything(), { limit: 50 });
  });

  it('over-fetches and filters client-side by name and company', async () => {
    (mock_services.entityService as any).queryEntities.mockResolvedValue({
      success: true,
      data: {
        entities: [
          {
            id: 'c-1',
            type: 'Contact',
            properties: { first_name: 'Alice', company: 'Acme' },
          },
          {
            id: 'c-2',
            type: 'Contact',
            properties: { first_name: 'Bob', company: 'Beta' },
          },
        ],
        total: 2,
      },
    });

    const result = await tool_handler({
      type: 'Contact',
      name: 'ali',
      company: 'acme',
    });
    expect(
      (mock_services.entityService as any).queryEntities
    ).toHaveBeenCalledWith(expect.anything(), { limit: 200 });
    const data = JSON.parse(result.content[0].text);
    expect(data.entities).toHaveLength(1);
    expect(data.entities[0].id).toBe('c-1');
  });

  it('returns empty result on service failure', async () => {
    (mock_services.entityService as any).queryEntities.mockResolvedValue({
      success: false,
      error: 'nope',
    });

    const result = await tool_handler({ type: 'Contact' });
    const data = JSON.parse(result.content[0].text);
    expect(data.entities).toEqual([]);
    expect(data.total).toBe(0);
  });
});
