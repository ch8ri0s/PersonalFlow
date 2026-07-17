import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerMergeContacts } from '../../../../../../src/mcp/plugins/maintenance/tools/mergeContacts';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('merge-contacts tool', () => {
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
      entityMergeService: {
        mergeEntities: vi.fn(),
      } as any,
    };
    registerMergeContacts(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it('returns preview without merging', async () => {
    (mock_services.entityService as any).getEntity
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'w-1', properties: { first_name: 'Marie' } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'l-1', properties: { first_name: 'Maria' } },
      });
    (mock_services.relationshipService as any).getRelations.mockResolvedValue({
      success: true,
      data: [{ id: 'r-1' }, { id: 'r-2' }],
    });

    const result = await tool_handler({
      winner_id: 'w-1',
      loser_id: 'l-1',
      preview: true,
    });
    const data = JSON.parse(result.content[0].text);
    expect(data.preview).toBe(true);
    expect(data.winner.first_name).toBe('Marie');
    expect(data.loser.first_name).toBe('Maria');
    expect(data.relationships_transferred).toBe(2);
    // mergeEntities should NOT have been called
    expect(
      (mock_services.entityMergeService as any).mergeEntities
    ).not.toHaveBeenCalled();
  });

  it('executes merge and returns result', async () => {
    (mock_services.entityMergeService as any).mergeEntities.mockResolvedValue({
      success: true,
      data: {
        id: 'w-1',
        properties: { first_name: 'Marie', last_name: 'Dupont' },
        relationships_transferred: 3,
      },
    });

    const result = await tool_handler({
      winner_id: 'w-1',
      loser_id: 'l-1',
      preview: false,
    });
    const data = JSON.parse(result.content[0].text);
    expect(data.merged_contact.id).toBe('w-1');
    expect(data.relationships_transferred).toBe(3);
    expect(data.undo_available).toBe(true);
    expect(result).not.toHaveProperty('isError');
  });

  it('returns error on merge failure', async () => {
    (mock_services.entityMergeService as any).mergeEntities.mockResolvedValue({
      success: false,
      error: 'Transaction deadlock',
    });

    const result = await tool_handler({ winner_id: 'w-1', loser_id: 'l-1' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Transaction deadlock');
  });
});
