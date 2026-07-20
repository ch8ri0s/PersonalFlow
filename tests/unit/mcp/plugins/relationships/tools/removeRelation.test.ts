import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerRemoveRelation } from '../../../../../../src/mcp/plugins/relationships/tools/removeRelation';
import type {
  ServiceContainer,
  ToolGate,
} from '../../../../../../src/mcp/types';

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

  it('soft-deletes as a correction when ended_on is omitted', async () => {
    const result = await tool_handler({ relation_id: 'r-1' });
    const data = JSON.parse(result.content[0].text);

    expect(data.removed).toBe(true);
    expect(data.mode).toBe('deleted');
    expect(
      (mock_services.relationshipService as any).deleteRelation
    ).toHaveBeenCalledWith('r-1');
    expect(
      (mock_services.relationshipService as any).endRelation
    ).not.toHaveBeenCalled();
  });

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
    (mock_services.relationshipService as any).deleteRelation.mockResolvedValue(
      { success: false, error: 'relation not found' }
    );

    const result = await tool_handler({ relation_id: 'bad' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('relation not found');
  });

  it('refuses when delete consent has been revoked at runtime', async () => {
    const revoked_gate: ToolGate = {
      allows: () => true,
      check: async () => false,
    };
    registerRemoveRelation(
      mock_server,
      mock_services as ServiceContainer,
      revoked_gate
    );

    const result = await tool_handler({ relation_id: 'r-1' });
    expect(result.isError).toBe(true);
    expect(
      (mock_services.relationshipService as any).deleteRelation
    ).not.toHaveBeenCalled();
  });
});
