// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP audit logging (issue #744).
 *
 * Before this, `grep -ri audit src/mcp` returned nothing: an agent could read
 * the entire contact graph and leave no trace, so "what did the agent see
 * about my contacts?" was unanswerable. These tests pin the two properties
 * that make the audit trail trustworthy — every invocation is recorded, and
 * no contact data is recorded.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The shared setup mocks `fs` globally, with `readdirSync` returning `[]`
// (tests/setup/vitest.setup.base.ts). That would make the source scan below
// find zero tools and every assertion over it pass vacuously. Loading fs
// through CJS `require` bypasses the ESM module mock, so this test reads the
// real tree. The `>= 15` floor further down is the backstop if that ever
// stops being true.
const require_ = createRequire(import.meta.url);
const { readdirSync, readFileSync, statSync } = require_('node:fs');
import {
  MCP_TOOL_CATEGORIES,
  createReadOnlyAuditSink,
  installAuditLogging,
  summarizeArgs,
  summarizeResultSize,
} from '../../../src/mcp/audit';

// Resolved from this file rather than process.cwd(), which vitest does not
// guarantee to be the repo root.
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const PLUGINS_DIR = join(REPO_ROOT, 'src/mcp/plugins');

/** Tool names as actually registered in the plugin sources. */
function registeredToolNames(
  dir: string,
  found = new Set<string>()
): Set<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      registeredToolNames(full, found);
    } else if (entry.endsWith('.ts')) {
      const source = readFileSync(full, 'utf8');
      for (const match of source.matchAll(
        /registerTool\(\s*['"]([a-z0-9-]+)['"]/g
      )) {
        found.add(match[1]);
      }
    }
  }
  return found;
}

/** Minimal stand-in for McpServer — only registerTool matters here. */
function makeServer() {
  const handlers = new Map<string, (...args: any[]) => Promise<unknown>>();
  return {
    handlers,
    registerTool: vi.fn((name: string, _config: unknown, handler: any) => {
      handlers.set(name, handler);
    }),
  };
}

function makeAuditSink(overrides: { success?: boolean } = {}) {
  return {
    logEvent: vi.fn().mockResolvedValue({ success: overrides.success ?? true }),
  };
}

describe('MCP tool categories', () => {
  it('classifies every tool the plugins register', () => {
    const registered = [...registeredToolNames(PLUGINS_DIR)].sort();

    // Guard the guard: if the registration shape changes, an empty set would
    // make the assertion below pass while checking nothing.
    expect(registered.length).toBeGreaterThanOrEqual(15);

    const unclassified = registered.filter(
      (name) => !MCP_TOOL_CATEGORIES.has(name)
    );

    expect(
      unclassified,
      unclassified.length === 0
        ? ''
        : `These MCP tools have no entry in MCP_TOOL_CATEGORIES, so their audit entries would be mislabelled: ${unclassified.join(', ')}`
    ).toEqual([]);
  });

  it('has no entries for tools that no longer exist', () => {
    const registered = registeredToolNames(PLUGINS_DIR);
    const stale = [...MCP_TOOL_CATEGORIES.keys()].filter(
      (name) => !registered.has(name)
    );

    expect(stale, `Stale category entries: ${stale.join(', ')}`).toEqual([]);
  });
});

describe('summarizeArgs', () => {
  it('records key names and coarse types, never values', () => {
    const summary = summarizeArgs({
      query: 'Ada Lovelace',
      limit: 5,
      tags: ['vip', 'client'],
      includeArchived: true,
      cursor: null,
    });

    expect(summary).toEqual({
      query: 'string(12)',
      limit: 'number',
      tags: 'array(2)',
      includeArchived: 'boolean',
      cursor: 'empty',
    });

    // The actual search term must not survive anywhere in the summary.
    expect(JSON.stringify(summary)).not.toContain('Ada');
    expect(JSON.stringify(summary)).not.toContain('vip');
  });

  it('tolerates non-object arguments', () => {
    expect(summarizeArgs(undefined)).toEqual({});
    expect(summarizeArgs('nope')).toEqual({});
  });
});

describe('summarizeResultSize', () => {
  it('measures the serialized size', () => {
    expect(summarizeResultSize({ a: 1 })).toBe(JSON.stringify({ a: 1 }).length);
  });

  it('returns -1 rather than throwing on a circular result', () => {
    const circular: any = {};
    circular.self = circular;
    expect(summarizeResultSize(circular)).toBe(-1);
  });
});

