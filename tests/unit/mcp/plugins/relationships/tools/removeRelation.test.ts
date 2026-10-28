import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../../contacts/mcpToolTestHelpers';
import { readAgentErrorCode } from '../../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerRemoveRelation = catalogRegistrar('remove-relation');

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('remove-relation tool', () => {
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
      relationshipService: {
        deleteRelation: vi.fn().mockResolvedValue({ success: true }),
        endRelation: vi.fn().mockResolvedValue({ success: true, data: {} }),
      } as any,
    };
    registerRemoveRelation(
      mock_server,
      mock_services as ServiceContainer,
      allow_gate
    );
  });

  it.each([
    ['omitted', { relation_id: 'r-1' }],
    ['blank', { relation_id: 'r-1', ended_on: '  ' }],
  ])(
    'returns INVALID_INPUT and touches nothing when ended_on is %s (Story 69.3)',
    async (_label, args) => {
      const result = await tool_handler(args);

      expect(result.isError).toBe(true);
      expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
      expect(result.content[0].text).toContain(
        'Deleting a relation is done in the PersonalFLOW app'
      );
      expect(
        (mock_services.relationshipService as any).deleteRelation
      ).not.toHaveBeenCalled();
      expect(
        (mock_services.relationshipService as any).endRelation
      ).not.toHaveBeenCalled();
    }
  );

  it('ends the relation temporally when ended_on is provided', async () => {
    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    const data = JSON.parse(result.content[0].text);

    expect(data.removed).toBe(true);
    expect(data.mode).toBe('ended');
    expect(data.ended_on).toBe('2026-06-30');
    expect(
      (mock_services.relationshipService as any).endRelation
    ).toHaveBeenCalledWith('r-1', '2026-06-30');
    expect(
      (mock_services.relationshipService as any).deleteRelation
    ).not.toHaveBeenCalled();
  });

  it('returns error when the service fails', async () => {
    (mock_services.relationshipService as any).endRelation.mockResolvedValue({
      success: false,
      error: 'relation not found',
    });

    const result = await tool_handler({
      relation_id: 'bad',
      ended_on: '2026-06-30',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('relation not found');
  });

  it('refuses with TOOL_OFF when write consent is revoked at runtime', async () => {
    const revoked_gate: ToolGate = {
      allows: () => true,
      check: async () => false,
    };
    registerRemoveRelation(
      mock_server,
      mock_services as ServiceContainer,
      revoked_gate
    );

    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    expect(result.isError).toBe(true);
    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(
      (mock_services.relationshipService as any).endRelation
    ).not.toHaveBeenCalled();
  });

  it('is gated as a write, then on mcp_allow_delete (interim override)', async () => {
    const asked: string[] = [];
    registerRemoveRelation(mock_server, mock_services as ServiceContainer, {
      allows: () => true,
      check: async (category) => {
        asked.push(category);
        return true;
      },
    });

    await tool_handler({ relation_id: 'r-1', ended_on: '2026-06-30' });
    expect(asked).toEqual(['write', 'delete']);
  });
});
