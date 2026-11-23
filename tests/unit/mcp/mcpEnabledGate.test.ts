// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 69.9 (D2) — every MCP tool re-checks `mcp_enabled` per call.
 *
 * The panel tells the user that turning agent access off refuses the
 * assistant's next call with `MCP_DISABLED`. Before this, `server.ts` read the
 * switch once at boot and a running server kept serving. These tests register
 * the REAL agent catalog (Story 69.3) through the same `registerTool` hook the
 * server uses, flip the setting while "running", and call every registered
 * tool.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  installMcpEnabledGate,
  checkMcpEnabled,
  MCP_DISABLED_MESSAGE,
  MCP_ENABLED_UNREADABLE_MESSAGE,
} from '../../../src/mcp/consent';
import { installAuditLogging } from '../../../src/mcp/audit';
import { typedErrorResponse } from '../../../src/mcp/utils';
import { setupServerTools } from '../../../src/mcp/serverSetup';
import { registerCatalog } from '../../../src/mcp/catalog/registerCatalog';
import { catalogForProfile } from '../../../src/mcp/catalog';

type Handler = (...args: unknown[]) => Promise<any>;

/** Mirrors the real SettingsService: a missing row is `{ success, data: null }`. */
function makeLiveSettings(initial: Record<string, unknown>) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    service: {
      getSetting: vi.fn(async (key: string) => ({
        success: true,
        data: store.has(key) ? store.get(key) : null,
      })),
    } as any,
  };
}

function makeServer() {
  const handlers = new Map<string, Handler>();
  return {
    handlers,
    registerTool: vi.fn((name: string, _config: unknown, handler: Handler) => {
      handlers.set(name, handler);
    }),
    registerPrompt: vi.fn(),
    // `registerCatalog` installs its NOT_AVAILABLE_TO_HOSTS refusal on the
    // protocol's tools/call handler; a stub map is enough here.
    server: {
      _requestHandlers: new Map([['tools/call', async () => ({})]]),
      setRequestHandler: vi.fn(),
    },
  };
}

const FULL_PROFILE_NAMES = catalogForProfile('full')
  .map((entry) => entry.name)
  .sort();

const allowAllGate = {
  check: async () => null,
};

function registerRealCatalog(server: ReturnType<typeof makeServer>) {
  // Services are never reached: the gate refuses before any tool body runs.
  // A Proxy makes any accidental access fail loudly instead of silently.
  const services = new Proxy(
    {},
    {
      get: (_target, key) => {
        throw new Error(`tool body reached service "${String(key)}"`);
      },
    }
  ) as any;
  registerCatalog(server as any, services, allowAllGate, 'full');
}

function errorCode(result: any): string | undefined {
  try {
    return JSON.parse(result.content[0].text).error.code;
  } catch {
    return undefined;
  }
}

describe('typedErrorResponse', () => {
  it('carries the code as JSON inside an isError result', () => {
    const response = typedErrorResponse('MCP_DISABLED', 'off');
    expect(response.isError).toBe(true);
    expect(JSON.parse(response.content[0].text)).toEqual({
      error: { code: 'MCP_DISABLED', message: 'off' },
    });
  });
});

describe('checkMcpEnabled', () => {
  it('allows the call when mcp_enabled is true (raw or { value })', async () => {
    for (const value of [true, { value: true }]) {
      const { service } = makeLiveSettings({ mcp_enabled: value });
      await expect(checkMcpEnabled(service)).resolves.toBeNull();
    }
  });

  it('refuses with MCP_DISABLED when off, missing, or not a boolean', async () => {
    for (const settings of [
      { mcp_enabled: false },
      {},
      { mcp_enabled: 'true' },
    ]) {
      const { service } = makeLiveSettings(settings);
      const result = await checkMcpEnabled(service);
      expect(result?.isError).toBe(true);
      expect(errorCode(result)).toBe('MCP_DISABLED');
      expect(JSON.parse(result!.content[0].text).error.message).toBe(
        MCP_DISABLED_MESSAGE
      );
    }
  });

  it('fails closed when the setting cannot be read', async () => {
    const unsuccessful = {
      getSetting: vi.fn(async () => ({ success: false, error: 'locked' })),
    } as any;
    const throwing = {
      getSetting: vi.fn(async () => {
        throw new Error('db gone');
      }),
    } as any;
    for (const service of [unsuccessful, throwing]) {
      const result = await checkMcpEnabled(service);
      expect(errorCode(result)).toBe('MCP_DISABLED');
      expect(JSON.parse(result!.content[0].text).error.message).toBe(
        MCP_ENABLED_UNREADABLE_MESSAGE
      );
    }
  });
});

