// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipsPlugin — since Story 69.3 a plugin registers prompts only. Its tools are
 * defined in the agent catalog and registered by registerCatalog
 * (tests/unit/mcp/catalog/).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { RelationshipsPlugin } from '../../../../../src/mcp/plugins/relationships/relationships.plugin';

function makeServer() {
  return { registerTool: vi.fn(), registerPrompt: vi.fn() };
}

describe('RelationshipsPlugin', () => {
  it('has its name and version', () => {
    const plugin = new RelationshipsPlugin();
    expect(plugin.name).toBe('relationships');
    expect(plugin.version).toBe('0.1.0');
  });

  it('needs no services: tool bindings live in the catalog', () => {
    expect(new RelationshipsPlugin().requiredServices).toEqual([]);
  });

  it('registers its prompts and no tools', async () => {
    const plugin = new RelationshipsPlugin();
    const server = makeServer();
    await plugin.initialize({} as any);
    plugin.register(server as any);

    expect(server.registerTool).not.toHaveBeenCalled();
    expect(server.registerPrompt.mock.calls.map((c: any[]) => c[0])).toEqual(
      []
    );
  });
});
