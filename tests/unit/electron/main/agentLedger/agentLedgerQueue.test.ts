// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 — the agent call queue behind the ledger, driven over a real
 * Unix domain socket with the proxy-shaped client. Every row of the spec's
 * I/O matrix that needs a connection: in order, two sessions, the 32-call
 * bound (33 concurrent calls; 60 pipelined → exactly 28 `queue_full`), the
 * disconnect drop, a revoke mid-queue and non-call frames answered inline.
 *
 * Structural only: calls block on deferreds the test releases.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentLedgerServer } from '../../../../../src/electron/main/agentLedger/agentLedgerServer';
import {
  resolveLedgerEndpoint,
  type LedgerEndpointPaths,
} from '../../../../../src/electron/main/agentLedger/endpointPath';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { MAX_PENDING_AGENT_CALLS } from '../../../../../src/electron/main/agentLedger/agentCallQueue';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { computeProxyProof } from '../../../../../src/electron/main/agentLedger/helloHandshake';
import {
  LedgerTestClient,
  readKey,
  waitFor,
  type WireFrame,
} from './ledgerTestClient';

vi.unmock('fs');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/** A handler whose calls block until the test releases them. */
function blockingHandler() {
  const started: unknown[] = [];
  const releases: Array<() => void> = [];
  const refuseBusy = vi.fn(async (_context: unknown, params: unknown) => ({
    busy: true,
    params,
  }));
  const handler: AgentLedgerCallHandler = {
    catalog: async () => ({ tools: [] }),
    call: (_context, params) =>
      new Promise((resolve) => {
        started.push(params);
        releases.push(() => resolve({ done: params }));
      }),
    refuseBusy,
  };
  return {
    handler,
    started,
    refuseBusy,
    /** Releases the oldest unreleased call. */
    releaseNext() {
      const release = releases.shift();
      if (!release) throw new Error('no call is waiting');
      release();
    },
    pendingReleases: () => releases.length,
  };
}

async function receiveAll(
  client: LedgerTestClient,
  count: number
): Promise<WireFrame[]> {
  const frames: WireFrame[] = [];
  for (let i = 0; i < count; i++) frames.push(await client.receive());
  return frames;
}

