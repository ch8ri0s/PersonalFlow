import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { ContactsPlugin } from '../../../../../src/mcp/plugins/contacts/contacts.plugin';
import type { ToolGate } from '../../../../../src/mcp/types';

function makeGate(allowed: Partial<Record<string, boolean>>): ToolGate {
  return {
    allows: (c) => allowed[c] ?? false,
    check: async (c) => allowed[c] ?? false,
  };
}

function makeServer() {
  return {
    registerTool: vi.fn(),
    registerPrompt: vi.fn(),
  };
}

const mock_services = {
  entityService: {},
  searchService: {},
  noteFileService: {},
  contactWorkflowService: {},
  relationshipService: {},
} as any;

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
    expect(plugin.requiredServices).toContain('contactRelationService');
    expect(plugin.requiredServices).toContain('repositoryManager');
    expect(plugin.requiredServices).toContain('aiSuggestionRepository');
  });

  it('registers 8 tools and 3 prompts when all categories are allowed', async () => {
    const plugin = new ContactsPlugin();
    const mock_server = makeServer();

    await plugin.initialize(mock_services);
    plugin.register(
      mock_server as any,
      makeGate({ read: true, write: true, delete: true })
    );

    expect(mock_server.registerTool).toHaveBeenCalledTimes(8);
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(3);

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('add-contact');
    expect(tool_names).toContain('find-contacts');
    expect(tool_names).toContain('get-contact');
    expect(tool_names).toContain('update-contact');
    expect(tool_names).toContain('add-note');
    expect(tool_names).toContain('record-interaction');
    expect(tool_names).toContain('propose-contact');
    expect(tool_names).toContain('delete-contact');

    const prompt_names = mock_server.registerPrompt.mock.calls.map(
      (c: any) => c[0]
    );
    expect(prompt_names).toContain('just-met-someone');
    expect(prompt_names).toContain('who-is-this');
    expect(prompt_names).toContain('triage-inbox');
  });

  it('omits delete-contact when delete is disallowed (default)', async () => {
    const plugin = new ContactsPlugin();
    const mock_server = makeServer();

    await plugin.initialize(mock_services);
    plugin.register(
      mock_server as any,
      makeGate({ read: true, write: true, delete: false })
    );

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toHaveLength(7);
    expect(tool_names).not.toContain('delete-contact');
  });

  it('registers only read tools (and prompts) when write is disallowed', async () => {
    const plugin = new ContactsPlugin();
    const mock_server = makeServer();

    await plugin.initialize(mock_services);
    plugin.register(mock_server as any, makeGate({ read: true }));

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toEqual(['find-contacts', 'get-contact']);
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(3);
  });

  it('registers no tools when every category is disallowed', async () => {
    const plugin = new ContactsPlugin();
    const mock_server = makeServer();

    await plugin.initialize(mock_services);
    plugin.register(mock_server as any, makeGate({}));

    expect(mock_server.registerTool).not.toHaveBeenCalled();
    // Prompts are ungated
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(3);
  });
});
