// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactsPlugin — since Story 69.3 a plugin registers prompts only. Its tools are
 * defined in the agent catalog and registered by registerCatalog
 * (tests/unit/mcp/catalog/).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { ContactsPlugin } from '../../../../../src/mcp/plugins/contacts/contacts.plugin';

function makeServer() {
  return { registerTool: vi.fn(), registerPrompt: vi.fn() };
}

describe('ContactsPlugin', () => {
  it('has its name and version', () => {
    const plugin = new ContactsPlugin();
    expect(plugin.name).toBe('contacts');
    expect(plugin.version).toBe('0.1.0');
  });

  it('needs no services: tool bindings live in the catalog', () => {
    expect(new ContactsPlugin().requiredServices).toEqual([]);
  });

  it('registers its prompts and no tools', async () => {
    const plugin = new ContactsPlugin();
    const server = makeServer();
    await plugin.initialize({} as any);
    plugin.register(server as any);

    expect(server.registerTool).not.toHaveBeenCalled();
    expect(server.registerPrompt.mock.calls.map((c: any[]) => c[0])).toEqual([
      'just-met-someone',
      'who-is-this',
      'triage-inbox',
    ]);
  });
});
