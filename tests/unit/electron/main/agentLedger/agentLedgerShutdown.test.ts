// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — turning access off and quitting, driven over a real Unix
 * domain socket with the proxy-shaped client. Matrix rows: Off (idle and
 * mid-call, drain cap), Quit (synchronous shutdown, queued calls refused,
 * executing call not awaited), quit during an access-off drain, and the
 * audit flush awaited on stop.
 *
 * Structural only: calls block on deferreds the test releases; the drain cap
 * is an injected option, never a wall-clock threshold.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentLedgerServer } from '../../../../../src/electron/main/agentLedger/agentLedgerServer';
import {
  resolveLedgerEndpoint,
  type LedgerEndpointPaths,
} from '../../../../../src/electron/main/agentLedger/endpointPath';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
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
function blockingHandler(extra: Partial<AgentLedgerCallHandler> = {}) {
  const started: unknown[] = [];
  const releases: Array<() => void> = [];
  const handler: AgentLedgerCallHandler = {
    catalog: async () => ({ tools: [] }),
    call: (_context, params) =>
      new Promise((resolve) => {
        started.push(params);
        releases.push(() => resolve({ done: params }));
      }),
    ...extra,
  };
  return {
    handler,
    started,
    releaseAll() {
      releases.splice(0).forEach((release) => release());
    },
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

describe('AgentLedgerServer access-off and quit (Story 70.6)', () => {
  let root: string;
  let endpoint: LedgerEndpointPaths;
  let calls: ReturnType<typeof blockingHandler>;
  const servers: AgentLedgerServer[] = [];
  const clients: LedgerTestClient[] = [];

  async function startServer(
    options: { drainTimeoutMs?: number } = {}
  ): Promise<AgentLedgerServer> {
    const server = new AgentLedgerServer({
      endpoint,
      audit: () => ({ logEvent: async () => ({ success: true }) }),
      callHandler: () => calls.handler,
      ...options,
    });
    servers.push(server);
    await server.start();
    return server;
  }

  async function session(): Promise<LedgerTestClient> {
    const client = await LedgerTestClient.connect(endpoint.socketPath);
    clients.push(client);
    await client.hello(readKey(endpoint.descriptorPath));
    return client;
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'pf-ledger-off-'));
    endpoint = resolveLedgerEndpoint({ userDataPath: join(root, 'ud') });
    calls = blockingHandler();
  });

  afterEach(async () => {
    calls.releaseAll();
    clients.splice(0).forEach((client) => client.close());
    for (const server of servers.splice(0)) await server.stop();
    rmSync(root, { recursive: true, force: true });
  });

  it('Off, idle: each session is told disabled, then closed; the listener and files go', async () => {
    const server = await startServer();
    const a = await session();
    const b = await session();

    await server.stop('disabled');

    for (const client of [a, b]) {
      expect(await client.receive()).toMatchObject({
        method: 'notify',
        params: { type: 'disabled' },
      });
      await client.waitClosed();
    }
    expect(existsSync(endpoint.descriptorPath)).toBe(false);
    expect(existsSync(endpoint.socketPath)).toBe(false);
    expect(server.isListening).toBe(false);
  });

  it('Off mid-call: the executing reply is delivered; queued calls get MCP_DISABLED and never start; a later call is refused inline', async () => {
    const server = await startServer();
    const client = await session();
    for (let n = 1; n <= 4; n++) client.send('call', { n }, n);
    await waitFor(() => calls.started.length === 1);

    const stopped = server.stop('disabled');

    const [notify, ...refused] = await receiveAll(client, 4);
    expect(notify).toMatchObject({ params: { type: 'disabled' } });
    expect(refused.map((frame) => frame.id)).toEqual([2, 3, 4]);
    for (const frame of refused) {
      expect(readAgentErrorCode(frame.result)).toBe('MCP_DISABLED');
      expect(frame.result?._meta).toMatchObject({ via: 'PersonalFLOW' });
    }
    // No new connection while draining; the descriptor is already gone.
    expect(existsSync(endpoint.descriptorPath)).toBe(false);
    await expect(
      LedgerTestClient.connect(endpoint.socketPath)
    ).rejects.toBeDefined();

    client.send('call', { n: 5 }, 5);
    const late = await client.receive();
    expect(late.id).toBe(5);
    expect(readAgentErrorCode(late.result)).toBe('MCP_DISABLED');

    calls.releaseAll();
    const reply = await client.receive();
    expect(reply).toMatchObject({ id: 1, result: { done: { n: 1 } } });
    await stopped;
    await client.waitClosed();
    expect(calls.started).toEqual([{ n: 1 }]);
    expect(server.pendingCallCount).toBe(0);
    expect(existsSync(endpoint.socketPath)).toBe(false);
  });

  it('Off: the drain is capped; a stuck call does not hold the sessions open', async () => {
    const server = await startServer({ drainTimeoutMs: 20 });
    const client = await session();
    client.send('call', { n: 1 }, 1);
    await waitFor(() => calls.started.length === 1);

    await server.stop('disabled');

    expect(await client.receive()).toMatchObject({
      params: { type: 'disabled' },
    });
    await client.waitClosed();
    expect(server.sessionCount).toBe(0);
  });

  it('Quit: beginShutdownSync notifies shutdown, refuses queued calls LEDGER_NOT_RUNNING and removes the files synchronously', async () => {
    const server = await startServer();
    const client = await session();
    for (let n = 1; n <= 3; n++) client.send('call', { n }, n);
    await waitFor(() => calls.started.length === 1);

    server.beginShutdownSync();
    expect(existsSync(endpoint.descriptorPath)).toBe(false);
    expect(existsSync(endpoint.socketPath)).toBe(false);

    const [notify, ...refused] = await receiveAll(client, 3);
    expect(notify).toMatchObject({ params: { type: 'shutdown' } });
    expect(refused.map((frame) => frame.id)).toEqual([2, 3]);
    for (const frame of refused) {
      expect(readAgentErrorCode(frame.result)).toBe('LEDGER_NOT_RUNNING');
    }
    client.send('call', { n: 4 }, 4);
    expect(readAgentErrorCode((await client.receive()).result)).toBe(
      'LEDGER_NOT_RUNNING'
    );

    // Q1: the executing call is not awaited.
    await server.stop('shutdown');
    await client.waitClosed();
    expect(calls.started).toEqual([{ n: 1 }]);
  });

  it('Quit during an access-off drain: sessions are re-told shutdown and the drain stops waiting', async () => {
    const server = await startServer();
    const client = await session();
    client.send('call', { n: 1 }, 1);
    await waitFor(() => calls.started.length === 1);

    const stopped = server.stop('disabled');
    expect(await client.receive()).toMatchObject({
      params: { type: 'disabled' },
    });
    server.beginShutdownSync();
    expect(await client.receive()).toMatchObject({
      params: { type: 'shutdown' },
    });
    await stopped;
    await client.waitClosed();
  });

  it('stop awaits the call handler’s audit flush before it resolves', async () => {
    let finishFlush!: () => void;
    const flushed = new Promise<void>((resolve) => {
      finishFlush = resolve;
    });
    const flush = vi.fn(() => flushed);
    calls = blockingHandler({ flush });
    const server = await startServer();

    let done = false;
    const stopped = server.stop('shutdown').then(() => {
      done = true;
    });
    await waitFor(() => flush.mock.calls.length === 1);
    await new Promise((resolve) => setImmediate(resolve));
    expect(done).toBe(false);
    finishFlush();
    await stopped;
    expect(done).toBe(true);
  });

  it('a call handler flush that throws is logged and stop still completes', async () => {
    calls = blockingHandler({
      flush: () => {
        throw new Error('audit down');
      },
    });
    const server = await startServer();
    await expect(server.stop('shutdown')).resolves.toBeUndefined();
    expect(existsSync(endpoint.socketPath)).toBe(false);
  });

  /** A client that sent hello step 1 and waits to send its proof. */
  async function halfHello() {
    const client = await LedgerTestClient.connect(endpoint.socketPath);
    clients.push(client);
    const key = readKey(endpoint.descriptorPath);
    const { frame, client_nonce } = await client.helloStart();
    const server_nonce = frame.result?.server_nonce as string;
    return {
      client,
      finish: () =>
        client.request('hello', {
          server_nonce,
          proxy_proof: computeProxyProof(key, server_nonce, client_nonce),
        }),
    };
  }

  it('a hello that finishes during an access-off drain is told disabled and its call refused MCP_DISABLED', async () => {
    const server = await startServer();
    const busy = await session();
    busy.send('call', { n: 1 }, 1);
    await waitFor(() => calls.started.length === 1);
    const late = await halfHello();

    const stopped = server.stop('disabled');
    await busy.receive(); // notify disabled
    const done = await late.finish();
    expect(done.result?.session_id).toEqual(expect.any(String));
    expect(await late.client.receive()).toMatchObject({
      params: { type: 'disabled' },
    });
    late.client.send('call', { n: 2 }, 'late');
    const refused = await late.client.receive();
    expect(refused.id).toBe('late');
    expect(readAgentErrorCode(refused.result)).toBe('MCP_DISABLED');
    expect(calls.started).toEqual([{ n: 1 }]);

    calls.releaseAll();
    await stopped;
  });

  it('a hello that finishes after beginShutdownSync is told shutdown and its call refused LEDGER_NOT_RUNNING', async () => {
    const server = await startServer();
    const late = await halfHello();
    server.beginShutdownSync();
    await late.finish();
    expect(await late.client.receive()).toMatchObject({
      params: { type: 'shutdown' },
    });
    late.client.send('call', {}, 'late');
    expect(readAgentErrorCode((await late.client.receive()).result)).toBe(
      'LEDGER_NOT_RUNNING'
    );
    expect(calls.started).toEqual([]);
  });

  it('stop waits for a pending hello-refusal summary write before it resolves', async () => {
    let finishWrite!: () => void;
    const logEvent = vi.fn(async () => ({ success: true }));
    const server = new AgentLedgerServer({
      endpoint,
      audit: () => ({ logEvent }),
      callHandler: () => calls.handler,
    });
    servers.push(server);
    await server.start();
    // Two refused hellos in one window: the second is coalesced into a summary.
    for (let i = 0; i < 2; i++) {
      const bad = await LedgerTestClient.connect(endpoint.socketPath);
      clients.push(bad);
      bad.sendRaw('{garbage\n');
      await bad.waitClosed();
    }
    expect(logEvent).toHaveBeenCalledTimes(1);
    logEvent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishWrite = () => resolve({ success: true });
        })
    );

    let done = false;
    const stopped = server.stop('shutdown').then(() => {
      done = true;
    });
    await waitFor(() => logEvent.mock.calls.length === 2);
    await new Promise((resolve) => setImmediate(resolve));
    expect(done).toBe(false);
    finishWrite();
    await stopped;
    expect(done).toBe(true);
  });
});