describe('AgentLedgerServer call queue (Story 70.4)', () => {
  let root: string;
  let endpoint: LedgerEndpointPaths;
  let server: AgentLedgerServer;
  let handler: AgentLedgerCallHandler;
  const clients: LedgerTestClient[] = [];

  async function session(host = 'claude-code'): Promise<LedgerTestClient> {
    const client = await LedgerTestClient.connect(endpoint.socketPath);
    clients.push(client);
    await client.hello(readKey(endpoint.descriptorPath), { host });
    return client;
  }

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'pf-ledger-q-'));
    endpoint = resolveLedgerEndpoint({ userDataPath: join(root, 'ud') });
    handler = { catalog: async () => ({}), call: async () => ({}) };
    server = new AgentLedgerServer({
      endpoint,
      audit: () => ({ logEvent: async () => ({ success: true }) }),
      callHandler: () => handler,
    });
    await server.start();
  });

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server.stop();
    rmSync(root, { recursive: true, force: true });
  });

  it('runs pipelined calls one at a time and answers them 1, 2, 3', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const client = await session();
    client.send('call', { n: 1 }, 1);
    client.send('call', { n: 2 }, 2);
    client.send('call', { n: 3 }, 3);

    await waitFor(() => calls.started.length === 1);
    // Call 2 has not started while call 1 runs.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.started).toEqual([{ n: 1 }]);
    calls.releaseNext();
    await waitFor(() => calls.started.length === 2);
    expect(calls.started).toEqual([{ n: 1 }, { n: 2 }]);
    calls.releaseNext();
    await waitFor(() => calls.started.length === 3);
    calls.releaseNext();

    const frames = await receiveAll(client, 3);
    expect(frames.map((frame) => frame.id)).toEqual([1, 2, 3]);
    expect(frames[2].result).toEqual({ done: { n: 3 } });
    await waitFor(() => server.pendingCallCount === 0);
  });

  it('keeps two sessions independent: B runs while A is blocked', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const a = await session('cursor');
    const b = await session('codex-cli');
    a.send('call', { s: 'A1' }, 1);
    a.send('call', { s: 'A2' }, 2);
    await waitFor(() => calls.started.length === 1);
    b.send('call', { s: 'B1' }, 1);
    await waitFor(() => calls.started.length === 2);
    expect(calls.started).toEqual([{ s: 'A1' }, { s: 'B1' }]);
    calls.releaseNext(); // A1
    calls.releaseNext(); // B1
    await waitFor(() => calls.started.length === 3);
    calls.releaseNext(); // A2
    expect((await b.receive()).result).toEqual({ done: { s: 'B1' } });
    expect((await receiveAll(a, 2)).map((frame) => frame.id)).toEqual([1, 2]);
  });

  it('answers status and catalog at once while calls are queued, without counting them', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const client = await session();
    client.send('call', { n: 1 }, 1);
    client.send('call', { n: 2 }, 2);
    await waitFor(() => calls.started.length === 1);
    expect(server.pendingCallCount).toBe(2);

    client.send('status', undefined, 'st');
    client.send('catalog', undefined, 'cat');
    client.sendRaw('{garbage\n');
    const inline = new Map(
      (await receiveAll(client, 3)).map((frame) => [frame.id, frame])
    );
    expect([...inline.keys()].sort()).toEqual(['cat', 'st', null].sort());
    expect(inline.get('st')?.result?.ledger).toBe('running');
    expect(inline.get('cat')?.result).toEqual({ tools: [] });
    expect(inline.get(null)?.error?.code).toBe(-32700);
    expect(server.pendingCallCount).toBe(2);

    calls.releaseNext();
    await waitFor(() => calls.started.length === 2);
    calls.releaseNext();
    await receiveAll(client, 2);
  });

  it('refuses the 33rd concurrent call (any session) at once, never queued', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const a = await session('cursor');
    const b = await session('codex-cli');
    for (let i = 0; i < MAX_PENDING_AGENT_CALLS; i++) {
      (i % 2 === 0 ? a : b).send('call', { i }, i);
    }
    await waitFor(() => server.pendingCallCount === MAX_PENDING_AGENT_CALLS);

    b.send('call', { name: 'find-contacts', arguments: {} }, 'over');
    const refused = await b.receive();
    expect(refused.id).toBe('over');
    expect(refused.result).toEqual({
      busy: true,
      params: { name: 'find-contacts', arguments: {} },
    });
    expect(calls.refuseBusy).toHaveBeenCalledTimes(1);
    expect(calls.refuseBusy).toHaveBeenCalledWith(
      expect.objectContaining({ host_id: 'codex-cli' }),
      { name: 'find-contacts', arguments: {} }
    );
    expect(server.pendingCallCount).toBe(MAX_PENDING_AGENT_CALLS);

    while (calls.started.length < MAX_PENDING_AGENT_CALLS) {
      await waitFor(() => calls.pendingReleases() > 0);
      calls.releaseNext();
    }
    while (calls.pendingReleases() > 0) calls.releaseNext();
    await waitFor(() => server.pendingCallCount === 0);
    expect(calls.started).not.toContainEqual({
      name: 'find-contacts',
      arguments: {},
    });
  });

  it('answers the bare RATE_LIMITED retry hint when the handler has no refuseBusy', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    handler = {
      catalog: async () => ({}),
      call: async () => {
        await gate;
        return { ok: true };
      },
    };
    const client = await session();
    for (let i = 0; i < MAX_PENDING_AGENT_CALLS; i++) {
      client.send('call', {}, i);
    }
    await waitFor(() => server.pendingCallCount === MAX_PENDING_AGENT_CALLS);
    client.send('call', {}, 'over');
    const refused = await client.receive();
    expect(refused.id).toBe('over');
    expect(readAgentErrorCode(refused.result)).toBe('RATE_LIMITED');
    expect(JSON.stringify(refused.result)).toContain('retry_after_ms');
    release();
    await waitFor(() => server.pendingCallCount === 0);
  });

  it('still answers RATE_LIMITED when the handler’s refuseBusy throws', async () => {
    const calls = blockingHandler();
    handler = {
      ...calls.handler,
      refuseBusy: () => Promise.reject(new Error('audit down')),
    };
    const client = await session();
    for (let i = 0; i < MAX_PENDING_AGENT_CALLS; i++) {
      client.send('call', { i }, i);
    }
    await waitFor(() => server.pendingCallCount === MAX_PENDING_AGENT_CALLS);
    client.send('call', {}, 'over');
    const refused = await client.receive();
    expect(refused.id).toBe('over');
    expect(readAgentErrorCode(refused.result)).toBe('RATE_LIMITED');
    while (calls.started.length < MAX_PENDING_AGENT_CALLS) {
      await waitFor(() => calls.pendingReleases() > 0);
      calls.releaseNext();
    }
    while (calls.pendingReleases() > 0) calls.releaseNext();
    await waitFor(() => server.pendingCallCount === 0);
  });

  it('answers a revoked session CONSENT_REVOKED at once when the queue is full; refuseBusy is not called', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const other = await session('codex-cli');
    const revoked = await session('cursor');
    for (let i = 0; i < MAX_PENDING_AGENT_CALLS; i++) {
      other.send('call', { i }, i);
    }
    await waitFor(() => server.pendingCallCount === MAX_PENDING_AGENT_CALLS);
    server.revokeHost('cursor');
    expect((await revoked.receive()).method).toBe('notify');

    revoked.send('call', { name: 'find-contacts' }, 'late');
    const answer = await revoked.receive();
    expect(answer.id).toBe('late');
    expect(readAgentErrorCode(answer.result)).toBe('CONSENT_REVOKED');
    expect(calls.refuseBusy).not.toHaveBeenCalled();
    expect(server.pendingCallCount).toBe(MAX_PENDING_AGENT_CALLS);

    while (calls.started.length < MAX_PENDING_AGENT_CALLS) {
      await waitFor(() => calls.pendingReleases() > 0);
      calls.releaseNext();
    }
    while (calls.pendingReleases() > 0) calls.releaseNext();
    await waitFor(() => server.pendingCallCount === 0);
  });

  it('answers a call written in the same chunk as the hello proof', async () => {
    handler = { catalog: async () => ({}), call: async () => ({ ok: 1 }) };
    const client = await LedgerTestClient.connect(endpoint.socketPath);
    clients.push(client);
    const key = readKey(endpoint.descriptorPath);
    const { frame, client_nonce } = await client.helloStart();
    const server_nonce = frame.result?.server_nonce as string;
    const proxy_proof = computeProxyProof(key, server_nonce, client_nonce);
    client.sendRaw(
      `${JSON.stringify({ jsonrpc: '2.0', id: 'p', method: 'hello', params: { server_nonce, proxy_proof } })}\n` +
        `${JSON.stringify({ jsonrpc: '2.0', id: 'c', method: 'call', params: {} })}\n`
    );
    const frames = await receiveAll(client, 2);
    expect(frames.map((f) => f.id)).toEqual(['p', 'c']);
    expect(frames[0].result?.session_id).toEqual(expect.any(String));
    expect(frames[1].result).toEqual({ ok: 1 });
  });

  it('pipelining 60 calls on one session refuses exactly 28 with queue_full', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const client = await session();
    client.sendRaw(
      Array.from(
        { length: 60 },
        (_, i) =>
          `${JSON.stringify({ jsonrpc: '2.0', id: i, method: 'call', params: { i } })}\n`
      ).join('')
    );
    const refusals = await receiveAll(client, 28);
    expect(refusals.every((frame) => frame.result?.busy === true)).toBe(true);
    expect(calls.refuseBusy).toHaveBeenCalledTimes(28);
    // The first 32 were admitted, the last 28 refused.
    expect(refusals.map((frame) => frame.id)).toEqual(
      Array.from({ length: 28 }, (_, i) => i + 32)
    );

    let answered = 0;
    while (answered < MAX_PENDING_AGENT_CALLS) {
      await waitFor(() => calls.pendingReleases() > 0);
      calls.releaseNext();
      expect((await client.receive()).result).toEqual({
        done: { i: answered },
      });
      answered += 1;
    }
    expect(server.pendingCallCount).toBe(0);
  });

  it('drops a disconnected session’s queued calls; the executing call completes; no slot leaks', async () => {
    const calls = blockingHandler();
    let completed = 0;
    handler = {
      ...calls.handler,
      call: async (context, params) => {
        const result = await calls.handler.call(context, params);
        completed += 1;
        return result;
      },
    };
    const client = await session();
    for (let n = 1; n <= 5; n++) client.send('call', { n }, n);
    await waitFor(() => server.pendingCallCount === 5);
    await waitFor(() => calls.started.length === 1);

    client.close();
    await waitFor(() => server.sessionCount === 0);
    expect(server.pendingCallCount).toBe(1);

    calls.releaseNext();
    await waitFor(() => server.pendingCallCount === 0);
    expect(completed).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.started).toEqual([{ n: 1 }]);
  });

  it('answers every call still queued after a revoke with CONSENT_REVOKED', async () => {
    const calls = blockingHandler();
    handler = calls.handler;
    const client = await session('cursor');
    for (let n = 1; n <= 3; n++) client.send('call', { n }, n);
    await waitFor(() => calls.started.length === 1);

    server.revokeHost('cursor');
    calls.releaseNext();

    const frames = await receiveAll(client, 4);
    const answers = frames.filter((frame) => frame.id !== undefined);
    expect(frames.some((frame) => frame.method === 'notify')).toBe(true);
    expect(answers.map((frame) => frame.id)).toEqual([1, 2, 3]);
    for (const answer of answers) {
      expect(readAgentErrorCode(answer.result)).toBe('CONSENT_REVOKED');
    }
    expect(calls.started).toEqual([{ n: 1 }]);
    await waitFor(() => server.pendingCallCount === 0);
  });
});