describe('installMcpEnabledGate', () => {
  let server: ReturnType<typeof makeServer>;
  let live: ReturnType<typeof makeLiveSettings>;

  beforeEach(async () => {
    server = makeServer();
    live = makeLiveSettings({ mcp_enabled: true });
    installMcpEnabledGate(server as any, live.service);
    registerRealCatalog(server);
  });

  it('wraps every tool the catalog registers', () => {
    // Guard the guard: an empty registry would pass the loop below vacuously.
    expect([...server.handlers.keys()].sort()).toEqual(FULL_PROFILE_NAMES);
  });

  it('refuses EVERY tool with MCP_DISABLED once access is turned off mid-session', async () => {
    live.store.set('mcp_enabled', false);

    for (const [name, handler] of server.handlers) {
      const result = await handler({}, {});
      expect(result.isError, `${name} must be refused`).toBe(true);
      expect(errorCode(result), name).toBe('MCP_DISABLED');
      // Story 72.4: the refusal carries the "via PersonalFLOW" marker.
      expect(result._meta, name).toEqual({ via: 'PersonalFLOW' });
    }
  });

  it('passes through to the tool while access is on', async () => {
    const inner = vi.fn(async () => ({ content: [] }));
    const probe = makeServer();
    installMcpEnabledGate(probe as any, live.service);
    (probe as any).registerTool('probe', {}, inner);

    await probe.handlers.get('probe')!({ a: 1 }, { extra: true });
    expect(inner).toHaveBeenCalledWith({ a: 1 }, { extra: true });

    live.store.set('mcp_enabled', false);
    inner.mockClear();
    await probe.handlers.get('probe')!({}, {});
    expect(inner).not.toHaveBeenCalled();
  });

  it('still audits a refused call when installed after the audit wrapper', async () => {
    const audited = makeServer();
    const sink = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    installAuditLogging(audited as any, sink);
    installMcpEnabledGate(audited as any, live.service);
    (audited as any).registerTool('find-contacts', {}, vi.fn());

    live.store.set('mcp_enabled', false);
    const result = await audited.handlers.get('find-contacts')!({}, {});

    expect(errorCode(result)).toBe('MCP_DISABLED');
    expect(sink.logEvent).toHaveBeenCalledTimes(1);
    const metadata = JSON.parse(sink.logEvent.mock.calls[0][2].metadata_json);
    expect(metadata.outcome).toBe('failed');
    expect(metadata.error_code).toBe('MCP_DISABLED');
    expect(metadata.result_bytes).toBe(0);
  });
});

describe('setupServerTools (server.ts wiring)', () => {
  it('gates and audits every catalog tool: MCP_DISABLED after the switch flips, refusal recorded as failed with its code', async () => {
    const server = makeServer();
    const live = makeLiveSettings({ mcp_enabled: true });
    const sink = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    // Every required service is present (so no plugin is skipped); tool
    // bodies never run because the mcp_enabled gate refuses first — before
    // the catalog's host gate is consulted.
    const services = new Proxy({} as Record<string, unknown>, {
      get: (_target, key) => {
        if (key === 'settingsService') return live.service;
        if (key === 'auditLogService') return sink;
        return {};
      },
    }) as any;

    const hostGate = { check: vi.fn(async () => null) };
    const { tools, plugins } = await setupServerTools(
      server as any,
      services,
      hostGate
    );
    expect(plugins.map((p) => p.name)).toEqual([
      'contacts',
      'relationships',
      'maintenance',
      'graph',
    ]);
    expect([...tools].sort()).toEqual(FULL_PROFILE_NAMES);
    expect([...server.handlers.keys()].sort()).toEqual(FULL_PROFILE_NAMES);

    live.store.set('mcp_enabled', false);
    for (const [name, handler] of server.handlers) {
      const result = await handler({}, {});
      expect(errorCode(result), name).toBe('MCP_DISABLED');
    }

    expect(hostGate.check).not.toHaveBeenCalled();

    expect(sink.logEvent).toHaveBeenCalledTimes(server.handlers.size);
    for (const call of sink.logEvent.mock.calls) {
      const metadata = JSON.parse(call[2].metadata_json);
      expect(metadata.outcome).toBe('failed');
      expect(metadata.error_code).toBe('MCP_DISABLED');
    }
  });
});
