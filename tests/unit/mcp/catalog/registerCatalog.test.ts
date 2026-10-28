// SPDX-License-Identifier: EUPL-1.2
/**
 * Catalog-driven registration on a real McpServer (Story 69.3).
 *
 * - Drift, both directions: every catalog entry is registered and bound to a
 *   handler; nothing is registered that the catalog does not define.
 * - Registration is pure: it reads neither the services nor the gate.
 * - Retired and unknown names are refused with NOT_AVAILABLE_TO_HOSTS and
 *   audited "not available to hosts" exactly once.
 * - With read consent off, the full profile is still listed and a read call
 *   returns TOOL_OFF.
 * - remove-relation also needs mcp_allow_delete (interim override, PO decision
 *   2026-10-28), checked after the write gate; no other tool consults it.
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
import {
  INTERIM_EXTRA_GATES,
  registerCatalog,
} from '../../../../src/mcp/catalog/registerCatalog';
import {
  END_RELATION_OFF_MESSAGE,
  loadToolGate,
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
  type GatedToolCategory,
} from '../../../../src/mcp/consent';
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

const CATALOG_NAMES = AGENT_CATALOG.map((e) => e.name).sort();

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

  it('lists the full profile and refuses a read with TOOL_OFF when read consent is off', async () => {
    const settingsService = {
      getSetting: vi.fn(async (key: string) =>
        key === 'mcp_allow_read'
          ? { success: true, data: false }
          : { success: false, error: 'not found' }
      ),
    };
    const gate = await loadToolGate(settingsService as any);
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

  it('gates propose-only as a write', async () => {
    const asked: string[] = [];
    running = await startCatalogServer({
      gate: {
        allows: () => true,
        check: async (category) => {
          asked.push(category);
          return false;
        },
      },
    });

    const result = await running.client.callTool({
      name: 'propose-contact',
      arguments: { email: 'ada@example.com' },
    });

    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(asked).toEqual(['write']);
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

describe('remove-relation interim delete gate', () => {
  let running: CatalogTestServer | null = null;

  afterEach(async () => {
    setMcpWriterLockDbPath(null);
    await running?.close();
    running = null;
  });

  /** A real gate over stored values; missing keys fall back to the defaults. */
  function gateOver(values: Record<string, boolean>) {
    return loadToolGate({
      getSetting: vi.fn(async (key: string) =>
        key in values
          ? // eslint-disable-next-line security/detect-object-injection -- test fixture
            { success: true, data: values[key] }
          : { success: false, error: 'not found' }
      ),
    } as any);
  }

  async function endRelation(
    values: Record<string, boolean>
  ): Promise<{ result: any; endRelation: ReturnType<typeof vi.fn> }> {
    const relationshipService = {
      endRelation: vi.fn().mockResolvedValue({ success: true }),
    };
    running = await startCatalogServer({
      gate: await gateOver(values),
      services: { relationshipService },
    });
    const result = await running.client.callTool({
      name: 'remove-relation',
      arguments: { relation_id: 'r-1', ended_on: '2026-06-30' },
    });
    return { result, endRelation: relationshipService.endRelation };
  }

  it('declares the override for remove-relation only', () => {
    expect(INTERIM_EXTRA_GATES).toEqual({ 'remove-relation': ['delete'] });
    // The catalog class is unchanged.
    expect(AGENT_CATALOG.find((e) => e.name === 'remove-relation')?.class).toBe(
      'write'
    );
  });

  it('refuses with TOOL_OFF when write is on and delete is off (the default)', async () => {
    const { result, endRelation: end } = await endRelation({});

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

  it('runs when write and delete are both on', async () => {
    const { result, endRelation: end } = await endRelation({
      mcp_allow_write: true,
      mcp_allow_delete: true,
    });

    expect(result.isError).toBeFalsy();
    expect(end).toHaveBeenCalledWith('r-1', '2026-06-30');
  });

  it('refuses on the write gate first when write is off', async () => {
    const { result, endRelation: end } = await endRelation({
      mcp_allow_write: false,
      mcp_allow_delete: true,
    });

    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    const text = JSON.stringify(result.content);
    expect(text).toContain('(write)');
    expect(text).not.toContain(
      JSON.stringify(END_RELATION_OFF_MESSAGE).slice(1, -1)
    );
    expect(end).not.toHaveBeenCalled();
  });

  it('keeps the writer-lock refusal ahead of the delete gate', async () => {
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

      const { result, endRelation: end } = await endRelation({
        mcp_allow_delete: true,
      });

      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(JSON.stringify(result.content)).toContain(
        JSON.stringify(WRITER_LOCK_DENIED_MESSAGE).slice(1, -1)
      );
      expect(end).not.toHaveBeenCalled();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('asks write then delete for remove-relation, and only the class category for every other tool', async () => {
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
    let asked: GatedToolCategory[] = [];
    const gate = {
      allows: () => true,
      // Delete is off; everything else is on.
      check: async (category: GatedToolCategory) => {
        asked.push(category);
        return category !== 'delete';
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
      const expected =
        entry.class === 'read'
          ? ['read']
          : entry.name === 'remove-relation'
            ? ['write', 'delete']
            : ['write'];
      expect(asked, entry.name).toEqual(expected);
      if (entry.name === 'remove-relation') {
        expect(readAgentErrorCode(result), entry.name).toBe('TOOL_OFF');
      } else {
        // mcp_allow_delete off never stops another tool.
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

  it('is what server.ts constructs its McpServer with', () => {
    const source: string = readFileSync(
      join(REPO_ROOT, 'src/mcp/server.ts'),
      'utf8'
    );
    expect(source).toContain('new McpServer({ ...MCP_SERVER_INFO })');
    expect(source).not.toMatch(/version:\s*'\d+\.\d+\.\d+'/);
  });
});
