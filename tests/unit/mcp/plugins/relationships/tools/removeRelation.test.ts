import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerToolForTest } from '../../contacts/mcpToolTestHelpers';
import { removeRelationHandler } from '../../../../../../src/mcp/plugins/relationships/tools/removeRelation';
import type { ToolGate } from '../../../../../../src/mcp/types';

const allow_gate: ToolGate = {
  allows: () => true,
  check: async () => true,
};

describe('remove-relation tool (end-only)', () => {
  let mock_server: any;
  let mock_services: any;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    mock_services = {
      relationshipService: {
        deleteRelation: vi.fn().mockResolvedValue({ success: true }),
        endRelation: vi.fn().mockResolvedValue({ success: true, data: {} }),
      },
    };
    registerToolForTest(
      'remove-relation',
      mock_server,
      mock_services,
      allow_gate
    );
  });

  it('ends the relation temporally when ended_on is provided', async () => {
    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    const data = JSON.parse(result.content[0].text);

    expect(data).toEqual({
      removed: true,
      mode: 'ended',
      relation_id: 'r-1',
      ended_on: '2026-06-30',
      note: 'Relationship marked as ended — history preserved for point-in-time queries.',
    });
    expect(mock_services.relationshipService.endRelation).toHaveBeenCalledWith(
      'r-1',
      '2026-06-30'
    );
    expect(
      mock_services.relationshipService.deleteRelation
    ).not.toHaveBeenCalled();
  });

  it('refuses a call without ended_on with INVALID_INPUT and deletes nothing', async () => {
    const result = await tool_handler({ relation_id: 'r-1' });

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe('INVALID_INPUT');
    expect(result.content[0].text).toMatch(/^INVALID_INPUT: /);
    expect(result.content[0].text).toContain(
      'deleting a relation is done in the app'
    );
    expect(
      mock_services.relationshipService.deleteRelation
    ).not.toHaveBeenCalled();
    expect(
      mock_services.relationshipService.endRelation
    ).not.toHaveBeenCalled();
  });

  it('treats a blank ended_on as missing', async () => {
    const result = await removeRelationHandler(mock_services, {
      relation_id: 'r-1',
      ended_on: '   ',
    });

    expect((result.structuredContent as any).error.code).toBe('INVALID_INPUT');
    expect(
      mock_services.relationshipService.endRelation
    ).not.toHaveBeenCalled();
  });

  it('trims ended_on and passes the trimmed date to endRelation', async () => {
    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '  2026-06-30 ',
    });

    expect(JSON.parse(result.content[0].text).ended_on).toBe('2026-06-30');
    expect(mock_services.relationshipService.endRelation).toHaveBeenCalledWith(
      'r-1',
      '2026-06-30'
    );
  });

  it.each(['yesterday', '2026-6-30', '30/06/2026', '2026-02-30', '2026-13-01'])(
    'refuses ended_on %s with INVALID_INPUT and ends nothing',
    async (ended_on) => {
      const result = await tool_handler({ relation_id: 'r-1', ended_on });

      expect(result.isError).toBe(true);
      expect(result.structuredContent.error.code).toBe('INVALID_INPUT');
      expect(result.content[0].text).toContain('YYYY-MM-DD');
      expect(
        mock_services.relationshipService.endRelation
      ).not.toHaveBeenCalled();
    }
  );

  it('returns error when the service fails', async () => {
    mock_services.relationshipService.endRelation.mockResolvedValue({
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

  it('returns error when the service throws', async () => {
    mock_services.relationshipService.endRelation.mockRejectedValue(
      new Error('db gone')
    );

    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('db gone');
  });

  it('refuses when write consent has been revoked at runtime', async () => {
    const revoked_gate: ToolGate = {
      allows: () => true,
      check: async () => false,
    };
    registerToolForTest(
      'remove-relation',
      mock_server,
      mock_services,
      revoked_gate
    );

    const result = await tool_handler({
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('(write) was disabled');
    expect(
      mock_services.relationshipService.endRelation
    ).not.toHaveBeenCalled();
  });
});
