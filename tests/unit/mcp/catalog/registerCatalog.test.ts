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
import { loadToolGate } from '../../../../src/mcp/consent';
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
