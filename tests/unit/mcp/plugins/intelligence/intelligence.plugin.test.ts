import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { IntelligencePlugin } from '../../../../../src/mcp/plugins/intelligence/intelligence.plugin';
import type { ServiceContainer } from '../../../../../src/mcp/types';

describe('IntelligencePlugin', () => {
  let plugin: IntelligencePlugin;
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn(),
      registerPrompt: vi.fn(),
    };

    mock_services = {
      searchService: {} as any,
      synthesisProvider: {} as any,
    };

    plugin = new IntelligencePlugin();
  });

  it('has correct name and version', () => {
    expect(plugin.name).toBe('intelligence');
    expect(plugin.version).toBe('0.1.0');
  });

  it('requires searchService and synthesisProvider (so it is skipped when AI is absent)', () => {
    expect(plugin.requiredServices).toContain('searchService');
    expect(plugin.requiredServices).toContain('synthesisProvider');
  });

  it('registers the think tool on the server', () => {
    plugin.initialize(mock_services as ServiceContainer);
    plugin.register(mock_server);

    expect(mock_server.registerTool).toHaveBeenCalledTimes(1);
    const tool_names = mock_server.registerTool.mock.calls.map(
      (c: any) => c[0]
    );
    expect(tool_names).toContain('think');
  });
});
