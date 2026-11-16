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
const registerGetRelations = catalogRegistrar('get-relations');

describe('get-relations tool', () => {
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
      relationshipService: { getEntityRelations: vi.fn() } as any,
    };
    registerGetRelations(mock_server, mock_services as ServiceContainer);
  });

  it('maps relations with temporal fields', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'r-1',
          relation_type: 'works_at',
          from_entity_id: 'c-1',
          to_entity_id: 'co-1',
          properties: { job_title: 'CTO' },
          is_current: 1,
          valid_from: '2024-01-01',
          valid_to: null,
        },
      ],
    });

    const result = await tool_handler({ entity_id: 'c-1' });
    expect(
      (mock_services.relationshipService as any).getEntityRelations
    ).toHaveBeenCalledWith('c-1', 'both');
    const data = JSON.parse(result.content[0].text);
    expect(data.relations[0]).toMatchObject({
      id: 'r-1',
      type: 'works_at',
      from: 'c-1',
      to: 'co-1',
      valid_from: '2024-01-01',
    });
    expect(data.truncated).toBe(false);
  });

  it('passes direction through', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({ success: true, data: [] });

    await tool_handler({ entity_id: 'c-1', direction: 'outgoing' });
    expect(
      (mock_services.relationshipService as any).getEntityRelations
    ).toHaveBeenCalledWith('c-1', 'outgoing');
  });

  it('truncates results beyond 100 and flags it', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      id: `r-${i}`,
      relation_type: 'knows',
      from_entity_id: 'c-1',
      to_entity_id: `c-${i + 2}`,
      properties: {},
      is_current: 1,
    }));
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({ success: true, data: rows });

    const result = await tool_handler({ entity_id: 'c-1' });
    const data = JSON.parse(result.content[0].text);
    expect(data.relations).toHaveLength(100);
    expect(data.total).toBe(120);
    expect(data.truncated).toBe(true);
  });

  it('returns error response on service failure', async () => {
    (
      mock_services.relationshipService as any
    ).getEntityRelations.mockResolvedValue({
      success: false,
      error: 'not found',
    });

    const result = await tool_handler({ entity_id: 'bad' });
    expect(result.isError).toBe(true);
  });
});
