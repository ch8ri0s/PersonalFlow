// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC contract sweep — boots both ends of the real bridge in one process.
 *
 * Main side: the real `registerHandlersWithFactory` (every core handler group,
 * a real `IPCHandlerFactory`), the plugin handler groups through a second real
 * factory, and the early stub handlers. Services are auto-stubs, so the
 * registered channel set, each channel's Zod schema and the factory wrapper
 * (whitelist, payload normalisation, validation, envelope) are production's.
 *
 * Renderer side: the real `src/main/preload.ts` exposes `window.kg`, and the
 * real typed clients in `src/renderer/src/ipc/clients.ts` call it. Only
 * `electron` is faked (./electronMock), and its `ipcRenderer.invoke` hands the
 * payload to the captured `ipcMain.handle` wrapper.
 *
 * The test file must mock `electron`, the user session and the hidden-sources
 * list before importing this module (see ipc-contract.test.ts).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { vi } from 'vitest';
import type { ZodType } from 'zod';
import { exposed, mainHandlers } from './electronMock';
import {
  DEFAULT_HIDDEN_SOURCES,
  setHiddenSources,
} from '../../../helpers/hiddenSourcesMock';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import {
  registerHandlersWithFactory,
  shutdownHandlers,
} from '../../../../src/electron/handlers/registerHandlers';
import { registerEarlyStubHandlers } from '../../../../src/electron/handlers/earlyHandlers';
import { userSessionManager } from '../../../../src/utils/userSessionManager';
import { PluginRegistry } from '../../../../src/plugins/core/PluginRegistry';
import type { Plugin } from '../../../../src/plugins/core/types';
import { createBuiltinPlugins } from '../../../../src/electron/initialization/builtinPlugins';

export interface RegisteredChannel {
  channel: string;
  schema?: ZodType;
  /** Where it came from — `core`, `plugin:<name>` or `early`. */
  origin: string;
}

/**
 * A service that exists and answers every call: any property is another
 * stub, any call resolves to an empty success envelope. Registration code
 * that bails out when a service is missing therefore registers everything.
 */
export function autoStub(): any {
  const cache = new Map<PropertyKey, unknown>();
  const fn = vi.fn(async () => ({ success: true, data: null }));
  return new Proxy(fn, {
    get(target, prop) {
      if (prop === 'then') return undefined; // not a thenable
      if (typeof prop === 'symbol') return Reflect.get(target, prop);
      if (prop in target) return Reflect.get(target, prop);
      if (!cache.has(prop)) cache.set(prop, autoStub());
      return cache.get(prop);
    },
  });
}

/** A db stub so the handler groups gated on `services.db` register too. */
function stubDb() {
  const statement = {
    run: vi.fn(() => ({ changes: 0 })),
    get: vi.fn(() => undefined),
    all: vi.fn(() => []),
    iterate: vi.fn(() => [][Symbol.iterator]()),
  };
  return {
    prepare: vi.fn(() => statement),
    exec: vi.fn(),
    get: vi.fn(() => undefined),
    all: vi.fn(() => []),
    run: vi.fn(() => ({ changes: 0 })),
    isConnected: () => true,
    transaction: (fn: (...args: unknown[]) => unknown) => fn,
    withTransaction: (fn: () => unknown) => fn(),
  };
}

function stubServices(): any {
  const fixed: Record<string, unknown> = {
    db: stubDb(),
    kgUserService: null,
  };
  const cache = new Map<PropertyKey, unknown>();
  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (typeof prop === 'symbol' || prop === 'then') return undefined;
        if (prop in fixed) return fixed[prop];
        if (!cache.has(prop)) cache.set(prop, autoStub());
        return cache.get(prop);
      },
      has: () => true,
    }
  );
}

const fakeWindow = {
  isDestroyed: () => false,
  webContents: { send: vi.fn(), on: vi.fn() },
  on: vi.fn(),
};

/**
 * A plugin context around the real factory. Every host service is an
 * auto-stub; `ipcFactory` is the real factory, wrapped only to record which
 * plugin registered each channel; `settings.get` answers "no stored value"
 * (so every plugin takes its defaults, and the registry's `enabled` check
 * passes); `db` is the stub db so db-gated plugin features register too.
 */
