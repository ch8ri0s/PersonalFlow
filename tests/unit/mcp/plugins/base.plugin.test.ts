import { describe, it, expect, vi } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { BasePlugin } from '../../../../src/mcp/plugins/base.plugin';
import type { ServiceContainer, ServiceKey } from '../../../../src/mcp/types';

class TestPlugin extends BasePlugin {
  readonly name = 'test';
  readonly version = '1.0.0';
  readonly requiredServices: readonly ServiceKey[] = ['entityService'];
  register = vi.fn();
}

describe('BasePlugin', () => {
  it('initializes with services', async () => {
    const plugin = new TestPlugin();
    const services = { entityService: {} } as any as ServiceContainer;
    await plugin.initialize(services);
    const health = await plugin.healthCheck();
    expect(health.ok).toBe(true);
  });

  it('reports unhealthy before initialization', async () => {
    const plugin = new TestPlugin();
    const health = await plugin.healthCheck();
    expect(health.ok).toBe(false);
    expect(health.message).toContain('not initialized');
  });

  it('reports unhealthy after shutdown', async () => {
    const plugin = new TestPlugin();
    await plugin.initialize({ entityService: {} } as any);
    await plugin.shutdown();
    const health = await plugin.healthCheck();
    expect(health.ok).toBe(false);
  });
});
