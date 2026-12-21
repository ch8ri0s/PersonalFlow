// SPDX-License-Identifier: EUPL-1.2
/**
 * MaintenancePlugin — since Story 69.3 a plugin registers prompts only. Its tools are
 * defined in the agent catalog and registered by registerCatalog
 * (tests/unit/mcp/catalog/).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { MaintenancePlugin } from '../../../../../src/mcp/plugins/maintenance/maintenance.plugin';

function makeServer() {
  return { registerTool: vi.fn(), registerPrompt: vi.fn() };
}

describe('MaintenancePlugin', () => {
  it('has its name and version', () => {
    const plugin = new MaintenancePlugin();
    expect(plugin.name).toBe('maintenance');
    expect(plugin.version).toBe('0.1.0');
  });

  it('needs no services: tool bindings live in the catalog', () => {
    expect(new MaintenancePlugin().requiredServices).toEqual([]);
  });

  it('registers its prompts and no tools', async () => {
    const plugin = new MaintenancePlugin();
    const server = makeServer();
    await plugin.initialize({} as any);
    plugin.register(server as any);

    expect(server.registerTool).not.toHaveBeenCalled();
    expect(server.registerPrompt.mock.calls.map((c: any[]) => c[0])).toEqual([
      'weekly-review',
    ]);
  });
});
