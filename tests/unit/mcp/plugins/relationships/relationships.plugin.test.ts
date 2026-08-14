import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { RelationshipsPlugin } from '../../../../../src/mcp/plugins/relationships/relationships.plugin';
import type { ServiceContainer, ToolGate } from '../../../../../src/mcp/types';

function makeGate(allowed: Partial<Record<string, boolean>>): ToolGate {
  return {
    allows: (c) => allowed[c] ?? false,
    check: async (c) => allowed[c] ?? false,
  };
}

describe('RelationshipsPlugin', () => {
  let plugin: RelationshipsPlugin;
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn(),
      registerPrompt: vi.fn(),
    };

    mock_services = {
      entityService: {} as any,
      relationshipService: {} as any,
    };

    plugin = new RelationshipsPlugin();
  });

  it('has correct name and version', () => {
    expect(plugin.name).toBe('relationships');
    expect(plugin.version).toBe('0.1.0');
  });

  it('requires entityService and relationshipService', () => {
    expect(plugin.requiredServices).toContain('entityService');
    expect(plugin.requiredServices).toContain('relationshipService');
    expect(plugin.requiredServices).toHaveLength(2);
  });

  it('registers 3 tools when all categories are allowed', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(
      mock_server,
      makeGate({ read: true, write: true, delete: true })
    );

    expect(mock_server.registerTool).toHaveBeenCalledTimes(3);

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('link-contacts');
    expect(tool_names).toContain('get-network');
    expect(tool_names).toContain('remove-relation');
  });

  it('omits remove-relation when delete is disallowed (default)', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(
      mock_server,
      makeGate({ read: true, write: true, delete: false })
    );

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).not.toContain('remove-relation');
    expect(tool_names).toContain('get-network');
    expect(tool_names).toContain('link-contacts');
  });

  it('registers only read tools when write and delete are disallowed', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true }));

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toEqual(['get-network']);
  });
});
