import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { ContactsPlugin } from '../../../../../src/mcp/plugins/contacts/contacts.plugin';

function makeServer() {
  return {
    registerTool: vi.fn(),
    registerPrompt: vi.fn(),
  };
}

describe('ContactsPlugin', () => {
  it('has correct name and version', () => {
    const plugin = new ContactsPlugin();
    expect(plugin.name).toBe('contacts');
    expect(plugin.version).toBe('0.1.0');
  });

  it('registers its 3 prompts and no tool (tools come from the agent catalog)', () => {
    const plugin = new ContactsPlugin();
    const mock_server = makeServer();

    plugin.register(mock_server as any);

    expect(mock_server.registerTool).not.toHaveBeenCalled();
    const prompt_names = mock_server.registerPrompt.mock.calls.map(
      (c: any) => c[0]
    );
    expect(prompt_names).toEqual([
      'just-met-someone',
      'who-is-this',
      'triage-inbox',
    ]);
  });
});
