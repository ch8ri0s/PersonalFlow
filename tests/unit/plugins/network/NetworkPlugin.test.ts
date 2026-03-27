// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { NetworkPlugin } from '../../../../src/plugins/network';
import type { ServiceContainer } from '../../../../src/mcp/types';

const mockServices = {} as ServiceContainer;

describe('NetworkPlugin', () => {
  it('has correct metadata', () => {
    const plugin = new NetworkPlugin();
    expect(plugin.name).toBe('network');
    expect(plugin.version).toBe('0.1.0');
    expect(plugin.channels).toContain('kg:network:');
    expect(plugin.requiredServices).toHaveLength(0);
  });

  it('initializes and reports healthy', async () => {
    const plugin = new NetworkPlugin();
    await plugin.initialize(mockServices);

    const health = await plugin.healthCheck();
    expect(health.ok).toBe(true);
  });

  it('reports unhealthy before initialization', async () => {
    const plugin = new NetworkPlugin();

    const health = await plugin.healthCheck();
    expect(health.ok).toBe(false);
  });

  it('shuts down gracefully', async () => {
    const plugin = new NetworkPlugin();
    await plugin.initialize(mockServices);
    await plugin.shutdown();

    const health = await plugin.healthCheck();
    expect(health.ok).toBe(false);
  });
});
