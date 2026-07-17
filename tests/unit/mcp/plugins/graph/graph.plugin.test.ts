import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { GraphPlugin } from '../../../../../src/mcp/plugins/graph/graph.plugin';
import type { ToolGate } from '../../../../../src/mcp/types';

function makeGate(allowed: Record<string, boolean>): ToolGate {
  return {
    allows: (c) => allowed[c] ?? false,
    check: async (c) => allowed[c] ?? false,
  };
}

describe('GraphPlugin', () => {
  it('has correct name and required services', () => {
    const plugin = new GraphPlugin();
    expect(plugin.name).toBe('graph');
    expect(plugin.requiredServices).toContain('entityService');
    expect(plugin.requiredServices).toContain('relationshipService');
    expect(plugin.requiredServices).toContain('searchService');
  });

  it('registers 5 read tools when read is allowed', async () => {
    const plugin = new GraphPlugin();
    const mock_server = { registerTool: vi.fn(), registerPrompt: vi.fn() };
    await plugin.initialize({
      entityService: {},
      relationshipService: {},
      searchService: {},
    } as any);

    plugin.register(mock_server as any, makeGate({ read: true }));

    expect(mock_server.registerTool).toHaveBeenCalledTimes(5);
    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('search-graph');
    expect(tool_names).toContain('query-entities');
    expect(tool_names).toContain('get-relations');
    expect(tool_names).toContain('find-path');
    expect(tool_names).toContain('common-connections');
  });

  it('registers nothing when read is disallowed', async () => {
    const plugin = new GraphPlugin();
    const mock_server = { registerTool: vi.fn(), registerPrompt: vi.fn() };
    await plugin.initialize({
      entityService: {},
      relationshipService: {},
      searchService: {},
    } as any);

    plugin.register(
      mock_server as any,
      makeGate({ read: false, write: true, delete: true })
    );

    expect(mock_server.registerTool).not.toHaveBeenCalled();
  });
});