describe('installAuditLogging', () => {
  let server: ReturnType<typeof makeServer>;
  let audit: ReturnType<typeof makeAuditSink>;

  beforeEach(() => {
    server = makeServer();
    audit = makeAuditSink();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('records an entry for a successful invocation', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('find-contacts', {}, async () => ({ contacts: [] }));

    await server.handlers.get('find-contacts')!({ query: 'ada' });

    expect(audit.logEvent).toHaveBeenCalledTimes(1);
    const [eventType, description, metadata] = audit.logEvent.mock.calls[0];
    expect(eventType).toBe('data_access');
    expect(description).toContain('find-contacts');
    expect(metadata.integration).toBe('mcp');

    const meta = JSON.parse(metadata.metadata_json);
    expect(meta.tool).toBe('find-contacts');
    expect(meta.category).toBe('read');
    expect(meta.outcome).toBe('succeeded');
    expect(meta.arg_shape).toEqual({ query: 'string(3)' });
  });

  it('returns the tool result unchanged', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('get-contact', {}, async () => ({ id: 'c-1' }));

    const result = await server.handlers.get('get-contact')!({ id: 'c-1' });

    expect(result).toEqual({ id: 'c-1' });
  });

  it('never writes argument values into the audit entry', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('find-contacts', {}, async () => ({ contacts: [] }));

    await server.handlers.get('find-contacts')!({
      query: 'ada.lovelace@example.com',
    });

    const serialized = JSON.stringify(audit.logEvent.mock.calls[0]);
    expect(serialized).not.toContain('ada.lovelace@example.com');
    expect(serialized).not.toContain('example.com');
  });

  it('records a failed invocation and rethrows', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('delete-contact', {}, async () => {
      throw new Error('boom');
    });

    await expect(
      server.handlers.get('delete-contact')!({ id: 'c-1' })
    ).rejects.toThrow('boom');

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.outcome).toBe('failed');
    expect(meta.category).toBe('delete');
    expect(meta.result_bytes).toBe(0);
  });

  it('does not fail the tool call when the audit write fails', async () => {
    // The invocation has already happened; withholding its result would hide
    // data from the user without un-disclosing anything to the agent. The
    // fail-closed decision is whether the agent may connect at all (#736).
    audit = makeAuditSink({ success: false });
    installAuditLogging(server as any, audit as any);
    server.registerTool('get-contact', {}, async () => ({ id: 'c-1' }));

    await expect(
      server.handlers.get('get-contact')!({ id: 'c-1' })
    ).resolves.toEqual({ id: 'c-1' });

    expect(console.error).toHaveBeenCalled();
  });

  it('does not fail the tool call when the audit sink throws', async () => {
    audit.logEvent.mockRejectedValue(new Error('audit db gone'));
    installAuditLogging(server as any, audit as any);
    server.registerTool('get-contact', {}, async () => ({ id: 'c-1' }));

    await expect(
      server.handlers.get('get-contact')!({ id: 'c-1' })
    ).resolves.toEqual({ id: 'c-1' });
  });

  it('audits a tool registered after installation without extra work', async () => {
    // The property that keeps this from rotting: instrumentation wraps
    // registerTool, so tool number eighteen is covered automatically.
    installAuditLogging(server as any, audit as any);
    server.registerTool('brand-new-tool', {}, async () => ({ ok: true }));

    await server.handlers.get('brand-new-tool')!({});

    expect(audit.logEvent).toHaveBeenCalledTimes(1);
    expect(audit.logEvent.mock.calls[0][1]).toContain('brand-new-tool');
  });
});

describe('createReadOnlyAuditSink', () => {
  // AD-2: with another process holding the writer lock, the audit entity
  // cannot be written. The sink must not pretend it was, and must not flood
  // stderr with one identical line per tool call.
  it('reports success and prints exactly one stderr notice across calls', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {});
    const sink = createReadOnlyAuditSink();

    await expect(sink.logEvent('data_access', 'first')).resolves.toEqual({
      success: true,
    });
    await sink.logEvent('data_access', 'second');

    expect(stderr).toHaveBeenCalledTimes(1);
    expect(String(stderr.mock.calls[0][0])).toContain(
      'audit entries are not recorded'
    );
    // stdout is the JSON-RPC wire (ADR-0037).
    expect(stdout).not.toHaveBeenCalled();
    stderr.mockRestore();
    stdout.mockRestore();
  });

  it('gives each process-level sink its own notice', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

    await createReadOnlyAuditSink().logEvent('data_access', 'a');
    await createReadOnlyAuditSink().logEvent('data_access', 'b');

    expect(stderr).toHaveBeenCalledTimes(2);
    stderr.mockRestore();
  });
});
