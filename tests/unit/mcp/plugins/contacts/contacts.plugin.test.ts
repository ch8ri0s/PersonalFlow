import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { ContactsPlugin } from '../../../../../src/mcp/plugins/contacts/contacts.plugin';

describe('ContactsPlugin', () => {
  it('has correct name and version', () => {
    const plugin = new ContactsPlugin();
    expect(plugin.name).toBe('contacts');
    expect(plugin.version).toBe('0.1.0');
  });

  it('requires entityService, searchService, noteFileService, contactWorkflowService', () => {
    const plugin = new ContactsPlugin();
    expect(plugin.requiredServices).toContain('entityService');
    expect(plugin.requiredServices).toContain('searchService');
    expect(plugin.requiredServices).toContain('noteFileService');
    expect(plugin.requiredServices).toContain('contactWorkflowService');
  });

  it('registers 5 tools and 2 prompts on the server', async () => {
    const plugin = new ContactsPlugin();
    const mock_server = {
      registerTool: vi.fn(),
      registerPrompt: vi.fn(),
    };
    const mock_services = {
      entityService: {},
      searchService: {},
      noteFileService: {},
      contactWorkflowService: {},
      relationshipService: {},
    } as any;

    await plugin.initialize(mock_services);
    plugin.register(mock_server as any);

    expect(mock_server.registerTool).toHaveBeenCalledTimes(5);
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(2);

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('add-contact');
    expect(tool_names).toContain('find-contacts');
    expect(tool_names).toContain('get-contact');
    expect(tool_names).toContain('update-contact');
    expect(tool_names).toContain('add-note');

    const prompt_names = mock_server.registerPrompt.mock.calls.map(
      (c: any) => c[0]
    );
    expect(prompt_names).toContain('just-met-someone');
    expect(prompt_names).toContain('who-is-this');
  });
});
