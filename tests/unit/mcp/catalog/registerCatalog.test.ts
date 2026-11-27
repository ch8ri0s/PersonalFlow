// SPDX-License-Identifier: EUPL-1.2
/**
 * Catalog-driven registration on a real McpServer (Story 69.3).
 *
 * - Drift, both directions: every catalog entry is registered and bound to a
 *   handler; nothing is registered that the catalog does not define.
 * - Registration is pure: it reads neither the services nor the gate.
 * - Retired and unknown names are refused with NOT_AVAILABLE_TO_HOSTS and
 *   audited "not available to hosts" exactly once.
 * - With a tool off in the `legacy-unnamed` grant, the full profile is still
 *   listed and a call returns TOOL_OFF (Story 71.3 host gate).
 * - The host gate is asked once per call with the tool's name and class; the
 *   end-relationship tool has its own mode, and the writer lock still
 *   refuses writes.
 * - serverInfo.version is package.json's version.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

// serverInfo reads package.json from disk at import time; the shared setup's
// `fs` mock would hide it.
vi.unmock('fs');
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AGENT_CATALOG } from '../../../../src/mcp/catalog';
import { AGENT_TOOL_HANDLERS } from '../../../../src/mcp/catalog/handlers';
import { registerCatalog } from '../../../../src/mcp/catalog/registerCatalog';
import {
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
  type GatedTool,
} from '../../../../src/mcp/consent';
import { END_RELATION_OFF_MESSAGE } from '../../../../src/mcp/hostGrantMessages';
import { createHeadlessHostGate } from '../../../../src/mcp/hostGrantGate';
import { acquireElectronWriterLock } from '../../../../src/database/dbWriterLock';
import {
  MCP_SERVER_INFO,
  resolveServerVersion,
} from '../../../../src/mcp/serverInfo';
import { readAgentErrorCode } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  auditEntries,
  startCatalogServer,
  type CatalogTestServer,
} from './catalogTestServer';

// The shared setup mocks `fs`; read the real tree through CJS require.
const require_ = createRequire(import.meta.url);
const { readFileSync, mkdtempSync, writeFileSync, rmSync } =
  require_('node:fs');
const { tmpdir } = require_('node:os');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

const CATALOG_NAMES = AGENT_CATALOG.map((e) => e.name).sort((a, b) =>
  a.localeCompare(b)
);

/** A headless host gate over a fixed `legacy-unnamed` grant. */
function enabledGate(toolModes: Record<string, string>) {
  return createHeadlessHostGate({
    readState: async () => ({
      state: 'enabled',
      row: {
        host_id: 'legacy-unnamed',
        display_name: null,
        tool_modes: toolModes,
        merge_mode: 'off',
        redacted_fields: [],
        summaries_only: false,
        created_at: 't',
        updated_at: 't',
      },
    }),
  });
}

/** A value whose every property access throws — proves nothing reads it. */
function untouchable(label: string): any {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        throw new Error(`registration read ${label}.${String(prop)}`);
      },
    }
  );
}

describe('registerCatalog drift guard', () => {
  it('registers every catalog entry and nothing else', () => {
    const registered: string[] = [];
    const server: any = {
      registerTool: (name: string) => registered.push(name),
      server: {
        _requestHandlers: new Map([['tools/call', async () => ({})]]),
        setRequestHandler: vi.fn(),
      },
    };

    const returned = registerCatalog(server, {} as any, {} as any, 'full');

    const orphanEntries = CATALOG_NAMES.filter((n) => !registered.includes(n));
    const orphanRegistrations = registered.filter(
      (n) => !CATALOG_NAMES.includes(n)
    );
    expect(
      orphanEntries,
      `catalog entries never registered: ${orphanEntries}`
    ).toEqual([]);
    expect(
      orphanRegistrations,
      `registered tools with no catalog entry: ${orphanRegistrations}`
    ).toEqual([]);
    expect([...returned].sort()).toEqual(CATALOG_NAMES);
  });

  it('binds a handler to every catalog entry and to nothing else', () => {
    const bound = Object.keys(AGENT_TOOL_HANDLERS).sort();

    const unbound = CATALOG_NAMES.filter((n) => !bound.includes(n));
    const stray = bound.filter((n) => !CATALOG_NAMES.includes(n));
    expect(unbound, `catalog entries without a handler: ${unbound}`).toEqual(
      []
    );
    expect(stray, `handlers without a catalog entry: ${stray}`).toEqual([]);
  });

  it('reads neither the services nor the gate while registering', () => {
    const server: any = {
      registerTool: vi.fn(),
      server: {
        _requestHandlers: new Map([['tools/call', async () => ({})]]),
        setRequestHandler: vi.fn(),
      },
    };

    expect(() =>
      registerCatalog(
        server,
        untouchable('services'),
        untouchable('gate'),
        'full'
      )
    ).not.toThrow();
    expect(server.registerTool).toHaveBeenCalledTimes(AGENT_CATALOG.length);
  });
});

