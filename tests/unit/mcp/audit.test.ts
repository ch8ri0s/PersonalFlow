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
import {
  NOT_AVAILABLE_TO_HOSTS_REASON,
  createReadOnlyAuditSink,
  installAuditLogging,
  recordRefusal,
  summarizeArgs,
  summarizeResultSize,
} from '../../../src/mcp/audit';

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
    server.registerTool('add-contact', {}, async () => {
      throw new Error('boom');
    });

    await expect(
      server.handlers.get('add-contact')!({ first_name: 'Ada' })
    ).rejects.toThrow('boom');

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.outcome).toBe('failed');
    expect(meta.class).toBe('write');
    expect(meta.category).toBe('write');
    expect(meta.result_bytes).toBe(0);
  });

  it('records the catalog class, not only the gate category', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('propose-contact', {}, async () => ({ content: [] }));

    await server.handlers.get('propose-contact')!({ email: 'a@b.c' });

    const [, description, metadata] = audit.logEvent.mock.calls[0];
    expect(description).toContain('(propose-only)');
    const meta = JSON.parse(metadata.metadata_json);
    expect(meta.class).toBe('propose-only');
    expect(meta.category).toBe('write');
  });

  it('flags an error result (e.g. a consent refusal) without calling it a failure', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('add-note', {}, async () => ({
      content: [{ type: 'text', text: 'disabled' }],
      isError: true,
    }));

    await server.handlers.get('add-note')!({ contact_id: 'c-1' });

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.outcome).toBe('succeeded');
    expect(meta.is_error).toBe(true);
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

  it('audits every catalog tool registered after installation without extra work', async () => {
    // The property that keeps this from rotting: instrumentation wraps
    // registerTool, so tool number nineteen is covered automatically.
    installAuditLogging(server as any, audit as any);
    server.registerTool('gap-analysis', {}, async () => ({ ok: true }));

    await server.handlers.get('gap-analysis')!({});

    expect(audit.logEvent).toHaveBeenCalledTimes(1);
    expect(audit.logEvent.mock.calls[0][1]).toContain('gap-analysis');
  });

  it('throws at registration for a name with no catalog entry, never defaulting to read', () => {
    installAuditLogging(server as any, audit as any);

    expect(() =>
      server.registerTool('brand-new-tool', {}, async () => ({ ok: true }))
    ).toThrow(/Unknown agent tool "brand-new-tool"/);
    expect(() =>
      server.registerTool('delete-contact', {}, async () => ({ ok: true }))
    ).toThrow(/delete-contact/);
    expect(server.handlers.has('brand-new-tool')).toBe(false);
  });
});

describe('recordRefusal', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('records a retired name as refused, with the reason and no class', async () => {
    const audit = makeAuditSink();

    await recordRefusal(audit as any, {
      name: 'delete-contact',
      args: { contact_id: 'c-1', confirm: true },
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
    });

    const [eventType, description, metadata] = audit.logEvent.mock.calls[0];
    expect(eventType).toBe('data_access');
    expect(description).toContain('"delete-contact"');
    expect(description).toContain('not available to hosts');
    const meta = JSON.parse(metadata.metadata_json);
    expect(meta).toMatchObject({
      tool: 'delete-contact',
      class: null,
      category: null,
      outcome: 'refused',
      reason: 'not available to hosts',
      arg_shape: { contact_id: 'string(3)', confirm: 'boolean' },
      result_bytes: 0,
    });
  });

  it('keeps the catalog class of a known name refused for this session', async () => {
    const audit = makeAuditSink();

    await recordRefusal(audit as any, {
      name: 'add-contact',
      args: {},
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
    });

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.class).toBe('write');
    expect(meta.category).toBe('write');
  });

  it('records an unrecognized agent-chosen name as "unrecognized", never verbatim', async () => {
    const audit = makeAuditSink();
    const secret = 'ada.lovelace@example.com-' + 'x'.repeat(500);

    await recordRefusal(audit as any, {
      name: secret,
      args: undefined,
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
    });

    const [, description, metadata] = audit.logEvent.mock.calls[0];
    expect(description).toContain('"unrecognized"');
    expect(JSON.stringify(audit.logEvent.mock.calls[0])).not.toContain(
      'lovelace'
    );
    const meta = JSON.parse(metadata.metadata_json);
    expect(meta.tool).toBe('unrecognized');
    expect(meta.class).toBeNull();
  });

  it('records merge-contacts, a known retired name, in clear', async () => {
    const audit = makeAuditSink();

    await recordRefusal(audit as any, {
      name: 'merge-contacts',
      args: {},
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
    });

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.tool).toBe('merge-contacts');
  });

  it('caps the argument shape at 20 keys of at most 40 characters', async () => {
    const audit = makeAuditSink();
    const args = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`${i}-${'k'.repeat(60)}`, i])
    );

    await recordRefusal(audit as any, {
      name: 'delete-contact',
      args,
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
    });

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    const keys = Object.keys(meta.arg_shape);
    expect(keys).toHaveLength(20);
    for (const key of keys) expect(key.length).toBeLessThanOrEqual(40);
  });

  it('reports, but survives, an audit write failure', async () => {
    const audit = makeAuditSink({ success: false });

    await expect(
      recordRefusal(audit as any, {
        name: 'merge-contacts',
        args: {},
        reason: NOT_AVAILABLE_TO_HOSTS_REASON,
      })
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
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
