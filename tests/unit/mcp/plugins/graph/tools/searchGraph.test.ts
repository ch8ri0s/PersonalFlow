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
const registerSearchGraph = catalogRegistrar('search-graph');

describe('search-graph tool', () => {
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
      searchService: { hybridSearch: vi.fn() } as any,
    };
    registerSearchGraph(mock_server, mock_services as ServiceContainer);
  });

  it('maps hybrid search hits to entity summaries with scores', async () => {
    (mock_services.searchService as any).hybridSearch.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'c-1',
            type: 'Contact',
            properties: { first_name: 'Alice', last_name: 'Wong' },
          },
          score: 0.91,
        },
        {
          entity: { id: 'co-1', type: 'Company', name: 'Acme' },
          score: 0.4,
        },
      ],
    });

    const result = await tool_handler({ query: 'alice acme' });
    const data = JSON.parse(result.content[0].text);
    expect(data.total).toBe(2);
    expect(data.results[0].first_name).toBe('Alice');
    expect(data.results[0].score).toBe(0.91);
    expect(data.results[1]).toEqual({
      id: 'co-1',
      type: 'Company',
      name: 'Acme',
      score: 0.4,
    });
  });

  it('clamps limit to 25', async () => {
    (mock_services.searchService as any).hybridSearch.mockResolvedValue({
      success: true,
      data: [],
    });

    await tool_handler({ query: 'x', limit: 500 });
    expect(
      (mock_services.searchService as any).hybridSearch
    ).toHaveBeenCalledWith(expect.objectContaining({ top_k: 25 }));
  });

  it('passes entity_types through', async () => {
    (mock_services.searchService as any).hybridSearch.mockResolvedValue({
      success: true,
      data: [],
    });

    await tool_handler({ query: 'x', entity_types: ['Company'] });
    expect(
      (mock_services.searchService as any).hybridSearch
    ).toHaveBeenCalledWith(
      expect.objectContaining({ entity_types: ['Company'] })
    );
  });

  it('returns empty results when search fails', async () => {
    (mock_services.searchService as any).hybridSearch.mockResolvedValue({
      success: false,
      error: 'boom',
    });

    const result = await tool_handler({ query: 'x' });
    const data = JSON.parse(result.content[0].text);
    expect(data.results).toEqual([]);
    expect(data.total).toBe(0);
  });

  it('returns error response when the service throws', async () => {
    (mock_services.searchService as any).hybridSearch.mockRejectedValue(
      new Error('index unavailable')
    );

    const result = await tool_handler({ query: 'x' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('index unavailable');
  });
});
