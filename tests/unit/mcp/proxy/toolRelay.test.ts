// SPDX-License-Identifier: EUPL-1.2
/** The proxy's `tools/list` and `tools/call` relay (Story 70.5). */
import { describe, it, expect, vi } from 'vitest';
import {
  PROXY_REFUSAL_MESSAGES,
  createToolRelay,
  proxyToolList,
} from '../../../../src/mcp/proxy/toolRelay';
import catalogSnapshot from '../../../../src/mcp/proxy/catalogSnapshot.json';
import { readAgentErrorCode } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { LedgerCallOutcome } from '../../../../src/mcp/proxy/ledgerClient';

function relayWith(outcome: LedgerCallOutcome) {
  const callLedger = vi.fn(async () => outcome);
  const startPersonalflow = vi.fn(async () => ({
    content: [{ type: 'text', text: 'started' }],
  }));
  const log = vi.fn();
  const relay = createToolRelay({
    profile: 'full',
    callLedger,
    startPersonalflow,
    log,
  });
  return { relay, callLedger, startPersonalflow, log };
}

describe('proxyToolList', () => {
  it('is the profile snapshot plus start-personalflow', () => {
    const names = proxyToolList('full').map((t) => t.name);
    expect(names).toEqual([
      ...catalogSnapshot.full.tools.map((t) => t.name),
      'start-personalflow',
    ]);
    expect(proxyToolList('slim').map((t) => t.name)).toEqual([
      ...catalogSnapshot.slim.tools.map((t: { name: string }) => t.name),
      'start-personalflow',
    ]);
  });
});

describe('createToolRelay', () => {
  it('relays a ledger result unchanged and logs name + outcome only', async () => {
    const ledgerResult = {
      content: [{ type: 'text', text: '{"contacts":[{"first_name":"Ada"}]}' }],
      _meta: { via: 'PersonalFLOW' },
    };
    const { relay, callLedger, log } = relayWith({
      kind: 'result',
      result: ledgerResult,
    });
    const result = await relay.callTool('find-contacts', { query: 'Ada' });

    expect(result).toBe(ledgerResult);
    expect(callLedger).toHaveBeenCalledWith({
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });
    expect(log).toHaveBeenCalledWith(
      'PersonalFLOW proxy: tool find-contacts answered ok.'
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('Ada');
  });

  it('forwards an unknown name so the ledger refuses it, and never logs it', async () => {
    const refusal = {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: { code: 'NOT_AVAILABLE_TO_HOSTS', message: 'no' },
          }),
        },
      ],
      isError: true,
      _meta: { via: 'PersonalFLOW' },
    };
    const { relay, callLedger, log } = relayWith({
      kind: 'result',
      result: refusal,
    });
    await relay.callTool('evil\nname@example.com', undefined);
    expect(callLedger).toHaveBeenCalledWith({ name: 'evil\nname@example.com' });
    expect(log).toHaveBeenCalledWith(
      'PersonalFLOW proxy: tool unknown tool answered NOT_AVAILABLE_TO_HOSTS.'
    );
  });

  it('logs an untyped isError result as error', async () => {
    const { relay, log } = relayWith({
      kind: 'result',
      result: { content: [], isError: true },
    });
    await relay.callTool('find-contacts', {});
    expect(log).toHaveBeenCalledWith(
      'PersonalFLOW proxy: tool find-contacts answered error.'
    );
  });

  it.each([
    'LEDGER_NOT_RUNNING',
    'MCP_DISABLED',
    'PROTOCOL_MISMATCH',
    'TIMEOUT',
  ] as const)('turns a %s refusal into a typed, marked error', async (code) => {
    const { relay } = relayWith({ kind: 'refused', code });
    const result = await relay.callTool('find-contacts', {});
    expect(readAgentErrorCode(result)).toBe(code);
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
    expect(JSON.stringify(result)).toContain(
      JSON.stringify(PROXY_REFUSAL_MESSAGES[code]).slice(1, -1)
    );
  });

  // Story 77.1: propose-contact is served to hosts; with the app down the
  // proxy answers it LEDGER_NOT_RUNNING like every data tool (70.5).
  it('lists propose-contact and answers it LEDGER_NOT_RUNNING when the app is down', async () => {
    expect(proxyToolList('full').map((t) => t.name)).toContain(
      'propose-contact'
    );
    const { relay, callLedger } = relayWith({
      kind: 'refused',
      code: 'LEDGER_NOT_RUNNING',
    });
    const result = await relay.callTool('propose-contact', {
      email: 'ada@example.com',
    });
    expect(callLedger).toHaveBeenCalledTimes(1);
    expect(readAgentErrorCode(result)).toBe('LEDGER_NOT_RUNNING');
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
  });

  // Story 77.3: propose-batch relays the same way; nothing new in the proxy.
  it('lists propose-batch and answers it LEDGER_NOT_RUNNING when the app is down', async () => {
    expect(proxyToolList('full').map((t) => t.name)).toContain('propose-batch');
    const { relay, callLedger } = relayWith({
      kind: 'refused',
      code: 'LEDGER_NOT_RUNNING',
    });
    const result = await relay.callTool('propose-batch', {
      items: [{ email: 'ada@example.com' }],
    });
    expect(callLedger).toHaveBeenCalledTimes(1);
    expect(readAgentErrorCode(result)).toBe('LEDGER_NOT_RUNNING');
  });

  it('PROTOCOL_MISMATCH tells the user to restart the assistant', () => {
    expect(PROXY_REFUSAL_MESSAGES.PROTOCOL_MISMATCH).toMatch(
      /Restart your assistant/
    );
  });

  it('routes start-personalflow to the proxy, never the ledger, with the marker', async () => {
    const { relay, callLedger, startPersonalflow } = relayWith({
      kind: 'result',
      result: {},
    });
    const result = await relay.callTool('start-personalflow', {});
    expect(startPersonalflow).toHaveBeenCalledTimes(1);
    expect(callLedger).not.toHaveBeenCalled();
    expect(result).toEqual({
      content: [{ type: 'text', text: 'started' }],
      _meta: { via: 'PersonalFLOW' },
    });
  });

  it('listTools serves the snapshot without touching the ledger', () => {
    const { relay, callLedger } = relayWith({ kind: 'result', result: {} });
    expect(relay.listTools()).toEqual(proxyToolList('full'));
    expect(callLedger).not.toHaveBeenCalled();
  });
});
