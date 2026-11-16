// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP audit logging (issue #744).
 *
 * Before this, `grep -ri audit src/mcp` returned nothing: an agent could read
 * the entire contact graph and leave no trace, so "what did the agent see
 * about my contacts?" was unanswerable. These tests pin the two properties
 * that make the audit trail trustworthy — every invocation is recorded, and
 * no contact data is recorded. The catalog-vs-registration drift guard that
 * used to live here is in tests/unit/mcp/catalog/ (Story 69.3).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  NOT_AVAILABLE_TO_HOSTS_REASON,
  createReadOnlyAuditSink,
  installAuditLogging,
  recordUnavailableToolCall,
  summarizeArgs,
  summarizeResultSize,
} from '../../../src/mcp/audit';
import { agentErrorResult } from '../../../src/shared/agentSurface/agentSurfaceTypes';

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
    expect(meta.class).toBe('read');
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

  it('takes the class from the catalog (propose-only)', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('propose-contact', {}, async () => ({ content: [] }));

    await server.handlers.get('propose-contact')!({ email: 'a@b.test' });

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta.class).toBe('propose-only');
    expect(audit.logEvent.mock.calls[0][1]).toContain('(propose-only)');
  });

  it('throws when a tool that is not in the catalog is registered', () => {
    // No `?? 'read'` fallback: an uncatalogued tool must not reach a host
    // with a guessed class (Story 69.3).
    installAuditLogging(server as any, audit as any);

    expect(() =>
      server.registerTool('brand-new-tool', {}, async () => ({ ok: true }))
    ).toThrow(/not in the catalog/);
    expect(() =>
      server.registerTool('delete-contact', {}, async () => ({ ok: true }))
    ).toThrow(/not in the catalog/);
  });

  it('records the code of a typed refusal', async () => {
    installAuditLogging(server as any, audit as any);
    server.registerTool('add-note', {}, async () =>
      agentErrorResult('TOOL_OFF', 'off')
    );

    await server.handlers.get('add-note')!({ contact_id: 'c-1' });

    const [, description, metadata] = audit.logEvent.mock.calls[0];
    const meta = JSON.parse(metadata.metadata_json);
    expect(meta.error_code).toBe('TOOL_OFF');
    // A refusal returned nothing to the agent: recorded like a throw (69.9).
    expect(meta.outcome).toBe('failed');
    expect(meta.result_bytes).toBe(0);
    expect(description).toContain('failed (TOOL_OFF)');
  });
});

describe('recordUnavailableToolCall', () => {
  it('records the reason and the name shape, never the name', async () => {
    const audit = makeAuditSink();

    await recordUnavailableToolCall(audit as any, {
      name: 'delete-contact',
      args: { id: 'c-secret-id' },
    });

    expect(audit.logEvent).toHaveBeenCalledTimes(1);
    const serialized = JSON.stringify(audit.logEvent.mock.calls[0]);
    expect(serialized).not.toContain('delete-contact');
    expect(serialized).not.toContain('c-secret-id');

    const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
    expect(meta).toMatchObject({
      tool_name_shape: 'string(14)',
      outcome: 'refused',
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
      error_code: 'NOT_AVAILABLE_TO_HOSTS',
      arg_shape: { id: 'string(11)' },
    });
    expect(NOT_AVAILABLE_TO_HOSTS_REASON).toBe('not available to hosts');
  });

  it('does not throw when the sink fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const audit = makeAuditSink();
    audit.logEvent.mockRejectedValue(new Error('gone'));

    await expect(
      recordUnavailableToolCall(audit as any, { name: 'x', args: undefined })
    ).resolves.toBeUndefined();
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
