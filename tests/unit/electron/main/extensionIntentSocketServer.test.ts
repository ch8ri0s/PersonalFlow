// SPDX-License-Identifier: EUPL-1.2
/**
 * Broker ↔ Electron socket bridge — Epic 64.
 *
 * Drives `ExtensionIntentSocketServer` over a *real* Unix domain socket the
 * way `personalFlowBroker` does: newline-delimited JSON-RPC 2.0, one
 * `kg:extension-intent` method, responses matched by request id. The Swift
 * side of the same conversation is covered by
 * `src/macos/personalflow-broker/Tests/IntegrationTests.swift`.
 *
 * Lives under `tests/unit/` deliberately: it needs a real socket but no
 * database, so it belongs in the `node` project that the PR gate actually
 * runs (`tests/integration/**` is excluded from `test:ci:unit`).
 */
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import { connect, type Socket } from 'net';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  ExtensionIntentSocketServer,
  errorCodeFor,
  JSON_RPC_ERRORS,
} from '../../../../src/electron/main/ExtensionIntentSocketServer';
import type { ExtensionIntentHandlerServices } from '../../../../src/electron/handlers/migrated/extension-intent-services.types';
import type { ServiceResult } from '../../../../src/utils/ServiceResultBuilder';

// The shared setup mocks `fs` globally (existsSync → false, mkdirSync → no-op).
// This suite binds a real socket in a real directory, so it needs the real
// module — otherwise the socket path is never prepared and `listen` fails.
vi.unmock('fs');

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/** Binds `path` in a child process that exits without closing it. */
function leaveStaleSocket(path: string): void {
  const result = spawnSync(process.execPath, [
    '-e',
    "require('net').createServer().listen(process.argv[1], () => process.exit(0))",
    path,
  ]);
  expect(result.status).toBe(0);
}

interface JsonRpcResponse {
  jsonrpc: string;
  id: string | number | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: unknown };
}

/** Minimal broker-shaped client. */
class BrokerClient {
  private socket!: Socket;
  private buffer = '';
  private readonly pending: Array<(response: JsonRpcResponse) => void> = [];
  private readonly queue: JsonRpcResponse[] = [];

  static async connect(path: string): Promise<BrokerClient> {
    const client = new BrokerClient();
    client.socket = connect(path);
    client.socket.setEncoding('utf8');
    client.socket.on('data', (chunk: string) => client.onData(chunk));
    await new Promise<void>((resolve, reject) => {
      client.socket.once('connect', resolve);
      client.socket.once('error', reject);
    });
    return client;
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf('\n');
    while (newline !== -1) {
      const frame = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (frame) {
        const response = JSON.parse(frame) as JsonRpcResponse;
        const resolver = this.pending.shift();
        if (resolver) resolver(response);
        else this.queue.push(response);
      }
      newline = this.buffer.indexOf('\n');
    }
  }

  sendRaw(frame: string): void {
    this.socket.write(frame);
  }

  send(request: Record<string, unknown>): void {
    this.socket.write(`${JSON.stringify(request)}\n`);
  }

  receive(timeoutMs = 5000): Promise<JsonRpcResponse> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timed out waiting for a response')),
        timeoutMs
      );
      this.pending.push((response) => {
        clearTimeout(timer);
        resolve(response);
      });
    });
  }

  async request(
    params: Record<string, unknown>,
    id: string | number = 1
  ): Promise<JsonRpcResponse> {
    this.send({ jsonrpc: '2.0', method: 'kg:extension-intent', params, id });
    return this.receive();
  }

  /** Half-closes: the server sees end-of-stream but can still answer. */
  end(): void {
    this.socket.end();
  }

  waitClosed(timeoutMs = 3000): Promise<void> {
    if (this.socket.destroyed || this.socket.readableEnded) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('connection stayed open')),
        timeoutMs
      );
      this.socket.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  close(): void {
    this.socket.destroy();
  }
}

