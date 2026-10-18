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
      db: {} as any,
    };

    plugin = new MaintenancePlugin();
  });

  it('has correct name and version', () => {
    expect(plugin.name).toBe('maintenance');
    expect(plugin.version).toBe('0.1.0');
  });

  it('requires entityService, relationshipService, duplicateDetectionService, db', () => {
    expect([...plugin.requiredServices].sort()).toEqual([
      'db',
      'duplicateDetectionService',
      'entityService',
      'relationshipService',
    ]);
  });

  it('registers 3 tools and 1 prompt when read and write are allowed', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true, write: true }));

    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(1);

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    // merge-contacts was unregistered: it always failed (wrong argument
    // shape for EntityMergeService.mergeEntities).
    expect(tool_names.sort()).toEqual([
      'crm-summary',
      'find-duplicates',
      'gap-analysis',
    ]);

    const prompt_names = mock_server.registerPrompt.mock.calls.map(
      (c: any) => c[0]
    );
    expect(prompt_names).toContain('weekly-review');
  });

  it('registers the read tools and prompts when only read is allowed', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true }));

    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('find-duplicates');
    expect(tool_names).toContain('crm-summary');
    expect(tool_names).toContain('gap-analysis');
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(1);
  });

  // Story 32.8 / Epic 49 Principle 6: gap-analysis needs no AI provider and
  // its service is not a plugin requirement, so its absence hides nothing.
  it('registers gap-analysis without an insightsService or AI provider', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ read: true }));

    expect(mock_services.insightsService).toBeUndefined();
    expect(plugin.requiredServices).not.toContain('insightsService');
    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('gap-analysis');
  });

  it('registers no tools, gap-analysis included, without read consent', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server, makeGate({ write: true, delete: true }));

    expect(mock_server.registerTool).not.toHaveBeenCalled();
    expect(mock_server.registerPrompt).toHaveBeenCalledTimes(1);
  });
});