describe('calls through a real server', () => {
  let running: CatalogTestServer | null = null;

  afterEach(async () => {
    await running?.close();
    running = null;
  });

  it.each(['delete-contact', 'merge-contacts', 'no-such-tool'])(
    'refuses %s with NOT_AVAILABLE_TO_HOSTS and audits it once',
    async (name) => {
      running = await startCatalogServer();

      const result = await running.client.callTool({
        name,
        arguments: { id: 'c-secret' },
      });

      expect(result.isError).toBe(true);
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');

      const entries = auditEntries(running.audit);
      expect(entries).toHaveLength(1);
      expect(entries[0].meta.reason).toBe('not available to hosts');
      expect(entries[0].meta.tool_name_shape).toBe(`string(${name.length})`);
      // Shape only: neither the name nor an argument value is stored.
      const serialized = JSON.stringify(running.audit.logEvent.mock.calls);
      expect(serialized).not.toContain(name);
      expect(serialized).not.toContain('c-secret');
    }
  );

  it('lists the full profile and refuses a read with TOOL_OFF when the tool is off', async () => {
    const gate = enabledGate({ 'find-contacts': 'off' });
    const searchService = { search: vi.fn() };
    running = await startCatalogServer({ gate, services: { searchService } });

    const { tools } = await running.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(CATALOG_NAMES);

    const result = await running.client.callTool({
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });
    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(searchService.search).not.toHaveBeenCalled();

    // The refusal is audited with its code.
    const [entry] = auditEntries(running.audit);
    expect(entry.meta).toMatchObject({
      tool: 'find-contacts',
      class: 'read',
      error_code: 'TOOL_OFF',
    });
  });

  it('asks the gate with the tool name and its class (propose-only)', async () => {
    const asked: GatedTool[] = [];
    running = await startCatalogServer({
      gate: {
        check: async (tool) => {
          asked.push(tool);
          return enabledGate({ 'propose-contact': 'off' }).check(tool);
        },
      },
    });

    const result = await running.client.callTool({
      name: 'propose-contact',
      arguments: { email: 'ada@example.com' },
    });

    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(asked).toEqual([{ name: 'propose-contact', class: 'propose-only' }]);
  });

  it('Story 77.3: gates propose-batch as propose-only, and refuses an empty batch', async () => {
    const asked: GatedTool[] = [];
    running = await startCatalogServer({
      gate: {
        check: async (tool) => {
          asked.push(tool);
          return enabledGate({ 'propose-batch': 'off' }).check(tool);
        },
      },
    });

    const off = await running.client.callTool({
      name: 'propose-batch',
      arguments: { items: [{ email: 'ada@example.com' }] },
    });
    expect(readAgentErrorCode(off)).toBe('TOOL_OFF');
    expect(asked).toEqual([{ name: 'propose-batch', class: 'propose-only' }]);

    const empty = await running.client.callTool({
      name: 'propose-batch',
      arguments: { items: [] },
    });
    // Headless, the SDK validates the schema first (as for every tool);
    // through the ledger dispatcher the same call answers INVALID_INPUT.
    expect(empty.isError).toBe(true);
    expect(JSON.stringify(empty)).toContain('items');
  });

  it('returns INVALID_INPUT for remove-relation without ended_on', async () => {
    const relationshipService = {
      endRelation: vi.fn(),
      deleteRelation: vi.fn(),
    };
    running = await startCatalogServer({ services: { relationshipService } });

    const result = await running.client.callTool({
      name: 'remove-relation',
      arguments: { relation_id: 'r-1' },
    });

    expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
    expect(relationshipService.endRelation).not.toHaveBeenCalled();
    expect(relationshipService.deleteRelation).not.toHaveBeenCalled();
  });

  it('runs a registered tool normally', async () => {
    const relationshipService = {
      endRelation: vi.fn().mockResolvedValue({ success: true }),
    };
    running = await startCatalogServer({ services: { relationshipService } });

    const result = await running.client.callTool({
      name: 'remove-relation',
      arguments: { relation_id: 'r-1', ended_on: '2026-06-30' },
    });

    expect(result.isError).toBeFalsy();
    expect(relationshipService.endRelation).toHaveBeenCalledWith(
      'r-1',
      '2026-06-30'
    );
  });
});

