import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { MaintenancePlugin } from '../../../../../src/mcp/plugins/maintenance/maintenance.plugin';
import type { ServiceContainer, ToolGate } from '../../../../../src/mcp/types';

function makeGate(allowed: Partial<Record<string, boolean>>): ToolGate {
  return {
    allows: (c) => allowed[c] ?? false,
    check: async (c) => allowed[c] ?? false,
  };
}

describe('MaintenancePlugin', () => {
  let plugin: MaintenancePlugin;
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
      duplicateDetectionService: {} as any,
      entityMergeService: {} as any,
      db: {} as any,
    };

    plugin = new MaintenancePlugin();
  });

  it('has correct name and version', () => {
    expect(plugin.name).toBe('maintenance');
    expect(plugin.version).toBe('0.1.0');
  });

  it('requires entityService, relationshipService, duplicateDetectionService, entityMergeService, db', () => {
    expect(plugin.requiredServices).toContain('entityService');
    expect(plugin.requiredServices).toContain('relationshipService');
    expect(plugin.requiredServices).toContain('duplicateDetectionService');
    expect(plugin.requiredServices).toContain('entityMergeService');
    expect(plugin.requiredServices).toContain('db');
  });

  it('registers 3 tools and 1 prompt when read and write are allowed', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true, write: true }));

    expect(mock_server.registerTool).toHaveBeenCalledTimes(3);
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(1);

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('find-duplicates');
    expect(tool_names).toContain('merge-contacts');
    expect(tool_names).toContain('crm-summary');

    const prompt_names = mock_server.registerPrompt.mock.calls.map(
      (c: any) => c[0]
    );
    expect(prompt_names).toContain('weekly-review');
  });

  it('omits merge-contacts when write is disallowed; prompts stay registered', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true }));

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('find-duplicates');
    expect(tool_names).toContain('crm-summary');
    expect(tool_names).not.toContain('merge-contacts');
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(1);
  });
});
