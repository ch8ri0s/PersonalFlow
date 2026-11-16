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
const registerCommonConnections = catalogRegistrar('common-connections');

describe('common-connections tool', () => {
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
      relationshipService: { findCommonConnections: vi.fn() } as any,
    };
    registerCommonConnections(mock_server, mock_services as ServiceContainer);
  });

  it('maps common connections to entity summaries', async () => {
    (
      mock_services.relationshipService as any
    ).findCommonConnections.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'c-3',
          type: 'Contact',
          properties: { first_name: 'Carol', company: 'Acme' },
        },
      ],
    });

    const result = await tool_handler({
      entity_id_a: 'c-1',
      entity_id_b: 'c-2',
    });
    expect(
      (mock_services.relationshipService as any).findCommonConnections
    ).toHaveBeenCalledWith('c-1', 'c-2');
    const data = JSON.parse(result.content[0].text);
    expect(data.total).toBe(1);
    expect(data.connections[0].first_name).toBe('Carol');
  });

  it('returns empty list on service failure', async () => {
    (
      mock_services.relationshipService as any
    ).findCommonConnections.mockResolvedValue({ success: false });

    const result = await tool_handler({
      entity_id_a: 'c-1',
      entity_id_b: 'c-2',
    });
    const data = JSON.parse(result.content[0].text);
    expect(data.connections).toEqual([]);
    expect(data.total).toBe(0);
  });
});
