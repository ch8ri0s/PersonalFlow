// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPluginContext } from '../../../../src/plugins/core/PluginContextFactory';
import type { PluginContextDependencies } from '../../../../src/plugins/core/PluginContextFactory';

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

describe('PluginContextFactory', () => {
  let deps: PluginContextDependencies;

  beforeEach(() => {
    vi.clearAllMocks();
    deps = createMockDeps();
  });

  describe('createPluginContext()', () => {
    it('returns context with all service accessors', () => {
      const ctx = createPluginContext('gmail', deps);
      expect(ctx.entityService).toBe(deps.entityService);
      expect(ctx.relationshipService).toBe(deps.relationshipService);
      expect(ctx.searchService).toBe(deps.searchService);
      expect(ctx.transactionManager).toBe(deps.transactionManager);
      expect(ctx.settings).toBeDefined();
    });
  });

  describe('PluginSettingsAccessor (auto-prefix)', () => {
    it('get() prefixes key with plugin.{name}.', async () => {
      const ctx = createPluginContext('gmail', deps);
      await ctx.settings.get('enabled');
      expect(deps.settingsService.getSetting).toHaveBeenCalledWith(
        'plugin.gmail.enabled'
      );
    });

    it('get() returns data from successful ServiceResult', async () => {
      (
        deps.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true, data: 'my-value' });
      const ctx = createPluginContext('gmail', deps);
      const result = await ctx.settings.get('lastSync');
      expect(result).toBe('my-value');
    });

    it('get() returns null when setting data is null (not found)', async () => {
      (
        deps.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true, data: null });
      const ctx = createPluginContext('gmail', deps);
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
      const ctx = createPluginContext('gmail', deps);
      await expect(ctx.settings.get('enabled')).rejects.toThrow(
        'Failed to read plugin setting "plugin.gmail.enabled"'
      );
    });

    it('set() prefixes key with plugin.{name}.', async () => {
      const ctx = createPluginContext('gmail', deps);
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
      const ctx = createPluginContext('gmail', deps);
      await expect(ctx.settings.set('lastSync', '2026-01-01')).rejects.toThrow(
        'Failed to write plugin setting "plugin.gmail.lastSync"'
      );
    });

    it('different plugin names produce different prefixes', async () => {
      const gmailCtx = createPluginContext('gmail', deps);
      const linkedinCtx = createPluginContext('linkedin', deps);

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

  describe('onEntityChange (Story 53.7 AC1)', () => {
    /** Capture the EntityService event handlers the factory registers. */
    function withEmitter(): {
      deps: PluginContextDependencies;
      fire: (event: string, payload: any) => void;
    } {
      const handlers: Record<string, (p: any) => void> = {};
      const entityService = {
        onEntityEvent: vi.fn((event: string, handler: (p: any) => void) => {
          handlers[event] = handler;
        }),
      } as any;
      return {
        deps: { ...createMockDeps(), entityService },
        fire: (event, payload) => handlers[event]?.(payload),
      };
    }

    it('normalizes an updated event and dispatches to a subscriber', () => {
      const { deps: d, fire } = withEmitter();
      const ctx = createPluginContext('apple-contacts', d);
      const listener = vi.fn();
      ctx.onEntityChange(listener);

      fire('updated', {
        entity: { id: 'e1', type: 'Contact', properties: { first_name: 'A' } },
        oldEntity: { id: 'e1', type: 'Contact', properties: {} },
        timestamp: new Date(),
      });

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'updated',
          entityId: 'e1',
          entityType: 'Contact',
        })
      );
    });

    it('dispatches deleted events (the emitter kind Story 53.7 completes)', () => {
      const { deps: d, fire } = withEmitter();
      const ctx = createPluginContext('apple-contacts', d);
      const listener = vi.fn();
      ctx.onEntityChange(listener);

      fire('deleted', {
        entity: { id: 'e9', type: 'Contact', properties: {} },
        timestamp: new Date(),
      });

      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'deleted', entityId: 'e9' })
      );
    });

    it('the returned unsubscribe stops further dispatch to that listener', () => {
      const { deps: d, fire } = withEmitter();
      const ctx = createPluginContext('apple-contacts', d);
      const listener = vi.fn();
      const unsubscribe = ctx.onEntityChange(listener);

      unsubscribe();
      fire('updated', {
        entity: { id: 'e1', type: 'Contact', properties: {} },
        oldEntity: { id: 'e1', type: 'Contact', properties: {} },
        timestamp: new Date(),
      });

      expect(listener).not.toHaveBeenCalled();
    });

    it('a partial entityService mock (no onEntityEvent) yields a no-op subscription', () => {
      const ctx = createPluginContext('gmail', deps); // deps.entityService lacks onEntityEvent
      const listener = vi.fn();
      const unsubscribe = ctx.onEntityChange(listener);
      expect(typeof unsubscribe).toBe('function');
      expect(() => unsubscribe()).not.toThrow();
    });

    /**
     * P10 (Story 53.7 review): `createEntityChangeFanout` used to subscribe
     * to `entityService.onEntityEvent` 3 times (created/updated/deleted) up
     * front and never remove those subscriptions, leaking at the emitter
     * level even after every plugin listener unsubscribed. The fix
     * subscribes lazily (first plugin listener) and tears down via
     * `offEntityEvent` once the last plugin listener is gone.
     */
    function withRemovableEmitter(): {
      deps: PluginContextDependencies;
      handlers: Record<string, (p: any) => void>;
      onEntityEvent: ReturnType<typeof vi.fn>;
      offEntityEvent: ReturnType<typeof vi.fn>;
    } {
      const handlers: Record<string, (p: any) => void> = {};
      const onEntityEvent = vi.fn(
        (event: string, handler: (p: any) => void) => {
          handlers[event] = handler;
        }
      );
      const offEntityEvent = vi.fn(
        (event: string, handler: (p: any) => void) => {
          if (handlers[event] === handler) delete handlers[event];
        }
      );
      const entityService = { onEntityEvent, offEntityEvent } as any;
      return {
        deps: { ...createMockDeps(), entityService },
        handlers,
        onEntityEvent,
        offEntityEvent,
      };
    }

    it('P10: registers the 3 emitter subscriptions lazily on the first plugin listener, not at context creation', () => {
      const { deps: d, onEntityEvent } = withRemovableEmitter();
      const ctx = createPluginContext('apple-contacts', d);

      expect(onEntityEvent).not.toHaveBeenCalled();

      ctx.onEntityChange(vi.fn());

      expect(onEntityEvent).toHaveBeenCalledTimes(3);
      expect(onEntityEvent.mock.calls.map((c) => c[0]).sort()).toEqual([
        'created',
        'deleted',
        'updated',
      ]);
    });

    it('P10: a second plugin listener reuses the existing emitter subscription (no duplicate registration)', () => {
      const { deps: d, onEntityEvent } = withRemovableEmitter();
      const ctx = createPluginContext('apple-contacts', d);

      ctx.onEntityChange(vi.fn());
      ctx.onEntityChange(vi.fn());

      expect(onEntityEvent).toHaveBeenCalledTimes(3);
    });

    it('P10: tears down the emitter subscription once the last plugin listener unsubscribes — a subsequent event reaches zero listeners and offEntityEvent removed it at the emitter', () => {
      const { deps: d, handlers, offEntityEvent } = withRemovableEmitter();
      const ctx = createPluginContext('apple-contacts', d);

      const listenerA = vi.fn();
      const listenerB = vi.fn();
      const unsubscribeA = ctx.onEntityChange(listenerA);
      const unsubscribeB = ctx.onEntityChange(listenerB);

      unsubscribeA();
      expect(offEntityEvent).not.toHaveBeenCalled(); // listenerB still active — emitter stays subscribed

      handlers.updated?.({
        entity: { id: 'e1', type: 'Contact', properties: {} },
        timestamp: new Date(),
      });
      expect(listenerA).not.toHaveBeenCalled();
      expect(listenerB).toHaveBeenCalledTimes(1);

      unsubscribeB();

      // Emitter-level cleanup: offEntityEvent called once per registered
      // kind, and the emitter no longer holds any of this fan-out's handlers.
      expect(offEntityEvent).toHaveBeenCalledTimes(3);
      expect(Object.keys(handlers)).toHaveLength(0);

      // Zero listeners left — nothing to dispatch to even if the emitter
      // fired (it can't: the handler reference is gone).
      expect(handlers.updated).toBeUndefined();
      expect(listenerA).not.toHaveBeenCalled();
      expect(listenerB).toHaveBeenCalledTimes(1);
    });

    it('P10: re-adding a listener after full teardown re-subscribes at the emitter', () => {
      const { deps: d, handlers, onEntityEvent } = withRemovableEmitter();
      const ctx = createPluginContext('apple-contacts', d);

      const unsubscribe = ctx.onEntityChange(vi.fn());
      unsubscribe();
      expect(Object.keys(handlers)).toHaveLength(0);

      const listener2 = vi.fn();
      ctx.onEntityChange(listener2);

      expect(onEntityEvent).toHaveBeenCalledTimes(6); // 3 initial + 3 re-subscribe
      handlers.created?.({
        entity: { id: 'e2', type: 'Contact', properties: {} },
        timestamp: new Date(),
      });
      expect(listener2).toHaveBeenCalledTimes(1);
    });
  });
});
