import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { MaintenancePlugin } from '../../../../../src/mcp/plugins/maintenance/maintenance.plugin';

describe('MaintenancePlugin', () => {
  it('has correct name and version', () => {
    const plugin = new MaintenancePlugin();
    expect(plugin.name).toBe('maintenance');
    expect(plugin.version).toBe('0.1.0');
  });

  it('registers the weekly-review prompt and no tool', () => {
    const mock_server = { registerTool: vi.fn(), registerPrompt: vi.fn() };

    new MaintenancePlugin().register(mock_server as any);

    expect(mock_server.registerTool).not.toHaveBeenCalled();
    expect(mock_server.registerPrompt.mock.calls.map((c: any) => c[0])).toEqual(
      ['weekly-review']
    );
  });
});
