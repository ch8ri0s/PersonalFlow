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
const registerFindPath = catalogRegistrar('find-path');

describe('find-path tool', () => {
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
      relationshipService: { findPath: vi.fn() } as any,
    };
    registerFindPath(mock_server, mock_services as ServiceContainer);
  });

  it('maps paths to relation steps', async () => {
    (mock_services.relationshipService as any).findPath.mockResolvedValue({
      success: true,
      data: [
        [
          {
            relation_type: 'works_at',
            from_entity_id: 'c-1',
            to_entity_id: 'co-1',
          },
          {
            relation_type: 'works_at',
            from_entity_id: 'c-2',
            to_entity_id: 'co-1',
          },
        ],
      ],
    });

    const result = await tool_handler({ from_id: 'c-1', to_id: 'c-2' });
    expect(
      (mock_services.relationshipService as any).findPath
    ).toHaveBeenCalledWith('c-1', 'c-2', 3);
    const data = JSON.parse(result.content[0].text);
    expect(data.found).toBe(true);
    expect(data.paths[0]).toHaveLength(2);
    expect(data.paths[0][0]).toEqual({
      type: 'works_at',
      from: 'c-1',
      to: 'co-1',
    });
  });

  it('clamps max_depth to 4', async () => {
    (mock_services.relationshipService as any).findPath.mockResolvedValue({
      success: true,
      data: [],
    });

    await tool_handler({ from_id: 'a', to_id: 'b', max_depth: 99 });
    expect(
      (mock_services.relationshipService as any).findPath
    ).toHaveBeenCalledWith('a', 'b', 4);
  });

  it('reports found:false when no path exists', async () => {
    (mock_services.relationshipService as any).findPath.mockResolvedValue({
      success: true,
      data: [],
    });

    const result = await tool_handler({ from_id: 'a', to_id: 'b' });
    const data = JSON.parse(result.content[0].text);
    expect(data.found).toBe(false);
    expect(data.paths).toEqual([]);
  });
});