describe('legacy-unnamed host gate through a real server (Story 71.3)', () => {
  let running: CatalogTestServer | null = null;

  afterEach(async () => {
    setMcpWriterLockDbPath(null);
    await running?.close();
    running = null;
  });

  /** A new grant: no stored modes, so every tool takes its default. */
  const DEFAULTS: Record<string, string> = {};

  async function endRelation(
    gate: ReturnType<typeof createHeadlessHostGate>
  ): Promise<{ result: any; endRelation: ReturnType<typeof vi.fn> }> {
    const relationshipService = {
      endRelation: vi.fn().mockResolvedValue({ success: true }),
    };
    running = await startCatalogServer({
      gate,
      services: { relationshipService },
    });
    const result = await running.client.callTool({
      name: 'remove-relation',
      arguments: { relation_id: 'r-1', ended_on: '2026-06-30' },
    });
    return { result, endRelation: relationshipService.endRelation };
  }

  it('refuses remove-relation with TOOL_OFF on a new grant (IG1: off by default)', async () => {
    const { result, endRelation: end } = await endRelation(
      enabledGate(DEFAULTS)
    );

    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(JSON.stringify(result.content)).toContain(
      JSON.stringify(END_RELATION_OFF_MESSAGE).slice(1, -1)
    );
    expect(end).not.toHaveBeenCalled();
    const [entry] = auditEntries(running!.audit);
    expect(entry.meta).toMatchObject({
      tool: 'remove-relation',
      error_code: 'TOOL_OFF',
    });
  });

  it('runs a propose-mode write directly (divergence C until 77.6 / 70.8)', async () => {
    const { result, endRelation: end } = await endRelation(
      enabledGate({ 'remove-relation': 'propose' })
    );

    expect(result.isError).toBeFalsy();
    expect(end).toHaveBeenCalledWith('r-1', '2026-06-30');
  });

  it.each([
    ['pending', 'HOST_NOT_ENABLED'],
    ['none', 'HOST_NOT_ENABLED'],
    ['revoked', 'CONSENT_REVOKED'],
  ] as const)('a %s host is refused %s', async (state, code) => {
    const gate = createHeadlessHostGate({
      readState: async () =>
        (state === 'none'
          ? { state: 'none', row: null }
          : {
              state,
              row: {
                host_id: 'legacy-unnamed',
                display_name: null,
                tool_modes: {},
                merge_mode: 'off',
                redacted_fields: [],
                summaries_only: false,
                created_at: 't',
                updated_at: 't',
              },
            }) as any,
    });
    const { result, endRelation: end } = await endRelation(gate);
    expect(readAgentErrorCode(result)).toBe(code);
    expect(end).not.toHaveBeenCalled();
  });

  it('keeps the writer-lock refusal for an enabled write tool', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pf-remove-relation-lock-'));
    const dbPath = join(dir, 'database.db');
    writeFileSync(dbPath, '');
    try {
      acquireElectronWriterLock(dbPath, {
        pid: 4242,
        now: () => 't',
        isAlive: () => true,
      });
      setMcpWriterLockDbPath(dbPath);

      const { result, endRelation: end } = await endRelation(
        enabledGate({ 'remove-relation': 'propose' })
      );

      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(JSON.stringify(result.content)).toContain(
        JSON.stringify(WRITER_LOCK_DENIED_MESSAGE).slice(1, -1)
      );
      expect(end).not.toHaveBeenCalled();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('asks the gate exactly once per call, with each tool name and class', async () => {
    // Capture each registered callback and call it directly: input validation
    // would otherwise stop most tools before the gate when given no valid args.
    const callbacks = new Map<string, (args: unknown) => Promise<unknown>>();
    const server: any = {
      registerTool: (name: string, _def: unknown, cb: any) =>
        callbacks.set(name, cb),
      server: {
        _requestHandlers: new Map([['tools/call', async () => ({})]]),
        setRequestHandler: vi.fn(),
      },
    };
    let asked: GatedTool[] = [];
    const upgraded = enabledGate(DEFAULTS);
    const gate = {
      check: async (tool: GatedTool) => {
        asked.push(tool);
        return upgraded.check(tool);
      },
    };
    const services = new Proxy(
      {},
      {
        get() {
          throw new Error('handler reached the services');
        },
      }
    );
    registerCatalog(server, services as any, gate, 'full');

    for (const entry of AGENT_CATALOG) {
      asked = [];
      let result: unknown = null;
      try {
        result = await callbacks.get(entry.name)!({});
      } catch {
        // The handler ran and touched the stub services: the gate let it by.
      }
      expect(asked, entry.name).toEqual([
        { name: entry.name, class: entry.class },
      ]);
      if (entry.name === 'remove-relation') {
        expect(readAgentErrorCode(result), entry.name).toBe('TOOL_OFF');
      } else {
        expect(readAgentErrorCode(result), entry.name).not.toBe('TOOL_OFF');
      }
    }
  });
});

describe('serverInfo', () => {
  const pkgVersion: string = JSON.parse(
    readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')
  ).version;

  it('reports the package.json version to the client', async () => {
    const running = await startCatalogServer();
    try {
      expect(running.client.getServerVersion()).toMatchObject({
        name: 'personalflow',
        version: pkgVersion,
      });
    } finally {
      await running.close();
    }
    expect(MCP_SERVER_INFO.version).toBe(pkgVersion);
  });

  describe('resolveServerVersion', () => {
    const dirs: string[] = [];
    const makeDir = (pkg?: string): string => {
      const dir = mkdtempSync(join(tmpdir(), 'pf-serverinfo-'));
      dirs.push(dir);
      if (pkg !== undefined) writeFileSync(join(dir, 'package.json'), pkg);
      return dir;
    };
    afterEach(() => {
      for (const dir of dirs.splice(0))
        rmSync(dir, { recursive: true, force: true });
    });

    it('prefers the stamped dist-mcp/package.json next to the compiled server', () => {
      const stamped = makeDir('{"type":"commonjs","version":"9.8.7"}');
      const root = makeDir('{"version":"1.0.0"}');
      expect(resolveServerVersion([stamped, root])).toBe('9.8.7');
    });

    it('falls back past a missing, versionless or malformed file', () => {
      const missing = makeDir();
      const unstamped = makeDir('{"type":"commonjs"}');
      const malformed = makeDir('{not json');
      const root = makeDir('{"version":"2.0.4"}');
      expect(resolveServerVersion([missing, unstamped, malformed, root])).toBe(
        '2.0.4'
      );
    });

    it('returns a marked unknown version rather than throwing at startup', () => {
      expect(resolveServerVersion([makeDir()])).toBe('0.0.0-unknown');
    });
  });

  it('is what headlessServer.ts constructs its McpServer with', () => {
    const source: string = readFileSync(
      join(REPO_ROOT, 'src/mcp/headlessServer.ts'),
      'utf8'
    );
    expect(source).toContain('new McpServer({ ...MCP_SERVER_INFO })');
    expect(source).not.toMatch(/version:\s*'\d+\.\d+\.\d+'/);
  });
});