describe('ExtensionIntentSocketServer', () => {
  let directory: string;
  let socketPath: string;
  let server: ExtensionIntentSocketServer;
  let execute: ReturnType<typeof vi.fn>;
  let originalPlatform: NodeJS.Platform;

  // The server gates on process.platform === 'darwin', but this suite runs
  // on Linux CI runners (ubuntu-latest) too — stub darwin so the real
  // listening path is exercised here, not just the inert one below.
  beforeAll(() => {
    originalPlatform = process.platform;
    Object.defineProperty(process, 'platform', {
      value: 'darwin',
      configurable: true,
    });
  });

  afterAll(() => {
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      configurable: true,
    });
  });

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'pf-sock-'));
    socketPath = join(directory, 'electron.sock');
    execute = vi
      .fn<
        [services: ExtensionIntentHandlerServices, params: unknown],
        Promise<ServiceResult<Record<string, unknown>>>
      >()
      .mockResolvedValue({
        success: true,
        data: { contact_id: 'c-1', is_new: true },
      });
    server = new ExtensionIntentSocketServer({
      socketPath,
      services: {} as never,
      execute,
    });
    const started = await server.start();
    expect(started).toBe(true);
  });

  afterEach(async () => {
    await server.stop();
    rmSync(directory, { recursive: true, force: true });
  });

  it('creates the socket file and reports itself as listening', () => {
    expect(server.isListening).toBe(true);
    expect(existsSync(socketPath)).toBe(true);
    expect(server.socketPath).toBe(socketPath);
  });

  it('stop() removes the socket — the broker reads that as "Electron is gone"', async () => {
    await server.stop();

    expect(server.isListening).toBe(false);
    expect(existsSync(socketPath)).toBe(false);
  });

  it('start() clears a stale socket left by a crashed run', async () => {
    await server.stop();
    // A real crash: a process binds the path and exits without closing, so
    // the socket file survives and connect() answers ECONNREFUSED.
    leaveStaleSocket(socketPath);
    expect(existsSync(socketPath)).toBe(true);

    const restarted = new ExtensionIntentSocketServer({
      socketPath,
      services: {} as never,
      execute,
    });
    expect(await restarted.start()).toBe(true);
    await restarted.stop();
  });

  it('start() never unlinks a socket a live process still listens on', async () => {
    // Probe-then-unlink (Story 70.1): connect() succeeds, so the socket
    // belongs to someone and must be left alone.
    const second = new ExtensionIntentSocketServer({
      socketPath,
      services: {} as never,
      execute,
    });

    expect(await second.start()).toBe(false);
    expect(existsSync(socketPath)).toBe(true);
    const client = await BrokerClient.connect(socketPath);
    expect((await client.request({ intent_type: 'ping' })).result).toEqual({
      success: true,
      contact_id: 'c-1',
      is_new: true,
    });
    client.close();
  });

  it('tightens the socket to owner-only after listen', () => {
    expect(statSync(socketPath).mode & 0o777).toBe(0o600);
  });

  it('executes an intent and returns a JSON-RPC result with a matching id', async () => {
    const client = await BrokerClient.connect(socketPath);

    const response = await client.request(
      {
        intent_type: 'add_contact',
        payload: { source: 'url', url: 'https://www.linkedin.com/in/ada' },
      },
      42
    );

    expect(response.jsonrpc).toBe('2.0');
    expect(response.id).toBe(42);
    expect(response.result).toEqual({
      success: true,
      contact_id: 'c-1',
      is_new: true,
    });
    expect(execute).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ intent_type: 'add_contact' })
    );
    client.close();
  });

  it('preserves string ids', async () => {
    const client = await BrokerClient.connect(socketPath);

    const response = await client.request({ intent_type: 'ping' }, 'share-1');

    expect(response.id).toBe('share-1');
    client.close();
  });

  it('answers malformed JSON with -32700 and a null id', async () => {
    const client = await BrokerClient.connect(socketPath);

    client.sendRaw('{ this is not json\n');
    const response = await client.receive();

    expect(response.error?.code).toBe(JSON_RPC_ERRORS.PARSE_ERROR);
    expect(response.id).toBeNull();
    client.close();
  });

  it('answers an unknown method with -32601 without executing anything', async () => {
    const client = await BrokerClient.connect(socketPath);

    client.send({
      jsonrpc: '2.0',
      method: 'kg:entity:delete',
      params: {},
      id: 3,
    });
    const response = await client.receive();

    expect(response.error?.code).toBe(JSON_RPC_ERRORS.METHOD_NOT_FOUND);
    expect(response.id).toBe(3);
    expect(execute).not.toHaveBeenCalled();
    client.close();
  });

  it('answers a wrong protocol version with -32600', async () => {
    const client = await BrokerClient.connect(socketPath);

    client.send({ jsonrpc: '1.0', method: 'kg:extension-intent', id: 4 });
    const response = await client.receive();

    expect(response.error?.code).toBe(JSON_RPC_ERRORS.INVALID_REQUEST);
    client.close();
  });

  it('maps a service failure onto the contract error code and keeps the id', async () => {
    execute.mockResolvedValue({
      success: false,
      error: 'Contact not found',
      code: 'NOT_FOUND',
      metadata: { contact_id: 'missing' },
    });
    const client = await BrokerClient.connect(socketPath);

    const response = await client.request(
      { intent_type: 'log_interaction', payload: {} },
      7
    );

    expect(response.error).toEqual({
      code: JSON_RPC_ERRORS.SERVER_ERROR,
      message: 'Contact not found',
      data: { contact_id: 'missing' },
    });
    expect(response.id).toBe(7);
    client.close();
  });

  it('turns a thrown execution into -32603 rather than dropping the connection', async () => {
    execute.mockRejectedValue(new Error('boom'));
    const client = await BrokerClient.connect(socketPath);

    const response = await client.request({ intent_type: 'ping' }, 8);

    expect(response.error?.code).toBe(JSON_RPC_ERRORS.INTERNAL_ERROR);

    // Connection survives: the broker can reuse it.
    execute.mockResolvedValue({ success: true, data: { status: 'pong' } });
    const next = await client.request({ intent_type: 'ping' }, 9);
    expect(next.result).toMatchObject({ status: 'pong' });
    client.close();
  });

  it('handles pipelined frames in one write, answering in order', async () => {
    const client = await BrokerClient.connect(socketPath);

    client.sendRaw(
      [1, 2, 3]
        .map((id) =>
          JSON.stringify({
            jsonrpc: '2.0',
            method: 'kg:extension-intent',
            params: { intent_type: 'ping' },
            id,
          })
        )
        .join('\n') + '\n'
    );

    for (const expected of [1, 2, 3]) {
      expect((await client.receive()).id).toBe(expected);
    }
    client.close();
  });

  it('answers a final unterminated frame when the broker ends its side', async () => {
    const client = await BrokerClient.connect(socketPath);
    client.sendRaw(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'kg:extension-intent',
        params: { intent_type: 'ping' },
        id: 'last',
      })
    );
    client.end();

    const response = await client.receive();
    expect(response.id).toBe('last');
    expect(response.result).toMatchObject({ success: true });
    await client.waitClosed();
  });

  it('answers a frame over 1 MiB with -32600 and closes the connection', async () => {
    const client = await BrokerClient.connect(socketPath);
    client.sendRaw('x'.repeat(1024 * 1024 + 10));

    const response = await client.receive();
    expect(response.error).toEqual({
      code: JSON_RPC_ERRORS.INVALID_REQUEST,
      message: 'Request frame too large',
    });
    expect(response.id).toBeNull();
    await client.waitClosed();
    expect(execute).not.toHaveBeenCalled();
  });

  it('reassembles a frame split across writes', async () => {
    const client = await BrokerClient.connect(socketPath);
    const frame = JSON.stringify({
      jsonrpc: '2.0',
      method: 'kg:extension-intent',
      params: { intent_type: 'ping' },
      id: 77,
    });

    client.sendRaw(frame.slice(0, 20));
    await new Promise((resolve) => setTimeout(resolve, 20));
    client.sendRaw(`${frame.slice(20)}\n`);

    expect((await client.receive()).id).toBe(77);
    client.close();
  });

  it('serves concurrent broker connections without cross-talk', async () => {
    execute.mockImplementation(
      async (_services: unknown, params: { payload?: { tag?: string } }) => ({
        success: true,
        data: { tag: params?.payload?.tag },
      })
    );

    const clients = await Promise.all(
      [0, 1, 2, 3].map(() => BrokerClient.connect(socketPath))
    );

    const responses = await Promise.all(
      clients.map((client, index) =>
        client.request(
          { intent_type: 'search_network', payload: { tag: `ext-${index}` } },
          `ext-${index}`
        )
      )
    );

    responses.forEach((response, index) => {
      expect(response.id).toBe(`ext-${index}`);
      expect(response.result).toMatchObject({ tag: `ext-${index}` });
    });
    clients.forEach((client) => client.close());
  });

  it('tracks and releases open connections', async () => {
    const client = await BrokerClient.connect(socketPath);
    await client.request({ intent_type: 'ping' });
    expect(server.connectionCount).toBe(1);

    client.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.connectionCount).toBe(0);
  });

  it('is inert on non-macOS platforms', async () => {
    const original = process.platform;
    Object.defineProperty(process, 'platform', {
      value: 'linux',
      configurable: true,
    });
    const linuxServer = new ExtensionIntentSocketServer({
      socketPath: join(directory, 'linux.sock'),
      services: {} as never,
      execute: execute as any,
    });

    await expect(linuxServer.start()).resolves.toBe(false);
    expect(existsSync(join(directory, 'linux.sock'))).toBe(false);

    Object.defineProperty(process, 'platform', {
      value: original,
      configurable: true,
    });
  });
});

describe('errorCodeFor', () => {
  it.each([
    ['INVALID_INTENT', JSON_RPC_ERRORS.METHOD_NOT_FOUND],
    ['UNKNOWN_INTENT', JSON_RPC_ERRORS.METHOD_NOT_FOUND],
    ['INVALID_PARAMS', JSON_RPC_ERRORS.INVALID_PARAMS],
    ['INVALID_PAYLOAD', JSON_RPC_ERRORS.INVALID_PARAMS],
    ['INTERNAL_ERROR', JSON_RPC_ERRORS.INTERNAL_ERROR],
    ['NOT_FOUND', JSON_RPC_ERRORS.SERVER_ERROR],
    ['SERVICE_UNAVAILABLE', JSON_RPC_ERRORS.SERVER_ERROR],
    [undefined, JSON_RPC_ERRORS.SERVER_ERROR],
  ])('maps %s to %d', (code, expected) => {
    expect(errorCodeFor(code as string | undefined)).toBe(expected);
  });

  it('passes a numeric code straight through', () => {
    expect(errorCodeFor(-32001)).toBe(-32001);
  });
});
