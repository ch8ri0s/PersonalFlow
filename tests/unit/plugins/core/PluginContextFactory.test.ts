// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPluginContext } from '../../../../src/plugins/core/PluginContextFactory';
import type { PluginContextDependencies } from '../../../../src/plugins/core/PluginContextFactory';
import type { ConnectorResult } from '../../../../src/plugins/core/types';
import type { PluginRegistry } from '../../../../src/plugins/core/PluginRegistry';

function createMockDeps(): PluginContextDependencies {
  return {
    entityService: { queryEntities: vi.fn() } as any,
    relationshipService: { getRelationships: vi.fn() } as any,
    searchService: { searchEntities: vi.fn() } as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: 'value' }),
      setSetting: vi.fn().mockResolvedValue({ success: true }),
    } as any,
    transactionManager: { withTransaction: vi.fn() } as any,
  };
}

function createMockRegistry(): PluginRegistry {
  return {
    getConnector: vi.fn().mockReturnValue({
      available: false,
      reason: 'not_installed',
    } as ConnectorResult),
  } as unknown as PluginRegistry;
}

describe('PluginContextFactory', () => {
  let deps: PluginContextDependencies;
  let registry: PluginRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
    registry = createMockRegistry();
  });

  describe('createPluginContext()', () => {
    it('returns context with all service accessors', () => {
      const ctx = createPluginContext('gmail', deps, registry);
      expect(ctx.entityService).toBe(deps.entityService);
      expect(ctx.relationshipService).toBe(deps.relationshipService);
      expect(ctx.searchService).toBe(deps.searchService);
      expect(ctx.transactionManager).toBe(deps.transactionManager);
      expect(ctx.settings).toBeDefined();
      expect(ctx.getConnector).toBeInstanceOf(Function);
    });
  });

  describe('PluginSettingsAccessor (auto-prefix)', () => {
    it('get() prefixes key with plugin.{name}.', async () => {
      const ctx = createPluginContext('gmail', deps, registry);
      await ctx.settings.get('enabled');
      expect(deps.settingsService.getSetting).toHaveBeenCalledWith(
        'plugin.gmail.enabled'
      );
    });

    it('get() returns data from successful ServiceResult', async () => {
      (
        deps.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true, data: 'my-value' });
      const ctx = createPluginContext('gmail', deps, registry);
      const result = await ctx.settings.get('lastSync');
      expect(result).toBe('my-value');
    });

    it('get() returns null when setting data is null (not found)', async () => {
      (
        deps.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true, data: null });
      const ctx = createPluginContext('gmail', deps, registry);
      const result = await ctx.settings.get('unknown');
      expect(result).toBeNull();
    });

    it('get() throws on failure (any non-success result)', async () => {
      (
        deps.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: false,
        error: 'Database connection lost',
      });
      const ctx = createPluginContext('gmail', deps, registry);
      await expect(ctx.settings.get('enabled')).rejects.toThrow(
        'Failed to read plugin setting "plugin.gmail.enabled"'
      );
    });

    it('set() prefixes key with plugin.{name}.', async () => {
      const ctx = createPluginContext('gmail', deps, registry);
      await ctx.settings.set('lastSync', '2026-01-01');
      expect(deps.settingsService.setSetting).toHaveBeenCalledWith({
        key: 'plugin.gmail.lastSync',
        value: '2026-01-01',
      });
    });

    it('set() throws when setSetting fails', async () => {
      (
        deps.settingsService.setSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: false, error: 'Validation failed' });
      const ctx = createPluginContext('gmail', deps, registry);
      await expect(ctx.settings.set('lastSync', '2026-01-01')).rejects.toThrow(
        'Failed to write plugin setting "plugin.gmail.lastSync"'
      );
    });

    it('different plugin names produce different prefixes', async () => {
      const gmailCtx = createPluginContext('gmail', deps, registry);
      const linkedinCtx = createPluginContext('linkedin', deps, registry);

      await gmailCtx.settings.get('enabled');
      await linkedinCtx.settings.get('enabled');

      expect(deps.settingsService.getSetting).toHaveBeenCalledWith(
        'plugin.gmail.enabled'
      );
      expect(deps.settingsService.getSetting).toHaveBeenCalledWith(
        'plugin.linkedin.enabled'
      );
    });
  });

  describe('getConnector()', () => {
    it('delegates to registry.getConnector()', () => {
      const expected: ConnectorResult = {
        available: false,
        reason: 'disabled',
      };
      (registry.getConnector as ReturnType<typeof vi.fn>).mockReturnValue(
        expected
      );

      const ctx = createPluginContext('gmail', deps, registry);
      const result = ctx.getConnector('linkedin');

      expect(registry.getConnector).toHaveBeenCalledWith('linkedin');
      expect(result).toBe(expected);
    });
  });
});