function pluginContext(
  name: string,
  factory: IPCHandlerFactory,
  origins: Map<string, string>
): any {
  const ipcFactory = new Proxy(factory, {
    get(target, prop) {
      if (prop === 'register') {
        return (config: { channel: string }) => {
          origins.set(config.channel, `plugin:${name}`);
          return target.register(config as never);
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const settings = {
    get: vi.fn(async () => undefined),
    set: vi.fn(async () => undefined),
    getAll: vi.fn(async () => ({})),
    delete: vi.fn(async () => undefined),
  };
  const fixed: Record<string, unknown> = {
    ipcFactory,
    settings,
    db: stubDb(),
    captureReconciler: null,
    contactSync: null,
  };
  const cache = new Map<PropertyKey, unknown>();
  return new Proxy(
    {},
    {
      get(_t, prop) {
        if (typeof prop === 'symbol' || prop === 'then') return undefined;
        if (prop in fixed) return fixed[prop];
        if (!cache.has(prop)) cache.set(prop, autoStub());
        return cache.get(prop);
      },
      has: () => true,
    }
  );
}

/**
 * The plugins exactly as the app loads them: the shipped list
 * (`createBuiltinPlugins`, the composition root's own list) through a real
 * `PluginRegistry`, whose `loadAll` applies the AD-31 hidden list and runs
 * each plugin's real `onLoad`. A plugin added to the app therefore lands in
 * the census with no change here. A plugin that fails to load fails the boot
 * loudly: a silently missing plugin would shrink the census.
 */
async function loadPlugins(
  factory: IPCHandlerFactory,
  hiddenSources: readonly string[],
  plugins: Plugin[]
): Promise<{ origins: Map<string, string>; registry: PluginRegistry }> {
  const registry = new PluginRegistry({ hidden: hiddenSources });
  const loadErrors = new Map<string, unknown>();
  for (const plugin of plugins) {
    // The registry logs and swallows a failed onLoad; keep the cause.
    const onLoad = plugin.onLoad.bind(plugin);
    plugin.onLoad = async (ctx) => {
      try {
        await onLoad(ctx);
      } catch (error) {
        loadErrors.set(plugin.name, error);
        throw error;
      }
    };
    registry.register(plugin);
  }
  const origins = new Map<string, string>();
  // The app ships for macOS, and some plugins skip onLoad elsewhere
  // (apple-contacts). Load as the shipped platform wherever the suite runs,
  // so the census is production's on a Linux CI runner too.
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  try {
    await registry.loadAll((name) => pluginContext(name, factory, origins));
  } finally {
    Object.defineProperty(process, 'platform', platform);
  }
  const failed = registry
    .listPlugins()
    .filter((p) => p.status !== 'loaded' && p.status !== 'hidden');
  if (failed.length > 0) {
    throw new Error(
      `plugins failed to load in the contract boot: ${failed
        .map((p) => {
          const cause = loadErrors.get(p.name);
          return `${p.name} (${p.status}: ${cause instanceof Error ? (cause.stack ?? cause.message) : String(cause)})`;
        })
        .join('; ')}`
    );
  }
  return { origins, registry };
}

export interface MainBoot {
  channels: Map<string, RegisteredChannel>;
  factories: IPCHandlerFactory[];
  plugins: PluginRegistry;
  /** The auto-stub services the core handlers were registered with. */
  services: unknown;
}

/** Origin tag for channels handled inline in src/main/index.ts. */
export const MAIN_INDEX_ORIGIN = 'main/index.ts (inline)';

/**
 * src/main/index.ts registers a few channels with inline `ipcMain.handle`
 * closures during app start-up (system:getAppInfo, version:getInfo, …).
 * Booting that module is not possible in a unit test, so these channels are
 * read from its source: registration is proven against the real file, and a
 * labelled stub answers the invoke. No schema exists and no envelope is
 * claimed for them.
 */
export function mainIndexChannels(): string[] {
  const source = readFileSync(
    join(__dirname, '../../../../src/main/index.ts'),
    'utf8'
  );
  return [...source.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)].map(
    (m) => m[1]
  );
}

/** The AD-31 list production ships (pinned to HIDDEN_SOURCES elsewhere). */
export const PRODUCTION_HIDDEN_SOURCES = DEFAULT_HIDDEN_SOURCES;

/**
 * Boot the main side with an AD-31 hidden list. `PRODUCTION_HIDDEN_SOURCES`
 * is production (only apple-contacts loads); `[]` registers every family in
 * the tree. `extraPlugins` are loaded after the shipped ones (guard tests).
 */
export async function bootMain(
  hiddenSources: readonly string[],
  extraPlugins: Plugin[] = []
): Promise<MainBoot> {
  setHiddenSources(hiddenSources);
  mainHandlers.clear();

  const schemas = new Map<string, ZodType | undefined>();
  const realRegister = IPCHandlerFactory.prototype.register;
  const spy = vi
    .spyOn(IPCHandlerFactory.prototype, 'register')
    .mockImplementation(function (this: IPCHandlerFactory, config: any) {
      schemas.set(config.channel, config.schema);
      return realRegister.call(this, config);
    } as any);

  try {
    registerEarlyStubHandlers();
    const early = new Set(mainHandlers.keys());

    const services = stubServices();
    await registerHandlersWithFactory(services, fakeWindow as never);
    const core = new Set(schemas.keys());

    const pluginFactory = new IPCHandlerFactory(userSessionManager as never);
    const { origins: pluginOrigins, registry: plugins } = await loadPlugins(
      pluginFactory,
      hiddenSources,
      [...createBuiltinPlugins(), ...extraPlugins]
    );

    const inline = new Set<string>();
    for (const channel of mainIndexChannels()) {
      if (mainHandlers.has(channel)) continue;
      inline.add(channel);
      mainHandlers.set(channel, async () => ({
        success: true,
        data: { stub: MAIN_INDEX_ORIGIN },
      }));
    }

    const channels = new Map<string, RegisteredChannel>();
    for (const channel of mainHandlers.keys()) {
      const origin =
        pluginOrigins.get(channel) ??
        (inline.has(channel)
          ? MAIN_INDEX_ORIGIN
          : core.has(channel)
            ? 'core'
            : early.has(channel)
              ? 'early'
              : 'other');
      channels.set(channel, {
        channel,
        schema: schemas.get(channel),
        origin,
      });
    }
    return { channels, factories: [pluginFactory], plugins, services };
  } finally {
    spy.mockRestore();
  }
}

export async function shutdownMain(boot: MainBoot): Promise<void> {
  await boot.plugins.unloadAll();
  for (const f of boot.factories) f.unregisterAll();
  await shutdownHandlers();
  mainHandlers.clear();
}

/**
 * Renderer side: load the real preload once, and publish `window.kg` for the
 * typed clients (createIPCClient checks `window.kg` at call time).
 */
export async function bootRenderer(): Promise<Record<string, any>> {
  if (!exposed.kg) {
    await import('../../../../src/main/preload');
  }
  const kg = exposed.kg as Record<string, any>;
  // In the renderer `window === globalThis`; call sites use both spellings.
  (globalThis as any).kg = kg;
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, {
    kg,
    electron: exposed.electron,
  });
  return kg;
}

/** Every function path under `window.kg`, e.g. `merge.execute`. */
export function listPreloadFunctions(kg: Record<string, any>): string[] {
  const out: string[] = [];
  const walk = (node: Record<string, any>, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'function') out.push(path);
      else if (value && typeof value === 'object') walk(value, path);
    }
  };
  walk(kg, '');
  return out.sort();
}

/**
 * Wrap `window.kg` so every preload function call is recorded by path; the
 * coverage guard uses it to prove each exposed function ran in some case.
 */
export function instrumentPreload(
  kg: Record<string, any>,
  calls: Set<string>
): void {
  const wrap = (node: Record<string, any>, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'function') {
        node[key] = function (this: unknown, ...args: unknown[]) {
          calls.add(path);
          return value.apply(this, args);
        };
      } else if (value && typeof value === 'object') wrap(value, path);
    }
  };
  wrap(kg, '');
}
